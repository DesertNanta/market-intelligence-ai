@echo off
setlocal
cd /d "%~dp0"
echo ==============================================================
echo HFM XAUUSDc V2-A - AUTO FORWARD CLOSED BAR COLLECTOR
echo ==============================================================
echo APPENDS only new closed M15/H1 candles to existing Dec 4 freeze.
echo NO strategy changes, NO orders, NO new freeze, NO remote upload.
echo Uses the SAME .HFM_XAUUSDc_V2A_forward.lock as manual collector.
echo Press Ctrl+C to stop. Keep terminal open for continuous collection.
echo.
if not exist "HFM_XAUUSDc_V2A_forward_manifest.json" (
 echo ERROR: original forward manifest is missing. DO NOT CREATE A NEW FREEZE.
 pause
 exit /b 1
)
if not exist "HFM_XAUUSDc_V2A_forward_bars.jsonl" (
 echo ERROR: original forward journal missing. Check current directory.
 pause
 exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
 echo ERROR: local MT5 Python virtual environment not found.
 pause
 exit /b 1
)
".venv\Scripts\python.exe" auto_forward_v2_collector.py --interval-seconds 30
set "RC=%ERRORLEVEL%"
echo.
echo Automatic forward collector stopped. No broker orders sent.
pause
exit /b %RC%
