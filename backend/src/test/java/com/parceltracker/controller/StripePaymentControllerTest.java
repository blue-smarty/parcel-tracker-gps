package com.parceltracker.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.parceltracker.config.SecurityConfig;
import com.parceltracker.model.Parcel;
import com.parceltracker.repository.CourierAccountRepository;
import com.parceltracker.service.ParcelService;
import com.parceltracker.service.StripeCheckoutService;
import com.parceltracker.service.StripeTestGateway;
import com.stripe.model.Event;
import com.stripe.model.EventDataObjectDeserializer;
import com.stripe.model.checkout.Session;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(StripePaymentController.class)
@Import(SecurityConfig.class)
class StripePaymentControllerTest {
    @Autowired MockMvc mvc;
    @MockitoBean StripeTestGateway gateway;
    @MockitoBean StripeCheckoutService checkout;
    @MockitoBean ParcelService parcels;
    @MockitoBean BookingRouteController routes;
    @MockitoBean CourierAccountRepository accounts;

    @Test
    void restrictsSettingsAndRequiresCsrf() throws Exception {
        mvc.perform(get("/api/admin/payment-gateway").with(user("c").roles("CUSTOMER")))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/payment-gateway").with(user("a").roles("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":true}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/payments/bookings/b/checkout").with(user("a").roles("ADMIN")).with(csrf()))
                .andExpect(status().isForbidden());
    }

    @Test
    void webhookRequiresSignatureAndPassesVerifiedSessionForConfirmation() throws Exception {
        Event event = mock(Event.class);
        EventDataObjectDeserializer data = mock(EventDataObjectDeserializer.class);
        Session session = new Session();
        when(gateway.verify("payload", "signature")).thenReturn(event);
        when(event.getType()).thenReturn("checkout.session.completed");
        when(event.getDataObjectDeserializer()).thenReturn(data);
        when(data.getRawJson()).thenReturn("{\"id\":\"cs_test_1\"}");
        when(gateway.retrieve("cs_test_1")).thenReturn(session);
        mvc.perform(post("/api/payments/stripe/webhook").contentType(MediaType.APPLICATION_JSON)
                .content("payload")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/payments/stripe/webhook").header("Stripe-Signature", "signature")
                .contentType(MediaType.APPLICATION_JSON).content("payload")).andExpect(status().isOk());
        verify(checkout).confirm(session);
    }

    @Test
    void serverRecalculatesCustomerSuppliedDistances() throws Exception {
        when(routes.calculate("pickup", "delivery")).thenReturn(
                new BookingRouteController.RouteResult(12345, 600, 9.5, java.util.List.of()));
        when(parcels.createPendingPayment(any(), eq("customer"))).thenAnswer(call -> call.getArgument(0));
        mvc.perform(post("/api/payments/bookings").with(user("customer").roles("CUSTOMER")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sender\":\"A\",\"recipient\":\"B\",\"pickupAddress\":\"pickup\","
                        + "\"destination\":\"delivery\",\"distanceKm\":0.01,\"straightLineDistanceKm\":0}"))
                .andExpect(status().isCreated());
        ArgumentCaptor<Parcel> parcel = ArgumentCaptor.forClass(Parcel.class);
        verify(parcels).createPendingPayment(parcel.capture(), eq("customer"));
        assertEquals(12.3, parcel.getValue().getDistanceKm());
        assertEquals(9.5, parcel.getValue().getStraightLineDistanceKm());
    }
}
