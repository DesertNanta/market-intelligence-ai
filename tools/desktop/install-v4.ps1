param(
  [string]$Source = (Get-Location).Path,
  [switch]$NoLaunch
)
# Installs the trusted Market Intelligence AI PREVIEW source once to LocalAppData.
# From then on the Desktop shortcut handles version checks without manual ZIP.
$ErrorActionPreference = "Stop"
$repo = "DesertNanta/market-intelligence-ai"
$channel = "market-v4-preview"
$headers = @{ "User-Agent"="MarketIntelligenceV4Installer"; "Accept"="application/vnd.github+json" }
$target = Join-Path $env:LOCALAPPDATA "MarketIntelligenceAI"
$envTarget = Join-Path $target "apps\web\.env.local"
$envSource = Join-Path ([IO.Path]::GetFullPath($Source)) "apps\web\.env.local"
$stage = Join-Path $env:TEMP ("market-v4-install-" + [guid]::NewGuid().ToString("N"))
try {
  Write-Host "Memasang Market Intelligence AI V4 (hanya satu kali) ..."
  if (-not (Test-Path -LiteralPath $envTarget) -and
      -not (Test-Path -LiteralPath $envSource)) {
    throw ("Konfigurasi Supabase belum ditemukan. Jalankan dari folder V4 lama " +
      "yang berisi apps\web\.env.local, agar login sebelumnya tetap digunakan.")
  }
  $head = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/commits/$channel" `
    -Headers $headers -TimeoutSec 15
  $sha = [string]$head.sha
  if ($sha -notmatch '^[0-9a-f]{40}$') { throw "Versi GitHub tidak valid." }
  New-Item -ItemType Directory -Path $stage -Force | Out-Null
  $archive = Join-Path $stage "market-v4.zip"
  $expanded = Join-Path $stage "expanded"
  Invoke-WebRequest -Uri "https://github.com/$repo/archive/$sha.zip" `
    -OutFile $archive -UseBasicParsing -TimeoutSec 120
  Expand-Archive -LiteralPath $archive -DestinationPath $expanded
  $src = @(Get-ChildItem -LiteralPath $expanded -Directory)[0].FullName
  foreach($required in @("BUKA_MARKET_V4.cmd","MULAI_MARKET_V4.cmd",
    "tools\desktop\update-v4.ps1","apps\web\package-lock.json",
    "apps\web\RUN_WEB.cmd","tools\mt5_bridge\RUN_BRIDGE.cmd")) {
    if (-not (Test-Path -LiteralPath (Join-Path $src $required))) {
      throw "Arsip GitHub tidak lengkap: $required"
    }
  }
  $protected = '^(apps[\\/]web[\\/](?:\.env(?:\.local|\.production|\.development)?|node_modules[\\/]|\.next[\\/]|\.market-deps-sha256$)|tools[\\/]mt5_bridge[\\/](?:\.venv[\\/]|\.market-bridge-deps-sha256$)|\.market-v4-version$|data[\\/])'
  foreach($file in Get-ChildItem -LiteralPath $src -File -Recurse -Force) {
    $rel = $file.FullName.Substring($src.Length).TrimStart('\','/')
    if ($rel -match $protected) { continue }
    $dest = Join-Path $target $rel
    New-Item -ItemType Directory -Path (Split-Path $dest -Parent) -Force | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $dest -Force
  }
  if (-not (Test-Path -LiteralPath $envTarget)) {
    New-Item -ItemType Directory -Path (Split-Path $envTarget -Parent) -Force | Out-Null
    Copy-Item -LiteralPath $envSource -Destination $envTarget
  }
  Set-Content -LiteralPath (Join-Path $target ".market-v4-version") `
    -Value $sha -Encoding ASCII
  $desktop=[Environment]::GetFolderPath("Desktop")
  $shortcutFile=Join-Path $desktop "Market Intelligence AI V4.lnk"
  $shell=New-Object -ComObject WScript.Shell
  $shortcut=$shell.CreateShortcut($shortcutFile)
  $shortcut.TargetPath=$env:ComSpec
  $shortcut.Arguments='/c ""'+(Join-Path $target "BUKA_MARKET_V4.cmd")+'""'
  $shortcut.WorkingDirectory=$target
  $shortcut.Description="Market Intelligence AI V4 - Gold HFM, perbarui otomatis"
  $shortcut.IconLocation="$env:SystemRoot\System32\shell32.dll,220"
  $shortcut.Save()
  Write-Host "BERHASIL! Ikon 'Market Intelligence AI V4' sudah ada di Desktop."
  Write-Host "Mulai sekarang cukup klik ikon itu. Tidak perlu unduh ZIP lagi."
  Write-Host "Aplikasi berada di $target"
  if (-not $NoLaunch) {
    Start-Process -FilePath (Join-Path $target "BUKA_MARKET_V4.cmd") `
      -WorkingDirectory $target
  }
} catch {
  Write-Host ("Pemasangan tidak berhasil: " + $_.Exception.Message)
  exit 1
} finally {
  if (Test-Path -LiteralPath $stage) {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
  }
}
