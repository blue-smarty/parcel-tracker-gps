package com.parceltracker.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.ParcelStatus;
import com.parceltracker.repository.ParcelRepository;
import com.stripe.model.checkout.Session;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest(properties = "parcel.scheduler.enabled=false")
class StripeCheckoutDatabaseTest {
    @Autowired ParcelService parcels;
    @Autowired ParcelRepository repository;
    @Autowired StripeCheckoutService checkout;
    @MockitoBean StripeTestGateway gateway;
    @MockitoBean ServiceAreaService area;

    @Test
    void paymentPersistsAndControlsDispatchVisibility() {
        Parcel p = new Parcel();
        p.setSender("Sender");
        p.setRecipient("Recipient");
        p.setPickupAddress("Pickup");
        p.setDestination("Delivery");
        p.setWeightKg(1.0);
        p.setDistanceKm(3.0);
        p.setDeliverySpeed("GENERAL");
        when(area.requireDelivery("Pickup", "Delivery")).thenReturn("courier");
        p = parcels.createPendingPayment(p, "customer@example.com");
        String id = p.getId();
        try {
            assertFalse(parcels.findAll().stream().anyMatch(parcel -> id.equals(parcel.getId())));
            Session session = new Session();
            session.setId("cs_test_db_integration");
            session.setClientReferenceId(id);
            session.setLivemode(false);
            session.setMode("payment");
            session.setCurrency("aud");
            session.setAmountTotal(p.getStripeAmountCents());
            session.setPaymentStatus("paid");
            checkout.confirm(session);
            checkout.confirm(session);
            assertEquals(ParcelStatus.CREATED, repository.findById(id).orElseThrow().getStatus());
            assertTrue(parcels.findAll().stream().anyMatch(parcel -> id.equals(parcel.getId())));
        } finally {
            repository.deleteById(id);
        }
    }
}
