package com.parceltracker.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.ParcelStatus;
import com.parceltracker.model.StripePayment;
import com.parceltracker.repository.StripePaymentRepository;
import com.stripe.model.checkout.Session;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

class StripePaymentServiceTest {
    private final StripeGateway stripe = mock(StripeGateway.class);
    private final StripePaymentRepository payments = mock(StripePaymentRepository.class);
    private final ParcelService parcels = mock(ParcelService.class);
    private final BookingRouteService routes = mock(BookingRouteService.class);
    private final StripePaymentService service = new StripePaymentService(
            stripe, payments, parcels, routes, JsonMapper.builder().build());
    private static final String REQUEST = "8af2ef41-862b-47b6-a844-24bc74b343fe";
    private static final String EVENT = """
            {"type":"checkout.session.completed","data":{"object":{"id":"cs_1"}}}
            """;

    @BeforeEach
    void setup() {
        when(stripe.enabled()).thenReturn(true);
    }

    private Session session(String id, String state, String paid) {
        Session session = mock(Session.class);
        when(session.getId()).thenReturn(id);
        when(session.getClientReferenceId()).thenReturn("parcel-1");
        when(session.getAmountTotal()).thenReturn(1234L);
        when(session.getCurrency()).thenReturn("aud");
        when(session.getMetadata()).thenReturn(Map.of("parcel_tracker", "v1"));
        when(session.getLivemode()).thenReturn(false);
        when(session.getStatus()).thenReturn(state);
        when(session.getPaymentStatus()).thenReturn(paid);
        when(session.getUrl()).thenReturn("https://checkout.stripe.com/test");
        return session;
    }

    private Parcel parcel() {
        Parcel parcel = new Parcel();
        parcel.setId("parcel-1");
        parcel.setCustomerEmail("owner@example.com");
        parcel.setStatus(ParcelStatus.AWAITING_PAYMENT);
        parcel.setEstimatedPrice(12.34);
        return parcel;
    }

    @Test
    void checkoutRecalculatesUntrustedDistanceAndHoldsBooking() {
        Parcel booking = new Parcel();
        booking.setPickupAddress("A");
        booking.setDestination("B");
        booking.setDistanceKm(0.1);
        when(routes.route("A", "B")).thenReturn(new BookingRouteService.RouteResult(
                12345, 600, 11, List.of()));
        when(parcels.createAwaitingPayment(same(booking), eq("owner@example.com")))
                .thenReturn(new ParcelService.PendingPayment(parcel(), null));
        Session checkout = session("cs_1", "open", "unpaid");
        when(stripe.create("parcel-1", 1234L, 1)).thenReturn(checkout);

        var result = service.create(booking, "owner@example.com", REQUEST);

        assertEquals(12.3, booking.getDistanceKm());
        assertEquals(11.0, booking.getStraightLineDistanceKm());
        assertEquals("parcel-1", result.parcelId());
        verify(payments).saveAndFlush(any(StripePayment.class));
        verify(parcels, never()).releasePaidParcel(any(), any());
    }

    @Test
    void signedCompletedEventReleasesOnlyAfterStripeConfirmsPayment() {
        StripePayment payment = new StripePayment("parcel-1", REQUEST, "cs_1", 1234L, false, "courier-1");
        Parcel parcel = parcel();
        when(payments.lockByParcelId("parcel-1")).thenReturn(Optional.of(payment));
        when(parcels.get("parcel-1")).thenReturn(parcel);
        Session unpaid = session("cs_1", "complete", "unpaid");
        Session paid = session("cs_1", "complete", "paid");
        when(stripe.retrieve("cs_1")).thenReturn(unpaid, paid);

        service.webhook(EVENT, "signature");
        verify(parcels, never()).releasePaidParcel(any(), any());
        service.webhook(EVENT, "signature");
        verify(stripe, times(2)).verify(EVENT, "signature");
        verify(parcels).releasePaidParcel(parcel, "courier-1");
    }

    @Test
    void mismatchedAmountCannotReleaseBooking() {
        StripePayment payment = new StripePayment("parcel-1", REQUEST, "cs_1", 999L, false, null);
        when(payments.lockByParcelId("parcel-1")).thenReturn(Optional.of(payment));
        Session paid = session("cs_1", "complete", "paid");
        when(stripe.retrieve("cs_1")).thenReturn(paid);
        assertThrows(ResponseStatusException.class, () -> service.webhook(EVENT, "signature"));
        verify(parcels, never()).releasePaidParcel(any(), any());
    }

    @Test
    void invalidSignatureCannotReleaseBooking() {
        doThrow(new ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST))
                .when(stripe).verify(EVENT, "bad");
        assertThrows(ResponseStatusException.class, () -> service.webhook(EVENT, "bad"));
        verifyNoInteractions(payments, parcels);
    }

    @Test
    void expiredSessionCanBeRetriedOnlyByOwner() {
        StripePayment payment = new StripePayment("parcel-1", REQUEST, "cs_1", 1234L, false, null);
        when(payments.lockByParcelId("parcel-1")).thenReturn(Optional.of(payment));
        when(parcels.get("parcel-1")).thenReturn(parcel());
        assertThrows(ResponseStatusException.class, () -> service.checkoutExisting("parcel-1", "other@example.com"));
        verify(stripe, never()).retrieve(anyString());

        Session expired = session("cs_1", "expired", "unpaid");
        Session replacement = session("cs_2", "open", "unpaid");
        when(stripe.retrieve("cs_1")).thenReturn(expired);
        when(stripe.create("parcel-1", 1234L, 2)).thenReturn(replacement);
        assertEquals("https://checkout.stripe.com/test",
                service.checkoutExisting("parcel-1", "owner@example.com").url());
        assertEquals("cs_2", payment.getSessionId());
        assertEquals(2, payment.getAttempt());
    }

    @Test
    void repeatedBookingRequestResumesSameCheckout() {
        StripePayment payment = new StripePayment("parcel-1", REQUEST, "cs_1", 1234L, false, null);
        when(payments.findByRequestId(REQUEST)).thenReturn(Optional.of(payment));
        when(payments.lockByParcelId("parcel-1")).thenReturn(Optional.of(payment));
        when(parcels.get("parcel-1")).thenReturn(parcel());
        Session open = session("cs_1", "open", "unpaid");
        when(stripe.retrieve("cs_1")).thenReturn(open);
        assertEquals("parcel-1", service.create(new Parcel(), "owner@example.com", REQUEST).parcelId());
        verifyNoInteractions(routes);
        verify(stripe, never()).create(anyString(), anyLong(), anyInt());
    }

    @Test
    void confirmedAsynchronousFailureCanBeRetried() {
        StripePayment payment = new StripePayment("parcel-1", REQUEST, "cs_1", 1234L, false, null);
        when(payments.lockByParcelId("parcel-1")).thenReturn(Optional.of(payment));
        when(parcels.get("parcel-1")).thenReturn(parcel());
        Session failed = session("cs_1", "complete", "unpaid");
        Session replacement = session("cs_2", "open", "unpaid");
        when(stripe.retrieve("cs_1")).thenReturn(failed);
        when(stripe.create("parcel-1", 1234L, 2)).thenReturn(replacement);
        String failure = EVENT.replace("checkout.session.completed", "checkout.session.async_payment_failed");
        service.webhook(failure, "signature");
        assertTrue(payment.isFailed());
        service.checkoutExisting("parcel-1", "owner@example.com");
        assertEquals("cs_2", payment.getSessionId());
        assertFalse(payment.isFailed());
        service.webhook(failure, "signature");
        assertFalse(payment.isFailed());
    }
}
