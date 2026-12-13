package com.parceltracker.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.parceltracker.model.PaymentGatewaySettings;
import com.parceltracker.model.Parcel;
import com.parceltracker.repository.PaymentGatewaySettingsRepository;
import com.stripe.model.checkout.Session;
import com.stripe.net.RequestOptions;
import com.stripe.param.checkout.SessionCreateParams;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.springframework.web.server.ResponseStatusException;

class StripeTestGatewayTest {
    private final PaymentGatewaySettingsRepository settings = mock(PaymentGatewaySettingsRepository.class);
    private static final String WEBHOOK_SECRET = "whsec_example";

    private StripeTestGateway gateway(String key, boolean testEnvironment) {
        return new StripeTestGateway(settings, key, WEBHOOK_SECRET, "http://localhost:8080", testEnvironment);
    }

    @Test
    void requiresTestCredentialsAndExplicitTestEnvironment() {
        assertThrows(ResponseStatusException.class, () -> gateway("sk_live_example", true).setEnabled(true));
        assertThrows(ResponseStatusException.class, () -> gateway("sk_test_example", false).setEnabled(true));
        when(settings.findById(PaymentGatewaySettings.ID)).thenReturn(Optional.empty());
        when(settings.save(any())).thenAnswer(call -> call.getArgument(0));
        gateway("sk_test_example", true).setEnabled(true);
        verify(settings).save(any(PaymentGatewaySettings.class));
    }

    @Test
    void acceptsOnlyCorrectlySignedTestEvents() throws Exception {
        StripeTestGateway gateway = gateway("sk_test_example", true);
        String payload = "{\"id\":\"evt_1\",\"object\":\"event\",\"livemode\":false,\"type\":\"checkout.session.completed\"}";
        long timestamp = Instant.now().getEpochSecond();
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(WEBHOOK_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String digest = HexFormat.of().formatHex(mac.doFinal((timestamp + "." + payload).getBytes(StandardCharsets.UTF_8)));
        String signature = "t=" + timestamp + ",v1=" + digest;
        assertEquals("checkout.session.completed", gateway.verify(payload, signature).getType());
        assertThrows(ResponseStatusException.class, () -> gateway.verify(payload + " ", signature));
    }

    @Test
    void createsAudCardCheckoutUsingStoredAmountAndIdempotencyKey() {
        PaymentGatewaySettings config = new PaymentGatewaySettings();
        config.setEnabled(true);
        when(settings.findById(PaymentGatewaySettings.ID)).thenReturn(Optional.of(config));
        StripeTestGateway gateway = gateway("sk_test_example", true);
        Parcel p = new Parcel();
        p.setId("booking-1");
        p.setCustomerEmail("customer@example.com");
        p.setStripeAmountCents(2500L);
        Session session = new Session();
        try (MockedStatic<Session> sessions = mockStatic(Session.class)) {
            sessions.when(() -> Session.create(any(SessionCreateParams.class), any(RequestOptions.class)))
                    .thenReturn(session);
            assertSame(session, gateway.create(p));
            ArgumentCaptor<SessionCreateParams> params = ArgumentCaptor.forClass(SessionCreateParams.class);
            ArgumentCaptor<RequestOptions> options = ArgumentCaptor.forClass(RequestOptions.class);
            sessions.verify(() -> Session.create(params.capture(), options.capture()));
            assertEquals("booking-1", params.getValue().getClientReferenceId());
            assertEquals("aud", params.getValue().getLineItems().get(0).getPriceData().getCurrency());
            assertEquals(2500L, params.getValue().getLineItems().get(0).getPriceData().getUnitAmount());
            assertEquals(java.util.List.of(SessionCreateParams.AllowedPaymentMethodType.CARD),
                    params.getValue().getAllowedPaymentMethodTypes());
            assertEquals("parcel-checkout-booking-1", options.getValue().getIdempotencyKey());
        }
    }
}
