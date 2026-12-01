-- =============================================================================
-- SnoozeBox – demo data (Step 5b). Same data as the frontend mock (src/fe/js/mock/).
-- Times are relative to "now", so the demo always looks fresh after a reset.
-- Demo password for both accounts: 123456 (stored as scrypt hash).
-- =============================================================================

SET TIME ZONE 'UTC';

-- Helper: "today ± n days at hh:mm in Prague" → timestamptz
CREATE FUNCTION pg_temp.prague_at(day_offset INTEGER, hhmm TEXT) RETURNS TIMESTAMPTZ
LANGUAGE sql AS $$
    SELECT ((now() AT TIME ZONE 'Europe/Prague')::date + day_offset + hhmm::time) AT TIME ZONE 'Europe/Prague'
$$;

-- ---------------------------------------------------------------- Prices
INSERT INTO tariffs (name, price_per_unit_h, starts_at, ends_at) VALUES
    ('day',   5000, '06:00', '22:00'),     -- 50 Kč / 15 min
    ('night', 3000, '22:00', '06:00');     -- 30 Kč / 15 min

INSERT INTO long_stay_steps (from_minute, percent_off) VALUES
    (0, 0), (120, 30), (360, 50);

INSERT INTO settings (key, value) VALUES
    ('unit_minutes', '15'),
    ('max_stay_minutes', '720'),           -- 12 h (BR-14)
    ('reminder_minutes', '30');            -- FR-33

-- ---------------------------------------------------------------- Accounts
INSERT INTO users (id, name, email, password_hash, role, isic_number, student_verified_at) VALUES
    (1, 'Tereza Nováková', 'napper@snoozebox.local',
     'scrypt$16384$8$1$/PSO8eoUomwi3IKuuEns/A==$nqF2Jp3VF7aukkHiWGOrf98RoGURp5QnO3z+mx8CGZdD1c0w4lVs9eN4KyDDjNUubC0XkWCpXi9/C2AqEcW9/A==',
     'napper', 'S420123456789A', now()),
    (2, 'Martina Dvořáková', 'operator@snoozebox.local',
     'scrypt$16384$8$1$5dN5Wjf1pRZc+jz07Sc1IQ==$VDO2rArXvUN6qzLQol1Y/wDVwX65x8JQwmNSz/8BqFT5kcvso+z69VSi9nzCl7/ShbV9NzTb9tXIMdl2M0076A==',
     'operator', NULL, NULL);
SELECT setval('users_id_seq', 100);

-- ---------------------------------------------------------------- Discounts
INSERT INTO discounts (code, type, value, audience, once_per_nap_pass, valid_until) VALUES
    ('STUDENT20', 'percent', 20,   'students', false, NULL),
    ('FIRSTNAP',  'fixed',   5000, 'public',   true,  NULL),
    ('WELCOME10', 'percent', 10,   'assigned', false, NULL),
    ('LETO2025',  'percent', 10,   'public',   false, '2025-08-31');   -- expired
INSERT INTO discount_assignments (discount_id, user_id)
    SELECT id, 1 FROM discounts WHERE code = 'WELCOME10';

-- ---------------------------------------------------------------- Locations + pods
INSERT INTO locations (id, name, city, sort_order) VALUES
    (1, 'Letiště Václava Havla – Terminál 1', 'Praha', 1),
    (2, 'Letiště Václava Havla – Terminál 2', 'Praha', 2),
    (3, 'Praha hlavní nádraží', 'Praha', 3),
    (4, 'Brno hlavní nádraží', 'Brno', 4),
    (5, 'Univerzitní kampus', 'Pardubice', 5);

INSERT INTO pods (id, location_id, label, state, state_changed_at) VALUES
    (101, 1, 'P1', 'free',         now() - interval '12 minutes'),
    (102, 1, 'P2', 'occupied',     now() - interval '35 minutes'),
    (103, 1, 'P3', 'cleaning',     now() - interval '30 minutes'),
    (104, 1, 'P4', 'free',         now() - interval '39 minutes'),
    (105, 1, 'P5', 'out_of_order', now() - interval '48 minutes'),
    (106, 1, 'P6', 'free',         now() - interval '57 minutes'),
    (201, 2, 'P1', 'occupied',     now() - interval '95 minutes'),
    (202, 2, 'P2', 'occupied',     now() - interval '210 minutes'),
    (203, 2, 'P3', 'free',         now() - interval '30 minutes'),
    (204, 2, 'P4', 'cleaning',     now() - interval '39 minutes'),
    (301, 3, 'P1', 'occupied',     now() - interval '15 minutes'),
    (302, 3, 'P2', 'occupied',     now() - interval '740 minutes'),   -- overstay (> 12 h)
    (303, 3, 'P3', 'occupied',     now() - interval '480 minutes'),
    (304, 3, 'P4', 'cleaning',     now() - interval '39 minutes'),
    (305, 3, 'P5', 'occupied',     now() - interval '140 minutes'),
    (306, 3, 'P6', 'out_of_order', now() - interval '57 minutes'),
    (401, 4, 'P1', 'free',         now() - interval '12 minutes'),
    (402, 4, 'P2', 'free',         now() - interval '21 minutes'),
    (403, 4, 'P3', 'occupied',     now() - interval '65 minutes'),
    (404, 4, 'P4', 'free',         now() - interval '39 minutes'),
    (501, 5, 'P1', 'free',         now() - interval '12 minutes'),
    (502, 5, 'P2', 'occupied',     now() - interval '55 minutes'),
    (503, 5, 'P3', 'free',         now() - interval '30 minutes'),
    (504, 5, 'P4', 'cleaning',     now() - interval '39 minutes');

-- ---------------------------------------------------------------- NapPasses
INSERT INTO nap_passes (code, phone, user_id) VALUES
    ('NP-DEMO01', '+420777111222', 1),       -- Tereza (student)
    ('NP-GUEST2', '+420603555444', NULL),    -- guest, inside Brno P3
    ('NP-PAID03', '+421905333222', NULL),    -- guest, everything paid
    ('NP-OPER04', '+420777999000', 2),       -- Martina (operator)
    -- guests sleeping in the other occupied pods
    ('NP-G00201', '+420600000201', NULL),
    ('NP-G00202', '+420600000202', NULL),
    ('NP-G00203', '+420600000203', NULL),
    ('NP-G00204', '+420600000204', NULL),
    ('NP-G00205', '+420600000205', NULL),
    ('NP-G00206', '+420600000206', NULL),
    ('NP-G00207', '+420600000207', NULL),
    ('NP-G00208', '+420600000208', NULL);

-- ---------------------------------------------------------------- Stays
-- Running stays (someone is inside): payment_status = 'open', ended_at = NULL
INSERT INTO sessions (nap_pass_id, pod_id, started_at)
SELECT np.id, v.pod_id, now() - make_interval(mins => v.minutes)
FROM (VALUES
    ('NP-GUEST2', 403, 65),
    ('NP-G00201', 102, 35),
    ('NP-G00202', 201, 95),
    ('NP-G00203', 202, 210),
    ('NP-G00204', 301, 15),
    ('NP-G00205', 302, 740),
    ('NP-G00206', 303, 480),
    ('NP-G00207', 305, 140),
    ('NP-G00208', 502, 55)
) AS v(code, pod_id, minutes)
JOIN nap_passes np ON np.code = v.code;

-- Finished stays with their price snapshot (prices match docs/01_requirements.md §8)
INSERT INTO sessions (nap_pass_id, pod_id, started_at, ended_at, units, base_price_h, long_stay_off_h,
                      discount_id, discount_code, discount_off_h, final_price_h, payment_status, paid_at)
SELECT np.id, v.pod_id, pg_temp.prague_at(v.day, v.from_t), pg_temp.prague_at(v.end_day, v.to_t),
       v.units, v.base, v.long_off, d.id, v.code_used, v.disc_off, v.final, v.status,
       CASE WHEN v.status = 'paid' THEN pg_temp.prague_at(v.end_day, v.to_t) + interval '5 minutes' END
FROM (VALUES
    -- Tereza: delayed night 22:00 → 08:00, NOT paid → her NapPass is blocked (BR-03)
    ('NP-DEMO01', 303, -1, '22:00',  0, '08:00', 40, 136000, 46400, NULL,        0,     89600, 'unpaid'),
    -- Tereza: 35 min on campus with STUDENT20
    ('NP-DEMO01', 502, -4, '12:10', -4, '12:45',  3,  15000,     0, 'STUDENT20', 3000,  12000, 'paid'),
    -- Tereza: early morning in Brno
    ('NP-DEMO01', 401, -9, '06:30', -9, '07:50',  6,  30000,     0, NULL,        0,     30000, 'paid'),
    -- Guest: 40 min at the airport
    ('NP-PAID03', 102, -2, '14:00', -2, '14:40',  3,  15000,     0, NULL,        0,     15000, 'paid')
) AS v(code, pod_id, day, from_t, end_day, to_t, units, base, long_off, code_used, disc_off, final, status)
JOIN nap_passes np ON np.code = v.code
LEFT JOIN discounts d ON d.code = v.code_used;

INSERT INTO payments (session_id, amount_h, card_last4, created_at)
SELECT id, final_price_h, '1111', paid_at FROM sessions WHERE payment_status = 'paid';
