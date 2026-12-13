package com.parceltracker.service;

import com.stripe.StripeClient;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.exception.StripeException;
import com.stripe.model.checkout.Session;
import com.stripe.net.RequestOptions;
import com.stripe.net.Webhook;
import com.stripe.param.checkout.SessionCreateParams;
import java.net.URI;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class StripeGateway {
    private final String mode;
    private final String webhookSecret;
    private final String publicOrigin;
    private final StripeClient client;

    public StripeGateway(@Value("${parcel.stripe.mode:disabled}") String mode,
                         @Value("${parcel.stripe.secret-key:}") String secretKey,
                         @Value("${parcel.stripe.webhook-secret:}") String webhookSecret,
                         @Value("${parcel.stripe.public-origin:}") String publicOrigin) {
        this.mode = mode.trim();
        this.webhookSecret = webhookSecret.trim();
        this.publicOrigin = publicOrigin.trim().replaceFirst("/$", "");
        if ("disabled".equals(this.mode)) {
            this.client = null;
            return;
        }
        if (!"test".equals(this.mode) && !"live".equals(this.mode)) {
            throw new IllegalStateException("Stripe mode must be disabled, test, or live.");
        }
        String key = secretKey.trim();
        if (!(key.startsWith("sk_" + this.mode + "_") || key.startsWith("rk_" + this.mode + "_"))
                || !this.webhookSecret.startsWith("whsec_")) {
            throw new IllegalStateException("Stripe mode requires matching secret and webhook signing keys.");
        }
        URI origin;
        try {
            origin = URI.create(this.publicOrigin);
        } catch (IllegalArgumentException ex) {
            throw new IllegalStateException("Stripe public origin is invalid.", ex);
        }
        boolean localTest = "test".equals(this.mode) && "http".equals(origin.getScheme())
                && ("localhost".equals(origin.getHost()) || "127.0.0.1".equals(origin.getHost()));
        if (origin.getHost() == null || origin.getUserInfo() != null || origin.getQuery() != null
                || origin.getFragment() != null || (origin.getPath() != null && !origin.getPath().isEmpty())
                || (!"https".equals(origin.getScheme()) && !localTest)) {
            throw new IllegalStateException("Stripe public origin must be an HTTPS origin (HTTP localhost is allowed for testing).");
        }
        this.client = new StripeClient(key);
    }

    public boolean enabled() { return client != null; }
    public boolean live() { return "live".equals(mode); }

    public Session create(String parcelId, long amountCents, int attempt) {
        requireEnabled();
        var product = SessionCreateParams.LineItem.PriceData.ProductData.builder()
                .setName("Parcel delivery").build();
        var price = SessionCreateParams.LineItem.PriceData.builder()
                .setCurrency("aud").setUnitAmount(amountCents).setProductData(product).build();
        var line = SessionCreateParams.LineItem.builder().setQuantity(1L).setPriceData(price).build();
        var params = SessionCreateParams.builder()
                .setMode(SessionCreateParams.Mode.PAYMENT)
                .addAllowedPaymentMethodType(SessionCreateParams.AllowedPaymentMethodType.CARD)
                .setClientReferenceId(parcelId)
                .putMetadata("parcel_tracker", "v1")
                .setSuccessUrl(publicOrigin + "/customer.html?payment=return")
                .setCancelUrl(publicOrigin + "/customer.html?payment=cancelled")
                .addLineItem(line).build();
        try {
            return client.v1().checkout().sessions().create(params, RequestOptions.builder()
                    .setIdempotencyKey("parcel-checkout-" + parcelId + "-" + attempt).build());
        } catch (StripeException ex) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Stripe checkout is temporarily unavailable.", ex);
        }
    }

    public Session retrieve(String sessionId) {
        requireEnabled();
        try {
            return client.v1().checkout().sessions().retrieve(sessionId);
        } catch (StripeException ex) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Stripe checkout is temporarily unavailable.", ex);
        }
    }

    public void verify(String payload, String signature) {
        requireEnabled();
        try {
            Webhook.Signature.verifyHeader(payload, signature, webhookSecret, Webhook.DEFAULT_TOLERANCE);
        } catch (SignatureVerificationException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Stripe webhook.", ex);
        }
    }

    private void requireEnabled() {
        if (!enabled()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Stripe payments are disabled.");
    }
}
