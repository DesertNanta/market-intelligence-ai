@echo off
setlocal
cd /d "%~dp0"
echo ==============================================================
echo HFM XAUUSDc V2 - POST-BACKTEST DIAGNOSIS (JSON ONLY)
echo ==============================================================
echo Read-only report analysis, no MT5, no re-export or strategy change.
echo.
set "DATA=%~dp0HFM_XAUUSDc_v2_backtest_exploratory.json"
set "V1=%~dp0HFM_XAUUSDc_cost_sensitivity.json"
set "OUT=%~dp0HFM_XAUUSDc_v2_diagnosis.json"
if not exist "%DATA%" (
 echo ERROR: HFM_XAUUSDc_v2_backtest_exploratory.json not found.
 echo Run the V2 backtest first or copy its report to this folder.
 pause
 exit /b 1
)
if exist ".venv\Scripts\python.exe" (
 set "PY=.venv\Scripts\python.exe"
) else (
 py -3.12 --version >nul 2>&1
 if errorlevel 1 (
  echo ERROR: Python 3.12 not found.
  pause
  exit /b 1
 )
 set "PY=py -3.12"
)
if exist "%V1%" (
 echo V1 comparison report detected. Comparing without treating trades as paired.
 %PY% diagnose_v2_backtest.py --input "%DATA%" --output "%OUT%" --compare-v1 "%V1%"
) else (
 echo V1 comparison report not found. Diagnosing V2 alone.
 %PY% diagnose_v2_backtest.py --input "%DATA%" --output "%OUT%"
)
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
 echo Diagnosis JSON report saved in mt5_bridge.
) else (
 echo Diagnosis failed. Check error text above.
)
pause
exit /b %RC%
