package com.parceltracker.scheduler;

import com.parceltracker.model.Parcel;
import com.parceltracker.model.ParcelStatus;
import com.parceltracker.repository.ParcelRepository;
import com.parceltracker.service.BackhaulService;
import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Creates short-lived return legs from recently delivered headhauls. */
@Component
@ConditionalOnProperty(prefix = "parcel.scheduler", name = {"enabled", "backhaul-empty-leg.enabled"},
        havingValue = "true", matchIfMissing = true)
public class BackhaulEmptyLegJob {
    private static final Logger log = LoggerFactory.getLogger(BackhaulEmptyLegJob.class);

    private final ParcelRepository parcels;
    private final BackhaulService backhauls;
    private final Clock clock;

    public BackhaulEmptyLegJob(ParcelRepository parcels, BackhaulService backhauls, Clock clock) {
        this.parcels = parcels;
        this.backhauls = backhauls;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${parcel.scheduler.backhaul-empty-leg.delay:60000}")
    public void run() {
        execute();
    }

    int execute() {
        Instant now = clock.instant();
        int expired = backhauls.expireOldEmptyLegs(now);
        if (expired > 0) log.info("job=backhaul-empty-leg event=expired count={}", expired);
        return JobRunner.run(log, "backhaul-empty-leg",
                parcels.findByStatusOrderByUpdatedAtDesc(ParcelStatus.DELIVERED),
                parcel -> backhauls.createEmptyLegForParcel(parcel, now));
    }
}
