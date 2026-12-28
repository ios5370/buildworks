param(
  [Parameter(Mandatory = $true)][int]$Port,
  [string]$Url = "",
  [string]$PidFile = ""
)
# BuildWorks running indicator: a small always-visible status window in the taskbar plus a tray icon.
# It exists only while a BuildWorks server on -Port is answering /api/health. Closing the window stops the server.
# ASCII-only for Windows PowerShell 5.1.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Url) { $Url = "http://127.0.0.1:$Port" }
$healthUrl = "http://127.0.0.1:$Port/api/health"
$dataDir = Join-Path $root 'data'
$indDir = Join-Path $dataDir 'indicators'
New-Item -ItemType Directory -Force -Path $indDir | Out-Null
$pidFile = Join-Path $indDir ("{0}.pid" -f $Port)

# One indicator per port: if another live indicator already watches this port, exit quietly.
if (Test-Path $pidFile) {
  $existingPid = 0
  $rawPid = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($rawPid -and [int]::TryParse(([string]$rawPid).Trim(), [ref]$existingPid) -and $existingPid -gt 0 -and $existingPid -ne $PID) {
    $ep = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $existingPid) -ErrorAction SilentlyContinue
    if ($ep -and $ep.CommandLine -and ($ep.CommandLine -match 'indicator\.ps1')) { exit 0 }
  }
}
Set-Content -Path $pidFile -Value $PID -Encoding ascii

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

function Get-ServerPid {
  try {
    $c = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop | Select-Object -First 1
    if ($c) { return [int]$c.OwningProcess }
  } catch { }
  return 0
}
function Test-Healthy {
  try {
    $h = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 1
    return ($h.app -eq 'BuildWorks')
  } catch { return $false }
}
function Open-App {
  try { Start-Process $script:Url } catch { }
}
function Show-StatusWindow {
  try { $script:form.Show(); $script:form.WindowState = [System.Windows.Forms.FormWindowState]::Normal; $script:form.Activate() } catch { }
}

$script:Url = $Url
$script:closing = $false
$script:cleaned = $false
$script:startedAt = Get-Date
$script:fails = 0
$script:serverPid = Get-ServerPid

function Remove-Artifacts {
  if ($script:cleaned) { return }
  $script:cleaned = $true
  try {
    $cur = (Get-Content $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($cur -and ([int]$cur -eq $PID)) { Remove-Item $pidFile -Force -ErrorAction SilentlyContinue }
  } catch { }
  if ($PidFile -and (Test-Path $PidFile)) {
    try {
      $saved = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
      $sp = Get-ServerPid
      if ($saved -and $sp -gt 0 -and ([int]$saved -eq $sp)) { Remove-Item $PidFile -Force -ErrorAction SilentlyContinue }
    } catch { }
  }
  try { if ($script:tray) { $script:tray.Visible = $false; $script:tray.Dispose() } } catch { }
}

function Stop-Server {
  $sp = Get-ServerPid
  if ($sp -gt 0) {
    if (Test-Healthy) {
      try { Stop-Process -Id $sp -Force -ErrorAction SilentlyContinue } catch { }
    }
  }
  $script:closing = $true
  Remove-Artifacts
  try { if ($script:tray) { $script:tray.Visible = $false } } catch { }
  try { $script:form.Close() } catch { }
}

$script:form = New-Object System.Windows.Forms.Form
$script:form.Text = ("BuildWorks is running - 127.0.0.1:{0}" -f $Port)
$script:form.ClientSize = New-Object System.Drawing.Size(438, 182)
$script:form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedToolWindow
$script:form.MaximizeBox = $false
$script:form.MinimizeBox = $true
$script:form.ShowInTaskbar = $true
$script:form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$script:form.TopMost = $false
$script:form.BackColor = [System.Drawing.Color]::FromArgb(247, 248, 251)
$script:form.Font = New-Object System.Drawing.Font('Segoe UI', 9)
$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$script:form.Location = New-Object System.Drawing.Point(($wa.Right - $script:form.Width - 14), ($wa.Bottom - $script:form.Height - 14))

$dot = New-Object System.Windows.Forms.Panel
$dot.Location = New-Object System.Drawing.Point(16, 17)
$dot.Size = New-Object System.Drawing.Size(12, 12)
$dot.BackColor = [System.Drawing.Color]::FromArgb(22, 163, 74)
$script:form.Controls.Add($dot)

$title = New-Object System.Windows.Forms.Label
$title.Text = 'BuildWorks server is running'
$title.Font = New-Object System.Drawing.Font('Segoe UI', 11, [System.Drawing.FontStyle]::Bold)
$title.ForeColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$title.Location = New-Object System.Drawing.Point(36, 12)
$title.Size = New-Object System.Drawing.Size(386, 24)
$script:form.Controls.Add($title)

$script:urlLabel = New-Object System.Windows.Forms.LinkLabel
$script:urlLabel.Text = $Url
$script:urlLabel.Location = New-Object System.Drawing.Point(18, 43)
$script:urlLabel.Size = New-Object System.Drawing.Size(402, 20)
$script:urlLabel.LinkColor = [System.Drawing.Color]::FromArgb(14, 116, 144)
$script:urlLabel.Add_LinkClicked({ Open-App })
$script:form.Controls.Add($script:urlLabel)

$script:statusLabel = New-Object System.Windows.Forms.Label
$script:statusLabel.Text = ("PID {0} - running - up 00:00:00" -f $script:serverPid)
$script:statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(71, 85, 105)
$script:statusLabel.Location = New-Object System.Drawing.Point(18, 65)
$script:statusLabel.Size = New-Object System.Drawing.Size(402, 18)
$script:form.Controls.Add($script:statusLabel)

$note = New-Object System.Windows.Forms.Label
$note.Text = 'This window stays in the taskbar while the server is running. Closing it stops the server.'
$note.ForeColor = [System.Drawing.Color]::FromArgb(100, 116, 139)
$note.Location = New-Object System.Drawing.Point(18, 85)
$note.Size = New-Object System.Drawing.Size(402, 30)
$script:form.Controls.Add($note)

$openBtn = New-Object System.Windows.Forms.Button
$openBtn.Text = 'Open BuildWorks'
$openBtn.Location = New-Object System.Drawing.Point(16, 132)
$openBtn.Size = New-Object System.Drawing.Size(126, 30)
$openBtn.Add_Click({ Open-App })
$script:form.Controls.Add($openBtn)

$hideBtn = New-Object System.Windows.Forms.Button
$hideBtn.Text = 'Hide to tray'
$hideBtn.Location = New-Object System.Drawing.Point(150, 132)
$hideBtn.Size = New-Object System.Drawing.Size(104, 30)
$hideBtn.Add_Click({
  $script:form.Hide()
  try { $script:tray.ShowBalloonTip(3500, 'BuildWorks is still running', ("Server {0} is still active. Double-click the tray icon to reopen this window, or right-click it to stop the server." -f $script:Url), [System.Windows.Forms.ToolTipIcon]::Info) } catch { }
})
$script:form.Controls.Add($hideBtn)

$stopBtn = New-Object System.Windows.Forms.Button
$stopBtn.Text = 'Stop server & close'
$stopBtn.Location = New-Object System.Drawing.Point(262, 132)
$stopBtn.Size = New-Object System.Drawing.Size(160, 30)
$stopBtn.BackColor = [System.Drawing.Color]::FromArgb(254, 226, 226)
$stopBtn.Add_Click({ Stop-Server })
$script:form.Controls.Add($stopBtn)

$script:tray = New-Object System.Windows.Forms.NotifyIcon
$script:tray.Icon = [System.Drawing.SystemIcons]::Application
$script:tray.Text = ("BuildWorks running - port {0}" -f $Port)
$script:tray.Visible = $true
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$miOpen = $menu.Items.Add('Open BuildWorks')
$miOpen.Add_Click({ Open-App })
$miShow = $menu.Items.Add('Show status window')
$miShow.Add_Click({ Show-StatusWindow })
$menu.Items.Add('-') | Out-Null
$miStop = $menu.Items.Add('Stop BuildWorks server')
$miStop.Add_Click({ Stop-Server })
$script:tray.ContextMenuStrip = $menu
$script:tray.Add_DoubleClick({ Show-StatusWindow })

$script:form.Add_Shown({
  try { $script:form.Activate() } catch { }
  try { $script:tray.ShowBalloonTip(4000, 'BuildWorks is running', ("{0} is being served by PID {1}. Closing the status window stops the server." -f $script:Url, $script:serverPid), [System.Windows.Forms.ToolTipIcon]::Info) } catch { }
})
$script:form.Add_FormClosing({
  param($sender, $e)
  if (-not $script:closing) {
    $e.Cancel = $true
    Stop-Server
  } else {
    Remove-Artifacts
  }
})

$script:timer = New-Object System.Windows.Forms.Timer
$script:timer.Interval = 2000
$script:timer.Add_Tick({
  try {
    $alive = Test-Healthy
    if ($alive) {
      $script:fails = 0
      $sp = Get-ServerPid
      if ($sp -gt 0) { $script:serverPid = $sp }
      $up = (Get-Date) - $script:startedAt
      $script:statusLabel.Text = ("PID {0} - running - up {1:hh\:mm\:ss}" -f $script:serverPid, $up)
      $script:tray.Text = ("BuildWorks running - port {0}" -f $Port)
    } else {
      $script:fails++
      if ($script:fails -ge 2) {
        $script:closing = $true
        Remove-Artifacts
        try { $script:tray.Visible = $false } catch { }
        try { $script:form.Close() } catch { }
      }
    }
  } catch { }
})
$script:timer.Start()

try {
  [System.Windows.Forms.Application]::Run($script:form)
} finally {
  try { $script:timer.Stop(); $script:timer.Dispose() } catch { }
  Remove-Artifacts
}
