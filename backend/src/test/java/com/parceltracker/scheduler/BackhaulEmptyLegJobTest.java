package com.parceltracker.scheduler;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.ParcelStatus;
import com.parceltracker.repository.ParcelRepository;
import com.parceltracker.service.BackhaulService;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;

class BackhaulEmptyLegJobTest {
    private final Instant now = Instant.parse("2026-01-01T00:00:00Z");
    private final ParcelRepository parcels = mock(ParcelRepository.class);
    private final BackhaulService backhauls = mock(BackhaulService.class);
    private final BackhaulEmptyLegJob job = new BackhaulEmptyLegJob(parcels, backhauls,
            Clock.fixed(now, ZoneOffset.UTC));

    @Test
    void expiresOldLegsAndProcessesDeliveredHeadhaulsWithPerParcelResults() {
        Parcel delivered = new Parcel();
        delivered.setId("headhaul-1");
        when(parcels.findByStatusOrderByUpdatedAtDesc(ParcelStatus.DELIVERED)).thenReturn(List.of(delivered));
        when(backhauls.expireOldEmptyLegs(now)).thenReturn(2);
        when(backhauls.createEmptyLegForParcel(delivered, now)).thenReturn(true);

        assertEquals(1, job.execute());

        verify(backhauls).expireOldEmptyLegs(now);
        verify(backhauls).createEmptyLegForParcel(delivered, now);
    }
}
