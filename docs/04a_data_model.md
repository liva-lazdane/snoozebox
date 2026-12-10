# SnoozeBox – Data Model

> Step 4a. Status: **final** (as built – see §4b and §4c for changes during the build). Diagram: [erd_diagram.puml](erd_diagram.puml)
> Based on the business rules (BR-xx) in [01_requirements.md](01_requirements.md).

## 1. What is a data model?

It is the plan for **what the app remembers** and **how the pieces belong together**.
In the database every "thing" is a **table** (like an Excel sheet): each row is one item,
each column is one property.

- **PK (primary key)** = the unique number of a row (`id`).
- **FK (foreign key)** = a column that points to a row in another table
  (e.g. a pod has `location_id` → it belongs to that location).
- **unique** = no two rows can have the same value (e.g. two accounts with the same e-mail).

## 2. Overview

```
 users ──(0..1)── nap_passes ──(many)── sessions ──(many)── pods ──(many)── locations
   │                                       │                 │
   │                                       ├── payments      └── door_events
   │                                       └── discounts ──── discount_assignments ── users
   ├── password_resets
 phone_verifications      tariffs      long_stay_steps      settings
```

## 3. Tables

Money columns end with `_h` = **haléře** (integer, 100 h = 1 CZK) (BR-11).
All times are `timestamptz` (stored in UTC, shown in Europe/Prague) (ADR-06).

### users – registered accounts
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| name | text | |
| email | text, unique | stored in lower case |
| password_hash | text | scrypt (never the plain password) |
| role | `napper` / `operator` | |
| isic_number | text, unique, nullable | BR-17 – one ISIC per account |
| student_verified_at | timestamptz, nullable | set when ISIC is added; null = not a student |
| created_at | timestamptz | |

### nap_passes – the QR code that opens pods
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| code | text, unique | e.g. `NP-7K3QX9` (random, no 0/O/1/I to avoid confusion) |
| phone | text, **unique** | E.164 format, e.g. `+420777123456` – **one NapPass per phone** (BR-16) |
| user_id | FK → users, **unique**, nullable | null = guest NapPass; **one NapPass per account** (BR-16) |
| created_at | timestamptz | |

### phone_verifications – SMS codes (stub)
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| phone | text | |
| code_hash | text | the 6-digit code, hashed |
| attempts | int | max. 5 wrong tries |
| expires_at | timestamptz | 10 minutes |
| used_at | timestamptz, nullable | |

### password_resets – "forgot password" links
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| user_id | FK → users | |
| token_hash | text | the link token, hashed |
| expires_at | timestamptz | 1 hour |
| used_at | timestamptz, nullable | |

### locations
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| name | text | e.g. `Praha hlavní nádraží` |
| city | text | |

### pods
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| location_id | FK → locations | |
| label | text | e.g. `P1`; unique per location |
| state | `free` / `occupied` / `cleaning` / `out_of_order` | BR-04, BR-05 |
| door | `open` / `closed` | simulated door |
| state_changed_at | timestamptz | |

### sessions – one stay in a pod
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| nap_pass_id | FK → nap_passes | |
| pod_id | FK → pods | |
| started_at | timestamptz | |
| ended_at | timestamptz, nullable | null = still inside |
| units | int, nullable | number of started 15 min (BR-06) |
| base_price_h | int, nullable | price from day/night tariffs (BR-07) |
| long_stay_off_h | int, nullable | long-stay discount amount (BR-08) |
| discount_id | FK → discounts, nullable | code used at payment (BR-09) |
| discount_off_h | int, default 0 | |
| final_price_h | int, nullable | rounded to whole CZK (BR-11) |
| payment_status | `open` / `unpaid` / `paid` / `free` | `open` while inside, `free` = 0 CZK (BR-12) |
| paid_at | timestamptz, nullable | |

**Rules enforced by the database:**
- only **one active session per NapPass** (`ended_at IS NULL`) → BR-01
- only **one active session per pod** → BR-01

> **Why store the price in the session?** If the operator changes the tariff next month,
> old sessions must keep the price that was valid back then. So the calculated price is
> saved when the user leaves (a "snapshot").

### payments – card payment (stub)
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| session_id | FK → sessions, unique | one payment per session |
| amount_h | int | |
| card_last4 | text | only the last 4 digits – **never** the full card number |
| created_at | timestamptz | |

### tariffs – day / night prices (BR-07)
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| name | text | `Day` / `Night` |
| price_per_unit_h | int | per 15 min, e.g. 5000 = 50 CZK |
| starts_at | time | e.g. `06:00` |
| ends_at | time | e.g. `22:00` (if smaller than starts_at → goes over midnight) |
| active | boolean | |

### long_stay_steps – cheaper the longer you stay (BR-08)
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| from_minute | int, unique | 0, 120, 360 |
| percent_off | int | 0, 30, 50 |

### discounts – discount codes (BR-09, BR-10)
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| code | text, unique | e.g. `STUDENT20` |
| type | `percent` / `fixed` | |
| value | int | percent (20) or haléře (5000) |
| audience | `public` / `assigned` / `students` | who can use it |
| once_per_nap_pass | boolean | e.g. `FIRSTNAP` |
| active | boolean | |
| valid_until | date, nullable | |

### discount_assignments – discounts given to certain accounts
| Column | Type | Notes |
|---|---|---|
| discount_id | FK → discounts | PK together |
| user_id | FK → users | PK together |

### door_events – log of every door action (FR-24)
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| pod_id | FK → pods | |
| action | `open` / `close` | |
| reason | `entry` / `exit` / `manual` | |
| operator_id | FK → users, nullable | who did it, for manual actions |
| created_at | timestamptz | |

### settings – values the operator can change (FR-27)
| key | example value |
|---|---|
| `max_stay_minutes` | `720` (12 h, BR-14) |
| `stay_reminder_minutes` | `30` |
| `unit_minutes` | `15` (BR-06) |

## 4. Things that are calculated, not stored

| Value | How it is calculated | Why not stored |
|---|---|---|
| **NapPass is blocked** (BR-03) | it has a session with `payment_status = 'unpaid'` | can never be out of date |
| **Overstay** (BR-14) | `ended_at IS NULL` and `now − started_at > max_stay_minutes` | no timer needed (ADR-10) |
| **Is a student** (BR-17) | `student_verified_at IS NOT NULL` | – |
| **Running price** while inside | price calculation with `now` as end time | changes every minute |

## 4b. Changes made when building the real database (Step 5b)

The SQL is in [../docker/postgres/initdb/001_init.sql](../docker/postgres/initdb/001_init.sql)
(tables) and [002_demo_data.sql](../docker/postgres/initdb/002_demo_data.sql) (demo data).
Small changes compared to the plan above:

| Change | Why |
|---|---|
| `sessions.discount_code` (copy of the code) | the discount can be deleted later – old stays still show which code was used |
| no table for "FIRSTNAP already used" | calculated: a paid stay of this NapPass with that discount exists |
| `pods.id` is a fixed number (e.g. `302` = location 3, pod 2) | easy to read in the terminal URL `terminal.html?pod=302` |
| `settings` also has `reminder_minutes` (30) | FR-33 reminder before the maximum stay |
| `locations.sort_order` | fixed order on the departure board |
| `app_info` table | schema version for `/api/health` |

**Rules the database itself enforces** (even if the backend had a bug):

| Rule | How |
|---|---|
| One NapPass per phone and per account (BR-16) | `UNIQUE` on `nap_passes.phone` and `nap_passes.user_id` |
| One running stay per NapPass and per pod (BR-01) | partial unique indexes `WHERE ended_at IS NULL` |
| One ISIC per account (BR-17) | `UNIQUE` + format check |
| Only the last 4 card digits (BR-13) | `CHECK (card_last4 ~ '^[0-9]{4}$')` |
| Valid states, percent ≤ 100, prices > 0, e-mail in lower case | `CHECK` constraints |
| "open" exactly while someone is inside | `CHECK ((payment_status = 'open') = (ended_at IS NULL))` |

## 4c. Reservations (bonus, D-08) – [003_reservations.sql](../docker/postgres/initdb/003_reservations.sql)

### reservations
| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| nap_pass_id | FK → nap_passes | **only one `active` per NapPass** (partial unique index, BR-18) |
| location_id | FK → locations | a location, not a pod: any free pod there may be used (FR-42) |
| starts_at | timestamptz | held from 10 min before to 15 min after (BR-20) |
| deposit_h | int | 10000 = 100 Kč (BR-19) |
| card_last4 | text | last 4 digits only |
| status | `active` / `used` / `cancelled` / `no_show` / `failed` | `no_show` is set when needed – no timer (BR-24) |
| refunded | boolean | deposit returned (BR-23, BR-25) |
| session_id | FK → sessions, unique | the stay that used it |

`sessions` gets two new columns: `reservation_id` and `deposit_h` (deducted from the price after discounts).
`settings` gets `reservation_deposit_h`.

## 5. Demo data (added automatically on first start)

| What | Values |
|---|---|
| Locations + pods | Letiště V. Havla T1 (6), T2 (4), Praha hl. n. (6), Brno hl. n. (4), University campus Pardubice (4) |
| Tariffs | Day 06:00–22:00 = 50 CZK, Night 22:00–06:00 = 30 CZK |
| Long-stay steps | 0 min: 0 %, 120 min: 30 %, 360 min: 50 % |
| Discounts | `STUDENT20` (−20 %, students), `FIRSTNAP` (−50 CZK, public, once per NapPass) |
| Users (password `123456`) | `operator@snoozebox.local` (operator), `napper@snoozebox.local` (napper, student with ISIC) |
| Some sessions | a few finished, paid and unpaid ones so history and the live map are not empty |
