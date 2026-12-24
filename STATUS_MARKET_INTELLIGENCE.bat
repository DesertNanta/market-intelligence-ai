@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 goto python_fallback
py -3 "%~dp0tools\local_launcher\launcher.py" status
goto launcher_finished
:python_fallback
python "%~dp0tools\local_launcher\launcher.py" status
:launcher_finished
echo.
echo Logs tersedia di %%LOCALAPPDATA%%\MarketIntelligenceAI\logs
pause
