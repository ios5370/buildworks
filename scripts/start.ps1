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
  foreach ($port in 8787..8805) {
    try {
      $h = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 1
      if ($h.app -eq 'BuildWorks') { return "http://127.0.0.1:$port" }
    } catch { }
  }
  return $null
}

$existing = Find-BuildWorks
if ($existing -and -not $Rebuild) {
  Write-Host "BuildWorks is already running at $existing - reopening the existing instance (no duplicate server)."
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
Write-Host "BuildWorks started at $url (PID $($proc.Id))."
Write-Host ("Data: {0}\buildworks.json" -f $dataDir)
Write-Host ("Logs: {0}\server.out.log and server.err.log" -f $logDir)
if (-not $NoBrowser) { Start-Process $url }
