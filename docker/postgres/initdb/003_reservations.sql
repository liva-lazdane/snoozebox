-- =============================================================================
-- SnoozeBox – reservations (bonus, D-07 / D-08, BR-18 to BR-25)
-- Runs after 001 (tables) and 002 (demo data) on an empty database.
-- =============================================================================

SET TIME ZONE 'UTC';

CREATE TABLE reservations (
    id           SERIAL PRIMARY KEY,
    nap_pass_id  INTEGER NOT NULL REFERENCES nap_passes(id),
    location_id  INTEGER NOT NULL REFERENCES locations(id),
    starts_at    TIMESTAMPTZ NOT NULL,                   -- the pod is held from 10 min before to 15 min after (BR-20)
    deposit_h    INTEGER NOT NULL CHECK (deposit_h >= 0), -- BR-19
    card_last4   TEXT CHECK (card_last4 ~ '^[0-9]{4}$'),  -- only the last 4 digits (BR-13)
    status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('active', 'used', 'cancelled', 'no_show', 'failed')),
    refunded     BOOLEAN NOT NULL DEFAULT false,          -- deposit returned (BR-23, BR-25)
    session_id   INTEGER UNIQUE REFERENCES sessions(id),  -- the stay that used this reservation
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at    TIMESTAMPTZ,                             -- when it was used / cancelled / expired
    CHECK ((status = 'used') = (session_id IS NOT NULL))
);
-- BR-18: only ONE active reservation per NapPass – the database refuses a second one
CREATE UNIQUE INDEX reservations_one_active_per_nap_pass ON reservations (nap_pass_id) WHERE status = 'active';
CREATE INDEX reservations_location_time_idx ON reservations (location_id, starts_at) WHERE status = 'active';

-- A stay remembers the reservation and the deposit that is deducted from its price (BR-19)
ALTER TABLE sessions
    ADD COLUMN reservation_id INTEGER REFERENCES reservations(id),
    ADD COLUMN deposit_h      INTEGER NOT NULL DEFAULT 0 CHECK (deposit_h >= 0);

INSERT INTO settings (key, value) VALUES
    ('reservation_deposit_h', '10000');      -- 100 Kč

-- Demo: Martina (NP-OPER04) has a reservation tomorrow at 09:00 at the airport, Terminal 1
INSERT INTO reservations (nap_pass_id, location_id, starts_at, deposit_h, card_last4)
SELECT id, 1, ((now() AT TIME ZONE 'Europe/Prague')::date + 1 + time '09:00') AT TIME ZONE 'Europe/Prague', 10000, '1111'
FROM nap_passes WHERE code = 'NP-OPER04';

UPDATE app_info SET value = '2' WHERE key = 'schema_version';
