package com.parceltracker.controller;

import com.parceltracker.model.Parcel;
import com.parceltracker.service.StripePaymentService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/payments")
public class StripePaymentController {
    private final StripePaymentService payments;
    public StripePaymentController(StripePaymentService payments) { this.payments = payments; }

    record Configuration(boolean enabled, boolean live) {}
    record CheckoutRequest(String requestId, @NotNull @Valid Parcel booking) {}

    @GetMapping("/config")
    public Configuration config() { return new Configuration(payments.enabled(), payments.live()); }

    @PostMapping("/checkout")
    public StripePaymentService.Checkout create(@Valid @RequestBody CheckoutRequest request, Authentication auth) {
        return payments.create(request.booking(), auth.getName(), request.requestId());
    }

    @PostMapping("/{parcelId}/checkout")
    public StripePaymentService.Checkout resume(@PathVariable String parcelId, Authentication auth) {
        return payments.checkoutExisting(parcelId, auth.getName());
    }

    @PostMapping("/stripe/webhook")
    public void webhook(@RequestBody String payload, @RequestHeader("Stripe-Signature") String signature) {
        payments.webhook(payload, signature);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> paymentError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode())
                .body(Map.of("error", error.getReason() == null ? "Payment request failed." : error.getReason()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> invalidBooking(IllegalArgumentException error) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", error.getMessage()));
    }
}
