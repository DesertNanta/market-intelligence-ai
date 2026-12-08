@echo off
setlocal
cd /d "%~dp0"
py -3 "%~dp0tools\local_launcher\launcher.py" stop
set "RC=%ERRORLEVEL%"
echo.
echo Periksa STATUS untuk memastikan seluruh proses managed berhenti.
echo MT5 dan proses yang dahulu dibuka manual tidak dihentikan.
pause
exit /b %RC%
