package com.parceltracker.service;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.PaymentGatewaySettings;
import com.parceltracker.repository.PaymentGatewaySettingsRepository;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.exception.StripeException;
import com.stripe.model.Account;
import com.stripe.model.Event;
import com.stripe.model.checkout.Session;
import com.stripe.net.RequestOptions;
import com.stripe.net.Webhook;
import com.stripe.param.checkout.SessionCreateParams;
import java.net.URI;
import org.springframework.beans.factory.annotation.Value;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class StripeTestGateway {
    private static final Logger log = LoggerFactory.getLogger(StripeTestGateway.class);
    public record Status(boolean enabled, boolean configured, String mode) {}

    private final PaymentGatewaySettingsRepository settings;
    private final String secret;
    private final String webhookSecret;
    private final String baseUrl;
    private final boolean testEnvironment;

    public StripeTestGateway(PaymentGatewaySettingsRepository settings,
            @Value("${parcel.stripe.test-secret-key:}") String secret,
            @Value("${parcel.stripe.test-webhook-secret:}") String webhookSecret,
            @Value("${parcel.stripe.public-origin:}") String baseUrl,
            @Value("${parcel.stripe.test-environment:false}") boolean testEnvironment) {
        this.settings = settings;
        this.secret = secret.trim();
        this.webhookSecret = webhookSecret.trim();
        this.baseUrl = baseUrl.trim();
        this.testEnvironment = testEnvironment;
    }

    public Status status() {
        return new Status(settings.findById(PaymentGatewaySettings.ID).map(PaymentGatewaySettings::isEnabled)
                .orElse(false), configured(), "TEST");
    }

    public Status setEnabled(boolean enabled) {
        if (enabled && !configured()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Configure the Stripe test keys, public origin and test-environment flag before enabling.");
        }
        PaymentGatewaySettings current = settings.findById(PaymentGatewaySettings.ID)
                .orElseGet(PaymentGatewaySettings::new);
        current.setEnabled(enabled);
        settings.save(current);
        return status();
    }

    public void requireEnabled() {
        if (!status().enabled() || !configured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Stripe test checkout is not enabled.");
        }
    }

    public void testConnection() {
        requireConfigured();
        try {
            Account.retrieve(options(null));
        } catch (StripeException error) {
            logFailure("test connection", error);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Stripe test connection failed.", error);
        }
    }

    public Session create(Parcel parcel) {
        requireEnabled();
        var product = SessionCreateParams.LineItem.PriceData.ProductData.builder()
                .setName("Delivery booking (GST included)").build();
        var price = SessionCreateParams.LineItem.PriceData.builder()
                .setCurrency("aud").setUnitAmount(parcel.getStripeAmountCents()).setProductData(product).build();
        var item = SessionCreateParams.LineItem.builder().setPriceData(price).setQuantity(1L).build();
        var params = SessionCreateParams.builder().setMode(SessionCreateParams.Mode.PAYMENT)
                .addAllowedPaymentMethodType(SessionCreateParams.AllowedPaymentMethodType.CARD)
                .setClientReferenceId(parcel.getId()).setCustomerEmail(parcel.getCustomerEmail())
                .setSuccessUrl(baseUrl + "/customer.html?payment=returned")
                .setCancelUrl(baseUrl + "/customer.html?payment=cancelled")
                .addLineItem(item).build();
        try {
            return Session.create(params, options("parcel-checkout-" + parcel.getId()));
        } catch (StripeException error) {
            logFailure("create checkout", error);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Stripe checkout is unavailable; retry this booking.", error);
        }
    }

    public Session retrieve(String sessionId) {
        requireConfigured();
        try {
            return Session.retrieve(sessionId, options(null));
        } catch (StripeException error) {
            logFailure("retrieve checkout", error);
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Could not verify the Stripe checkout session.", error);
        }
    }

    public Event verify(String payload, String signature) {
        requireConfigured();
        try {
            Event event = Webhook.constructEvent(payload, signature, webhookSecret);
            if (!Boolean.FALSE.equals(event.getLivemode())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Live Stripe events are not accepted.");
            }
            return event;
        } catch (SignatureVerificationException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Stripe webhook signature.", error);
        }
    }

    private RequestOptions options(String idempotencyKey) {
        var builder = RequestOptions.builder().setApiKey(secret);
        if (idempotencyKey != null) builder.setIdempotencyKey(idempotencyKey);
        return builder.build();
    }

    private static void logFailure(String operation, StripeException error) {
        log.warn("Stripe test {} failed: type={} requestId={}", operation, error.getClass().getSimpleName(),
                error.getRequestId());
    }

    private void requireConfigured() {
        if (!configured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Stripe test gateway is not configured.");
        }
    }

    private boolean configured() {
        if (!testEnvironment || !(secret.startsWith("sk_test_") || secret.startsWith("rk_test_"))
                || !webhookSecret.startsWith("whsec_")) return false;
        try {
            URI origin = URI.create(baseUrl);
            boolean local = "http".equals(origin.getScheme())
                    && ("localhost".equals(origin.getHost()) || "127.0.0.1".equals(origin.getHost()));
            return (local || "https".equals(origin.getScheme())) && origin.getHost() != null
                    && origin.getUserInfo() == null && (origin.getPath() == null || origin.getPath().isEmpty())
                    && origin.getQuery() == null && origin.getFragment() == null;
        } catch (IllegalArgumentException error) {
            return false;
        }
    }
}
