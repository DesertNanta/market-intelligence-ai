@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Market Intelligence AI - Web V4
echo Menjalankan Market Intelligence AI...
if not exist ".env.local" (
  echo ERROR: .env.local belum disalin dari aplikasi lama.
  pause
  exit /b 1
)
where node.exe >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js belum terpasang atau tidak masuk PATH.
  pause
  exit /b 1
)
if not exist "node_modules\next\package.json" (
  echo Menginstal website sekali saja...
  if exist "package-lock.json" (
    call npm.cmd ci
  ) else (
    call npm.cmd install
  )
  if errorlevel 1 goto :failed
)
echo Website: http://localhost:3000/workspace/gold
call npm.cmd run dev
if errorlevel 1 goto :failed
exit /b 0
:failed
echo.
echo Website gagal berjalan. Periksa pesan di atas.
pause
exit /b 1
