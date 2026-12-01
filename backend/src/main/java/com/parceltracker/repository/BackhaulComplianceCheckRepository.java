package com.parceltracker.repository;

import com.parceltracker.model.BackhaulComplianceCheck;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulComplianceCheckRepository extends JpaRepository<BackhaulComplianceCheck, Long> {
    List<BackhaulComplianceCheck> findByLoadIdOrderByCheckedAtDesc(String loadId);
}
