@echo off
rem ===========================================================================
rem  SnoozeBox - fresh demo data (e.g. right before the presentation)
rem  DELETES everything in the database and creates the original demo data again.
rem ===========================================================================
title SnoozeBox - reset demo data
cd /d "%~dp0docker"

echo.
echo  This DELETES all data (accounts, stays, payments you created)
echo  and starts again with the original demo data.
echo.
choice /c YN /m "  Continue"
if errorlevel 2 exit /b 0

docker desktop start --timeout 240
docker compose down -v
docker compose up -d
echo.
echo  Waiting until the website answers...
powershell -NoProfile -Command "for ($i = 0; $i -lt 45; $i++) { try { Invoke-WebRequest -UseBasicParsing http://localhost:8080/api/health -TimeoutSec 2 | Out-Null; exit 0 } catch { Start-Sleep 2 } }; exit 1"
start "" http://localhost:8080
echo.
echo  Done - fresh demo data:  http://localhost:8080
timeout /t 6 >nul
