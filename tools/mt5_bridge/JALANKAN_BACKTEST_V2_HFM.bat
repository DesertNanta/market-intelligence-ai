@echo off
setlocal
cd /d "%~dp0"
echo =====================================================
echo HFM XAUUSDc - V2-A BACKTEST RESEARCH (TRAIN + VALIDATION)
echo =====================================================
echo READ ONLY. No account access, MT5 login, broker order, or live signals.
echo Reviewed 2025-2026 holdout EXCLUDED from V2 scores.
echo Train + validation results are exploratory, NOT independent live evidence.
echo Costs: recorded M15 spread + three extra cost scenarios.
echo.
set "DATA=%~dp0HFM_XAUUSDc_history_5years.json.gz"
set "OUT=%~dp0HFM_XAUUSDc_v2_backtest_exploratory.json"
if not exist "%DATA%" (
 echo ERROR: HFM_XAUUSDc_history_5years.json.gz is missing.
 echo Keep finished .json.gz in the same mt5_bridge folder.
 pause
 exit /b 1
)
if not exist "v2_research_signals.py" (
 echo ERROR: v2_research_signals.py is missing.
 pause
 exit /b 1
)
if not exist "backtest_baseline_5y.py" (
 echo ERROR: backtest_baseline_5y.py is missing.
 pause
 exit /b 1
)
if exist ".venv\Scripts\python.exe" (
 set "PY=.venv\Scripts\python.exe"
) else (
 py -3.12 --version >nul 2>&1
 if errorlevel 1 (
 echo ERROR: Python 3.12 is unavailable.
 pause
 exit /b 1
 )
 set "PY=py -3.12"
)
%PY% backtest_v2_research.py --input "%DATA%" --output "%OUT%"
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
 echo V2 exploratory report saved. DO NOT trade live from these results.
) else (
 echo V2 backtest could not complete. Read error above.
)
pause
exit /b %RC%
