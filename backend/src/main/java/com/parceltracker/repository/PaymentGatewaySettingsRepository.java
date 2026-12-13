package com.parceltracker.repository;

import com.parceltracker.model.PaymentGatewaySettings;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentGatewaySettingsRepository extends JpaRepository<PaymentGatewaySettings, String> {
}
