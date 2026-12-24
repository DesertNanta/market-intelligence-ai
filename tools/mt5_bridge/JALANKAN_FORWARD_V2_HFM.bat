@echo off
setlocal
cd /d "%~dp0"
echo =============================================================
echo HFM XAUUSDc V2-A - FORWARD DATA JOURNAL (READ ONLY)
echo =============================================================
echo First run freezes local code and begins a new forward-only record.
echo It DOES NOT import historical candles from before the freeze time.
echo Rerun on later days when HFM MT5 is connected to capture closed bars.
echo NO PNL, NO ORDERS, NO EXECUTABLE ENTRY RECOMMENDATIONS.
echo.
if not exist "forward_v2_journal.py" (
 echo ERROR: forward_v2_journal.py missing.
 pause
 exit /b 1
)
if not exist "v2_research_signals.py" (
 echo ERROR: v2_research_signals.py missing.
 pause
 exit /b 1
)
if not exist "backtest_v2_research.py" (
 echo ERROR: backtest_v2_research.py missing.
 pause
 exit /b 1
)
if exist ".venv\Scripts\python.exe" (
 set "PY=.venv\Scripts\python.exe"
) else (
 py -3.12 --version >nul 2>&1
 if errorlevel 1 (
  echo Python 3.12 not found. Install the same version used by your MT5 tools.
  pause
  exit /b 1
 )
 set "PY=py -3.12"
)
echo Make sure HFM MetaTrader 5 is OPEN and CONNECTED.
echo This is manual collection; script does not run in background.
echo.
%PY% forward_v2_journal.py
set "RC=%ERRORLEVEL%"
echo.
if "%RC%"=="0" (
 echo Completed. Re-run later after NEW candles close to collect more data.
) else (
 echo The journal did not finish. Read error above. Do not alter manifest manually.
)
echo.
pause
exit /b %RC%
