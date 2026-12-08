@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 goto python_fallback
py -3 "%~dp0tools\local_launcher\launcher.py" stop
goto launcher_finished
:python_fallback
python "%~dp0tools\local_launcher\launcher.py" stop
:launcher_finished
set "RC=%ERRORLEVEL%"
echo.
echo Periksa STATUS untuk memastikan seluruh proses managed berhenti.
echo MT5 dan proses yang dahulu dibuka manual tidak dihentikan.
pause
exit /b %RC%
