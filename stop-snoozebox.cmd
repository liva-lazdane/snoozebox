@echo off
rem ===========================================================================
rem  SnoozeBox - stop everything with ONE double-click (your data stays saved)
rem ===========================================================================
title SnoozeBox - stopping
cd /d "%~dp0docker"

echo.
echo  Stopping SnoozeBox...
docker compose down
echo.
echo  SnoozeBox is stopped. Your data is saved - start-snoozebox.cmd continues where you left off.
echo  (Docker Desktop keeps running; you can close it from the whale icon next to the clock.)
echo.
timeout /t 6 >nul
