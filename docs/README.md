# SnoozeBox – Documentation

Self-service nap pods in the Czech Republic: Prague Airport, Praha hlavní nádraží,
Brno hlavní nádraží and a university campus.

## Process & status

| Step | Topic | Files | Status |
|---|---|---|---|
| 0 | Setup (Git, Docker, Node.js) | – | ✅ done |
| 1 | Requirements & use cases | [01_requirements.md](01_requirements.md), [use_case_diagram.puml](use_case_diagram.puml) | ✅ done |
| 2 | Architecture (decisions + deployment diagram) | [02_architecture.md](02_architecture.md), [deployment_diagram.puml](deployment_diagram.puml) | ✅ done |
| 3 | Docker skeleton that starts | [../docker/](../docker/compose.yaml), [../src/](../src/), [../README.md](../README.md) | ✅ done |
| 4a | Data model | [04a_data_model.md](04a_data_model.md), [erd_diagram.puml](erd_diagram.puml) | ✅ done |
| 4b | UI design | [04b_ui_design.md](04b_ui_design.md) | ✅ done |
| 4c | Frontend with mock API | [../src/fe/](../src/fe/) – see the table below | ✅ done |
| 5a | API contract (OpenAPI 3.1) | [openapi.yaml](openapi.yaml) – 30 paths, 35 operations | ✅ done |
| 5b | Database tables + demo data | [../docker/postgres/initdb/](../docker/postgres/initdb/001_init.sql), [04a_data_model.md](04a_data_model.md) §4b | 🟡 review |
| 5c-1 | Backend foundation + accounts (auth, SMS code, NapPass) | [../src/be/src/](../src/be/src/app.js) | ✅ done |
| 5c-2 | Backend: locations, prices, stays, discount codes, payment, account, ISIC | [../src/be/src/services/](../src/be/src/services/sessions.js) | ✅ done |
| 5c-3 | Backend: operator dashboard, terminal | [../src/be/src/services/pods.js](../src/be/src/services/pods.js), [admin.js](../src/be/src/services/admin.js) | ✅ done – all 35 operations of [openapi.yaml](openapi.yaml) implemented |
| 5d | Automatic backend tests (42: unit + API with a test database) | [../src/be/test/](../src/be/test/helpers.js) | ✅ done |
| 5e | Switch the frontend to the real API (`USE_MOCK = false`) | [../src/fe/js/config.js](../src/fe/js/config.js) | ✅ done – all pages checked end-to-end in Chrome (48 checks) |
| ⭐ R1 | Bonus: reservations – rules, database, backend, tests | [01_requirements.md](01_requirements.md) BR-18 to BR-25, [003_reservations.sql](../docker/postgres/initdb/003_reservations.sql), [reservations.test.js](../src/be/test/api/reservations.test.js) | ✅ done |
| ⭐ R2 | Bonus: reservations – screens (account, pay, dashboard, terminal) | – | ⏳ |
| 6 | Presentation material | – | ⏳ |

### Step 4c – pages

| Page | Requirements | Status |
|---|---|---|
| Shared basics: design, header/footer, CZ/EN, mock API | NFR-03, NFR-04, ADR-04 | ✅ |
| `home.html` – NapPass, free pods board | FR-01, FR-04 | ✅ |
| `prices.html` – price list + calculator | FR-09, BR-06 to BR-08 | ✅ |
| `pay.html` – look up + pay a stay | FR-02, FR-03, BR-09 to BR-13 | ✅ |
| `sign_up` / `sign_in` / `forgot_password` / `reset_password` | FR-05 to FR-07 | ✅ |
| `account.html` – NapPass, ISIC, discounts, history | FR-10 to FR-14 | ✅ |
| `dashboard.html` – live map, stays, prices, discounts, students | FR-20 to FR-28 | ✅ |
| `terminal.html` – virtual pod terminal (QR scan with the camera via jsQR) | FR-30 to FR-34, BR-01 to BR-04 | ✅ |

Price calculation tests: [../src/fe/js/pricing.test.js](../src/fe/js/pricing.test.js) (7 tests, all passing).

## Changes during the project
Important decisions and changes are logged so the process can be presented:
- Decisions log D-01 to D-07 in [01_requirements.md](01_requirements.md), section 12
  (12 h max stay, long-stay discount, ISIC, one NapPass per phone, Czech market, no cooldown, reservations as bonus).
- Design v2 ("night travel" theme) after feedback that v1 looked too generic – see [04b_ui_design.md](04b_ui_design.md).

## How to view the PlantUML diagrams

Option A (browser, easiest): copy the content of the `.puml` file into
https://www.plantuml.com/plantuml/uml/ and look at the picture.

Option B (in VS Code): install the extension **"PlantUML"** (by jebbs). In VS Code settings
search for `plantuml.render` and choose **PlantUMLServer** (otherwise it needs Java installed).
Open the `.puml` file and press **Alt + D**.
