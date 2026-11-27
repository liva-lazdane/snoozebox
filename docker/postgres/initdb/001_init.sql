-- SnoozeBox database setup.
-- This file runs automatically ONLY the very first time the database starts
-- (when the volume "pgdata" is still empty).
-- Step 3: skeleton only. The real tables come in Step 5.

SET TIME ZONE 'UTC';

CREATE TABLE IF NOT EXISTS app_info (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT INTO app_info (key, value) VALUES ('schema_version', '0-skeleton');
