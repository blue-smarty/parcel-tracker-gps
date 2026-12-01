package com.parceltracker.repository;

import com.parceltracker.model.BackhaulLaneRateHistory;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulLaneRateHistoryRepository extends JpaRepository<BackhaulLaneRateHistory, Long> {
    List<BackhaulLaneRateHistory> findByLaneRateIdOrderByChangedAtDesc(String laneRateId);
}
