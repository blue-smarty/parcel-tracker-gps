package com.parceltracker.service;

import static org.junit.jupiter.api.Assertions.*;

import com.stripe.net.Webhook;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class StripeGatewayTest {
    @Test
    void validatesModeSecretsAndOrigin() {
        assertFalse(new StripeGateway("disabled", "", "", "").enabled());
        assertThrows(IllegalStateException.class,
                () -> new StripeGateway("live", "sk_test_example", "whsec_example", "https://example.com"));
        assertThrows(IllegalStateException.class,
                () -> new StripeGateway("live", "sk_live_example", "whsec_example", "http://example.com"));
    }

    @Test
    void verifiesRealWebhookSignatures() throws Exception {
        StripeGateway gateway = new StripeGateway("test", "sk_test_example", "whsec_example", "http://localhost:8080");
        String payload = "{\"type\":\"checkout.session.completed\"}";
        String signature = Webhook.Signature.generateSignatureHeader(payload, "whsec_example");
        assertDoesNotThrow(() -> gateway.verify(payload, signature));
        assertThrows(ResponseStatusException.class, () -> gateway.verify(payload + " ", signature));
    }
}
