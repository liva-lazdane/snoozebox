# SnoozeBox 😴

Self-service sleep pods at Prague Airport, Praha hlavní nádraží, Brno hlavní nádraží and a university campus.
Scan your NapPass QR code → pod door opens → sleep → leave → pay online by card.

Student project. Full documentation: [docs/](docs/README.md)

> **Status:** complete – frontend, backend (Node.js + Express) and PostgreSQL database work together.
> 54 backend tests + 8 frontend tests pass. Progress: [docs/README.md](docs/README.md).

## Features

| Who | What they can do | Page |
|---|---|---|
| **Guest** | Get a NapPass (phone number + SMS code) and see it as a QR code | `home.html` |
| | See free pods per location (departure board) | `home.html` |
| | Price list + price calculator (day/night tariff, long-stay discount) | `prices.html` |
| | Look up a stay by NapPass code and pay by card, with a discount code | `pay.html` |
| | Sign up, sign in, forgot / reset password | `sign_up.html`, `sign_in.html`, … |
| **Napper** (account) | My NapPass, student status (ISIC), my discounts, history of stays | `account.html` |
| | ⭐ **Reserve a pod** with a 100 Kč deposit (deducted from the stay), cancel free until 1 h before | menu *Rezervace* → `account.html` |
| **Operator** | Live pod map with overstay alerts, mark clean / out of order, open/close door | `dashboard.html` |
| | All stays, tariffs, long-stay steps, max. stay, discount codes, reservations, students | `dashboard.html` |
| **Pod terminal** (simulated, operator only) | Scan NapPass with the camera → door opens; leave → price, pod goes to cleaning | `terminal.html` |

All pages are in **Czech and English** (switch CZ · EN in the header) and work on phones.

## Requirements
- Docker Desktop (running)
- Node.js LTS (only for running the tests)
- Git

## One-click start (Windows)

In the project folder there are three files you can **double-click** (Docker Desktop must be installed):

| File | What it does |
|---|---|
| `start-snoozebox.cmd` | starts Docker Desktop (if needed) + SnoozeBox (`docker compose up --build -d`, so a fresh download builds the backend image), waits, opens http://localhost:8080. If `docker/.env` is missing it is created from `docker/.env.example` – that uses the **demo passwords**, so change them before real use |
| `stop-snoozebox.cmd` | stops SnoozeBox – your data stays saved |
| `reset-demo-data.cmd` | **deletes** all data and starts again with fresh demo data (asks first) – e.g. before a presentation |

Tip: right-click `start-snoozebox.cmd` → *Send to* → *Desktop (create shortcut)*.
The SnoozeBox icon for the shortcut is `assets/snoozebox.ico` (shortcut → *Properties* → *Change Icon*).

## Start the app (step by step)
1. Copy `docker/.env.example` to `docker/.env` and change the passwords
   (only needed the first time). There are two database users: the **admin** (`POSTGRES_USER`, only
   creates the database) and the **limited user** `APP_DB_USER` that the backend uses (rows only –
   it cannot create or drop tables).
2. Start everything:
   ```powershell
   cd docker
   docker compose up --build
   ```
   It is ready when you see `api-1  | SnoozeBox API is running on port 3000`.
3. Open **http://localhost:8080**.

Stop with **Ctrl + C**. Remove the containers with `docker compose down`
(add `-v` to also delete the database data).

**After changing backend code** (`src/be/src/`): restart the backend, in the `docker` folder:
```powershell
docker compose restart api
```
(On Windows Docker does not notice file changes by itself. Frontend files need only **F5** in the browser.)

**Reset the database to the demo data** (deletes everything else!), in the `docker` folder:
```powershell
docker compose down -v
docker compose up
```

Useful addresses:
- http://localhost:8080 – the app (home page)
- http://localhost:8080/status.html – technical check: web ✅ · API ✅ · database ✅

## Try it (demo data)

**Demo accounts** (password `123456` for both):

> Why is `123456` allowed, when sign-up requires at least 8 characters? The demo accounts are not
> created through the website – they are inserted directly by SQL
> ([002_demo_data.sql](docker/postgres/initdb/002_demo_data.sql), stored as scrypt hashes), so the
> 8-character check of the sign-up form does not apply to them. Never use such passwords for real accounts.

| E-mail | Role |
|---|---|
| `napper@snoozebox.local` | Napper – Tereza, student with ISIC, has one unpaid stay |
| `operator@snoozebox.local` | Operator – Martina, sees the dashboard |

**Demo NapPass codes** for the pay page:

| Code | Situation |
|---|---|
| `NP-DEMO01` | Unpaid night 22:00 → 08:00 = 896 Kč (717 Kč with `STUDENT20`) – NapPass is blocked |
| `NP-GUEST2` | Inside a pod right now (running price) |
| `NP-PAID03` | Everything paid |

**Other demo values**
- SMS code (no real SMS is sent): shown on the screen ("Demo režim: váš kód je …")
- Test card (no real payment): `4111 1111 1111 1111`, any future expiry (e.g. `12/30`), any 3-digit CVC
- Discount codes: `STUDENT20` (−20 %, students only), `FIRSTNAP` (−50 Kč, once per NapPass),
  `WELCOME10` (−10 %, only for Tereza), `LETO2025` (expired)
- Password reset: no real e-mail – the page shows the link instead

**Pod terminal:** sign in as the operator and open http://localhost:8080/terminal.html
(or click a pod on the dashboard → *"Otevřít terminál této kabiny"*). Choose a free pod, then hold a
NapPass QR code (e.g. on your phone) in front of the webcam – or type the code.
The camera works only on `localhost` or HTTPS (browser rule).

**Reset the demo:** everything is saved in the PostgreSQL database. To get the original demo data
back, run `docker compose down -v` and `docker compose up` in the `docker` folder.

## Settings in the frontend
All data goes through one file, [src/fe/js/api.js](src/fe/js/api.js).
The switches are in [src/fe/js/config.js](src/fe/js/config.js):

```js
export const USE_MOCK = false;        // true = fake data in the browser (no backend needed)
export const SHOW_DEMO_HINTS = true;  // yellow boxes with demo accounts / demo NapPass codes
```

With `USE_MOCK = true` a yellow **"Ukázková data / Demo data"** label is shown in the bottom-left corner,
and *"Obnovit ukázková data"* resets the fake data.

SMS codes and password reset links are shown in the browser because `docker/.env` contains
`DEV_SHOW_CODES=true` (default if missing) – there is no real SMS / e-mail service.
They are also written to the backend log: `docker compose logs api`.

> ⚠️ **Production:** set `DEV_SHOW_CODES=false` in `docker/.env` and restart (`docker compose up -d`).
> Otherwise anyone could see other people's SMS codes and reset links.

## Tests

**Backend** – 54 automatic tests: unit tests (prices, passwords, login token, rate limit) and
API tests against a real PostgreSQL database – including reservations and security tests
(NapPass code required for payment, look-up rate limit, limited database user).
Docker must be running. In the folder `src/be`:
```powershell
cd src/be
npm test
```
Expected result: `pass 54`, `fail 0`. The tests create their own database `snoozebox_test`
every time – the demo database `snoozebox` is never changed.

**Frontend** – price calculation (all examples from the requirements) + a check that the two copies
of `pricing.js` are identical. From the **project folder** (the quotes are needed):
```powershell
node --test "src/fe/js/**/*.test.js"
```
Expected result: `pass 8`, `fail 0`.

## Project structure
| Folder | Content |
|---|---|
| `docker/` | Docker Compose, nginx config, database setup SQL, `.env` (secrets, not in git) |
| `src/fe/` | Frontend – one HTML file per page |
| `src/fe/css/` | Styles (`style.css` shared, plus one file per page group) |
| `src/fe/js/` | `api.js`, `pricing.js` (price rules), `components.js` (header, footer, QR), `i18n.js` |
| `src/fe/js/pages/` | One script per page |
| `src/fe/js/mock/` | Fake API + demo data (browser "database") |
| `src/fe/i18n/` | Texts in Czech (`cs.json`) and English (`en.json`) |
| `src/fe/vendor/` | QR code library and fonts, stored in the project (works offline) |
| `src/be/src/` | Backend: `routes/` (URLs) → `services/` (rules) → `repositories/` (SQL), plus `lib/` and `middleware/` |
| `src/be/test/` | Backend tests (unit + API) |
| `docs/` | Requirements, architecture, data model, UI design, diagrams |

## Tech stack
Plain HTML / CSS / JavaScript (no framework, Web Components) · Node.js + Express ·
PostgreSQL · nginx · Docker Compose · fonts Fraunces + Figtree (OFL) · QR codes: qrcode-generator (MIT),
QR scanning: jsQR (Apache-2.0)
