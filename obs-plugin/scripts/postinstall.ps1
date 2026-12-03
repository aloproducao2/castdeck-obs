# CastCall for OBS — instala o dock de navegador no OBS e liga o WebSocket local.
$ErrorActionPreference = 'SilentlyContinue'

function Patch-ObsDock {
  $cfg = Join-Path $env:APPDATA 'obs-studio\user.ini'
  if (-not (Test-Path $cfg)) { Write-Host 'OBS ainda não criou user.ini; abra o OBS e rode este script de novo.'; return }
  $lines = @(Get-Content -LiteralPath $cfg)
  $idx = -1
  for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match '^ExtraBrowserDocks=') { $idx = $i; break } }
  $dock = @{ title = 'CastDeck'; url = 'http://127.0.0.1:3200/obs-studio' }
  $docks = @()
  if ($idx -ge 0) {
    $json = $lines[$idx].Substring('ExtraBrowserDocks='.Length)
    try { $parsed = $json | ConvertFrom-Json; if ($parsed) { $docks = @($parsed) } } catch {}
  }
  # Remove o dock antigo do CastCall (:4390) — o plugin agora usa o CastDeck (:3200).
  $docks = @($docks | Where-Object { $_.url -notmatch ':4390' })
  if (-not ($docks | Where-Object { $_.url -eq $dock.url })) { $docks += $dock }
  $items = @($docks | ForEach-Object { $_ | ConvertTo-Json -Compress -Depth 5 })
  $out = 'ExtraBrowserDocks=[' + ($items -join ',') + ']'
  if ($idx -ge 0) { $lines[$idx] = $out } else { $lines += $out }
  Set-Content -LiteralPath $cfg -Value $lines -Encoding UTF8
  Write-Host 'Dock CastCall adicionado ao OBS.'
}

function Enable-ObsWebSocket {
  $p = Join-Path $env:APPDATA 'obs-studio\plugin_config\obs-websocket\config.json'
  if (-not (Test-Path $p)) { Write-Host 'OBS WebSocket ainda não tem config; abra o OBS e rode este script de novo.'; return }
  try {
    $j = Get-Content -LiteralPath $p -Raw | ConvertFrom-Json
    if (-not $j.server_password) { $j.server_password = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ }) }
    $j.server_enabled = $true
    $j.auth_required = $true
    if (-not $j.server_port) { $j.server_port = 4455 }
    $j | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $p -Encoding UTF8
    Write-Host 'WebSocket do OBS habilitado na porta 4455.'
  } catch { Write-Host 'Não foi possível habilitar o WebSocket do OBS.' }
}

function Ensure-ObsShortcut {
  # O CEF do OBS nega getUserMedia por padrao. --enable-media-stream libera
  # camera/microfone no dock do CastDeck. Cria atalhos que ja abrem com a flag
  # e tambem corrige os atalhos existentes do OBS para o usuario nao precisar
  # lembrar de abrir por um atalho especifico.
  $obs = 'C:\Program Files\obs-studio\bin\64bit\obs64.exe'
  if (-not (Test-Path $obs)) {
    $alt = Join-Path $env:ProgramFiles 'obs-studio\bin\64bit\obs64.exe'
    if (Test-Path $alt) { $obs = $alt }
  }
  $flags = '--enable-media-stream --disable-shutdown-check'
  try {
    $sh = New-Object -ComObject WScript.Shell
    $desktop = [Environment]::GetFolderPath('Desktop')
    $programs = [Environment]::GetFolderPath('Programs')
    foreach ($lnk in @((Join-Path $desktop 'OBS Studio (CastDeck).lnk'), (Join-Path $programs 'CastDeck para OBS.lnk'))) {
      $s = $sh.CreateShortcut($lnk)
      $s.TargetPath = $obs
      $s.WorkingDirectory = Split-Path $obs
      $s.Arguments = $flags
      $s.IconLocation = "$obs,0"
      $s.Description = 'OBS Studio com camera e microfone liberados para o CastDeck'
      $s.Save()
    }
    # Corrige os atalhos originais do OBS (Menu Iniciar e Area de Trabalho publica).
    foreach ($lnk in @('C:\ProgramData\Microsoft\Windows\Start Menu\Programs\OBS Studio.lnk', 'C:\Users\Public\Desktop\OBS Studio.lnk')) {
      if (-not (Test-Path $lnk)) { continue }
      $s = $sh.CreateShortcut($lnk)
      if ($s.Arguments -notmatch '--enable-media-stream') {
        $s.Arguments = ($s.Arguments + ' ' + $flags).Trim()
        $s.Save()
      }
    }
    Write-Host 'Atalhos do OBS com camera/mic criados e atualizados.'
  } catch { Write-Host 'Nao foi possivel criar/atualizar os atalhos do OBS.' }
}

Patch-ObsDock
Enable-ObsWebSocket
Ensure-ObsShortcut
