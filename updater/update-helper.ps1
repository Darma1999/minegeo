# MineGeo - updater helper (proses terpisah dari aplikasi)
#
# Dijalankan oleh MineGeo (updater/updater.js) sesaat sebelum aplikasi menutup diri. Langkah:
#   1. tunggu MineGeo benar-benar tertutup
#   2. cadangkan data pengguna / pengaturan (userData) -> MineGeo-Updater\config-backup\<waktu>
#   3. cadangkan folder program lama + kunci registry uninstall -> untuk rollback
#   4. jalankan installer NSIS mode pembaruan (/S --updated) ke folder instalasi yang SAMA
#      (izin administrator lewat UAC resmi Windows hanya bila folder instalasi tidak bisa ditulis)
#   5. periksa hasil (kode keluar, MineGeo.exe ada, versi file = versi baru); gagal -> pulihkan cadangan
#   6. jalankan MineGeo, tunggu tanda "berhasil berjalan" dari versi baru; tidak ada -> pulihkan versi lama
# Status ditulis ke job-status.json (dibaca aplikasi), log ke updater.log.
param(
  [Parameter(Mandatory = $true)][string]$JobFile,
  [ValidateSet('main', 'install', 'restore')][string]$Phase = 'main'
)
$ErrorActionPreference = 'Stop'
$job = [IO.File]::ReadAllText($JobFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
$exe = Join-Path $job.installDir $job.exeName
$finalPhases = @('success', 'rolled-back', 'failed')

function Write-Log([string]$m) {
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + " [helper:$Phase] " + $m
  try { [IO.File]::AppendAllText($job.logFile, $line + "`r`n", (New-Object Text.UTF8Encoding($false))) } catch { }
}
function Set-Status([string]$p, [string]$msg, [hashtable]$extra) {
  $o = [ordered]@{ id = $job.id; phase = $p; message = $msg; from = $job.from; to = $job.to; at = (Get-Date).ToString('o'); final = ($finalPhases -contains $p) }
  if ($extra) { foreach ($k in $extra.Keys) { $o[$k] = $extra[$k] } }
  $json = $o | ConvertTo-Json -Depth 5
  $tmp = $job.statusFile + '.tmp'
  [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding($false)))
  Move-Item -LiteralPath $tmp -Destination $job.statusFile -Force
  Write-Log "STATUS $p - $msg"
}
function Test-Writable([string]$dir) {
  try { $f = Join-Path $dir ('.mg-write-test-' + [guid]::NewGuid().ToString('N')); [IO.File]::WriteAllText($f, 'x'); Remove-Item -LiteralPath $f -Force; return $true } catch { return $false }
}
function Test-Admin {
  $p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
# program bawaan (robocopy, reg): di PowerShell 5.1 teks stderr + ErrorActionPreference=Stop dianggap error fatal
# (reg.exe menulis "The operation completed successfully." ke stderr) - nilai hanya dari kode keluar
function Invoke-Native([string]$exe, [string[]]$argv) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $out = & $exe @argv 2>&1 | ForEach-Object { "$_" }; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  return [pscustomobject]@{ Code = $code; Out = ($out -join "`n") }
}
function Invoke-Robocopy([string]$src, [string]$dst, [string[]]$opts) {
  $src = $src.TrimEnd('\'); $dst = $dst.TrimEnd('\')
  $r = Invoke-Native 'robocopy.exe' (@($src, $dst) + $opts + @('/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'))
  if ($r.Code -ge 8) { throw "robocopy gagal (kode $($r.Code)) $src -> $dst : $($r.Out)" }
  return $r.Code
}
function Get-AppProcesses {
  $prefix = $job.installDir.TrimEnd('\') + '\'
  Get-Process -ErrorAction SilentlyContinue | Where-Object { $p = $null; try { $p = $_.Path } catch { }; $p -and $p.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) }
}
function Stop-AppProcesses {
  foreach ($pr in @(Get-AppProcesses)) { try { $pr.Kill(); [void]$pr.WaitForExit(15000) } catch { } }
}
# folder sebuah entri uninstall: InstallLocation bila ada; electron-builder hanya menulis UninstallString
# ("<folder>\Uninstall MineGeo.exe" /currentuser)
function Get-EntryDir($p) {
  if ($p.InstallLocation) { return ([string]$p.InstallLocation).Trim('"').TrimEnd('\') }
  $u = [string]$p.UninstallString
  if (-not $u) { return $null }
  if ($u -match '^\s*"([^"]+)"') { $f = $Matches[1] } else { $f = ($u -split '\s+/')[0].Trim() }
  try { return [IO.Path]::GetDirectoryName($f).TrimEnd('\') } catch { return $null }
}
# kunci uninstall NSIS milik folder instalasi ini (HKCU = per pengguna, HKLM = semua pengguna)
function Norm-Dir([string]$d) {
  if (-not $d) { return '' }
  $d = $d.Trim().Trim('"')
  try { $d = [IO.Path]::GetFullPath($d) } catch { }
  return $d.TrimEnd('\')
}
# Mengembalikan @() bila tidak ada (pemanggil selalu membungkus dengan @(...)).
# Catatan: dulu "return , $res" - dibungkus @() lagi oleh pemanggil, daftar KOSONG menjadi satu elemen kosong
# sehingga reg export dipanggil dengan nama kunci kosong dan pembaruan gagal ("cadangan registry gagal ()").
function Find-UninstallKeys {
  $res = @()
  $dir = Norm-Dir $job.installDir
  foreach ($hive in @('HKCU', 'HKLM')) {
    foreach ($base in @("${hive}:\Software\Microsoft\Windows\CurrentVersion\Uninstall", "${hive}:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall")) {
      if (-not (Test-Path $base)) { continue }
      foreach ($k in @(Get-ChildItem $base -ErrorAction SilentlyContinue)) {
        $p = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue
        if ($p) {
          $loc = Norm-Dir (Get-EntryDir $p)
          if ($loc -and $loc -ieq $dir) { $res += [pscustomobject]@{ Hive = $hive; Key = $k.Name; Leaf = $k.PSChildName; DisplayVersion = [string]$p.DisplayVersion } }
        }
      }
    }
  }
  return $res
}
# untuk catatan: semua entri uninstall MineGeo yang ada (folder mana yang terdaftar)
function Get-AppUninstallEntries {
  foreach ($hive in @('HKCU', 'HKLM')) {
    foreach ($base in @("${hive}:\Software\Microsoft\Windows\CurrentVersion\Uninstall", "${hive}:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall")) {
      if (-not (Test-Path $base)) { continue }
      foreach ($k in @(Get-ChildItem $base -ErrorAction SilentlyContinue)) {
        $p = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue
        if ($p -and ([string]$p.DisplayName) -like 'MineGeo*') { "$($k.Name) versi $($p.DisplayVersion) folder $(Get-EntryDir $p)" }
      }
    }
  }
}
function Restore-Backup {
  Set-Status 'rolling-back' 'Memulihkan versi sebelumnya dari cadangan...'
  if (-not (Test-Path -LiteralPath (Join-Path $job.appBackup $job.exeName))) { throw "cadangan program tidak lengkap di $($job.appBackup)" }
  Stop-AppProcesses
  New-Item -ItemType Directory -Force -Path $job.installDir | Out-Null
  [void](Invoke-Robocopy $job.appBackup $job.installDir @('/MIR', '/IS', '/IT', '/MT:8'))
  foreach ($f in @(Get-ChildItem -LiteralPath $job.regBackupDir -Filter *.reg -ErrorAction SilentlyContinue)) {
    $r = Invoke-Native 'reg.exe' @('import', $f.FullName)
    if ($r.Code -ne 0) { Write-Log "peringatan: reg import $($f.Name) kode $($r.Code): $($r.Out)" } else { Write-Log "registry dipulihkan: $($f.Name)" }
  }
  if (Test-Path -LiteralPath (Join-Path $job.regBackupDir 'tanpa-entri.txt')) {
    foreach ($k in @(Find-UninstallKeys | Where-Object { $_ -and $_.Key })) {
      [void](Invoke-Native 'reg.exe' @('delete', [string]$k.Key, '/f'))
      [void](Invoke-Native 'reg.exe' @('delete', "$($k.Hive)\Software\$($k.Leaf)", '/f'))
      Write-Log "registry dikembalikan ke semula (tanpa entri): $($k.Key)"
    }
  }
  Write-Log 'pemulihan selesai'
}
function Test-InstalledVersion {
  if (-not (Test-Path -LiteralPath $exe)) { throw "$($job.exeName) tidak ditemukan setelah pemasangan" }
  $vi = (Get-Item -LiteralPath $exe).VersionInfo
  $rx = '^' + [regex]::Escape([string]$job.to) + '(\.0)?(\s|$)'
  if (-not (([string]$vi.ProductVersion -match $rx) -or ([string]$vi.FileVersion -match $rx))) {
    throw "versi terpasang ($($vi.ProductVersion)) bukan $($job.to)"
  }
}
function Invoke-Installer([string]$mode) {
  $psi = New-Object Diagnostics.ProcessStartInfo
  $psi.FileName = $job.installer
  # /D= harus argumen terakhir dan tanpa tanda kutip (aturan NSIS)
  $psi.Arguments = "/S --updated $mode /D=" + $job.installDir.TrimEnd('\')
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  Write-Log "installer: $($psi.FileName) $($psi.Arguments)"
  $p = [Diagnostics.Process]::Start($psi)
  if (-not $p.WaitForExit(15 * 60 * 1000)) { try { $p.Kill() } catch { }; throw 'installer melewati batas waktu 15 menit' }
  Write-Log "installer selesai, kode $($p.ExitCode)"
  return $p.ExitCode
}
function Get-FreeMB([string]$path) {
  try { $root = [IO.Path]::GetPathRoot($path); return [math]::Floor((New-Object IO.DriveInfo($root)).AvailableFreeSpace / 1MB) } catch { return -1 }
}
# catat keadaan setelah pemasangan yang gagal: berkas inti yang hilang, ruang disk, catatan installer, deteksi antivirus
function Write-InstallDiag([datetime]$since) {
  try {
    $core = @($job.exeName, 'resources\app.asar', 'ffmpeg.dll', 'icudtl.dat', 'resources.pak', 'v8_context_snapshot.bin')
    $miss = @($core | Where-Object { -not (Test-Path -LiteralPath (Join-Path $job.installDir $_)) })
    $n = @(Get-ChildItem -LiteralPath $job.installDir -Recurse -File -ErrorAction SilentlyContinue).Count
    Write-Log ("diagnosa: $n berkas di folder program; berkas inti hilang: " + $(if ($miss.Count) { $miss -join ', ' } else { '-' }))
    Write-Log "diagnosa: ruang kosong folder program $(Get-FreeMB $job.installDir) MB, TEMP $(Get-FreeMB $env:TEMP) MB"
    $il = Join-Path $job.updaterDir 'installer.log'
    if (Test-Path -LiteralPath $il) { foreach ($l in @(Get-Content -LiteralPath $il -Tail 8 -ErrorAction SilentlyContinue)) { Write-Log "installer.log: $l" } }
  } catch { }
  try {
    $det = @(Get-MpThreatDetection -ErrorAction Stop | Where-Object { $_.InitialDetectionTime -ge $since.AddMinutes(-1) })
    foreach ($d in $det) { Write-Log "diagnosa: antivirus Windows Defender mendeteksi/karantina: $(@($d.Resources) -join '; ')" }
  } catch { }
}
# pasang + periksa + rollback; kode: 0 berhasil, 2 gagal & dipulihkan, 3 gagal & pemulihan gagal
function Invoke-InstallWithRollback {
  try {
    $hash = (Get-FileHash -LiteralPath $job.installer -Algorithm SHA256).Hash.ToLower()
    if ($hash -ne ([string]$job.installerSha256).ToLower()) { throw 'SHA-256 installer berubah sebelum dipasang' }
    $keys = @(Find-UninstallKeys)
    $mode = '/currentuser'
    if (@($keys | Where-Object { $_.Hive -eq 'HKLM' }).Count -gt 0) { $mode = '/allusers' }
    elseif (@($keys).Count -eq 0 -and $env:ProgramFiles -and $job.installDir.StartsWith($env:ProgramFiles, [StringComparison]::OrdinalIgnoreCase)) { $mode = '/allusers' }
    # sampai 3 percobaan: installer bisa keluar "berhasil" padahal berkas belum lengkap (dikunci / dikarantina
    # antivirus, disk TEMP penuh) - periksa, catat sebabnya, tunggu sebentar lalu pasang ulang sebelum rollback
    $maxTry = 3
    for ($try = 1; ; $try++) {
      $msg = "Memasang MineGeo $($job.to) di folder yang sama..."
      if ($try -gt 1) { $msg = "Memasang ulang MineGeo $($job.to) (percobaan $try dari $maxTry)..." }
      Set-Status 'installing' $msg @{ mode = $mode; attempt = $try }
      $t0 = Get-Date
      try {
        $code = Invoke-Installer $mode
        if ($code -ne 0) { throw "installer keluar dengan kode $code" }
        Set-Status 'verifying-install' 'Memeriksa hasil pemasangan...'
        Test-InstalledVersion
        if ($try -gt 1) { Write-Log "berhasil pada percobaan $try" }
        break
      } catch {
        $why = $_.Exception.Message
        Write-Log "percobaan $try gagal: $why"
        Write-InstallDiag $t0
        if ($try -ge $maxTry) { throw $why }
        # versi lain (bukan versi lama yang tertinggal) = paket memang berisi versi itu; pasang ulang tidak menolong
        if ($why -match '^versi terpasang' -and $why -notmatch ('\(' + [regex]::Escape([string]$job.from) + '(\.0)?\)')) { throw $why }
        Stop-AppProcesses
        Start-Sleep -Seconds (5 * $try)
      }
    }
    $after = @(Find-UninstallKeys)
    if (@($after).Count -gt 1) { Write-Log "peringatan: $(@($after).Count) entri uninstall untuk folder ini" }
    return 0
  } catch {
    $err = $_.Exception.Message
    Write-Log "GAGAL pasang: $err"
    try { Restore-Backup; Set-Status 'install-failed' "Pemasangan gagal: $err" @{ restored = $true }; return 2 }
    catch { Set-Status 'install-failed' "Pemasangan gagal: $err | pemulihan gagal: $($_.Exception.Message). Cadangan program: $($job.appBackup)" @{ restored = $false }; return 3 }
  }
}
function Invoke-Elevated([string]$ph) {
  $cmd = "& ([ScriptBlock]::Create([IO.File]::ReadAllText('" + ($job.helperPath -replace "'", "''") + "'))) -JobFile '" + ($JobFile -replace "'", "''") + "' -Phase $ph"
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))
  Write-Log "meminta izin administrator (UAC) untuk fase $ph"
  try { $ep = Start-Process -FilePath $job.psExe -ArgumentList @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', $enc) -Verb RunAs -PassThru -Wait }
  catch { return -1 }
  return $ep.ExitCode
}
function Start-App {
  if (Test-Path -LiteralPath $exe) { Start-Process -FilePath $exe -WorkingDirectory $job.installDir; Write-Log "menjalankan $exe" }
}
function Wait-LaunchOk([int]$sec) {
  $deadline = (Get-Date).AddSeconds($sec)
  while ((Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $job.launchOkFile) {
      try { $o = [IO.File]::ReadAllText($job.launchOkFile) | ConvertFrom-Json; if ([string]$o.version -eq [string]$job.to) { return $true } } catch { }
    }
    Start-Sleep -Milliseconds 700
  }
  return $false
}

# ---------- fase anak (berjalan sebagai administrator) ----------
if ($Phase -eq 'install') { exit (Invoke-InstallWithRollback) }
if ($Phase -eq 'restore') { try { Restore-Backup; exit 0 } catch { Write-Log "GAGAL pulihkan: $($_.Exception.Message)"; exit 3 } }

# ---------- fase utama ----------
$appClosed = $false
try {
  Set-Status 'helper-started' 'Updater helper berjalan'
  Write-Log "pembaruan $($job.from) -> $($job.to), folder $($job.installDir)"

  # 1. tunggu aplikasi tertutup
  Set-Status 'waiting-exit' 'Menunggu MineGeo tertutup...'
  $pr = Get-Process -Id $job.pid -ErrorAction SilentlyContinue
  if ($pr -and -not $pr.WaitForExit(120000)) { throw 'MineGeo tidak tertutup dalam 2 menit - pembaruan dibatalkan, tidak ada yang diubah' }
  $t0 = Get-Date
  while (@(Get-AppProcesses).Count -gt 0 -and ((Get-Date) - $t0).TotalSeconds -lt 30) { Start-Sleep -Milliseconds 500 }
  $left = @(Get-AppProcesses)
  if ($left.Count -gt 0) { Write-Log "menghentikan $($left.Count) proses MineGeo yang tersisa"; Stop-AppProcesses }
  $appClosed = $true

  # 2. cadangan data pengguna / pengaturan
  Set-Status 'backup' 'Mencadangkan pengaturan & data pengguna...'
  New-Item -ItemType Directory -Force -Path $job.configBackupRoot | Out-Null
  if (Test-Path -LiteralPath $job.userData) {
    $dst = Join-Path $job.configBackupRoot ((Get-Date -Format 'yyyyMMdd-HHmmss') + "_$($job.from)_ke_$($job.to)")
    $xd = @('/XD') + @($job.configExclude | ForEach-Object { [string]$_ })
    [void](Invoke-Robocopy $job.userData $dst (@('/E') + $xd))
    Write-Log "cadangan data pengguna: $dst"
    @(Get-ChildItem -LiteralPath $job.configBackupRoot -Directory | Sort-Object Name -Descending | Select-Object -Skip ([int]$job.keepConfigBackups)) | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
  }

  # 3. cadangan program lama + registry (untuk rollback)
  Set-Status 'backup-app' 'Mencadangkan program versi lama (untuk rollback)...'
  if (Test-Path -LiteralPath $job.appBackup) { Remove-Item -LiteralPath $job.appBackup -Recurse -Force }
  [void](Invoke-Robocopy $job.installDir $job.appBackup @('/MIR', '/MT:8'))
  if (Test-Path -LiteralPath $job.regBackupDir) { Remove-Item -LiteralPath $job.regBackupDir -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $job.regBackupDir | Out-Null
  $i = 0
  $keys = @(Find-UninstallKeys | Where-Object { $_ -and $_.Key })
  foreach ($k in $keys) {
    $i++
    $r = Invoke-Native 'reg.exe' @('export', [string]$k.Key, (Join-Path $job.regBackupDir "uninstall$i.reg"), '/y')
    if ($r.Code -ne 0) { Write-Log "peringatan: cadangan registry $($k.Key) gagal (kode $($r.Code)): $($r.Out)"; continue }
    $soft = "$($k.Hive)\Software\$($k.Leaf)"
    if ((Invoke-Native 'reg.exe' @('query', $soft)).Code -eq 0) { [void](Invoke-Native 'reg.exe' @('export', $soft, (Join-Path $job.regBackupDir "software$i.reg"), '/y')) }
    Write-Log "cadangan registry: $($k.Key) (versi $($k.DisplayVersion))"
  }
  if ($i -eq 0) {
    # MineGeo tetap bisa diperbarui: installer menulis entri uninstall baru untuk folder ini.
    # Penanda: bila nanti dipulihkan, entri yang dibuat installer dihapus lagi (kembali seperti semula).
    Write-Log "peringatan: entri uninstall untuk folder $($job.installDir) tidak ditemukan - lanjut tanpa cadangan registry"
    foreach ($e in @(Get-AppUninstallEntries)) { Write-Log "  entri MineGeo terdaftar: $e" }
    [IO.File]::WriteAllText((Join-Path $job.regBackupDir 'tanpa-entri.txt'), 'x')
  }
  Remove-Item -LiteralPath $job.launchOkFile -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath (Join-Path $job.updaterDir 'installer.log') -Force -ErrorAction SilentlyContinue

  # 4. pasang (izin administrator hanya bila perlu)
  $needAdmin = -not (Test-Writable $job.installDir)
  $elevated = $false
  if ($needAdmin -and -not (Test-Admin)) {
    Set-Status 'elevating' 'Meminta izin administrator Windows (UAC)...'
    $code = Invoke-Elevated 'install'
    if ($code -eq -1) { throw 'Izin administrator ditolak (UAC dibatalkan) - tidak ada yang diubah' }
    $elevated = $true
  } else { $code = Invoke-InstallWithRollback }
  if ($code -eq 2) { $s = [IO.File]::ReadAllText($job.statusFile) | ConvertFrom-Json; Set-Status 'rolled-back' ([string]$s.message + ' - versi lama dipulihkan'); Start-App; exit 0 }
  if ($code -ne 0) { $s = [IO.File]::ReadAllText($job.statusFile) | ConvertFrom-Json; Set-Status 'failed' ([string]$s.message); Start-App; exit 1 }

  # 5. jalankan versi baru + periksa kesehatan
  Set-Status 'restarting' "Menjalankan MineGeo $($job.to)..."
  Start-App
  if (Wait-LaunchOk ([int]$job.healthTimeoutSec)) {
    Set-Status 'success' "MineGeo berhasil diperbarui dari $($job.from) ke $($job.to)"
    Remove-Item -LiteralPath $job.appBackup -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $job.regBackupDir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $job.installer -Force -ErrorAction SilentlyContinue
    exit 0
  }
  Write-Log 'versi baru tidak memberi tanda berjalan dalam batas waktu'
  Stop-AppProcesses
  if ($needAdmin -and -not (Test-Admin)) { $rc = Invoke-Elevated 'restore'; if ($rc -ne 0) { throw "pemulihan gagal (kode $rc). Cadangan program: $($job.appBackup)" } }
  else { Restore-Backup }
  Set-Status 'rolled-back' "MineGeo $($job.to) gagal berjalan - versi $($job.from) dipulihkan"
  Start-App
  exit 0
} catch {
  $msg = $_.Exception.Message
  Write-Log "GAGAL: $msg"
  Set-Status 'failed' $msg
  if ($appClosed -and @(Get-AppProcesses).Count -eq 0) { Start-App }
  exit 1
}
