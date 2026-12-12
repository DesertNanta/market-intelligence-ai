@echo off
setlocal
cd /d "%~dp0"
echo =====================================================
echo HFM XAUUSDc V2-A RESEARCH: SIGNAL FREQUENCY, NOT PnL
echo =====================================================
echo Tidak membuka order MT5. Tidak membuat rekomendasi entry live.
echo Menghitung setup di train dan validasi saja; holdout lama dikecualikan.
echo.
set "DATA=%~dp0HFM_XAUUSDc_history_5years.json.gz"
set "OUT=%~dp0HFM_XAUUSDc_v2_research_signals.json"
if not exist "%DATA%" (
 echo File histori asli tidak ditemukan di folder mt5_bridge.
 echo Salin histori .json.gz dari folder sebelumnya, bukan file .partial.
 pause
 exit /b 1
)
if exist ".venv\Scripts\python.exe" (
 set "PY=.venv\Scripts\python.exe"
) else (
 py -3.12 --version >nul 2>&1
 if errorlevel 1 (
   echo Python 3.12 belum tersedia.
   pause
   exit /b 1
 )
 set "PY=py -3.12"
)
%PY% v2_research_signals.py --input "%DATA%" --output "%OUT%"
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
 echo Laporan riset selesai. Ini bukan hasil profit/loss backtest V2.
) else (
 echo Riset V2 gagal. Lihat error di atas.
)
pause
exit /b %RC%
