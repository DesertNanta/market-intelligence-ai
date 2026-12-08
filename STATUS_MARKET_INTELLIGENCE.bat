@echo off
setlocal
cd /d "%~dp0"
py -3 "%~dp0tools\local_launcher\launcher.py" status
echo.
echo Logs tersedia di %%LOCALAPPDATA%%\MarketIntelligenceAI\logs
pause
