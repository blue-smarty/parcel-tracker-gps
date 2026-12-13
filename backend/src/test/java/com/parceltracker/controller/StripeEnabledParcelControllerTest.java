package com.parceltracker.controller;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.parceltracker.config.SecurityConfig;
import com.parceltracker.model.Parcel;
import com.parceltracker.repository.CourierAccountRepository;
import com.parceltracker.service.ParcelService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(value = ParcelController.class, properties = "parcel.stripe.mode=test")
@Import(SecurityConfig.class)
class StripeEnabledParcelControllerTest {
    @Autowired private MockMvc mvc;
    @MockitoBean private ParcelService parcels;
    @MockitoBean private CourierAccountRepository couriers;

    @Test
    void customerCannotBypassCheckoutWithDemoOrMissingPaymentMethod() throws Exception {
        for (String payment : new String[] {"\"STRIPE\"", "\"DEMO_CARD\"", "\"DEMO_MOBILE_WALLET\"", "null"}) {
            mvc.perform(post("/api/parcels").with(user("customer@example.com").roles("CUSTOMER")).with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"sender\":\"A\",\"recipient\":\"B\",\"paymentMethod\":" + payment + "}"))
                    .andExpect(status().isBadRequest());
        }
        verifyNoInteractions(parcels);
        when(parcels.create(any(Parcel.class), eq("customer@example.com"))).thenReturn(new Parcel());
        mvc.perform(post("/api/parcels").with(user("customer@example.com").roles("CUSTOMER")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sender\":\"A\",\"recipient\":\"B\",\"paymentMethod\":\"CASH_ON_DELIVERY\"}"))
                .andExpect(status().isCreated());
    }
}
