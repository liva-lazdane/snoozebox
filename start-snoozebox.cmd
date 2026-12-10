@echo off
rem ===========================================================================
rem  SnoozeBox - start everything with ONE double-click
rem  1. starts Docker Desktop (if needed)  2. starts the app  3. opens the browser
rem ===========================================================================
title SnoozeBox - starting
cd /d "%~dp0docker"

echo.
echo  [1/3] Starting Docker Desktop (can take up to a minute the first time)...
docker desktop start --timeout 240
if errorlevel 1 (
  echo.
  echo  Docker Desktop could not be started.
  echo  Please open "Docker Desktop" from the Start menu, wait for it, then try again.
  pause
  exit /b 1
)

echo.
echo  [2/3] Starting SnoozeBox (database, backend, website)...
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo.
  echo  NOTE: docker\.env did not exist, so it was created from docker\.env.example.
  echo        It uses the DEMO passwords - fine for trying it out, but change them
  echo        in docker\.env before using SnoozeBox for real.
  echo.
)
docker compose up --build -d
if errorlevel 1 (
  echo.
  echo  SnoozeBox could not be started - see the messages above.
  pause
  exit /b 1
)

echo.
echo  [3/3] Waiting until the website answers...
powershell -NoProfile -Command "for ($i = 0; $i -lt 45; $i++) { try { Invoke-WebRequest -UseBasicParsing http://localhost:8080/api/health -TimeoutSec 2 | Out-Null; exit 0 } catch { Start-Sleep 2 } }; exit 1"
if errorlevel 1 (
  echo  The website did not answer yet - opening it anyway. Press F5 in a moment.
)

start "" http://localhost:8080
echo.
echo  SnoozeBox is running:  http://localhost:8080
echo  To stop it later: double-click stop-snoozebox.cmd
echo.
echo  (This window closes by itself.)
timeout /t 6 >nul
