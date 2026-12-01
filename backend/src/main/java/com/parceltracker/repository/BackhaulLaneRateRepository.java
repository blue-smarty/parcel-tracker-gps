package com.parceltracker.repository;

import com.parceltracker.model.BackhaulLaneRate;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulLaneRateRepository extends JpaRepository<BackhaulLaneRate, String> {
}
