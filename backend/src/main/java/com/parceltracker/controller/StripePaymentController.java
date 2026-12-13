package com.parceltracker.controller;

import com.parceltracker.model.Parcel;
import com.parceltracker.service.ParcelService;
import com.parceltracker.service.StripeCheckoutService;
import com.parceltracker.service.StripeTestGateway;
import com.stripe.model.Event;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.Map;
import java.util.NoSuchElementException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
public class StripePaymentController {
    public record GatewayUpdate(@NotNull Boolean enabled) {}
    private final StripeTestGateway gateway;
    private final StripeCheckoutService checkout;
    private final ParcelService parcels;
    private final BookingRouteController routes;
    private final ObjectMapper mapper;

    public StripePaymentController(StripeTestGateway gateway, StripeCheckoutService checkout,
            ParcelService parcels, BookingRouteController routes, ObjectMapper mapper) {
        this.gateway = gateway;
        this.checkout = checkout;
        this.parcels = parcels;
        this.routes = routes;
        this.mapper = mapper;
    }

    @GetMapping("/api/admin/payment-gateway")
    public StripeTestGateway.Status status() { return gateway.status(); }

    @PutMapping("/api/admin/payment-gateway")
    public StripeTestGateway.Status update(@Valid @RequestBody GatewayUpdate request) {
        return gateway.setEnabled(request.enabled());
    }

    @PostMapping("/api/admin/payment-gateway/test")
    public Map<String, String> test() {
        gateway.testConnection();
        return Map.of("message", "Stripe test credentials accepted. Verify webhook delivery separately.");
    }

    @PostMapping("/api/payments/bookings")
    @ResponseStatus(HttpStatus.CREATED)
    public Parcel book(@Valid @RequestBody Parcel parcel, Authentication authentication) {
        gateway.requireEnabled();
        var route = routes.calculate(parcel.getPickupAddress(), parcel.getDestination());
        parcel.setDistanceKm(Math.max(0.1, Math.round(route.distanceMeters() / 100.0) / 10.0));
        parcel.setStraightLineDistanceKm(route.straightLineDistanceKm());
        return parcels.createPendingPayment(parcel, authentication.getName());
    }

    @PostMapping("/api/payments/bookings/{id}/checkout")
    public StripeCheckoutService.CheckoutResult checkout(@PathVariable String id, Authentication authentication) {
        return checkout.checkout(id, authentication.getName());
    }

    @PostMapping("/api/payments/stripe/webhook")
    public ResponseEntity<Void> webhook(@RequestBody String payload,
            @RequestHeader("Stripe-Signature") String signature) {
        Event event = gateway.verify(payload, signature);
        if ("checkout.session.completed".equals(event.getType())
                || "checkout.session.async_payment_succeeded".equals(event.getType())) {
            JsonNode object = mapper.readTree(event.getDataObjectDeserializer().getRawJson());
            String id = object.path("id").asText();
            if (id.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing Stripe session ID.");
            checkout.confirm(gateway.retrieve(id));
        }
        return ResponseEntity.ok().build();
    }

    @ExceptionHandler(NoSuchElementException.class)
    public ResponseEntity<Map<String, String>> notFound(NoSuchElementException error) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", error.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> badRequest(IllegalArgumentException error) {
        return ResponseEntity.badRequest().body(Map.of("error", error.getMessage()));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> unavailable(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(Map.of("error", error.getReason()));
    }
}
