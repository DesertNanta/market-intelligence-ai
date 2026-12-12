@echo off
setlocal
cd /d "%~dp0"
echo ===============================================================
echo HFM XAUUSDc V2-A - LIVE QUOTE PAPER RESEARCH (NO ORDERS)
echo ===============================================================
echo Start ONLY after prospective signal monitor was initialized.
echo Keep the SIGNAL MONITOR running separately with LIVE HFM MT5.
echo This program samples broker quotes for hypothetical paper entries/exits.
echo NO BROKER ORDERS - NO VERIFIED FILLS - NO LIVE TRADE READINESS.
echo Older signals are NOT entered retroactively.
echo.
if not exist "HFM_XAUUSDc_V2A_signal_manifest.json" (
 echo ERROR: prospective signal monitor has not been initialized.
 pause
 exit /b 1
)
if not exist "HFM_XAUUSDc_V2A_forward_manifest.json" (
 echo ERROR: original data-forward manifest missing; do not reset it.
 pause
 exit /b 1
)
if not exist "paper_v2_quote_simulator.py" (
 echo ERROR: paper_v2_quote_simulator.py missing.
 pause
 exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
 echo ERROR: Python MT5 virtualenv missing.
 pause
 exit /b 1
)
".venv\Scripts\python.exe" paper_v2_quote_simulator.py --watch --interval-seconds 5
set "RC=%ERRORLEVEL%"
echo.
echo Paper quote monitor ended. No orders executed.
pause
exit /b %RC%
