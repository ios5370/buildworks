$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$stopped = @()
$ports = New-Object System.Collections.Generic.List[int]
foreach ($p in 8787..8805) { $ports.Add($p) }
$indDir = Join-Path $root 'data\indicators'
$indicatorPids = @()
if (Test-Path $indDir) {
  foreach ($f in (Get-ChildItem $indDir -File -ErrorAction SilentlyContinue)) {
    $n = 0
    if ($f.BaseName -match '^[0-9]+$' -and [int]::TryParse($f.BaseName, [ref]$n)) {
      if (-not $ports.Contains($n)) { $ports.Add($n) }
    }
    if ($f.Extension -eq '.pid') {
      $raw = (Get-Content $f.FullName -ErrorAction SilentlyContinue | Select-Object -First 1)
      $ip = 0
      if ($raw -and [int]::TryParse(([string]$raw).Trim(), [ref]$ip) -and $ip -gt 0) { $indicatorPids += $ip }
    }
  }
}
foreach ($port in $ports) {
  try {
    $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop
    foreach ($c in $conn) {
      $procId = $c.OwningProcess
      if ($stopped -contains $procId) { continue }
      try {
        $h = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 1
        if ($h.app -eq 'BuildWorks') {
          Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
          $stopped += $procId
          Write-Host "Stopped BuildWorks server PID $procId on port $port."
        }
      } catch { }
    }
  } catch { }
}
# Stop the visible status-window / tray indicator processes for all BuildWorks instances.
$indicatorProcs = Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and ($_.CommandLine -match 'indicator\.ps1') }
foreach ($ip in $indicatorProcs) {
  if ($ip.ProcessId -ne $PID) { Stop-Process -Id $ip.ProcessId -Force -ErrorAction SilentlyContinue }
}
foreach ($ip in $indicatorPids) {
  if ($ip -ne $PID) {
    $pp = Get-Process -Id $ip -ErrorAction SilentlyContinue
    if ($pp -and $pp.ProcessName -match '^(powershell|pwsh)$') { Stop-Process -Id $ip -Force -ErrorAction SilentlyContinue }
  }
}
if (Test-Path $indDir) { Remove-Item (Join-Path $indDir '*') -Force -ErrorAction SilentlyContinue }

$pidFile = Join-Path $root 'data\server.pid'
if (Test-Path $pidFile) {
  $oldPid = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($oldPid -and ($stopped -notcontains [int]$oldPid)) {
    $p = Get-Process -Id ([int]$oldPid) -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -match 'node') {
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
      $stopped += $p.Id
      Write-Host "Stopped recorded BuildWorks server PID $($p.Id)."
    }
  }
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}
Remove-Item (Join-Path $root 'data\server-url.txt') -Force -ErrorAction SilentlyContinue
if ($stopped.Count -eq 0) { Write-Host 'No running BuildWorks server was found.' } else { Write-Host 'BuildWorks stopped. Your projects, inventory and revisions remain in the data folder.' }
