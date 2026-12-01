package com.parceltracker.repository;

import com.parceltracker.model.BackhaulOffer;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BackhaulOfferRepository extends JpaRepository<BackhaulOffer, String> {
    List<BackhaulOffer> findByLoadIdOrderByCreatedAtDesc(String loadId);
    List<BackhaulOffer> findByLoadIdInOrderByCreatedAtDesc(List<String> loadIds);
    List<BackhaulOffer> findByStatusInOrderByCreatedAtDesc(Collection<String> statuses);
    List<BackhaulOffer> findByStatusAndExpiresAtBefore(String status, Instant now);
}
