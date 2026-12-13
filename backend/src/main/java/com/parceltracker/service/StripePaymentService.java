package com.parceltracker.service;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.ParcelStatus;
import com.parceltracker.model.StripePayment;
import com.parceltracker.repository.StripePaymentRepository;
import com.stripe.model.checkout.Session;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.core.JacksonException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class StripePaymentService {
    public record Checkout(String parcelId, String url) {}
    private final StripeGateway stripe;
    private final StripePaymentRepository payments;
    private final ParcelService parcels;
    private final BookingRouteService routes;
    private final ObjectMapper mapper;

    public StripePaymentService(StripeGateway stripe, StripePaymentRepository payments,
                                ParcelService parcels, BookingRouteService routes, ObjectMapper mapper) {
        this.stripe = stripe;
        this.payments = payments;
        this.parcels = parcels;
        this.routes = routes;
        this.mapper = mapper;
    }

    public boolean enabled() { return stripe.enabled(); }
    public boolean live() { return stripe.live(); }

    @Transactional
    public Checkout create(Parcel parcel, String customer, String requestId) {
        if (!stripe.enabled()) throw unavailable("Stripe payments are disabled.");
        try {
            if (!UUID.fromString(requestId).toString().equals(requestId)) throw new IllegalArgumentException();
        } catch (IllegalArgumentException | NullPointerException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A unique booking request ID is required.");
        }
        var existing = payments.findByRequestId(requestId);
        if (existing.isPresent()) return checkoutExisting(existing.get().getParcelId(), customer);
        var route = routes.route(parcel.getPickupAddress(), parcel.getDestination());
        parcel.setDistanceKm(Math.max(0.1, Math.round(route.distanceMeters() / 100) / 10.0));
        parcel.setStraightLineDistanceKm(route.straightLineDistanceKm());
        parcel.setPaymentMethod("STRIPE");
        ParcelService.PendingPayment pending = parcels.createAwaitingPayment(parcel, customer);
        Parcel saved = pending.parcel();
        Double amount = saved.getEstimatedPrice();
        if (amount == null || !Double.isFinite(amount) || amount <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A positive booking price is required.");
        }
        long cents;
        try {
            cents = BigDecimal.valueOf(amount).movePointRight(2).setScale(0, RoundingMode.UNNECESSARY).longValueExact();
        } catch (ArithmeticException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid booking price.");
        }
        Session session = stripe.create(saved.getId(), cents, 1);
        StripePayment payment = new StripePayment(saved.getId(), requestId, session.getId(), cents,
                stripe.live(), pending.suggestedCourier());
        validateSession(payment, session);
        if (!"open".equals(session.getStatus()) || session.getUrl() == null) {
            throw unavailable("Stripe did not provide an open checkout session.");
        }
        payments.saveAndFlush(payment);
        return new Checkout(saved.getId(), session.getUrl());
    }

    @Transactional
    public Checkout checkoutExisting(String parcelId, String customer) {
        StripePayment payment = payments.lockByParcelId(parcelId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Payment not found."));
        Parcel parcel = parcels.get(parcelId);
        if (parcel.getCustomerEmail() == null || !parcel.getCustomerEmail().equalsIgnoreCase(customer)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Payment not found.");
        }
        if (payment.isLivemode() != stripe.live()) throw unavailable("Payment belongs to a different Stripe mode.");
        Session session = stripe.retrieve(payment.getSessionId());
        validateSession(payment, session);
        if ("paid".equals(session.getPaymentStatus())) {
            parcels.releasePaidParcel(parcel, payment.getSuggestedCourierId());
            return new Checkout(parcelId, null);
        }
        if (parcel.getStatus() != ParcelStatus.AWAITING_PAYMENT) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This booking is no longer awaiting payment.");
        }
        if ("expired".equals(session.getStatus()) || ("complete".equals(session.getStatus()) && payment.isFailed())) {
            session = stripe.create(parcelId, payment.getAmountCents(), payment.getAttempt() + 1);
            payment.nextSession(session.getId());
            validateSession(payment, session);
        }
        if (!"open".equals(session.getStatus()) || session.getUrl() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Payment is processing; please refresh later.");
        }
        return new Checkout(parcelId, session.getUrl());
    }

    @Transactional
    public void webhook(String payload, String signature) {
        stripe.verify(payload, signature);
        String id;
        String type;
        try {
            var event = mapper.readTree(payload);
            type = event.path("type").asText();
            if (!"checkout.session.completed".equals(type)
                    && !"checkout.session.async_payment_succeeded".equals(type)
                    && !"checkout.session.async_payment_failed".equals(type)) return;
            var idNode = event.path("data").path("object").path("id");
            if (!idNode.isTextual() || idNode.asText().isBlank()) {
                throw new IllegalArgumentException("Missing Stripe session ID.");
            }
            id = idNode.asText();
        } catch (JacksonException | IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid Stripe event.", ex);
        }
        Session session = stripe.retrieve(id);
        if (session.getMetadata() == null || !"v1".equals(session.getMetadata().get("parcel_tracker"))) return;
        String parcelId = session.getClientReferenceId();
        if (parcelId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing booking reference.");
        StripePayment payment = payments.lockByParcelId(parcelId)
                .orElseThrow(() -> unavailable("Booking not yet available."));
        if (!Objects.equals(payment.getSessionId(), session.getId())
                && "checkout.session.async_payment_failed".equals(type)
                && !"paid".equals(session.getPaymentStatus())) return;
        validateSession(payment, session);
        if ("paid".equals(session.getPaymentStatus())) {
            parcels.releasePaidParcel(parcels.get(parcelId), payment.getSuggestedCourierId());
        } else if ("checkout.session.async_payment_failed".equals(type)
                && "complete".equals(session.getStatus())) {
            payment.markFailed();
        }
    }

    private void validateSession(StripePayment payment, Session session) {
        if (!Objects.equals(payment.getSessionId(), session.getId())
                || !Objects.equals(payment.getParcelId(), session.getClientReferenceId())
                || !Objects.equals(payment.getAmountCents(), session.getAmountTotal())
                || !Objects.equals(payment.isLivemode(), session.getLivemode())
                || payment.isLivemode() != stripe.live()
                || session.getMetadata() == null || !"v1".equals(session.getMetadata().get("parcel_tracker"))
                || !"aud".equals(session.getCurrency())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Stripe payment does not match the booking.");
        }
    }

    private static ResponseStatusException unavailable(String message) {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, message);
    }
}
