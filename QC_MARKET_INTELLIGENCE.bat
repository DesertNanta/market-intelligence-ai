@echo off
setlocal
cd /d "%~dp0"
echo ==================================================
echo MARKET INTELLIGENCE AI - QC OPERASIONAL READ ONLY
echo ==================================================
where py >nul 2>&1
if errorlevel 1 goto python_fallback
py -3 "%~dp0tools\local_launcher\qc.py"
goto check_done
:python_fallback
python "%~dp0tools\local_launcher\qc.py"
:check_done
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" echo Ada item perlu diperiksa. Ini bukan perintah melakukan order trading.
pause
exit /b %RC%
