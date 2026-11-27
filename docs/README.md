# SnoozeBox – Documentation

Self-service nap pods in the Czech Republic: Prague Airport, Praha hlavní nádraží,
Brno hlavní nádraží and a university campus.

## Process & status

| Step | Topic | Files | Status |
|---|---|---|---|
| 0 | Setup (Git, Docker, Node.js) | – | ✅ done |
| 1 | Requirements & use cases | [01_requirements.md](01_requirements.md), [use_case_diagram.puml](use_case_diagram.puml) | ✅ done |
| 2 | Architecture (decisions + deployment diagram) | [02_architecture.md](02_architecture.md), [deployment_diagram.puml](deployment_diagram.puml) | ✅ done |
| 3 | Docker skeleton that starts | [../docker/](../docker/compose.yaml), [../src/](../src/), [../README.md](../README.md) | 🟡 review |
| 4 | Data model, UI design, frontend with mock API | – | ⏳ |
| 5 | API contract, database, backend, tests, virtual pod terminal | – | ⏳ |
| 6 | Presentation material | – | ⏳ |

## How to view the PlantUML diagrams

Option A (browser, easiest): copy the content of the `.puml` file into
https://www.plantuml.com/plantuml/uml/ and look at the picture.

Option B (in VS Code): install the extension **"PlantUML"** (by jebbs). In VS Code settings
search for `plantuml.render` and choose **PlantUMLServer** (otherwise it needs Java installed).
Open the `.puml` file and press **Alt + D**.
