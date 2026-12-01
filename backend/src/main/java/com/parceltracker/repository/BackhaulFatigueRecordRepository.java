package com.parceltracker.repository;

import com.parceltracker.model.BackhaulFatigueRecord;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulFatigueRecordRepository extends JpaRepository<BackhaulFatigueRecord, String> {
    Optional<BackhaulFatigueRecord> findFirstByCourierIdOrderByRecordedAtDesc(String courierId);
}
