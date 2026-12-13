package com.parceltracker.repository;

import com.parceltracker.model.StripePayment;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StripePaymentRepository extends JpaRepository<StripePayment, String> {
    Optional<StripePayment> findByRequestId(String requestId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from StripePayment p where p.parcelId = :parcelId")
    Optional<StripePayment> lockByParcelId(@Param("parcelId") String parcelId);
}
