#!/usr/bin/env node
// MineGeo - buat manifest pembaruan (minegeo-update.json) untuk GitHub Release.
// Dipakai workflow build-windows.yml dan uji E2E. Tanpa argumen: release/MineGeo-Setup-<versi package.json>.exe,
// catatan rilis dari build/release-notes.md, keluaran release/minegeo-update.json.
// Opsi: --installer <exe> --version <v> --notes <teks|@file> --out <json> --arch x64
// Bila variabel lingkungan UPDATE_SIGNING_KEY (kunci privat Ed25519, PEM) diisi, dibuat juga <out>.sig.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));
const version = arg('version', pkg.version);
const installer = path.resolve(arg('installer', path.join(root, 'release', `MineGeo-Setup-${pkg.version}.exe`)));
const out = path.resolve(arg('out', path.join(path.dirname(installer), 'minegeo-update.json')));
let notes = arg('notes', '@' + path.join(root, 'build', 'release-notes.md'));
if (notes.startsWith('@')) { try { notes = fs.readFileSync(notes.slice(1), 'utf8'); } catch { notes = ''; } }
const buf = fs.readFileSync(installer);
const m = {
  app: 'MineGeo', version, channel: 'stable', releaseDate: new Date().toISOString(), notes: notes.trim(),
  files: [{ platform: 'win32', arch: arg('arch', 'x64'), name: path.basename(installer), size: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'), sha512: crypto.createHash('sha512').update(buf).digest('base64') }]
};
const text = JSON.stringify(m, null, 2) + '\n';
fs.writeFileSync(out, text);
console.log(`manifest ${out}: MineGeo ${version}, ${m.files[0].name} ${buf.length} byte, sha256 ${m.files[0].sha256}`);
const key = process.env.UPDATE_SIGNING_KEY;
if (key && key.trim()) {
  const sig = crypto.sign(null, Buffer.from(text, 'utf8'), key.replace(/\\n/g, '\n'));
  fs.writeFileSync(out + '.sig', sig.toString('base64') + '\n');
  console.log('tanda tangan Ed25519: ' + out + '.sig');
}
