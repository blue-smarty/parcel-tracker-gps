package com.parceltracker.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import java.time.Instant;

@Entity
@Table(name = "backhaul_fatigue_records")
public class BackhaulFatigueRecord {
    @Id
    private String id;

    @Column(name = "courier_id", nullable = false)
    private String courierId;

    @Column(name = "hours_option", nullable = false)
    private String hoursOption;

    @DecimalMin("0")
    @DecimalMax("12")
    @Column(name = "available_work_hours_24h", nullable = false)
    private double availableWorkHours24h;

    @DecimalMin("0")
    @DecimalMax("72")
    @Column(name = "available_work_hours_7d", nullable = false)
    private double availableWorkHours7d;

    @DecimalMin("0")
    @DecimalMax("12")
    @Column(name = "hours_until_rest", nullable = false)
    private double hoursUntilRest;

    @Column(name = "fit_to_drive", nullable = false)
    private boolean fitToDrive;

    @NotBlank
    @Column(name = "work_diary_reference", nullable = false)
    private String workDiaryReference;

    @Column(name = "recorded_at", nullable = false)
    private Instant recordedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getCourierId() { return courierId; }
    public void setCourierId(String courierId) { this.courierId = courierId; }
    public String getHoursOption() { return hoursOption; }
    public void setHoursOption(String hoursOption) { this.hoursOption = hoursOption; }
    public double getAvailableWorkHours24h() { return availableWorkHours24h; }
    public void setAvailableWorkHours24h(double availableWorkHours24h) { this.availableWorkHours24h = availableWorkHours24h; }
    public double getAvailableWorkHours7d() { return availableWorkHours7d; }
    public void setAvailableWorkHours7d(double availableWorkHours7d) { this.availableWorkHours7d = availableWorkHours7d; }
    public double getHoursUntilRest() { return hoursUntilRest; }
    public void setHoursUntilRest(double hoursUntilRest) { this.hoursUntilRest = hoursUntilRest; }
    public boolean isFitToDrive() { return fitToDrive; }
    public void setFitToDrive(boolean fitToDrive) { this.fitToDrive = fitToDrive; }
    public String getWorkDiaryReference() { return workDiaryReference; }
    public void setWorkDiaryReference(String workDiaryReference) { this.workDiaryReference = workDiaryReference; }
    public Instant getRecordedAt() { return recordedAt; }
    public void setRecordedAt(Instant recordedAt) { this.recordedAt = recordedAt; }
}
