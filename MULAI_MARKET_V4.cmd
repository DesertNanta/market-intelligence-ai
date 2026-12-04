@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Market Intelligence AI V4 - Launcher
echo ==========================================
echo      MARKET INTELLIGENCE AI - V4
echo ==========================================
echo.
if not exist "apps\web\package.json" (
  echo ERROR: Folder apps\web tidak ditemukan. Ekstrak semua file ZIP.
  pause
  exit /b 1
)
if not exist "tools\mt5_bridge\bridge.py" (
  echo ERROR: Folder tools\mt5_bridge tidak ditemukan.
  pause
  exit /b 1
)
if not exist "apps\web\.env.local" (
  echo PERLU SETUP SATU KALI: file apps\web\.env.local belum tersedia.
  echo Salin .env.local dari apps\web pada aplikasi lama yang sudah bisa login.
  echo Jangan unggah file itu ke GitHub atau kirim ke chat.
  pause
  exit /b 1
)
rem Jangan membuka Next.js 3001 saat server lama masih memakai 3000.
rem Berhenti dengan pesan jelas agar browser tidak membuka V4 lama.
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 goto :already_running
netstat -ano | findstr /R /C:":8765 .*LISTENING" >nul
if not errorlevel 1 goto :already_running
echo [1/3] Memulai bridge HFM. Pastikan MT5 sudah login.
start "HFM Bridge V4" /D "%~dp0tools\mt5_bridge" "%ComSpec%" /k "call RUN_BRIDGE.cmd"
echo [2/3] Memulai website V4.
start "Market Web V4" /D "%~dp0apps\web" "%ComSpec%" /k "call RUN_WEB.cmd"
echo [3/3] Menunggu website siap...
for /L %%I in (1,1,90) do (
  curl.exe --silent --show-error --fail --max-time 2 --output NUL "http://localhost:3000/workspace/gold" 2>nul
  if not errorlevel 1 goto :already_running
echo.
echo Aplikasi / MT5 Bridge lama masih memakai port 3000 atau 8765.
echo Tekan Ctrl+C pada kedua PowerShell lama, kemudian klik file ini lagi.
echo Ini mencegah kamu melihat versi Gold lama secara tidak sengaja.
pause
exit /b 1
:ready
  timeout /t 2 /nobreak >nul
)
echo Website belum siap. Lihat pesan di jendela Market Web V4.
echo Setelah diperbaiki buka http://localhost:3000/workspace/gold
pause
exit /b 1
:ready
echo Website siap. Membuka browser...
start "" "http://localhost:3000/workspace/gold"
echo.
echo Biarkan jendela HFM Bridge dan Market Web terbuka selama dipakai.
echo Untuk berhenti, tekan Ctrl+C pada masing-masing jendela.
exit /b 0
