@echo off
setlocal
cd /d "%~dp0"
echo ===================================================
echo HFM MT5 BRIDGE - LOCAL READ ONLY
echo ===================================================
echo Buka MetaTrader 5 HFM di komputer ini sebelum lanjut.
echo Tidak ada order otomatis atau pengiriman data ke cloud.
echo.
if not exist ".venv\Scripts\python.exe" (
  echo Menyiapkan virtual environment Python 3.12...
  py -3.12 -m venv .venv
  if errorlevel 1 (
    echo ERROR: Python 3.12 belum tersedia / gagal membuat .venv.
    pause
    exit /b 1
  )
)
".venv\Scripts\python.exe" -c "import MetaTrader5" >nul 2>&1
if errorlevel 1 (
  echo Memasang dependensi MT5 ke .venv lokal...
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 (
    echo ERROR: Instalasi dependensi gagal. Pastikan koneksi internet aktif.
    pause
    exit /b 1
  )
)
echo.
echo Bridge berjalan di 127.0.0.1:8765. Tekan Ctrl+C untuk berhenti.
".venv\Scripts\python.exe" bridge.py
echo.
echo Bridge berhenti.
pause
