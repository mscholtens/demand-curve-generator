@echo off
rem Starts Demand Curve Generator on Windows. Double-click this file; see WINDOWS.md.
setlocal
cd /d "%~dp0"
title Demand Curve Generator

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed.
  echo  Install it from https://nodejs.org ^(the LTS version^), restart your computer,
  echo  and double-click start-windows again. See WINDOWS.md for step-by-step help.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo.
  echo  First start: downloading the parts the app needs.
  echo  This takes one or two minutes and needs an internet connection...
  echo.
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo.
    echo  The download failed. Check your internet connection and try again.
    echo  See "If something goes wrong" in WINDOWS.md.
    echo.
    pause
    exit /b 1
  )
)

echo.
echo  Starting Demand Curve Generator. Your browser opens in a moment.
echo  KEEP THIS WINDOW OPEN while you use the app. Close it to stop the app.
echo  If the browser doesn't open, go to http://localhost:5173
echo.
call npm run dev -- --open
echo.
pause
