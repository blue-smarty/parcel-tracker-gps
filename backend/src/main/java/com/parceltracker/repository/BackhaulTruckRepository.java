package com.parceltracker.repository;

import com.parceltracker.model.BackhaulTruck;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulTruckRepository extends JpaRepository<BackhaulTruck, String> {
}
