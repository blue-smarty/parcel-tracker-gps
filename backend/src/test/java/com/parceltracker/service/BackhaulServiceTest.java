package com.parceltracker.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.parceltracker.model.BackhaulComplianceCheck;
import com.parceltracker.model.BackhaulEmptyLeg;
import com.parceltracker.model.BackhaulFatigueRecord;
import com.parceltracker.model.BackhaulLaneRate;
import com.parceltracker.model.BackhaulLoad;
import com.parceltracker.model.BackhaulOffer;
import com.parceltracker.model.BackhaulTruck;
import com.parceltracker.repository.BackhaulComplianceCheckRepository;
import com.parceltracker.repository.BackhaulEmptyLegRepository;
import com.parceltracker.repository.BackhaulFatigueRecordRepository;
import com.parceltracker.repository.BackhaulLaneRateHistoryRepository;
import com.parceltracker.repository.BackhaulLaneRateRepository;
import com.parceltracker.repository.BackhaulLoadRepository;
import com.parceltracker.repository.BackhaulOfferRepository;
import com.parceltracker.repository.BackhaulTruckRepository;
import com.parceltracker.repository.CourierAccountRepository;
import com.parceltracker.repository.CustomerAccountRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class BackhaulServiceTest {
    private final BackhaulTruckRepository trucks = mock(BackhaulTruckRepository.class);
    private final BackhaulLoadRepository loads = mock(BackhaulLoadRepository.class);
    private final BackhaulEmptyLegRepository emptyLegs = mock(BackhaulEmptyLegRepository.class);
    private final BackhaulFatigueRecordRepository fatigueRecords = mock(BackhaulFatigueRecordRepository.class);
    private final BackhaulOfferRepository offers = mock(BackhaulOfferRepository.class);
    private final BackhaulComplianceCheckRepository checks = mock(BackhaulComplianceCheckRepository.class);
    private final BackhaulLaneRateRepository laneRates = mock(BackhaulLaneRateRepository.class);
    private final BackhaulLaneRateHistoryRepository laneRateHistory = mock(BackhaulLaneRateHistoryRepository.class);
    private final CourierAccountRepository couriers = mock(CourierAccountRepository.class);
    private final CustomerAccountRepository customers = mock(CustomerAccountRepository.class);
    private final BackhaulService service = new BackhaulService(trucks, loads, emptyLegs, fatigueRecords,
            offers, checks, laneRates, laneRateHistory, couriers, customers);

    @Test
    void createsOfferOnlyAfterTruckFatigueLaneAndRouteEvidenceChecksPass() {
        Instant now = Instant.now();
        BackhaulLoad load = load("brisbane", "canberra", now);
        BackhaulEmptyLeg leg = emptyLeg("brisbane", "canberra", now);
        BackhaulTruck truck = truck();
        BackhaulFatigueRecord fatigue = fatigue(now);
        BackhaulLaneRate floor = laneRate("brisbane|canberra", "500.00");
        when(loads.findById("load-1")).thenReturn(Optional.of(load));
        when(emptyLegs.findById("leg-1")).thenReturn(Optional.of(leg));
        when(trucks.findById("courier-1")).thenReturn(Optional.of(truck));
        when(fatigueRecords.findFirstByCourierIdOrderByRecordedAtDesc("courier-1")).thenReturn(Optional.of(fatigue));
        when(laneRates.findById("brisbane|canberra")).thenReturn(Optional.of(floor));
        when(offers.save(any(BackhaulOffer.class))).thenAnswer(call -> call.getArgument(0));
        when(checks.save(any(BackhaulComplianceCheck.class))).thenAnswer(call -> call.getArgument(0));

        var result = service.createOffer("load-1", "leg-1", new BigDecimal("600.00"), 1.0, 1.5,
                "NHVR-JP-REF-123", now.plusSeconds(1800), "dispatcher");

        assertEquals("CHECKS_PASSED", result.result());
        assertEquals("OFFERED", result.offer().getStatus());
        assertEquals(1, result.reasons().size());
        ArgumentCaptor<BackhaulComplianceCheck> audit = ArgumentCaptor.forClass(BackhaulComplianceCheck.class);
        verify(checks).save(audit.capture());
        assertEquals("CHECKS_PASSED", audit.getValue().getResult());
        assertEquals("dispatcher", audit.getValue().getCheckedBy());
    }

    @Test
    void blocksOverweightLoadAndPersistsTheReasonInTheComplianceTrail() {
        Instant now = Instant.now();
        BackhaulLoad load = load("brisbane", "canberra", now);
        load.setWeightKg(900);
        when(loads.findById("load-1")).thenReturn(Optional.of(load));
        when(emptyLegs.findById("leg-1")).thenReturn(Optional.of(emptyLeg("brisbane", "canberra", now)));
        when(trucks.findById("courier-1")).thenReturn(Optional.of(truck()));
        when(fatigueRecords.findFirstByCourierIdOrderByRecordedAtDesc("courier-1"))
                .thenReturn(Optional.of(fatigue(now)));
        when(laneRates.findById("brisbane|canberra")).thenReturn(Optional.of(laneRate("brisbane|canberra", "500.00")));
        when(checks.save(any(BackhaulComplianceCheck.class))).thenAnswer(call -> call.getArgument(0));

        var result = service.createOffer("load-1", "leg-1", new BigDecimal("600.00"), 1.0, 1.5,
                "NHVR-JP-REF-123", now.plusSeconds(1800), "dispatcher");

        assertEquals("BLOCKED", result.result());
        assertNull(result.offer());
        org.junit.jupiter.api.Assertions.assertTrue(result.reasons().stream()
                .anyMatch(reason -> reason.contains("rated payload")));
        ArgumentCaptor<BackhaulComplianceCheck> audit = ArgumentCaptor.forClass(BackhaulComplianceCheck.class);
        verify(checks).save(audit.capture());
        assertEquals("BLOCKED", audit.getValue().getResult());
        org.junit.jupiter.api.Assertions.assertTrue(audit.getValue().getReasons().contains("rated payload"));
    }

    private static BackhaulLoad load(String origin, String destination, Instant now) {
        BackhaulLoad load = new BackhaulLoad();
        load.setId("load-1");
        load.setOrigin(origin);
        load.setDestination(destination);
        load.setWeightKg(400);
        load.setHeightCm(100);
        load.setWidthCm(100);
        load.setLengthCm(200);
        load.setPickupAt(now.plusSeconds(7200));
        load.setDeliverBy(now.plusSeconds(14400));
        load.setStatus("OPEN");
        return load;
    }

    private static BackhaulEmptyLeg emptyLeg(String origin, String destination, Instant now) {
        BackhaulEmptyLeg leg = new BackhaulEmptyLeg();
        leg.setId("leg-1");
        leg.setCourierId("courier-1");
        leg.setOrigin(origin);
        leg.setDestination(destination);
        leg.setStatus("AVAILABLE");
        leg.setAvailableAt(now.minusSeconds(30));
        return leg;
    }

    private static BackhaulTruck truck() {
        BackhaulTruck truck = new BackhaulTruck();
        truck.setActive(true);
        truck.setHomeBase("canberra");
        truck.setTareKg(5000);
        truck.setCombinationTareKg(7000);
        truck.setGvmKg(10000);
        truck.setGcmKg(20000);
        truck.setPayloadKg(500);
        truck.setMaxHeightCm(300);
        truck.setMaxWidthCm(250);
        truck.setMaxLengthCm(600);
        return truck;
    }

    private static BackhaulFatigueRecord fatigue(Instant now) {
        BackhaulFatigueRecord record = new BackhaulFatigueRecord();
        record.setId("fatigue-1");
        record.setHoursOption("STANDARD");
        record.setRecordedAt(now);
        record.setFitToDrive(true);
        record.setAvailableWorkHours24h(8);
        record.setAvailableWorkHours7d(40);
        record.setHoursUntilRest(5);
        return record;
    }

    private static BackhaulLaneRate laneRate(String id, String amount) {
        BackhaulLaneRate rate = new BackhaulLaneRate();
        rate.setId(id);
        rate.setMinimumRate(new BigDecimal(amount));
        return rate;
    }
}
