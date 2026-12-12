@echo off
setlocal
cd /d "%~dp0"
echo ==================================================
echo MARKET INTELLIGENCE AI - SETUP SATU KALI
echo ==================================================
echo Tempel folder tools\mt5_bridge ASLI tempat jurnal HFM.
echo Anda boleh kosongkan path MT5 dan membukanya manual.
echo.
where py >nul 2>&1
if errorlevel 1 goto python_fallback
py -3 "%~dp0tools\local_launcher\launcher.py" configure
goto launcher_finished
:python_fallback
python "%~dp0tools\local_launcher\launcher.py" configure
:launcher_finished
set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" echo Setup gagal. Periksa path dan error di atas.
pause
exit /b %RC%
