@echo off
setlocal
cd /d "%~dp0"
echo ============================================================
echo XAUUSDc HFM 5Y - BACKTEST BASELINE (RESEARCH ONLY)
echo ============================================================
echo Tidak mengirim order, tidak mengakses nomor akun.
echo Perhitungan dari histori MT5 pada PC ini.
echo.
set "DATA=%~dp0HFM_XAUUSDc_history_5years.json.gz"
set "REPORT=%~dp0HFM_XAUUSDc_backtest_baseline_10slip_10extra.json"
if not exist "%DATA%" (
  echo ERROR: File histori .json.gz tidak ditemukan di mt5_bridge.
  echo Jangan gunakan file .partial.
  pause
  exit /b 1
)
if exist ".venv\Scripts\python.exe" (
  set "PY=.venv\Scripts\python.exe"
) else (
  set "PY=py -3.12"
  py -3.12 --version >nul 2>&1
  if errorlevel 1 (
    echo ERROR: Python 3.12 belum tersedia.
    pause
    exit /b 1
  )
)
echo PERHATIAN: Ini ASUMSI penelitian, bukan biaya riil broker:
echo - Slippage 10 points PER SIDE.
echo - Tambahan spread 10 points, di atas histori spread tiap candle.
echo - Komisi / swap / fill per-tick TIDAK DIMODELKAN.
echo - Performa diukur dalam R, bukan saldo USD atau rupiah.
echo.
%PY% backtest_baseline_5y.py --input "%DATA%" --report "%REPORT%" --slippage-points 10 --extra-spread-points 10
set "RET=%ERRORLEVEL%"
echo.
if not "%RET%"=="0" (
  echo BACKTEST GAGAL; lihat kesalahan di atas.
) else (
  echo Backtest selesai. Buka laporan JSON untuk rincian.
  echo Uji juga sensitivitas parameter spread/slippage dan cek gap.
)
echo.
pause
exit /b %RET%
