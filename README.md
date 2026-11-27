# SnoozeBox 😴

Self-service sleep pods at Prague Airport, Praha hlavní nádraží, Brno hlavní nádraží and a university campus.
Scan your NapPass QR code → pod door opens → sleep → leave → pay online.

Documentation: [docs/](docs/README.md)

## Requirements
- Docker Desktop (running)
- Node.js LTS (only needed for local tests)
- Git

## First start
1. Copy `docker/.env.example` to `docker/.env` and change the passwords.
2. Start everything:
   ```powershell
   cd docker
   docker compose up --build
   ```
3. Open http://localhost:8080 – all three lines should show ✅.

Stop with **Ctrl + C**. Remove the containers with `docker compose down`
(add `-v` to also delete the database data).

## Project structure
| Folder | Content |
|---|---|
| `docker/` | Docker Compose, nginx config, database setup SQL |
| `src/fe/` | Frontend (HTML/CSS/JS) |
| `src/be/` | Backend (Node.js + Express) |
| `docs/` | Requirements, architecture, diagrams |
