@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title HFM MT5 Bridge V4
echo Memulai koneksi lokal HFM...
if not exist ".venv\Scripts\python.exe" (
  echo Menyiapkan Python sekali saja...
  py -3.12 -m venv .venv
  if errorlevel 1 goto :failed
)
".venv\Scripts\python.exe" -c "import MetaTrader5" >nul 2>nul
if errorlevel 1 (
  echo Memasang dependensi MT5 sekali saja...
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto :failed
)
if not defined HFM_MT5_TERMINAL_PATH (
  if exist "C:\Program Files\MetaTrader 5\terminal64.exe" set "HFM_MT5_TERMINAL_PATH=C:\Program Files\MetaTrader 5\terminal64.exe"
)
rem Offset broker dinormalisasi otomatis dari 2 tick bergerak.
rem Hapus override lama agar tidak memerlukan set manual setiap startup.
set "HFM_MT5_TICK_CLOCK_OFFSET_HOURS="
echo Auto-sync jam tick: aktif. Tidak mengirim transaksi ke MT5.
".venv\Scripts\python.exe" bridge.py
if errorlevel 1 goto :failed
exit /b 0
:failed
echo.
echo Bridge gagal dijalankan. Periksa Python 3.12, MT5, dan pesan di atas.
pause
exit /b 1
