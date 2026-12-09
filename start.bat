@echo off
title Smart Timetable Optimizer
cd /d "%~dp0"

echo ===================================================
echo   Smart Timetable Optimizer - Starting System
echo ===================================================
echo.
echo Starting backend server on http://localhost:5000 ...
echo Opening your web browser automatically...
echo.

:: Open browser after a brief 1-second delay
start "" http://localhost:5000

:: Start the server
node backend/src/server.js

pause
