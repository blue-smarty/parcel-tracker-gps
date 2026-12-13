package com.parceltracker.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.ParcelStatus;
import com.parceltracker.repository.ParcelRepository;
import com.stripe.model.checkout.Session;
import java.time.Instant;
import java.util.NoSuchElementException;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class StripeCheckoutServiceTest {
    private final ParcelRepository parcels = mock(ParcelRepository.class);
    private final StripeTestGateway gateway = mock(StripeTestGateway.class);
    private final StripeCheckoutService service = new StripeCheckoutService(parcels, gateway);

    private Parcel pending() {
        Parcel p = new Parcel();
        p.setId("booking-1");
        p.setCustomerEmail("owner@example.com");
        p.setStatus(ParcelStatus.PAYMENT_PENDING);
        p.setStripeAmountCents(2500L);
        p.setCreatedAt(Instant.now());
        p.setTargetStart("BOOKING");
        p.setTargetMinutes(60);
        when(parcels.findForPayment("booking-1")).thenReturn(Optional.of(p));
        return p;
    }

    private Session session(String state) {
        Session session = new Session();
        session.setId("cs_test_1");
        session.setClientReferenceId("booking-1");
        session.setLivemode(false);
        session.setMode("payment");
        session.setCurrency("aud");
        session.setAmountTotal(2500L);
        session.setPaymentStatus(state);
        session.setStatus("open");
        session.setUrl("https://checkout.stripe.com/test");
        return session;
    }

    @Test
    void createsCheckoutOnlyForOwnerAndLeavesBookingPending() {
        Parcel p = pending();
        Session session = session("unpaid");
        when(gateway.create(p)).thenReturn(session);
        assertThrows(NoSuchElementException.class, () -> service.checkout("booking-1", "other@example.com"));
        var result = service.checkout("booking-1", "owner@example.com");
        assertEquals(session.getUrl(), result.url());
        assertFalse(result.confirmed());
        assertEquals(ParcelStatus.PAYMENT_PENDING, p.getStatus());
        assertEquals(session.getId(), p.getStripeSessionId());
    }

    @Test
    void confirmsOnlyVerifiedPaidSessionAndIsIdempotent() {
        Parcel p = pending();
        Session session = session("unpaid");
        service.confirm(session);
        assertEquals(ParcelStatus.PAYMENT_PENDING, p.getStatus());
        session.setPaymentStatus("paid");
        session.setAmountTotal(1L);
        assertThrows(IllegalArgumentException.class, () -> service.confirm(session));
        assertEquals(ParcelStatus.PAYMENT_PENDING, p.getStatus());
        session.setAmountTotal(2500L);
        session.setLivemode(true);
        assertThrows(IllegalArgumentException.class, () -> service.confirm(session));
        session.setLivemode(false);
        service.confirm(session);
        Instant deadline = p.getTargetDeadline();
        assertEquals(ParcelStatus.CREATED, p.getStatus());
        assertNotNull(deadline);
        service.confirm(session);
        assertEquals(deadline, p.getTargetDeadline());
        verify(parcels, times(1)).save(p);
    }

    @Test
    void reconcilesPaidSessionOnCustomerRetry() {
        Parcel p = pending();
        p.setStripeSessionId("cs_test_1");
        when(gateway.retrieve("cs_test_1")).thenReturn(session("paid"));
        var result = service.checkout("booking-1", "owner@example.com");
        assertTrue(result.confirmed());
        assertNull(result.url());
        assertEquals(ParcelStatus.CREATED, p.getStatus());
        verify(gateway, never()).create(any());
        verify(gateway, never()).requireEnabled();
    }

    @Test
    void refusesDifferentSessionAndExpiredUnknownCheckout() {
        Parcel p = pending();
        p.setStripeSessionId("cs_test_other");
        Session session = session("paid");
        assertThrows(IllegalArgumentException.class, () -> service.confirm(session));
        assertEquals(ParcelStatus.PAYMENT_PENDING, p.getStatus());
        p.setStripeSessionId(null);
        p.setCreatedAt(Instant.now().minusSeconds(24 * 3600));
        assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> service.checkout("booking-1", "owner@example.com"));
        verify(gateway, never()).create(any());
    }
}
