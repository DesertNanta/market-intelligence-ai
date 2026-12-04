param(
  [Parameter(Mandatory=$true)][string]$Root,
  [switch]$Quiet
)
# Only downloads source from the repository's designated V4 PREVIEW channel.
# Never reads or sends user account keys, journal contents, or MT5 credentials.
$ErrorActionPreference = "Stop"
$repo = "DesertNanta/market-intelligence-ai"
$channel = "market-v4-preview"
$headers = @{ "User-Agent"="MarketIntelligenceV4DesktopUpdater"; "Accept"="application/vnd.github+json" }
$rootPath = [IO.Path]::GetFullPath($Root).TrimEnd([IO.Path]::DirectorySeparatorChar)
$versionFile = Join-Path $rootPath ".market-v4-version"
$tempPath = Join-Path $env:TEMP ("market-v4-upgrade-" + [guid]::NewGuid().ToString("N"))
$lock = New-Object Threading.Mutex($false,"Local\MarketIntelligenceV4Update")
$locked = $false
function Status([string]$message) {
  if (-not $Quiet) { Write-Host "[Market V4] $message" }
}
try {
  $locked = $lock.WaitOne(0)
  if (-not $locked) { Status "Pembaruan lain sedang berjalan; gunakan versi lokal."; exit 0 }
  if (-not (Test-Path -LiteralPath (Join-Path $rootPath "apps\web\package.json"))) {
    throw "Folder aplikasi tidak lengkap; jalankan pemasangan satu kali."
  }
  $current = if (Test-Path -LiteralPath $versionFile) {
    (Get-Content -LiteralPath $versionFile -Raw).Trim()
  } else { "" }
  $head = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/commits/$channel" `
    -Headers $headers -TimeoutSec 12
  $sha = [string]$head.sha
  if ($sha -notmatch '^[0-9a-f]{40}$') { throw "GitHub mengembalikan versi tidak valid." }
  if ($sha -eq $current) { Status "Sudah versi terbaru."; exit 0 }
  Status "Pembaruan tersedia; mengunduh versi dari GitHub..."
  New-Item -ItemType Directory -Path $tempPath -Force | Out-Null
  $zip = Join-Path $tempPath "update.zip"
  $unpacked = Join-Path $tempPath "expanded"
  Invoke-WebRequest -Uri "https://github.com/$repo/archive/$sha.zip" `
    -OutFile $zip -UseBasicParsing -TimeoutSec 120
  Expand-Archive -LiteralPath $zip -DestinationPath $unpacked -Force
  $sourceRoot = @(Get-ChildItem -LiteralPath $unpacked -Directory)[0].FullName
  foreach($required in @("MULAI_MARKET_V4.cmd","apps\web\package.json",
      "apps\web\package-lock.json","tools\mt5_bridge\bridge.py",
      "tools\desktop\update-v4.ps1")) {
    if (-not (Test-Path -LiteralPath (Join-Path $sourceRoot $required))) {
      throw "Arsip sumber tidak lengkap: $required"
    }
  }
  # Source may not overwrite local secrets, browser data, Python env or dependencies.
  $protected = '^(apps[\\/]web[\\/](?:\.env(?:\.local|\.production|\.development)?|node_modules[\\/]|\.next[\\/]|\.market-deps-sha256$)|tools[\\/]mt5_bridge[\\/](?:\.venv[\\/]|\.market-bridge-deps-sha256$)|\.market-v4-version$|BUKA_MARKET_V4\.cmd$|data[\\/])'
  $files = @(Get-ChildItem -LiteralPath $sourceRoot -Recurse -File -Force |
    Where-Object {
      $relative = $_.FullName.Substring($sourceRoot.Length).TrimStart('\','/')
      $relative -notmatch $protected
    } | Sort-Object @{ Expression = { if ($_.Name -eq "update-v4.ps1") { 1 } else { 0 } } })
  $pending = New-Object "System.Collections.Generic.List[object]"
  $backupRoot = Join-Path $tempPath "previous"
  # Stage all files BEFORE modifying an existing installation.
  foreach($src in $files) {
    $relative = $src.FullName.Substring($sourceRoot.Length).TrimStart('\','/')
    $target = [IO.Path]::GetFullPath((Join-Path $rootPath $relative))
    if (-not $target.StartsWith($rootPath+[IO.Path]::DirectorySeparatorChar,
      [StringComparison]::OrdinalIgnoreCase)) { throw "Jalur arsip tidak aman." }
    $folder = Split-Path -Path $target -Parent
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
    $nextFile = "$target.v4-update-new"
    Copy-Item -LiteralPath $src.FullName -Destination $nextFile -Force
    $pending.Add([pscustomobject]@{
      Target=$target; Next=$nextFile; Relative=$relative;
      Existed=(Test-Path -LiteralPath $target)
    })
  }
  $applied = New-Object "System.Collections.Generic.List[object]"
  try {
    foreach($item in $pending) {
      if ($item.Existed) {
        $previous = Join-Path $backupRoot $item.Relative
        New-Item -ItemType Directory -Path (Split-Path $previous -Parent) -Force | Out-Null
        Copy-Item -LiteralPath $item.Target -Destination $previous -Force
      }
      # Include this item in rollback even if its Move-Item fails halfway.
      $applied.Add($item)
      Move-Item -LiteralPath $item.Next -Destination $item.Target -Force
    }
    Set-Content -LiteralPath $versionFile -Value $sha -Encoding ASCII
  } catch {
    for($i=$applied.Count-1;$i -ge 0;$i--) {
      $item=$applied[$i]
      $previous = Join-Path $backupRoot $item.Relative
      if (Test-Path -LiteralPath $previous) {
        Copy-Item -LiteralPath $previous -Destination $item.Target -Force
      } elseif (Test-Path -LiteralPath $item.Target) {
        Remove-Item -LiteralPath $item.Target -Force
      }
    }
    throw
  } finally {
    foreach($item in $pending) {
      if (Test-Path -LiteralPath $item.Next) {
        Remove-Item -LiteralPath $item.Next -Force -ErrorAction SilentlyContinue
      }
    }
  }
  Status "Pembaruan selesai; konfigurasi dan jurnal lokal dipertahankan."
} catch {
  Status ("Pemeriksaan pembaruan tidak berhasil: " + $_.Exception.Message)
  Status "Aplikasi lokal tetap dapat dijalankan; coba lagi saat internet tersedia."
} finally {
  # Cleanup any staged file if download/copy/apply fails before commit.
  if (Get-Variable -Name pending -ErrorAction SilentlyContinue) {
    foreach($item in $pending) {
      if (Test-Path -LiteralPath $item.Next) {
        Remove-Item -LiteralPath $item.Next -Force -ErrorAction SilentlyContinue
      }
    }
  }
  if (Test-Path -LiteralPath $tempPath) {
    Remove-Item -LiteralPath $tempPath -Recurse -Force -ErrorAction SilentlyContinue
  }
  if($locked) { $lock.ReleaseMutex() }
  $lock.Dispose()
}
