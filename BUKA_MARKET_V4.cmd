@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Market Intelligence AI V4
rem Satu klik: periksa pembaruan hanya saat tidak ada server yang sedang aktif.
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if not errorlevel 1 (
  echo Website pada port 3000 sudah aktif.
  echo Pembaruan akan diperiksa setelah server ditutup dan aplikasi dibuka lagi.
  start "" "http://localhost:3000/workspace/gold"
  exit /b 0
)
if exist "tools\desktop\update-v4.ps1" (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\desktop\update-v4.ps1" -Root "%~dp0"
)
call "%~dp0MULAI_MARKET_V4.cmd"
