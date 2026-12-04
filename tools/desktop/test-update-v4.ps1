# Windows-only offline integration QC with mocked GitHub responses.
# No network, MT5, real login, or real user files are touched.
$ErrorActionPreference="Stop"
$sourceScript=Join-Path $PSScriptRoot "update-v4.ps1"
$temp=Join-Path $env:TEMP ("v4-update-test-"+[guid]::NewGuid().ToString("N"))
$root=Join-Path $temp "installed"
$unpacked=Join-Path $temp "package"
$archive=Join-Path $temp "fixture.zip"
$sha="0123456789abcdef0123456789abcdef01234567"
try {
  New-Item -ItemType Directory -Path $root,$unpacked -Force | Out-Null
  $src=Join-Path $unpacked "market-intelligence-ai-$sha"
  $newSource=@{
    "MULAI_MARKET_V4.cmd"="NEW MAIN"
    "BUKA_MARKET_V4.cmd"="NEW DESKTOP"
    "apps\web\package.json"='{"name":"new"}'
    "apps\web\package-lock.json"='{"lockfileVersion":3}'
    "apps\web\.env.local"="DO_NOT_COPY_SECRET"
    "tools\mt5_bridge\bridge.py"="NEW BRIDGE"
    "tools\desktop\update-v4.ps1"="NEW UPDATER"
  }
  foreach($kv in $newSource.GetEnumerator()){
    $p=Join-Path $src $kv.Key
    New-Item -ItemType Directory -Path (Split-Path $p -Parent) -Force | Out-Null
    Set-Content -LiteralPath $p -Value $kv.Value
  }
  Compress-Archive -Path $src -DestinationPath $archive
  $oldSource=@{
    "apps\web\package.json"='{"name":"old"}'
    "apps\web\.env.local"="PRIVATE_SUPABASE_KEY_LOCAL_ONLY"
    "apps\web\node_modules\keep.txt"="INSTALL_CACHE"
    "tools\mt5_bridge\.venv\keep.txt"="PYTHON_ENV"
    "tools\mt5_bridge\bridge.py"="OLD BRIDGE"
  }
  foreach($kv in $oldSource.GetEnumerator()){
    $p=Join-Path $root $kv.Key
    New-Item -ItemType Directory -Path (Split-Path $p -Parent) -Force | Out-Null
    Set-Content -LiteralPath $p -Value $kv.Value
  }
  $global:v4FixtureArchive=$archive
  $global:v4FixtureSha=$sha
  function Invoke-RestMethod {
    param($Uri,$Headers,$TimeoutSec)
    return [pscustomobject]@{sha=$global:v4FixtureSha}
  }
  function Invoke-WebRequest {
    param($Uri,$OutFile,[switch]$UseBasicParsing,$TimeoutSec)
    Copy-Item -LiteralPath $global:v4FixtureArchive -Destination $OutFile
  }
  & $sourceScript -Root $root
  function AssertEqual([string]$path,[string]$value){
    $actual=(Get-Content -LiteralPath (Join-Path $root $path) -Raw).Trim()
    if($actual -ne $value) {
      throw "QC expected $path to remain '$value' but found '$actual'"
    }
  }
  AssertEqual "apps\web\package.json" '{"name":"new"}'
  AssertEqual "tools\mt5_bridge\bridge.py" "NEW BRIDGE"
  AssertEqual "apps\web\.env.local" "PRIVATE_SUPABASE_KEY_LOCAL_ONLY"
  AssertEqual "apps\web\node_modules\keep.txt" "INSTALL_CACHE"
  AssertEqual "tools\mt5_bridge\.venv\keep.txt" "PYTHON_ENV"
  AssertEqual ".market-v4-version" $sha
  Write-Host "PASS: updated app code and preserved local secrets/dependencies."

  # Offline update failure must not prevent opening already-installed code.
  function Invoke-RestMethod {param($Uri,$Headers,$TimeoutSec)
    throw "Simulated offline (no GitHub)"}
  & $sourceScript -Root $root
  AssertEqual ".market-v4-version" $sha
  AssertEqual "apps\web\.env.local" "PRIVATE_SUPABASE_KEY_LOCAL_ONLY"
  Write-Host "PASS: offline fallback preserves previously installed version."
} finally {
  Remove-Item Function:\Invoke-RestMethod -ErrorAction SilentlyContinue
  Remove-Item Function:\Invoke-WebRequest -ErrorAction SilentlyContinue
  Remove-Variable v4FixtureArchive,v4FixtureSha -Scope Global -ErrorAction SilentlyContinue
  if(Test-Path -LiteralPath $temp) {
    Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
  }
}
