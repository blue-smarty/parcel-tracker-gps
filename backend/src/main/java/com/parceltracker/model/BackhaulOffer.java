package com.parceltracker.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "backhaul_offers")
public class BackhaulOffer {
    @Id
    private String id;

    @Column(name = "load_id", nullable = false)
    private String loadId;

    @Column(name = "empty_leg_id", nullable = false)
    private String emptyLegId;

    @Column(name = "offered_rate", nullable = false)
    private BigDecimal offeredRate;

    @Column(name = "planned_work_hours", nullable = false)
    private double plannedWorkHours;

    @Column(name = "expected_elapsed_hours", nullable = false)
    private double expectedElapsedHours;

    @Column(name = "route_access_reference", nullable = false)
    private String routeAccessReference;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(nullable = false)
    private String status;

    @Column(name = "counter_rate")
    private BigDecimal counterRate;

    @Column(name = "created_by", nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "decided_at")
    private Instant decidedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getLoadId() { return loadId; }
    public void setLoadId(String loadId) { this.loadId = loadId; }
    public String getEmptyLegId() { return emptyLegId; }
    public void setEmptyLegId(String emptyLegId) { this.emptyLegId = emptyLegId; }
    public BigDecimal getOfferedRate() { return offeredRate; }
    public void setOfferedRate(BigDecimal offeredRate) { this.offeredRate = offeredRate; }
    public double getPlannedWorkHours() { return plannedWorkHours; }
    public void setPlannedWorkHours(double plannedWorkHours) { this.plannedWorkHours = plannedWorkHours; }
    public double getExpectedElapsedHours() { return expectedElapsedHours; }
    public void setExpectedElapsedHours(double expectedElapsedHours) { this.expectedElapsedHours = expectedElapsedHours; }
    public String getRouteAccessReference() { return routeAccessReference; }
    public void setRouteAccessReference(String routeAccessReference) { this.routeAccessReference = routeAccessReference; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public BigDecimal getCounterRate() { return counterRate; }
    public void setCounterRate(BigDecimal counterRate) { this.counterRate = counterRate; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getDecidedAt() { return decidedAt; }
    public void setDecidedAt(Instant decidedAt) { this.decidedAt = decidedAt; }
}
