$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$stopped = @()
foreach ($port in 8787..8805) {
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
