-- =============================================================================
-- SnoozeBox – database tables (Step 5b)
-- Based on docs/04a_data_model.md. Runs automatically ONLY the very first time
-- the database starts (when the Docker volume "pgdata" is still empty).
-- To run it again:  docker compose down -v   then   docker compose up
--
-- Money: integers in haléře (100 h = 1 CZK), column names end with _h (BR-11).
-- Time:  timestamptz (stored in UTC, shown in Europe/Prague) (ADR-06).
-- =============================================================================

SET TIME ZONE 'UTC';

-- Technical info (used by /api/health)
CREATE TABLE app_info (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
INSERT INTO app_info (key, value) VALUES ('schema_version', '1');

-- -----------------------------------------------------------------------------
-- Accounts and NapPasses
-- -----------------------------------------------------------------------------
CREATE TABLE users (
    id                  SERIAL PRIMARY KEY,
    name                TEXT NOT NULL CHECK (length(trim(name)) > 0),
    email               TEXT NOT NULL UNIQUE CHECK (email = lower(email)),       -- always stored in lower case
    password_hash       TEXT NOT NULL,                                          -- scrypt, never the password
    role                TEXT NOT NULL DEFAULT 'napper' CHECK (role IN ('napper', 'operator')),
    isic_number         TEXT UNIQUE CHECK (isic_number ~ '^[A-Z][0-9]{12}[A-Z]$'),   -- BR-17: one ISIC per account
    student_verified_at TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE nap_passes (
    id         SERIAL PRIMARY KEY,
    code       TEXT NOT NULL UNIQUE CHECK (code ~ '^NP-[A-Z0-9]{6}$'),
    phone      TEXT NOT NULL UNIQUE CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),      -- BR-16: one NapPass per phone
    user_id    INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,          -- BR-16: one NapPass per account; NULL = guest
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE phone_verifications (                     -- SMS codes (stub: written to the log)
    id         SERIAL PRIMARY KEY,
    phone      TEXT NOT NULL,
    code_hash  TEXT NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX phone_verifications_phone_idx ON phone_verifications (phone, created_at DESC);

CREATE TABLE password_resets (                         -- "forgot password" links
    id         SERIAL PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,                   -- only the hash of the link token is stored
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Locations and pods
-- -----------------------------------------------------------------------------
CREATE TABLE locations (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    city       TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE pods (
    id               INTEGER PRIMARY KEY,              -- e.g. 302 = location 3, pod 2
    location_id      INTEGER NOT NULL REFERENCES locations(id),
    label            TEXT NOT NULL,
    state            TEXT NOT NULL DEFAULT 'free'
                     CHECK (state IN ('free', 'occupied', 'cleaning', 'out_of_order')),   -- BR-04, BR-05
    door             TEXT NOT NULL DEFAULT 'closed' CHECK (door IN ('open', 'closed')),
    state_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (location_id, label)
);

-- -----------------------------------------------------------------------------
-- Prices (BR-06 to BR-08, BR-14)
-- -----------------------------------------------------------------------------
CREATE TABLE tariffs (
    id               SERIAL PRIMARY KEY,
    name             TEXT NOT NULL,
    price_per_unit_h INTEGER NOT NULL CHECK (price_per_unit_h > 0),   -- per 15 min
    starts_at        TIME NOT NULL,
    ends_at          TIME NOT NULL,                                   -- smaller than starts_at = over midnight
    active           BOOLEAN NOT NULL DEFAULT true,
    CHECK (starts_at <> ends_at)
);

CREATE TABLE long_stay_steps (
    id          SERIAL PRIMARY KEY,
    from_minute INTEGER NOT NULL UNIQUE CHECK (from_minute >= 0),
    percent_off INTEGER NOT NULL CHECK (percent_off BETWEEN 0 AND 90)
);

CREATE TABLE settings (                                -- values the operator can change (FR-27)
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- -----------------------------------------------------------------------------
-- Discount codes (BR-09, BR-10)
-- -----------------------------------------------------------------------------
CREATE TABLE discounts (
    id                SERIAL PRIMARY KEY,
    code              TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),
    type              TEXT NOT NULL CHECK (type IN ('percent', 'fixed')),
    value             INTEGER NOT NULL CHECK (value > 0),             -- percent or haléře
    audience          TEXT NOT NULL DEFAULT 'public' CHECK (audience IN ('public', 'students', 'assigned')),
    once_per_nap_pass BOOLEAN NOT NULL DEFAULT false,
    active            BOOLEAN NOT NULL DEFAULT true,
    valid_until       DATE,
    CHECK (type <> 'percent' OR value <= 100)
);

CREATE TABLE discount_assignments (                    -- audience = 'assigned'
    discount_id INTEGER NOT NULL REFERENCES discounts(id) ON DELETE CASCADE,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (discount_id, user_id)
);

-- -----------------------------------------------------------------------------
-- Stays (sessions) and payments
-- -----------------------------------------------------------------------------
CREATE TABLE sessions (
    id              SERIAL PRIMARY KEY,
    nap_pass_id     INTEGER NOT NULL REFERENCES nap_passes(id),
    pod_id          INTEGER NOT NULL REFERENCES pods(id),
    started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at        TIMESTAMPTZ,                                      -- NULL = still inside
    -- price snapshot, saved when the user leaves (old stays keep their price)
    units           INTEGER,
    base_price_h    INTEGER,
    long_stay_off_h INTEGER,
    discount_id     INTEGER REFERENCES discounts(id) ON DELETE SET NULL,
    discount_code   TEXT,                                             -- copy of the code (the discount may be deleted later)
    discount_off_h  INTEGER NOT NULL DEFAULT 0,
    final_price_h   INTEGER,
    payment_status  TEXT NOT NULL DEFAULT 'open'
                    CHECK (payment_status IN ('open', 'unpaid', 'paid', 'free')),
    paid_at         TIMESTAMPTZ,
    CHECK (ended_at IS NULL OR ended_at >= started_at),
    CHECK ((payment_status = 'open') = (ended_at IS NULL)),           -- "open" exactly while someone is inside
    CHECK (payment_status NOT IN ('paid', 'free') OR paid_at IS NOT NULL)
);
-- BR-01: only ONE running stay per NapPass and per pod – the database refuses a second one
CREATE UNIQUE INDEX sessions_one_open_per_nap_pass ON sessions (nap_pass_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX sessions_one_open_per_pod      ON sessions (pod_id)      WHERE ended_at IS NULL;
CREATE INDEX sessions_unpaid_idx ON sessions (nap_pass_id) WHERE payment_status = 'unpaid';   -- BR-03 "blocked?"
CREATE INDEX sessions_started_idx ON sessions (started_at DESC);

CREATE TABLE payments (                                -- card payment stub (BR-13)
    id         SERIAL PRIMARY KEY,
    session_id INTEGER NOT NULL UNIQUE REFERENCES sessions(id),       -- one payment per stay
    amount_h   INTEGER NOT NULL CHECK (amount_h > 0),
    card_last4 TEXT NOT NULL CHECK (card_last4 ~ '^[0-9]{4}$'),        -- never the full card number
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Door log (FR-24)
-- -----------------------------------------------------------------------------
CREATE TABLE door_events (
    id          SERIAL PRIMARY KEY,
    pod_id      INTEGER NOT NULL REFERENCES pods(id),
    action      TEXT NOT NULL CHECK (action IN ('open', 'close')),
    reason      TEXT NOT NULL CHECK (reason IN ('entry', 'exit', 'manual')),
    operator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX door_events_pod_idx ON door_events (pod_id, created_at DESC);
