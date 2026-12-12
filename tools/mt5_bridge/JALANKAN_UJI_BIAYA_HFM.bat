@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo HFM XAUUSDc - COST SENSITIVITY (RESEARCH ONLY)
echo ============================================================
set "DATA=%~dp0HFM_XAUUSDc_history_5years.json.gz"
set "BASE=%~dp0HFM_XAUUSDc_backtest_baseline_10slip_10extra.json"
set "OUT=%~dp0HFM_XAUUSDc_cost_sensitivity.json"
if not exist "%DATA%" (
 echo ERROR: Histori .json.gz tidak ditemukan di folder ini.
 echo Salin file dari mt5_bridge versi lama. Jangan gunakan .partial.
 pause
 exit /b 1
)
if exist ".venv\Scripts\python.exe" (
 set "PY=.venv\Scripts\python.exe"
) else (
 py -3.12 --version >nul 2>&1
 if errorlevel 1 (
  echo ERROR: Python 3.12 belum tersedia.
  pause
  exit /b 1
 )
 set "PY=py -3.12"
)
echo 3 scenario: 0/0, 10/10, 25/25 slippage/extra-spread points.
echo Semua menggunakan spread asli yang tersedia di histori M15.
echo Tidak ada koneksi broker atau order trading.
echo.
if exist "%BASE%" (
 echo Membandingkan scenario 10/10 dengan laporan baseline lama.
 %PY% run_cost_sensitivity_5y.py --input "%DATA%" --output "%OUT%" --compare-reference "%BASE%"
) else (
 echo Baseline lama tidak ditemukan; tetap uji 3 scenario tanpa cek perbandingan file.
 %PY% run_cost_sensitivity_5y.py --input "%DATA%" --output "%OUT%"
)
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
 echo Selesai. Kirim output PowerShell atau ringkasan JSON.
) else (
 echo Pemeriksaan gagal. Baca kesalahan di atas.
)
echo.
pause
exit /b %RC%
