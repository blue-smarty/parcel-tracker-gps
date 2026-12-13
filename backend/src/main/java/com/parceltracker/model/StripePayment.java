package com.parceltracker.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "stripe_payments")
public class StripePayment {
    @Id
    @Column(name = "parcel_id")
    private String parcelId;
    @Column(name = "request_id", nullable = false, unique = true)
    private String requestId;
    @Column(name = "session_id", nullable = false, unique = true)
    private String sessionId;
    @Column(name = "amount_cents", nullable = false)
    private long amountCents;
    @Column(nullable = false)
    private boolean livemode;
    @Column(name = "suggested_courier_id")
    private String suggestedCourierId;
    @Column(nullable = false)
    private int attempt;
    @Column(nullable = false)
    private boolean failed;

    protected StripePayment() {}

    public StripePayment(String parcelId, String requestId, String sessionId, long amountCents,
                         boolean livemode, String suggestedCourierId) {
        this.parcelId = parcelId;
        this.requestId = requestId;
        this.sessionId = sessionId;
        this.amountCents = amountCents;
        this.livemode = livemode;
        this.suggestedCourierId = suggestedCourierId;
        this.attempt = 1;
    }

    public String getParcelId() { return parcelId; }
    public String getSessionId() { return sessionId; }
    public long getAmountCents() { return amountCents; }
    public boolean isLivemode() { return livemode; }
    public String getSuggestedCourierId() { return suggestedCourierId; }
    public int getAttempt() { return attempt; }
    public boolean isFailed() { return failed; }
    public void markFailed() { this.failed = true; }
    public void nextSession(String sessionId) { this.sessionId = sessionId; this.attempt++; this.failed = false; }
}
