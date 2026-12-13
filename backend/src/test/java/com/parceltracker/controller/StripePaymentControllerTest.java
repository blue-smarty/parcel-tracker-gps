package com.parceltracker.controller;

import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import com.parceltracker.config.SecurityConfig;
import com.parceltracker.repository.CourierAccountRepository;
import com.parceltracker.service.StripePaymentService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

@WebMvcTest(StripePaymentController.class)
@Import(SecurityConfig.class)
class StripePaymentControllerTest {
    @Autowired private MockMvc mvc;
    @MockitoBean private StripePaymentService payments;
    @MockitoBean private CourierAccountRepository couriers;

    @Test
    void webhookIsTheOnlyPaymentPostExemptFromCsrfAndAuthentication() throws Exception {
        mvc.perform(post("/api/payments/stripe/webhook").header("Stripe-Signature", "sig")
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isOk());
        verify(payments).webhook("{}", "sig");
        mvc.perform(post("/api/payments/parcel-1/checkout").with(user("customer").roles("CUSTOMER")))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/payments/parcel-1/checkout").with(csrf()))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/payments/parcel-1/checkout").with(user("staff").roles("DISPATCHER")).with(csrf()))
                .andExpect(status().isForbidden());
    }

    @Test
    void reportsSafeRetryErrorsToCustomers() throws Exception {
        when(payments.checkoutExisting("parcel-1", "customer"))
                .thenThrow(new ResponseStatusException(HttpStatus.CONFLICT, "Payment is processing; please refresh later."));
        mvc.perform(post("/api/payments/parcel-1/checkout").with(user("customer").roles("CUSTOMER")).with(csrf()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Payment is processing; please refresh later."));
    }
}
