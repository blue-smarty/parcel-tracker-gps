package com.parceltracker.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "backhaul_lane_rate_history")
public class BackhaulLaneRateHistory {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "lane_rate_id", nullable = false)
    private String laneRateId;

    @Column(name = "previous_rate")
    private BigDecimal previousRate;

    @Column(name = "new_rate", nullable = false)
    private BigDecimal newRate;

    @Column(name = "changed_by", nullable = false)
    private String changedBy;

    @Column(name = "changed_at", nullable = false)
    private Instant changedAt;

    public Long getId() { return id; }
    public String getLaneRateId() { return laneRateId; }
    public void setLaneRateId(String laneRateId) { this.laneRateId = laneRateId; }
    public BigDecimal getPreviousRate() { return previousRate; }
    public void setPreviousRate(BigDecimal previousRate) { this.previousRate = previousRate; }
    public BigDecimal getNewRate() { return newRate; }
    public void setNewRate(BigDecimal newRate) { this.newRate = newRate; }
    public String getChangedBy() { return changedBy; }
    public void setChangedBy(String changedBy) { this.changedBy = changedBy; }
    public Instant getChangedAt() { return changedAt; }
    public void setChangedAt(Instant changedAt) { this.changedAt = changedAt; }
}
