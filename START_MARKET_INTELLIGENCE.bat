@echo off
setlocal
cd /d "%~dp0"
py -3 "%~dp0tools\local_launcher\launcher.py" start
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo Startup gagal. Jalankan SETUP terlebih dahulu atau periksa STATUS.
  pause
)
exit /b %RC%
