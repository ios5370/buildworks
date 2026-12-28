param(
  [switch]$NoBrowser,
  [switch]$Rebuild
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$logDir = Join-Path $root 'logs'
$dataDir = Join-Path $root 'data'
New-Item -ItemType Directory -Force -Path $logDir, $dataDir, (Join-Path $root 'exports') | Out-Null

function Find-BuildWorks {
  # Only probe loopback ports that are actually listening in the launcher range (closed-port probes can burn ~1 s each).
  $candidates = @()
  try { $candidates = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -ge 8787 -and $_.LocalPort -le 8805 } | Select-Object -ExpandProperty LocalPort -Unique | Sort-Object } catch { }
  foreach ($port in $candidates) {
    try {
      $h = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 1
      if ($h.app -eq 'BuildWorks') { return "http://127.0.0.1:$port" }
    } catch { }
  }
  return $null
}

function Start-Indicator {
  param([int]$Port, [string]$Url)
  $indDir = Join-Path $root 'data\indicators'
  $indPidFile = Join-Path $indDir ("{0}.pid" -f $Port)
  if (Test-Path $indPidFile) {
    $raw = (Get-Content $indPidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    $indPid = 0
    if ($raw -and [int]::TryParse(([string]$raw).Trim(), [ref]$indPid) -and $indPid -gt 0) {
      $ep = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $indPid) -ErrorAction SilentlyContinue
      if ($ep -and $ep.CommandLine -and ($ep.CommandLine -match 'indicator\.ps1')) { return }
    }
  }
  $indicator = Join-Path $PSScriptRoot 'indicator.ps1'
  if (-not (Test-Path $indicator)) { return }
  # Win32_Process.Create detaches the indicator cleanly (no inherited console/pipe handles that keep callers waiting).
  $cmdLine = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $indicator + '" -Port ' + [string]$Port + ' -Url "' + $Url + '"'
  try { Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmdLine; CurrentDirectory = $root } | Out-Null } catch { }
}

$existing = Find-BuildWorks
if ($existing -and -not $Rebuild) {
  Write-Host "BuildWorks is already running at $existing - reopening the existing instance (no duplicate server)."
  Start-Indicator -Port ([uri]$existing).Port -Url $existing
  Write-Host "Its always-visible status window / tray icon is on the taskbar (close it or run Stop BuildWorks.cmd to stop the server)."
  if (-not $NoBrowser) { Start-Process $existing }
  exit 0
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js 20+ is required. Install Node.js LTS from https://nodejs.org and run Repair BuildWorks.cmd.'
  exit 1
}
if (-not (Test-Path (Join-Path $root 'node_modules'))) {
  Write-Host 'Installing pinned dependencies (npm ci)...'
  & npm ci
  if ($LASTEXITCODE -ne 0) { Write-Error 'npm ci failed. See output above.'; exit 1 }
}
$distIndex = Join-Path $root 'dist\web\index.html'
if ($Rebuild -or -not (Test-Path $distIndex)) {
  Write-Host 'Building the BuildWorks web application...'
  & npm run build
  if ($LASTEXITCODE -ne 0) { Write-Error 'npm run build failed. Run Repair BuildWorks.cmd for a clean rebuild.'; exit 1 }
}
if ($Rebuild) {
  & (Join-Path $PSScriptRoot 'stop.ps1') | Out-Null
  $env:PORT = '8787'
} elseif (-not $env:PORT) {
  $env:PORT = '8787'
}

$node = (Get-Command node).Source
$outLog = Join-Path $logDir 'server.out.log'
$errLog = Join-Path $logDir 'server.err.log'
$proc = Start-Process -FilePath $node -ArgumentList '--import','tsx','src/server/index.ts' -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $outLog -RedirectStandardError $errLog
Set-Content -Path (Join-Path $dataDir 'server.pid') -Value $proc.Id -Encoding ascii

$url = $null
for ($i = 0; $i -lt 50; $i++) {
  Start-Sleep -Milliseconds 500
  $url = Find-BuildWorks
  if ($url) { break }
  if ($proc.HasExited) { break }
}
if (-not $url) {
  Write-Host 'BuildWorks failed to start. Recent error log:'
  if (Test-Path $errLog) { Get-Content $errLog -Tail 30 }
  if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
  exit 1
}
$port = ([uri]$url).Port
Start-Indicator -Port $port -Url $url
Write-Host "BuildWorks started at $url (PID $($proc.Id))."
$shownData = $dataDir
if ($env:BUILDWORKS_DATA_DIR) { $shownData = $env:BUILDWORKS_DATA_DIR }
Write-Host ("Data: {0}\buildworks.json" -f $shownData)
Write-Host ("Logs: {0}\server.out.log and server.err.log" -f $logDir)
Write-Host "An always-visible status window / tray icon is now on the taskbar. Closing it (or Stop BuildWorks.cmd) stops the server."
if (-not $NoBrowser) { Start-Process $url }
