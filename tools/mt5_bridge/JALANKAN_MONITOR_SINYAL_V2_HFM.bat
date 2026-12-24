@echo off
setlocal
cd /d "%~dp0"
echo ==============================================================
echo HFM XAUUSDc V2-A - PROSPECTIVE SIGNAL RESEARCH MONITOR
echo ==============================================================
echo Reads LIVE quote and CLOSED M15/H1 candles from HFM MT5.
echo Previous Dec 4 forward data will NOT be backfilled into signal journal.
echo No orders, no actual trading signals, no entry readiness, no PnL.
echo First run creates SEPARATE signal monitor start time.
echo Keep this window open while collecting signals. Stop via Ctrl+C.
echo.
if not exist "forward_v2_signal_monitor.py" (
 echo ERROR: forward_v2_signal_monitor.py is missing.
 pause
 exit /b 1
)
if not exist "HFM_XAUUSDc_V2A_forward_manifest.json" (
 echo ERROR: Old data forward manifest not found; do not reset original freeze.
 pause
 exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
 echo ERROR: MT5 Python virtual environment not found.
 pause
 exit /b 1
)
".venv\Scripts\python.exe" forward_v2_signal_monitor.py --watch --interval-seconds 15
set "RC=%ERRORLEVEL%"
echo.
echo Monitor finished. Original forward journal and five-year file unchanged.
pause
exit /b %RC%
