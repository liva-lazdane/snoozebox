# SnoozeBox – Architecture

> Step 2 of the project. Status: **final** – describes the system as it was built.
> Based on: [01_requirements.md](01_requirements.md). Diagram: [deployment_diagram.puml](deployment_diagram.puml)

## 1. The big picture

SnoozeBox has **three parts**. Each part runs in its own Docker **container**
(a small, sealed box with everything that part needs). Docker Compose starts all three
with one command (NFR-02).

```
   Phone / PC browser            Pod terminal (tablet browser + camera)
          │                                 │
          └──────────── HTTP :8080 ─────────┘
                          │
              ┌───────────▼───────────┐
              │  web  (nginx)         │  gives the browser the pages (HTML/CSS/JS)
              │                       │  and forwards /api/... to the backend
              └───────────┬───────────┘
                          │ /api/...
              ┌───────────▼───────────┐
              │  api  (Node.js +      │  the "brain": rules, prices, login,
              │        Express)       │  door decisions
              └───────────┬───────────┘
                          │ SQL
              ┌───────────▼───────────┐
              │  db   (PostgreSQL)    │  stores everything: users, NapPasses,
              │                       │  pods, sessions, tariffs, discounts
              └───────────────────────┘
```

**Simple comparison – a restaurant:**
`web` is the waiter (brings things to the guest), `api` is the kitchen (does the real work,
follows the recipes = business rules), `db` is the storage room (keeps everything).

## 2. Architecture decisions (ADRs)

An ADR (Architecture Decision Record) says **what** we decided, **why**, and what the
**other options** were. Good for the presentation: it shows we thought about it.

### ADR-01 Three containers: web, api, db
- **Decision:** separate containers for nginx (web), Node.js (api) and PostgreSQL (db).
- **Why:** each part can be restarted, updated or replaced alone.
- **Alternatives:** one container for everything (simpler, but messy and not how real systems work).

### ADR-02 nginx serves the pages and forwards `/api` (same origin)
- **Decision:** the browser talks **only to nginx** on port 8080. nginx sends `/api/...` on to the backend.
- **Why:** browser and API have the **same address**, so login cookies just work and we
  need no CORS setup. The backend is not reachable from outside directly (safer).
- **Alternatives:** browser talks to the backend directly on its own port (needs CORS, cookie problems).

### ADR-03 Frontend: plain HTML/CSS/JS, one HTML file per page
- **Decision:** no framework (NFR-01). One `.html` file per screen, shared parts
  (header, language switch, footer) as **Web Components**, JavaScript as **ES modules**.
- **Pages:** `home`, `sign_up`, `sign_in`, `forgot_password`, `reset_password`, `account`,
  `pay`, `prices`, `dashboard` (operator), `terminal` (virtual pod terminal).
- **Why:** easy to understand, nothing to build/compile, no framework knowledge needed.

### ADR-04 One API client module with a mock mode
- **Decision:** all calls to the backend go through one file `api.js`. A switch `USE_MOCK`
  makes it return **fake data** instead of calling the server.
- **Why:** in Step 4 we can build and click through the whole frontend **before** the backend exists.
  Later we only flip the switch.

### ADR-05 Backend layers: routes → services → repositories
- **Decision:**
  - **routes**: read the request, check input, send the answer (HTTP only)
  - **services**: the business rules (BR-01 … BR-17)
  - **repositories**: the SQL queries to the database
  - **lib/pricing.js**: price calculation as a **pure function** (no database, no HTTP)
- **Why:** each part has one job. The price rules are the most important logic, and as a pure
  function they are easy to test (NFR-08).

### ADR-06 Database: PostgreSQL, money in haléře, time in UTC
- **Decision:** amounts are stored as **integers in haléře** (BR-11). Times are stored as
  `timestamptz` (UTC) and converted to **Europe/Prague** only for tariffs and display.
- **Why:** no rounding errors; summer/winter time changes are handled correctly.
- **Tables are created** by an SQL script when the database starts the first time; demo data
  (locations, pods, tariffs, demo users) is added automatically.

### ADR-07 Login: hashed passwords + token in an HttpOnly cookie
- **Decision:** passwords hashed with **scrypt** (built into Node.js). After login the server sets a
  signed token (**JWT**) in an **HttpOnly cookie** (JavaScript in the page cannot read it → safer).
  Roles: `napper`, `operator`. Login, sign-up and SMS endpoints are **rate limited** (NFR-05).
- **Why:** a common, proven approach.

### ADR-08 Pod terminal = a web page
- **Decision:** `terminal.html` simulates the pod hardware. It uses the **camera in the browser**
  to read the QR code (with a small QR library), or the code can be typed.
  Backend accepts terminal calls with either an **operator login** (for the simulator) or a
  **terminal API key** in a header (for real hardware later) (FR-34).
- **Why:** no real hardware needed (out of scope); works on any laptop with a webcam.
- **Alternatives:** reading printed text with OCR (text recognition) – a QR code is much simpler and more reliable.

### ADR-09 Live pod map: the page asks every 5 seconds (polling)
- **Decision:** the dashboard asks `GET /api/pods` every 5 seconds.
- **Why:** simplest solution, enough for a few dozen pods.
- **Alternatives:** WebSockets / Server-Sent Events push changes instantly – faster, but more complex.
  Can be added later.

### ADR-10 Overstay is calculated, not scheduled
- **Decision:** a session is an overstay if `now − start > 12 h`. The server calculates this
  every time it sends the pod list.
- **Why:** no background job / timer process needed.

### ADR-11 SMS, e-mail and ISIC are stubs
- **Decision:** one `notifier` module "sends" SMS codes and password reset links by writing them
  to the **server log**. ISIC numbers are only checked for the correct format.
- **Why:** out of scope (§7 of the requirements), but built so a real SMS/e-mail service could be plugged in later.

### ADR-12 Translations in JSON files
- **Decision:** `i18n/cs.json` and `i18n/en.json` contain all texts; every element in the HTML gets a
  key (e.g. `data-i18n="home.title"`). Czech is the default; the choice is remembered in the browser.
- **Why:** adding a language later = adding one file.

### ADR-13 Libraries are stored in the project (no CDN)
- **Decision:** the small browser libraries (QR code generator, QR scanner) are copied into the
  project folder `vendor/`.
- **Why:** the app also works without internet, and no outside server is needed to run it.

### ADR-14 API contract first (OpenAPI)
- **Decision:** before the backend is written, all endpoints are described in `docs/openapi.yaml`.
  The mock API and the real backend both follow it.
- **Why:** frontend and backend agree on the same "contract"; it is also good documentation (NFR-08).

### ADR-15 Tests with the built-in Node test runner
- **Decision:** `node --test` (built into Node.js). API tests start the backend on a random port and call it
  with the built-in `fetch` – against a separate test database `snoozebox_test` that is rebuilt from the
  same SQL files before every test file.
- **Why:** nothing extra to install; tests use a real PostgreSQL, so database rules are tested too.
- **Changed during the build:** the plan said `supertest` – not needed, `fetch` does the same.

## 3. Technology overview

| Part | Technology | Runs in |
|---|---|---|
| Frontend | HTML, CSS, JavaScript (ES modules, Web Components) | browser, files served by nginx |
| Web server | nginx 1.29 (alpine image) | container `web`, port **8080** on your PC |
| Backend | Node.js 26 + Express 5 | container `api`, port 3000 (only inside Docker) |
| Database | PostgreSQL 18 | container `db`, port 5432 (only reachable from your own PC) |
| Tests | `node --test` + built-in `fetch` (no extra test library, see ADR-15) | on your PC, against a separate test database |
| API docs | OpenAPI 3 (`docs/openapi.yaml`) | – |
| Diagrams | PlantUML | – |

## 4. Folder structure

```
(project folder)/
├── docker/
│   ├── compose.yaml          ← starts web + api + db
│   ├── .env.example          ← example settings (the real .env is NOT in git)
│   ├── nginx/default.conf    ← nginx: serve pages, forward /api
│   └── postgres/initdb/      ← 001 tables, 002 demo data, 003 reservations, 004 limited db user
├── src/
│   ├── fe/                   ← frontend (what the browser gets)
│   │   ├── *.html            ← one file per page
│   │   ├── css/
│   │   ├── js/               ← api.js, pricing.js, components, pages/, mock/
│   │   ├── i18n/             ← cs.json, en.json
│   │   └── vendor/           ← QR libraries + fonts
│   └── be/                   ← backend
│       ├── src/
│       │   ├── routes/
│       │   ├── services/
│       │   ├── repositories/
│       │   ├── middleware/   ← login check, rate limit, terminal key, errors
│       │   └── lib/          ← pricing.js (copy of the frontend file), password, token, card …
│       └── test/             ← unit/ + api/ tests (npm test)
└── docs/                     ← all documentation (this folder), diagrams/, screenshots/
```

## 5. Example: what happens when someone enters a pod

```
Terminal page          nginx          api (Express)                     db
     │  POST /api/terminal/enter     │                                  │
     │  { podId, napPassCode }       │                                  │
     ├──────────────►├──────────────►│ check terminal key / operator    │
     │               │               │ load NapPass, pod, open sessions ├─► SELECT …
     │               │               │ BR-01: pod free? not blocked?    │
     │               │               │        no active session?        │
     │               │               │ OK → create session,             ├─► INSERT / UPDATE
     │               │               │      pod = occupied              │
     │◄──────────────┤◄──────────────┤ { door: "open" }                 │
     │  shows "Door open – sleep well!"                                 │
```

## 6. Security summary

| Risk | Protection |
|---|---|
| Stolen passwords from the database | scrypt hash, never stored in plain text |
| Someone reads the login token with JavaScript | HttpOnly cookie |
| Someone tries thousands of passwords / SMS codes | rate limit |
| Someone fakes a pod terminal | terminal API key or operator login |
| Someone guesses NapPass codes on the pay page (NP-AAAAAA, NP-AAAAAB …) | rate limit: 60 look-ups per 15 min per IP (`LOOKUP_RATE_LIMIT_MAX`), wrong guesses count too |
| Someone guesses stay ids (1, 2, 3 …) to learn NapPass codes | price preview and payment need the stay id **and** its NapPass code; otherwise always `404 session_not_found` |
| A napper opens operator functions | role check on every operator endpoint |
| Secrets in git | `.env` file is ignored by git; only `.env.example` is committed |
| Database open to the internet | db port bound to `127.0.0.1` (only your own PC) |
| A hole in the backend gives an attacker full database power | the backend connects as the **limited user** `snoozebox_app` (only SELECT / INSERT / UPDATE / DELETE on rows + sequences); it cannot create, alter, drop or truncate tables. The admin user only creates the database ([004_app_user.sh](../docker/postgres/initdb/004_app_user.sh)) |
