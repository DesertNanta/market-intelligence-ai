@echo off
setlocal
cd /d "%~dp0"
echo === MARKET INTELLIGENCE AI · DECISION DESK ===
echo Memeriksa website lokal tanpa menyentuh MT5 atau jurnal riset...
powershell -NoProfile -NonInteractive -Command "try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/workspace/desk' -TimeoutSec 4; if($r.StatusCode -lt 500){exit 0}else{exit 2} }catch{exit 2}"
if errorlevel 1 (
  echo.
  echo Website belum siap di port 3000.
  echo Jalankan START_MARKET_INTELLIGENCE.bat satu kali jika launcher memang berhenti.
  echo Jangan memaksa STOP / START selama paper trading OPEN.
  pause
  exit /b 1
)
echo Website terhubung; membuka satu halaman saham, gold dan berita...
start "" "http://localhost:3000/workspace/desk"
exit /b 0
