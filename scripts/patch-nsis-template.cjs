#!/usr/bin/env node
// MineGeo - perbaikan template NSIS electron-builder 25.x sebelum installer dibuat (dipanggil `npm run dist`).
//
// Masalah: app-builder-lib/templates/nsis/multiUser.nsh (setInstallModePerUser) membaca folder Programs per-pengguna
// dengan SHGetKnownFolderPath lalu menyalinnya lewat System::Call '*$2(&w${NSIS_MAX_STRLEN} .s)'. Perintah itu
// menyalin NSIS_MAX_STRLEN karakter penuh dari string yang hanya ±45 karakter - membaca melewati ujung blok memori.
// Bila blok itu kebetulan berada di ujung halaman heap, installer crash 0xC0000005 di System.dll (offset 0x1581,
// memcpy) sesaat setelah mulai. Terjadi pada pemasangan BARU per pengguna (belum ada InstallLocation di HKCU),
// acak per mesin / per boot - terlihat di runner Windows GitHub (event log: modul System.dll, Desember 2026).
//
// Perbaikan = perbaikan resmi electron-builder 26.x: salin dengan lstrcpynW (berhenti di akhir string) dan
// bebaskan memori bila $2 bukan 0. Skrip ini idempoten dan GAGAL keras bila template tidak dikenali, supaya
// installer tidak pernah dibuat diam-diam dengan template yang rusak.
'use strict';
const fs = require('fs');
const path = require('path');

const file = path.join(path.dirname(require.resolve('app-builder-lib/package.json')), 'templates', 'nsis', 'multiUser.nsh');
const src = fs.readFileSync(file, 'utf8');
const nl = src.includes('\r\n') ? '\r\n' : '\n';

const BAD = /( *)System::Call 'SHELL32::SHGetKnownFolderPath\(g "\$\{FOLDERID_UserProgramFiles\}", i \$\{KF_FLAG_CREATE\}, p 0, \*p \.r2\)i\.r1'\r?\n\s*\$\{If\} \$1 == 0\r?\n\s*System::Call '\*\$2\(&w\$\{NSIS_MAX_STRLEN\} \.s\)'\r?\n\s*StrCpy \$0 \$1\r?\n\s*System::Call 'OLE32::CoTaskMemFree\(p r2\)'\r?\n\s*\$\{endif\}/;
const FIXED = "System::Call 'KERNEL32::lstrcpynW(w .r0, p r2, i ${NSIS_MAX_STRLEN})p'";

if (src.includes(FIXED)) {
  console.log('patch-nsis-template: template sudah aman (' + file + ')');
  process.exit(0);
}
const m = src.match(BAD);
if (!m) {
  console.error('patch-nsis-template: pola SHGetKnownFolderPath di ' + file + ' tidak dikenali - periksa versi electron-builder');
  process.exit(1);
}
const ind = m[1];
// fungsi pengganti: teks NSIS berisi "$1" / "$2" yang tidak boleh dibaca sebagai grup regex
const out = src.replace(BAD, () => [
  `${ind}StrCpy $2 0`,
  `${ind}System::Call 'SHELL32::SHGetKnownFolderPath(g "\${FOLDERID_UserProgramFiles}", i \${KF_FLAG_CREATE}, p 0, *p .r2)i.r1'`,
  `${ind}\${If} $1 == 0`,
  `${ind}  ${FIXED}`,
  `${ind}\${endif}`,
  `${ind}# SHGetKnownFolderPath bisa mengalokasikan memori walau gagal (MineGeo: perbaikan crash System.dll)`,
  `${ind}\${If} $2 != 0`,
  `${ind}  System::Call 'OLE32::CoTaskMemFree(p r2)'`,
  `${ind}\${endif}`,
].join(nl));
fs.writeFileSync(file, out);
console.log('patch-nsis-template: multiUser.nsh diperbaiki (salin folder Programs per pengguna dengan lstrcpynW)');
