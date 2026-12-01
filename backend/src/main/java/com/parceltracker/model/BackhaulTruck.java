package com.parceltracker.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import java.time.Instant;

@Entity
@Table(name = "backhaul_trucks")
public class BackhaulTruck {
    @Id
    @Column(name = "courier_id")
    private String courierId;

    @NotBlank
    private String equipment;

    @NotBlank
    @Column(name = "home_base")
    private String homeBase;

    @Positive
    @Column(name = "tare_kg")
    private double tareKg;

    @Positive
    @Column(name = "combination_tare_kg")
    private double combinationTareKg;

    @Positive
    @Column(name = "gvm_kg")
    private double gvmKg;

    @Positive
    @Column(name = "gcm_kg")
    private double gcmKg;

    @Positive
    @Column(name = "payload_kg")
    private double payloadKg;

    @Positive
    @Column(name = "max_height_cm")
    private double maxHeightCm;

    @Positive
    @Column(name = "max_width_cm")
    private double maxWidthCm;

    @Positive
    @Column(name = "max_length_cm")
    private double maxLengthCm;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public String getCourierId() { return courierId; }
    public void setCourierId(String courierId) { this.courierId = courierId; }
    public String getEquipment() { return equipment; }
    public void setEquipment(String equipment) { this.equipment = equipment; }
    public String getHomeBase() { return homeBase; }
    public void setHomeBase(String homeBase) { this.homeBase = homeBase; }
    public double getTareKg() { return tareKg; }
    public void setTareKg(double tareKg) { this.tareKg = tareKg; }
    public double getCombinationTareKg() { return combinationTareKg; }
    public void setCombinationTareKg(double combinationTareKg) { this.combinationTareKg = combinationTareKg; }
    public double getGvmKg() { return gvmKg; }
    public void setGvmKg(double gvmKg) { this.gvmKg = gvmKg; }
    public double getGcmKg() { return gcmKg; }
    public void setGcmKg(double gcmKg) { this.gcmKg = gcmKg; }
    public double getPayloadKg() { return payloadKg; }
    public void setPayloadKg(double payloadKg) { this.payloadKg = payloadKg; }
    public double getMaxHeightCm() { return maxHeightCm; }
    public void setMaxHeightCm(double maxHeightCm) { this.maxHeightCm = maxHeightCm; }
    public double getMaxWidthCm() { return maxWidthCm; }
    public void setMaxWidthCm(double maxWidthCm) { this.maxWidthCm = maxWidthCm; }
    public double getMaxLengthCm() { return maxLengthCm; }
    public void setMaxLengthCm(double maxLengthCm) { this.maxLengthCm = maxLengthCm; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
