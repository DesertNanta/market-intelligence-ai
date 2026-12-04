@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Market Intelligence AI V4
echo ==========================================
echo       MARKET INTELLIGENCE AI - GOLD
echo ==========================================
echo.
if not exist "apps\web\package.json" goto :missing
if not exist "tools\mt5_bridge\bridge.py" goto :missing
if not exist "apps\web\.env.local" (
  echo KONFIGURASI BELUM ADA: apps\web\.env.local
  echo Salin file ini dari aplikasi lama sekali saja.
  echo Jangan pernah mengunggah kunci Supabase ke GitHub.
  pause
  exit /b 1
)
rem Jangan jalankan dua server pada port sama.
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 goto :busy
netstat -ano | findstr /R /C:":8765 .*LISTENING" >nul
if not errorlevel 1 goto :busy
echo [1/3] Bridge HFM (MT5 harus sudah login)...
start "HFM Bridge V4" /D "%~dp0tools\mt5_bridge" "%ComSpec%" /k "call RUN_BRIDGE.cmd"
echo [2/3] Website Market Intelligence AI...
start "Market Web V4" /D "%~dp0apps\web" "%ComSpec%" /k "call RUN_WEB.cmd"
echo [3/3] Membuka aplikasi setelah server siap...
for /L %%I in (1,1,90) do (
  curl.exe --silent --fail --max-time 2 --output NUL "http://localhost:3000/workspace/gold" 2>nul
  if not errorlevel 1 goto :ready
  timeout /t 2 /nobreak >nul
)
echo Website belum bisa diakses. Periksa jendela Market Web V4.
pause
exit /b 1
:ready
start "" "http://localhost:3000/workspace/gold"
echo Aplikasi terbuka. Biarkan MT5, Bridge, dan Web berjalan.
exit /b 0
:missing
echo Berkas aplikasi tidak lengkap. Jalankan pemasangan lagi.
pause
exit /b 1
:busy
echo.
echo Port 3000 atau 8765 sedang dipakai proses lain.
echo Jika V4 sudah berjalan, buka http://localhost:3000/workspace/gold
echo Untuk memperbarui, hentikan server lama dengan Ctrl+C terlebih dahulu.
pause
exit /b 1
