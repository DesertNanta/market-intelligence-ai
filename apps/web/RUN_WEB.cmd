@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
title Market Intelligence AI V4 - Web
if not exist ".env.local" (
  echo KONFIGURASI: apps\web\.env.local belum ada.
  pause
  exit /b 1
)
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js tidak ditemukan. Instal Node.js versi 22 atau lebih baru.
  pause
  exit /b 1
)
if not exist "package-lock.json" (
  echo Paket web tidak lengkap: package-lock.json tidak ditemukan.
  pause
  exit /b 1
)
set "NEW_HASH="
for /f "delims=" %%H in ('powershell.exe -NoProfile -Command "(Get-FileHash -LiteralPath 'package-lock.json' -Algorithm SHA256).Hash"') do set "NEW_HASH=%%H"
if not defined NEW_HASH goto :failed
set "OLD_HASH="
if exist ".market-deps-sha256" set /p OLD_HASH=<".market-deps-sha256"
if not exist "node_modules\next\package.json" goto :install
if /I "!OLD_HASH!"=="!NEW_HASH!" goto :launch
:install
echo Memperbarui dependensi website hanya jika diperlukan...
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 goto :failed
> ".market-deps-sha256" echo(!NEW_HASH!
:launch
echo Website: http://localhost:3000/workspace/gold
call npm.cmd run dev
if errorlevel 1 goto :failed
exit /b 0
:failed
echo.
echo Website belum dapat berjalan. Periksa pesan di atas.
pause
exit /b 1
