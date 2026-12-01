package com.parceltracker.repository;

import com.parceltracker.model.BackhaulEmptyLeg;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulEmptyLegRepository extends JpaRepository<BackhaulEmptyLeg, String> {
    boolean existsByHeadhaulParcelId(String headhaulParcelId);
    boolean existsByCourierIdAndStatus(String courierId, String status);
    List<BackhaulEmptyLeg> findByStatusAndAvailableAtBefore(String status, java.time.Instant cutoff);
    List<BackhaulEmptyLeg> findByStatusAndAvailableAtAfterOrderByAvailableAtAsc(String status,
                                                                                 java.time.Instant cutoff);
}
