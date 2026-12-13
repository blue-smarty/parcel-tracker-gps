ALTER TABLE parcels ADD COLUMN stripe_session_id varchar(255) UNIQUE;
ALTER TABLE parcels ADD COLUMN stripe_amount_cents bigint;

CREATE TABLE payment_gateway_settings (
    id varchar(32) PRIMARY KEY,
    enabled boolean NOT NULL
);
