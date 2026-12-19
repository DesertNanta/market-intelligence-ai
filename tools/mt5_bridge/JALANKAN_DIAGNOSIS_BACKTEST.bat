@echo off
setlocal
cd /d "%~dp0"
echo ====================================================
echo HFM XAUUSDc - DIAGNOSIS HASIL BACKTEST (READ ONLY)
echo ====================================================
set "DATA=%~dp0HFM_XAUUSDc_backtest_baseline_10slip_10extra.json"
set "REPORT=%~dp0HFM_XAUUSDc_diagnosis.json"
if not exist "%DATA%" (
 echo ERROR: Laporan backtest baseline belum ditemukan.
 echo Salin file HFM_XAUUSDc_backtest_baseline_10slip_10extra.json
 echo dari folder lama ke folder mt5_bridge ini.
 pause
 exit /b 1
)
if exist ".venv\Scripts\python.exe" (
 set "PY=.venv\Scripts\python.exe"
) else (
 set "PY=py -3.12"
)
%PY% diagnose_backtest.py --input "%DATA%" --output "%REPORT%"
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
 echo Selesai. Cek hasil diagnosis per BUY/SELL dan periode di atas.
) else (
 echo Diagnosis gagal, cek pesan kesalahan di atas.
)
echo.
pause
exit /b %RC%
