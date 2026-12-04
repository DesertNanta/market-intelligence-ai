@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
title HFM MT5 Bridge V4
if not exist ".venv\Scripts\python.exe" (
  echo Menyiapkan Python Bridge sekali saja...
  py -3.12 -m venv .venv
  if errorlevel 1 goto :failed
)
set "NEW_HASH="
for /f "delims=" %%H in ('powershell.exe -NoProfile -Command "(Get-FileHash -LiteralPath 'requirements.txt' -Algorithm SHA256).Hash"') do set "NEW_HASH=%%H"
if not defined NEW_HASH goto :failed
set "OLD_HASH="
if exist ".market-bridge-deps-sha256" set /p OLD_HASH=<".market-bridge-deps-sha256"
".venv\Scripts\python.exe" -c "import MetaTrader5" >nul 2>nul
if errorlevel 1 goto :install
if /I "!OLD_HASH!"=="!NEW_HASH!" goto :run
:install
echo Memeriksa dependensi Python HFM...
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto :failed
> ".market-bridge-deps-sha256" echo(!NEW_HASH!
:run
if not defined HFM_MT5_TERMINAL_PATH (
  if exist "C:\Program Files\MetaTrader 5\terminal64.exe" set "HFM_MT5_TERMINAL_PATH=C:\Program Files\MetaTrader 5\terminal64.exe"
)
rem Selisih jam broker diperiksa dari tick bergerak; tidak perlu set manual.
set "HFM_MT5_TICK_CLOCK_OFFSET_HOURS="
echo Bridge HFM lokal (read-only). Biarkan MT5 terbuka.
".venv\Scripts\python.exe" bridge.py
if errorlevel 1 goto :failed
exit /b 0
:failed
echo.
echo Bridge tidak bisa dijalankan. Periksa Python/MT5 dan pesan di atas.
pause
exit /b 1
