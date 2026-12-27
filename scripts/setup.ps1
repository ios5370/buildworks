param(
  [switch]$SkipTests
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Write-Host "BuildWorks repair / setup in $root"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error 'Node.js 20+ is required. Install Node.js LTS from https://nodejs.org first.'
  exit 1
}
Write-Host "Node $(node --version), npm $(npm --version)"
& (Join-Path $PSScriptRoot 'stop.ps1') | Out-Null
if (Test-Path (Join-Path $root 'node_modules')) {
  Write-Host 'Verifying/installing pinned dependencies (npm ci)...'
  & npm ci
} else {
  Write-Host 'Installing pinned dependencies (npm ci)...'
  & npm ci
}
if ($LASTEXITCODE -ne 0) { Write-Error 'npm ci failed. Check network access and package-lock.json.'; exit 1 }
Write-Host 'Building application...'
& npm run build
if ($LASTEXITCODE -ne 0) { Write-Error 'Build failed.'; exit 1 }
if (-not $SkipTests) {
  Write-Host 'Running automated test suite...'
  & npm test
  if ($LASTEXITCODE -ne 0) { Write-Error 'Tests failed. Review output before starting.'; exit 1 }
}
Write-Host 'Repair/setup completed. Starting BuildWorks...'
& (Join-Path $PSScriptRoot 'start.ps1')
