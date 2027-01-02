# MineGeo - uji end-to-end pembaruan di Windows (dipakai .github/workflows/update-e2e.yml)
#   1. pasang MineGeo lama (1.0.0) per pengguna, buat data pengguna penanda
#   2. uji ROLLBACK: manifest menjanjikan 1.0.5 tetapi installer menghasilkan 1.0.1 → helper harus memulihkan 1.0.0
#   3. uji PEMBARUAN: manifest 1.0.1 → aplikasi 1.0.0 memperbarui dirinya sendiri lewat updater in-app
#   4. periksa: versi, folder sama, satu entri uninstall, shortcut, data pengguna, cadangan, unduh lanjut (Range)
#   5. uji TANPA ENTRI REGISTRY: entri uninstall Windows dihapus, pembaruan 1.0.1 -> 1.0.2 harus tetap berhasil
#   6. uji PER MESIN di "C:\Program Files\MineGeo" (folder BERSPASI, seperti PC pengguna): 1.0.1 -> 1.0.2 harus terpasang
#      di folder yang sama, bukan di "C:\Program" (kegagalan lapangan v6.7.0 - v6.9.0: /D= terpotong di spasi)
#   7. uji FOLDER PILIHAN: pasang per pengguna dengan /D= berspasi, perbarui di sana, lalu perbarui SALINAN tanpa entri
#      uninstall di C:\Program (kegagalan lapangan v6.10.0: /D= diabaikan, terpasang ke AppData\Local\Programs)
param([string]$Old, [string]$New, [string]$New2, [string]$Feed)
$ErrorActionPreference = 'Stop'
$fails = 0
function Ok([bool]$c, [string]$m) { if ($c) { Write-Host "  [LULUS] $m" -ForegroundColor Green } else { Write-Host "::error::[GAGAL] $m"; $script:fails++ } }
function Uninstall-Entries { @(Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall, HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like 'MineGeo*' }) }
# Pemasangan PERSIAPAN (versi lama / per mesin). Dulu installer kadang crash 0xC0000005 di System.dll sesaat setelah
# mulai: template NSIS electron-builder 25 membaca folder Programs per pengguna melewati ujung memori (acak per mesin,
# juga bisa terjadi di PC pengguna). Diperbaiki oleh scripts/patch-nsis-template.cjs saat `npm run dist`, jadi TIDAK
# diulang lagi: crash di sini = installer rusak = rilis harus tertahan. Info crash dicetak untuk diagnosis.
# Info crash: modul yang gagal (Application Error 1000 / WER 1001) dan event Defender
function Show-CrashInfo([string]$exe) {
  $since = (Get-Date).AddMinutes(-3)
  try {
    Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 1000, 1001, 1026; StartTime = $since } -ErrorAction Stop |
      Select-Object -First 4 | ForEach-Object { Write-Host "    [event $($_.Id)] $($_.Message -replace '\s+', ' ')" }
  } catch { Write-Host "    (tidak ada event Application Error: $($_.Exception.Message))" }
  try {
    Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Defender/Operational'; StartTime = $since } -ErrorAction Stop |
      Select-Object -First 4 | ForEach-Object { Write-Host "    [defender $($_.Id)] $($_.Message -replace '\s+', ' ')" }
  } catch { Write-Host "    (tidak ada event Defender)" }
  $f = Get-Item $exe
  Write-Host "    berkas: $($f.Length) byte, SHA256 $((Get-FileHash $exe).Hash)"
}
function Install-Setup([string]$exe, [string[]]$argv, [string]$what) {
  $p = Start-Process $exe -ArgumentList $argv -Wait -PassThru
  if ($p.ExitCode -ne 0) { Write-Host "  ($what keluar dengan kode $($p.ExitCode))"; Show-CrashInfo $exe }
  return $p
}
$Feed = (Resolve-Path $Feed).Path
$New = (Resolve-Path $New).Path
$New2 = (Resolve-Path $New2).Path
$port = 8765
$srv = Start-Process node -ArgumentList @("tests/e2e/feed-server.cjs", "`"$Feed`"", $port, 25000000) -PassThru -NoNewWindow -RedirectStandardOutput e2e\feed-server.log
Start-Sleep 2

Write-Host '== Pasang MineGeo 1.0.0'
$p = Install-Setup (Resolve-Path $Old).Path @('/S', '/currentuser') 'installer 1.0.0'
Ok ($p.ExitCode -eq 0) "installer 1.0.0 selesai (kode $($p.ExitCode))"
$e = Uninstall-Entries
Ok ($e.Count -eq 1) "satu entri uninstall MineGeo (ada $($e.Count))"
function Entry-Dir($p) {
  if ($p.InstallLocation) { return ([string]$p.InstallLocation).Trim('"').TrimEnd('\') }
  $u = [string]$p.UninstallString
  if ($u -match '^\s*"([^"]+)"') { $f = $Matches[1] } else { $f = ($u -split '\s+/')[0].Trim() }
  return [IO.Path]::GetDirectoryName($f).TrimEnd('\')
}
Write-Host "  entri uninstall: $($e[0] | Select-Object DisplayName, DisplayVersion, InstallLocation, UninstallString, Publisher | ConvertTo-Json -Compress)"
$dir = Entry-Dir $e[0]
$exe = Join-Path $dir 'MineGeo.exe'
Write-Host "  folder instalasi: $dir"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.0*') "MineGeo.exe versi 1.0.0"
$asar0 = (Get-FileHash (Join-Path $dir 'resources\app.asar')).Hash
$ud = Join-Path $env:APPDATA 'MineGeo'
New-Item -ItemType Directory -Force $ud | Out-Null
Set-Content (Join-Path $ud 'e2e-marker.txt') 'data-pengguna-123' -Encoding ascii
$desk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'MineGeo.lnk'
$start = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\MineGeo.lnk'
$hadDesk = Test-Path $desk; $hadStart = Test-Path $start
Write-Host "  shortcut desktop: $hadDesk, start menu: $hadStart"

function Invoke-Update([string]$version, [string]$name, [string]$inst = $New) {
  node scripts/make-update-manifest.cjs --installer $inst --version $version --out (Join-Path $Feed 'minegeo-update.json') --notes "Uji E2E $version"
  $out = Join-Path (Resolve-Path e2e).Path $name
  if (Test-Path $out) { Remove-Item $out -Recurse -Force }
  New-Item -ItemType Directory -Force $out | Out-Null
  $env:MINEGEO_UPDATE_SELFTEST = $out
  $env:MINEGEO_UPDATE_FEED = "http://127.0.0.1:$port/"
  Start-Process $exe
  $deadline = (Get-Date).AddMinutes(10)
  while ((Get-Date) -lt $deadline -and -not (Test-Path (Join-Path $out 'result.json'))) { Start-Sleep 2 }
  Remove-Item Env:MINEGEO_UPDATE_SELFTEST, Env:MINEGEO_UPDATE_FEED
  Start-Sleep 3
  if (-not (Test-Path (Join-Path $out 'result.json'))) { Write-Host '::error::result.json tidak muncul'; Get-Content "$env:LOCALAPPDATA\MineGeo-Updater\updater.log" -ErrorAction SilentlyContinue; exit 1 }
  $r = Get-Content (Join-Path $out 'result.json') -Raw | ConvertFrom-Json
  $d = $null; if (Test-Path (Join-Path $out 'download.json')) { $d = Get-Content (Join-Path $out 'download.json') -Raw | ConvertFrom-Json }
  Write-Host "  hasil: $($r | ConvertTo-Json -Compress)"
  if ($d) { Write-Host "  unduh: $($d | ConvertTo-Json -Compress)" }
  return @{ r = $r; d = $d }
}

Write-Host '== Uji ROLLBACK (manifest 1.0.5, installer berisi 1.0.1)'
$x = Invoke-Update '1.0.5' 'rollback'
Ok ($x.r.status -eq 'rolled-back') "status rolled-back (dapat: $($x.r.status) - $($x.r.message))"
Ok ($x.r.runningVersion -eq '1.0.0') "versi lama 1.0.0 dijalankan ulang setelah rollback (dapat $($x.r.runningVersion))"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.0*') "MineGeo.exe kembali ke 1.0.0"
Ok ((Get-FileHash (Join-Path $dir 'resources\app.asar')).Hash -eq $asar0) "berkas program identik dengan sebelum pembaruan (app.asar)"
Ok ((Uninstall-Entries).Count -eq 1) "tetap satu entri uninstall"
Ok ((Uninstall-Entries)[0].DisplayVersion -eq '1.0.0') "registry DisplayVersion dipulihkan ke 1.0.0 (dapat $((Uninstall-Entries)[0].DisplayVersion))"
Ok ($x.d -and $x.d.resumedFrom -gt 0 -and $x.d.resumeStatus -eq 206) "unduhan dijeda lalu dilanjutkan dengan HTTP Range (dari byte $($x.d.resumedFrom))"

Write-Host '== Uji PEMBARUAN 1.0.0 -> 1.0.1 (dengan gangguan: MineGeo.exe baru dihapus sekali saat dipasang, seperti karantina antivirus)'
# pengganggu: tunggu MineGeo.exe lama dipindahkan uninstaller, lalu hapus MineGeo.exe baru begitu muncul (sekali)
$flag = Join-Path (Resolve-Path e2e).Path 'sabotage.txt'
Remove-Item $flag -ErrorAction SilentlyContinue
$sab = Start-Job -ArgumentList $exe, $flag -ScriptBlock {
  param($exe, $flag)
  $deadline = (Get-Date).AddMinutes(12)
  while ((Get-Date) -lt $deadline -and (Test-Path -LiteralPath $exe)) { Start-Sleep -Milliseconds 15 }
  while ((Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $exe) {
      try { Remove-Item -LiteralPath $exe -Force -ErrorAction Stop; Set-Content $flag ((Get-Date).ToString('o')); break } catch { }
    }
    Start-Sleep -Milliseconds 15
  }
}
$y = Invoke-Update '1.0.1' 'update'
Stop-Job $sab -ErrorAction SilentlyContinue; Remove-Job $sab -Force -ErrorAction SilentlyContinue
Ok (Test-Path $flag) "gangguan terjadi: MineGeo.exe baru dihapus saat pemasangan ($(if (Test-Path $flag) { Get-Content $flag }))"
$il = "$env:LOCALAPPDATA\MineGeo-Updater\installer.log"
if (Test-Path $il) { Write-Host '  installer.log:'; Get-Content $il | ForEach-Object { "    $_" } }
$ul = @(Get-Content "$env:LOCALAPPDATA\MineGeo-Updater\updater.log" -ErrorAction SilentlyContinue)
$repaired = (Test-Path $il) -and (@(Select-String -Path $il -Pattern 'ekstrak ulang ke folder program').Count -gt 0)
$retried = @($ul | Where-Object { $_ -match 'berhasil pada percobaan' }).Count -gt 0
Ok ($repaired -or $retried) "kerusakan diperbaiki otomatis (installer ekstrak ulang: $repaired, helper pasang ulang: $retried)"
Ok ($y.r.status -eq 'success') "status success (dapat: $($y.r.status) - $($y.r.message))"
Ok ($y.r.runningVersion -eq '1.0.1') "MineGeo 1.0.1 berjalan otomatis setelah pembaruan (dapat $($y.r.runningVersion))"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.1*') "MineGeo.exe di folder yang sama sekarang 1.0.1"
Ok (([string]$y.r.installDir).TrimEnd('\') -ieq $dir) "folder instalasi sama: $($y.r.installDir)"
$e2 = Uninstall-Entries
Ok ($e2.Count -eq 1) "tidak ada instalasi kedua (entri uninstall: $($e2.Count))"
Ok ($e2[0].DisplayVersion -eq '1.0.1') "registry DisplayVersion 1.0.1"
Ok ((Entry-Dir $e2[0]) -ieq $dir) "registry menunjuk folder yang sama"
if ($hadDesk) { Ok (Test-Path $desk) 'shortcut desktop tetap ada' }
if ($hadStart) { Ok (Test-Path $start) 'shortcut Start Menu tetap ada' }
Ok ((Get-Content (Join-Path $ud 'e2e-marker.txt') -Raw).Trim() -eq 'data-pengguna-123') 'data pengguna (userData) utuh'
$cb = @(Get-ChildItem "$env:LOCALAPPDATA\MineGeo-Updater\config-backup" -Directory -ErrorAction SilentlyContinue)
Ok ($cb.Count -ge 1 -and (Test-Path (Join-Path $cb[0].FullName 'e2e-marker.txt'))) "cadangan pengaturan dibuat sebelum memasang ($($cb.Count) cadangan)"
Ok (-not (Test-Path "$env:LOCALAPPDATA\MineGeo-Updater\app-backup")) 'cadangan rollback dibersihkan setelah berhasil'
Ok ($y.d -and $y.d.verify.sha256Ok) "SHA-256 terverifikasi ($($y.d.verify.sha256))"
Start-Sleep 2
Ok (@(Get-Process MineGeo -ErrorAction SilentlyContinue).Count -eq 0) 'tidak ada proses MineGeo tertinggal'

Write-Host '== Uji PEMBARUAN 1.0.1 -> 1.0.2 TANPA entri uninstall Windows (registry dihapus)'
foreach ($e in @(Get-ChildItem HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall | Where-Object { ([string](Get-ItemProperty $_.PSPath).DisplayName) -like 'MineGeo*' })) {
  Remove-Item -LiteralPath "HKCU:\Software\$($e.PSChildName)" -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $e.PSPath -Recurse -Force
}
Ok ((Uninstall-Entries).Count -eq 0) 'entri uninstall MineGeo sudah dihapus (seperti di PC pengguna)'
$z = Invoke-Update '1.0.2' 'noreg' $New2
Ok ($z.r.status -eq 'success') "status success tanpa entri registry (dapat: $($z.r.status) - $($z.r.message))"
Ok ($z.r.runningVersion -eq '1.0.2') "MineGeo 1.0.2 berjalan otomatis (dapat $($z.r.runningVersion))"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.2*') 'MineGeo.exe di folder yang sama sekarang 1.0.2'
$e3 = Uninstall-Entries
Ok ($e3.Count -eq 1 -and (Entry-Dir $e3[0]) -ieq $dir) "entri uninstall dibuat ulang untuk folder yang sama ($($e3.Count) entri)"
Ok (@(Get-Content "$env:LOCALAPPDATA\MineGeo-Updater\updater.log" | Where-Object { $_ -match 'tidak ditemukan - lanjut tanpa cadangan registry' }).Count -ge 1) 'helper mencatat peringatan lalu lanjut (bukan gagal)'
Ok ((Get-Content (Join-Path $ud 'e2e-marker.txt') -Raw).Trim() -eq 'data-pengguna-123') 'data pengguna (userData) tetap utuh'
Start-Sleep 2
Ok (@(Get-Process MineGeo -ErrorAction SilentlyContinue).Count -eq 0) 'tidak ada proses MineGeo tertinggal'

# Mulai di sini versi awalnya installer lama ($Old = rilis terakhir), seperti di komputer pengguna
Write-Host '== Uji PEMBARUAN PER MESIN 1.0.0 -> 1.0.2 di folder berspasi (C:\Program Files\MineGeo)'
# lepas instalasi per pengguna dulu, supaya hanya ada satu MineGeo
$un = Join-Path $dir 'Uninstall MineGeo.exe'
if (Test-Path $un) { Start-Process $un -ArgumentList '/S', '/currentuser' -Wait | Out-Null }
$deadline = (Get-Date).AddMinutes(2)
while ((Get-Date) -lt $deadline -and (Test-Path $exe)) { Start-Sleep 1 }
Ok (-not (Test-Path $exe)) 'instalasi per pengguna sudah dilepas'
$trunc = 'C:\Program'
Ok (-not (Test-Path $trunc)) "folder terpotong $trunc belum ada sebelum uji"
$p = Install-Setup $Old @('/S', '/allusers') 'installer 1.0.0 per mesin'
Ok ($p.ExitCode -eq 0) "installer 1.0.0 per mesin selesai (kode $($p.ExitCode))"
$pm = @(Get-ChildItem HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like 'MineGeo*' })
Ok ($pm.Count -eq 1) "satu entri uninstall per mesin (HKLM: $($pm.Count))"
$dir = if ($pm.Count) { Entry-Dir $pm[0] } else { Join-Path $env:ProgramFiles 'MineGeo' }
$exe = Join-Path $dir 'MineGeo.exe'
Write-Host "  folder instalasi per mesin: $dir"
Ok ($dir -match ' ') "folder instalasi mengandung spasi ($dir)"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.0*') 'MineGeo.exe per mesin versi 1.0.0'
if (Test-Path $il) { Remove-Item $il -Force }
$w = Invoke-Update '1.0.2' 'permesin' $New2
if (Test-Path $il) { Write-Host '  installer.log:'; Get-Content $il | ForEach-Object { "    $_" } }
Ok ($w.r.status -eq 'success') "status success per mesin (dapat: $($w.r.status) - $($w.r.message))"
Ok ($w.r.runningVersion -eq '1.0.2') "MineGeo 1.0.2 berjalan otomatis (dapat $($w.r.runningVersion))"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.2*') "MineGeo.exe di $dir sekarang 1.0.2"
Ok ((Test-Path $il) -and @(Select-String -Path $il -SimpleMatch -Pattern "pasang ke $dir").Count -ge 1) "installer memasang ke folder utuh: $dir"
Ok (-not (Test-Path $trunc)) "tidak ada folder terpotong $trunc"
$pm2 = @(Get-ChildItem HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty $_.PSPath } | Where-Object { $_.DisplayName -like 'MineGeo*' })
Ok ($pm2.Count -eq 1 -and $pm2[0].DisplayVersion -eq '1.0.2' -and (Entry-Dir $pm2[0]) -ieq $dir) "entri uninstall per mesin 1.0.2 menunjuk $dir"
Ok ((Get-Content (Join-Path $ud 'e2e-marker.txt') -Raw).Trim() -eq 'data-pengguna-123') 'data pengguna (userData) tetap utuh'
Start-Sleep 2
Ok (@(Get-Process MineGeo -ErrorAction SilentlyContinue).Count -eq 0) 'tidak ada proses MineGeo tertinggal'

Write-Host '== Uji FOLDER PILIHAN per pengguna (berspasi) + SALINAN TANPA ENTRI di C:\Program (kegagalan lapangan v6.10.0)'
# Di PC pengguna: pembaruan gagal 6.9.0 meninggalkan salinan lengkap MineGeo di C:\Program (tanpa entri uninstall) dan
# shortcut menunjuk ke sana, sementara instalasi resmi ada di C:\Program Files\MineGeo (HKLM). Pembaruan dari salinan itu
# mengirim /D=C:\Program, tetapi installer mengabaikan /D= (NSIS memotong $CMDLINE sebelum /D=) dan memasang ke
# AppData\Local\Programs\MineGeo -> "versi terpasang (6.9.0.0) bukan 6.10.0". Instalasi per mesin dari uji 6 dibiarkan ada.
$cdir = 'C:\MG Uji\Aplikasi MineGeo'
$stray = 'C:\Program'
$defDir = Join-Path $env:LOCALAPPDATA 'Programs\MineGeo'
foreach ($d in @($cdir, $stray)) { if (Test-Path $d) { Remove-Item $d -Recurse -Force } }
$p = Install-Setup $Old @("/S /currentuser /D=$cdir") 'installer 1.0.0 ke folder pilihan'
Ok ($p.ExitCode -eq 0) "installer 1.0.0 ke folder pilihan selesai (kode $($p.ExitCode))"
$exe = Join-Path $cdir 'MineGeo.exe'
Ok ((Test-Path $exe) -and (Get-Item $exe).VersionInfo.ProductVersion -like '1.0.0*') "pemasangan awal memakai /D=: MineGeo.exe 1.0.0 ada di $cdir"
Ok (-not (Test-Path (Join-Path $defDir 'MineGeo.exe'))) "tidak terpasang ke folder bawaan $defDir"
# salinan tanpa entri uninstall, seperti sisa di PC pengguna
[void](& robocopy $cdir $stray /E /NFL /NDL /NJH /NJS /NP); $LASTEXITCODE = 0
Ok ((Get-Item (Join-Path $stray 'MineGeo.exe')).VersionInfo.ProductVersion -like '1.0.0*') "salinan MineGeo 1.0.0 di $stray (tanpa entri uninstall)"

if (Test-Path $il) { Remove-Item $il -Force }
$f1 = Invoke-Update '1.0.2' 'folderpilihan' $New2
if (Test-Path $il) { Write-Host '  installer.log:'; Get-Content $il | ForEach-Object { "    $_" } }
Ok ($f1.r.status -eq 'success') "pembaruan di folder pilihan: status success (dapat: $($f1.r.status) - $($f1.r.message))"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.2*') "MineGeo.exe di $cdir sekarang 1.0.2"
Ok ((Test-Path $il) -and @(Select-String -Path $il -SimpleMatch -Pattern "pasang ke $cdir").Count -ge 1) "installer memasang ke folder pilihan: $cdir"
Start-Sleep 2

$exe = Join-Path $stray 'MineGeo.exe'
if (Test-Path $il) { Remove-Item $il -Force }
$f2 = Invoke-Update '1.0.2' 'salinan' $New2
if (Test-Path $il) { Write-Host '  installer.log:'; Get-Content $il | ForEach-Object { "    $_" } }
Ok ($f2.r.status -eq 'success') "pembaruan dari salinan di $stray`: status success (dapat: $($f2.r.status) - $($f2.r.message))"
Ok ($f2.r.runningVersion -eq '1.0.2') "MineGeo 1.0.2 berjalan otomatis dari $stray (dapat $($f2.r.runningVersion))"
Ok ((Get-Item $exe).VersionInfo.ProductVersion -like '1.0.2*') "MineGeo.exe di $stray sekarang 1.0.2"
Ok ((Test-Path $il) -and @(Select-String -Path $il -SimpleMatch -Pattern "pasang ke $stray").Count -ge 1) "installer memasang ke $stray, bukan ke folder bawaan"
Ok (-not (Test-Path (Join-Path $defDir 'MineGeo.exe'))) "tidak ada MineGeo tersasar di $defDir"
Ok ((Get-Item (Join-Path $dir 'MineGeo.exe')).VersionInfo.ProductVersion -like '1.0.2*') "instalasi per mesin di $dir tidak tersentuh"
Ok ((Get-Content (Join-Path $ud 'e2e-marker.txt') -Raw).Trim() -eq 'data-pengguna-123') 'data pengguna (userData) tetap utuh'
Start-Sleep 2
Ok (@(Get-Process MineGeo -ErrorAction SilentlyContinue).Count -eq 0) 'tidak ada proses MineGeo tertinggal'

try { Stop-Process -Id $srv.Id -Force } catch { }
if ($fails) { Write-Host "::error::$fails pemeriksaan gagal"; exit 1 }
Write-Host 'SEMUA PEMERIKSAAN LULUS' -ForegroundColor Green
