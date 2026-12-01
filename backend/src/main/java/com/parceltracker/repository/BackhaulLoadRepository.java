package com.parceltracker.repository;

import com.parceltracker.model.BackhaulLoad;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulLoadRepository extends JpaRepository<BackhaulLoad, String> {
    List<BackhaulLoad> findByStatusOrderByCreatedAtDesc(String status);
    List<BackhaulLoad> findByShipperEmailOrderByCreatedAtDesc(String shipperEmail);
}
