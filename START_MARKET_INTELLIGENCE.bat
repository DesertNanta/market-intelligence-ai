@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 goto python_fallback
py -3 "%~dp0tools\local_launcher\launcher.py" start
goto launcher_finished
:python_fallback
python "%~dp0tools\local_launcher\launcher.py" start
:launcher_finished
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo Startup gagal. Jalankan SETUP terlebih dahulu atau periksa STATUS.
  pause
)
exit /b %RC%
