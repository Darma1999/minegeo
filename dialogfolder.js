// MineGeo — folder terakhir untuk semua dialog Buka / Simpan (jendela utama, foto udara, Survey).
// Sejak Electron 43 dialog tanpa defaultPath selalu mulai di folder Downloads dan Windows tidak lagi mengingat folder terakhir
// (docs/breaking-changes.md). Di sini folder terakhir diingat sendiri, juga setelah MineGeo ditutup.
//   tanpa defaultPath        → folder terakhir (pertama kali: Documents)
//   hanya nama berkas        → folder terakhir + nama itu
//   defaultPath berisi folder → dipakai apa adanya
'use strict';
const fs = require('fs'), path = require('path');
const hasDir = (p) => /[\\/]/.test(p) || path.isAbsolute(p);

// bagian murni (diuji di tests/dialog-tests.mjs)
function withFolder(opts, base) {
  const o = { ...(opts || {}) }, d = o.defaultPath ? String(o.defaultPath) : '';
  if (!base || (d && hasDir(d))) return o;
  o.defaultPath = d ? path.join(base, d) : base; return o;
}
function folderOf(r, opts) {
  if (!r || r.canceled) return null;
  const p = r.filePath || (r.filePaths && r.filePaths[0]); if (!p) return null;
  return ((opts && opts.properties) || []).includes('openDirectory') ? p : path.dirname(p);
}
// folder di drive jaringan yang terputus bisa membuat pemeriksaan menunggu puluhan detik: dibatasi, dialog tetap langsung muncul
const exists = (p, ms = 600) => Promise.race([fs.promises.stat(p).then(s => s.isDirectory(), () => false), new Promise(r => setTimeout(() => r(false), ms))]);

function install(dialog, app) {
  let last = null, loaded = false; const file = () => path.join(app.getPath('userData'), 'folder-terakhir.json');
  const load = async () => { if (loaded) return; loaded = true; try { last = JSON.parse(await fs.promises.readFile(file(), 'utf8')).dir || null; } catch { } };
  const base = async () => { await load(); if (last && await exists(last)) return last; try { return app.getPath('documents'); } catch { return null; } };
  const keep = (d) => { if (!d || d === last) return; last = d; fs.promises.writeFile(file(), JSON.stringify({ dir: d })).catch(() => { }); };
  for (const k of ['showOpenDialog', 'showSaveDialog']) {
    const asli = dialog[k].bind(dialog);
    dialog[k] = async (...a) => { const o = withFolder(a[a.length - 1], await base()), r = await asli(...a.slice(0, -1), o); keep(folderOf(r, o)); return r; };
  }
}
module.exports = { install, withFolder, folderOf, exists };
