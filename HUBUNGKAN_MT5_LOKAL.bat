@echo off
setlocal EnableExtensions
cd /d "%~dp0"
echo ==========================================================
echo MARKET INTELLIGENCE AI - HUBUNGKAN MT5 HFM LOKAL
echo ==========================================================
echo Pastikan MetaTrader 5 HFM terbuka, login, dan XAUUSDc terlihat.
echo Broker password TIDAK diperlukan oleh script ini.
echo.
if not exist "tools\mt5_bridge\JALANKAN_BRIDGE_HFM.bat" (
  echo GAGAL: tools\mt5_bridge tidak ditemukan. Perbarui clone GitHub.
  pause
  exit /b 1
)
powershell -NoProfile -NonInteractive -Command "try {$x=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/v1/health' -TimeoutSec 2; if ($x.version -eq 'HFM_MT5_BRIDGE_V1' -and $x.mode -eq 'LOCAL_READ_ONLY' -and $x.health -eq 'LISTENING') {exit 0}; exit 3} catch {exit 2}"
set "BRIDGE_STATUS=%ERRORLEVEL%"
if "%BRIDGE_STATUS%"=="3" (
  echo GAGAL: port 8765 digunakan layanan yang BUKAN HFM MT5 Bridge.
  echo Periksa proses lokal. Jangan mematikan proses lain secara paksa.
  pause
  exit /b 1
)
if not "%BRIDGE_STATUS%"=="0" (
  echo Menyalakan bridge HFM di jendela terpisah...
  start "HFM MT5 BRIDGE - READ ONLY" "%~dp0tools\mt5_bridge\JALANKAN_BRIDGE_HFM.bat"
  powershell -NoProfile -NonInteractive -Command "$ok=$false; for($i=0;$i -lt 30;$i++){try{$x=Invoke-RestMethod -Uri 'http://127.0.0.1:8765/v1/health' -TimeoutSec 2; if($x.version -eq 'HFM_MT5_BRIDGE_V1' -and $x.mode -eq 'LOCAL_READ_ONLY' -and $x.health -eq 'LISTENING'){$ok=$true; break}}catch{}; Start-Sleep -Milliseconds 500}; if($ok){exit 0}else{exit 1}"
  if errorlevel 1 (
    echo GAGAL: bridge belum aktif. Periksa jendela HFM MT5 Bridge.
    echo Jika Python 3.12 belum ada, instal Python 3.12 Windows 64-bit.
    pause
    exit /b 1
  )
)
echo.
echo Bridge terbaca. LISTENING bukan berarti quote LIVE.
echo Membuka dashboard Gold di Chrome/Edge Windows...
start "" "https://market-intelligence-ai-black.vercel.app/workspace/gold"
echo Setelah login, pilih Hubungkan MT5 lokal. Izinkan Local Network.
echo Status LIVE hanya jika broker, tick dan histori lolos verifikasi.
echo Jaga jendela bridge dan MT5 tetap hidup untuk koneksi lokal.
exit /b 0
