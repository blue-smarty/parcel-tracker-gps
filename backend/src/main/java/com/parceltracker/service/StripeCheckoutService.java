package com.parceltracker.service;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.ParcelStatus;
import com.parceltracker.repository.ParcelRepository;
import com.stripe.model.checkout.Session;
import java.time.Duration;
import java.time.Instant;
import java.util.NoSuchElementException;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class StripeCheckoutService {
    public record CheckoutResult(String url, boolean confirmed) {}
    private final ParcelRepository parcels;
    private final StripeTestGateway gateway;

    public StripeCheckoutService(ParcelRepository parcels, StripeTestGateway gateway) {
        this.parcels = parcels;
        this.gateway = gateway;
    }

    @Transactional
    public CheckoutResult checkout(String id, String customerEmail) {
        Parcel parcel = lock(id);
        if (parcel.getCustomerEmail() == null || !parcel.getCustomerEmail().equalsIgnoreCase(customerEmail)) {
            throw new NoSuchElementException("Booking not found.");
        }
        if (parcel.getStatus() != ParcelStatus.PAYMENT_PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This booking is no longer awaiting payment.");
        }
        Session session;
        if (parcel.getStripeSessionId() != null) {
            session = gateway.retrieve(parcel.getStripeSessionId());
        } else {
            gateway.requireEnabled();
            if (parcel.getCreatedAt().isBefore(Instant.now().minus(Duration.ofHours(23)))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "This checkout has expired. Create a new booking.");
            }
            session = gateway.create(parcel);
            verifySession(parcel, session);
            parcel.setStripeSessionId(session.getId());
            parcels.save(parcel);
        }
        verifySession(parcel, session);
        if ("paid".equals(session.getPaymentStatus())) {
            applyPayment(parcel, session);
            return new CheckoutResult(null, true);
        }
        if (!"open".equals(session.getStatus()) || session.getUrl() == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Checkout is no longer open. Payment confirmation may still be processing.");
        }
        return new CheckoutResult(session.getUrl(), false);
    }

    @Transactional
    public void confirm(Session session) {
        if (!"paid".equals(session.getPaymentStatus())) return;
        String parcelId = session.getClientReferenceId();
        if (parcelId == null) throw new IllegalArgumentException("Stripe session has no booking reference.");
        Parcel parcel = lock(parcelId);
        verifySession(parcel, session);
        applyPayment(parcel, session);
    }

    private void applyPayment(Parcel parcel, Session session) {
        if (parcel.getStripeSessionId() == null) parcel.setStripeSessionId(session.getId());
        if (parcel.getStatus() == ParcelStatus.PAYMENT_PENDING) {
            Instant now = Instant.now();
            parcel.setStatus(ParcelStatus.CREATED);
            parcel.setUpdatedAt(now);
            if ("BOOKING".equals(parcel.getTargetStart()) && parcel.getTargetMinutes() != null) {
                parcel.setTargetDeadline(now.plusSeconds(parcel.getTargetMinutes() * 60L));
            }
            parcels.save(parcel);
        }
    }

    private Parcel lock(String id) {
        return parcels.findForPayment(id).orElseThrow(() -> new NoSuchElementException("Booking not found."));
    }

    private static void verifySession(Parcel parcel, Session session) {
        if (!Boolean.FALSE.equals(session.getLivemode())
                || !Objects.equals(parcel.getId(), session.getClientReferenceId())
                || !Objects.equals(parcel.getStripeAmountCents(), session.getAmountTotal())
                || !"aud".equals(session.getCurrency())
                || !"payment".equals(session.getMode())
                || session.getId() == null
                || (parcel.getStripeSessionId() != null && !parcel.getStripeSessionId().equals(session.getId()))) {
            throw new IllegalArgumentException("Stripe session does not match the booking.");
        }
    }
}
