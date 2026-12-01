package com.parceltracker.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "backhaul_compliance_checks")
public class BackhaulComplianceCheck {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "load_id", nullable = false)
    private String loadId;

    @Column(name = "offer_id")
    private String offerId;

    @Column(name = "courier_id")
    private String courierId;

    @Column(name = "checked_by", nullable = false)
    private String checkedBy;

    @Column(nullable = false)
    private String result;

    @Column(nullable = false, columnDefinition = "text")
    private String reasons;

    @Column(nullable = false, columnDefinition = "text")
    private String facts;

    @Column(name = "checked_at", nullable = false)
    private Instant checkedAt;

    public Long getId() { return id; }
    public String getLoadId() { return loadId; }
    public void setLoadId(String loadId) { this.loadId = loadId; }
    public String getOfferId() { return offerId; }
    public void setOfferId(String offerId) { this.offerId = offerId; }
    public String getCourierId() { return courierId; }
    public void setCourierId(String courierId) { this.courierId = courierId; }
    public String getCheckedBy() { return checkedBy; }
    public void setCheckedBy(String checkedBy) { this.checkedBy = checkedBy; }
    public String getResult() { return result; }
    public void setResult(String result) { this.result = result; }
    public String getReasons() { return reasons; }
    public void setReasons(String reasons) { this.reasons = reasons; }
    public String getFacts() { return facts; }
    public void setFacts(String facts) { this.facts = facts; }
    public Instant getCheckedAt() { return checkedAt; }
    public void setCheckedAt(Instant checkedAt) { this.checkedAt = checkedAt; }
}
