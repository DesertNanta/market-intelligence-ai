@echo off
setlocal
cd /d "%~dp0"
echo ===================================================
echo HFM XAUUSDc - AUDIT HISTORI (LOCAL / READ ONLY)
echo ===================================================
set "DATA=%USERPROFILE%\HFM_Backtest\HFM_XAUUSDc_history_5years.json.gz"
set "REPORT=%USERPROFILE%\HFM_Backtest\HFM_XAUUSDc_audit.json"
if not exist "%DATA%" (
  echo.
  echo ERROR: File histori tidak ditemukan:
  echo %DATA%
  echo Jalankan export_5y_history.py terlebih dahulu dan tunggu proses selesai.
  echo.
  pause
  exit /b 1
)
if exist ".venv\Scripts\python.exe" (
  set "PY=.venv\Scripts\python.exe"
) else (
  where py >nul 2>&1
  if errorlevel 1 (
    echo ERROR: Python launcher tidak tersedia. Instal Python 3.12 Windows.
    pause
    exit /b 1
  )
  py -3.12 --version >nul 2>&1
  if errorlevel 1 (
    echo ERROR: Python 3.12 tidak tersedia. Instal Python 3.12 Windows.
    pause
    exit /b 1
  )
  set "PY=py -3.12"
)
echo.
echo Data: %DATA%
echo Laporan: %REPORT%
echo.
%PY% audit_5y_history.py --input "%DATA%" --report "%REPORT%"
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if "%EXIT_CODE%"=="0" (
  echo AUDIT SELESAI - periksa status PASS di atas.
) else (
  echo AUDIT GAGAL / FILE BELUM LENGKAP - periksa rincian di atas.
)
echo.
pause
exit /b %EXIT_CODE%
