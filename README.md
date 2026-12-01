# SnoozeBox 😴

Self-service sleep pods at Prague Airport, Praha hlavní nádraží, Brno hlavní nádraží and a university campus.
Scan your NapPass QR code → pod door opens → sleep → leave → pay online by card.

Student project. Full documentation: [docs/](docs/README.md)

> **Status:** the frontend is built and runs on **fake data (mock mode)**.
> The real backend with the PostgreSQL database comes in Step 5 – see [docs/README.md](docs/README.md).

## Features

| Who | What they can do | Page |
|---|---|---|
| **Guest** | Get a NapPass (phone number + SMS code) and see it as a QR code | `home.html` |
| | See free pods per location (departure board) | `home.html` |
| | Price list + price calculator (day/night tariff, long-stay discount) | `prices.html` |
| | Look up a stay by NapPass code and pay by card, with a discount code | `pay.html` |
| | Sign up, sign in, forgot / reset password | `sign_up.html`, `sign_in.html`, … |
| **Napper** (account) | My NapPass, student status (ISIC), my discounts, history of stays | `account.html` |
| **Operator** | Live pod map with overstay alerts, mark clean / out of order, open/close door | `dashboard.html` |
| | All stays, tariffs, long-stay steps, max. stay, discount codes, students | `dashboard.html` |
| **Pod terminal** (simulated, operator only) | Scan NapPass with the camera → door opens; leave → price, pod goes to cleaning | `terminal.html` |

All pages are in **Czech and English** (switch CZ · EN in the header) and work on phones.

## Requirements
- Docker Desktop (running)
- Node.js LTS (only for running the tests)
- Git

## Start the app
1. Copy `docker/.env.example` to `docker/.env` and change the passwords
   (only needed the first time).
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
- SMS code (no real SMS is sent): `123456`
- Test card (no real payment): `4111 1111 1111 1111`, any future expiry (e.g. `12/30`), any 3-digit CVC
- Discount codes: `STUDENT20` (−20 %, students only), `FIRSTNAP` (−50 Kč, once per NapPass),
  `WELCOME10` (−10 %, only for Tereza), `LETO2025` (expired)
- Password reset: no real e-mail – the page shows the link instead

**Pod terminal:** sign in as the operator and open http://localhost:8080/terminal.html
(or click a pod on the dashboard → *"Otevřít terminál této kabiny"*). Choose a free pod, then hold a
NapPass QR code (e.g. on your phone) in front of the webcam – or type the code.
The camera works only on `localhost` or HTTPS (browser rule).

**Reset the demo:** all changes are saved in your browser. Click *"Obnovit ukázková data"*
on the pay page or on the dashboard to get the original demo data back.

## Mock mode (fake data)
The frontend gets all data through one file, [src/fe/js/api.js](src/fe/js/api.js).
The switch is in [src/fe/js/config.js](src/fe/js/config.js):

```js
export const USE_MOCK = true;   // true = fake data in the browser, false = real backend
```

In mock mode a yellow **"Ukázková data / Demo data"** label is shown in the bottom-left corner.

## Tests
Automatic tests for the price calculation (all examples from the requirements).
Run them from the **project folder** (not from `docker/`):
```powershell
node --test src/fe/js/
```
Expected result: `pass 7`, `fail 0`.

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
| `src/be/` | Backend (Node.js + Express) – only a health check so far |
| `docs/` | Requirements, architecture, data model, UI design, diagrams |

## Tech stack
Plain HTML / CSS / JavaScript (no framework, Web Components) · Node.js + Express ·
PostgreSQL · nginx · Docker Compose · fonts Fraunces + Figtree (OFL) · QR codes: qrcode-generator (MIT),
QR scanning: jsQR (Apache-2.0)
