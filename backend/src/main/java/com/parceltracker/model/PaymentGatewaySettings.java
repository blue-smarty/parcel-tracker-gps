package com.parceltracker.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "payment_gateway_settings")
public class PaymentGatewaySettings {
    public static final String ID = "stripe-test";

    @Id
    private String id = ID;

    @Column(nullable = false)
    private boolean enabled;

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
}
