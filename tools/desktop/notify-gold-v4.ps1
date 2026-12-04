param(
  [Parameter(Mandatory=$true)]
  [ValidateSet("BUY","SELL")][string]$Side,
  [Parameter(Mandatory=$true)][double]$Entry,
  [Parameter(Mandatory=$true)][double]$StopLoss,
  [Parameter(Mandatory=$true)][double]$TakeProfit,
  [switch]$DryRun
)
# Windows desktop balloon notification for observed HFM V4 paper signals.
# Does not open trading software, place an order, or use MT5 credentials.
$ErrorActionPreference="Stop"
$body="Entry $($Entry.ToString('F2')) | SL $($StopLoss.ToString('F2')) | TP $($TakeProfit.ToString('F2')). PAPER saja; tidak ada order."
if($DryRun){
  Write-Output ("TEST V4 PAPER "+$Side+": "+$body)
  exit 0
}
try{
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $icon=New-Object System.Windows.Forms.NotifyIcon
  $icon.Icon=[System.Drawing.SystemIcons]::Information
  $icon.Text="Market Intelligence AI - HFM Gold"
  $icon.Visible=$true
  $icon.BalloonTipTitle="XAUUSDc · "+$Side+" (PAPER)"
  $icon.BalloonTipText=$body
  $icon.BalloonTipIcon=[System.Windows.Forms.ToolTipIcon]::Info
  $icon.ShowBalloonTip(9500)
  Start-Sleep -Seconds 8
} catch {
  # Unsupported desktop contexts must fail quietly; never change the signal.
} finally {
  if($icon){$icon.Visible=$false;$icon.Dispose()}
}
