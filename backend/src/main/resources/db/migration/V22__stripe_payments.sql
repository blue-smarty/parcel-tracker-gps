CREATE TABLE stripe_payments (
    parcel_id varchar(255) PRIMARY KEY REFERENCES parcels(id),
    request_id varchar(255) NOT NULL UNIQUE,
    session_id varchar(255) NOT NULL UNIQUE,
    amount_cents bigint NOT NULL CHECK (amount_cents > 0),
    livemode boolean NOT NULL,
    suggested_courier_id varchar(255),
    attempt integer NOT NULL CHECK (attempt > 0),
    failed boolean NOT NULL DEFAULT false
);
