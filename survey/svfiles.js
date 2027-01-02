// MineGeo Survey — daftar project di komputer: ringkasan isi berkas .mgsv / .mgs yang pernah dibuka dan yang ditemukan di folder.
// Hanya membaca; tidak pernah mengubah, memindah, atau menghapus berkas.
const fs = require('fs');
const path = require('path');
const isPrj = (n) => /\.mgsv?$/i.test(n), SKIP = /^(\.|node_modules$|appdata$|library$|\$recycle|system volume)/i;
const key = (p) => String(p).replace(/\\/g, '/').toLowerCase();

// cari berkas proyek sampai kedalaman tertentu, dibatasi jumlah folder dan waktunya supaya jendela tidak tertahan
async function find(dirs, { depth = 4, maxDir = 4000, ms = 4000 } = {}) {
  const out = new Map(), seen = new Set(), end = Date.now() + ms; let q = dirs.filter(Boolean).map(d => [d, 0]);
  while (q.length && seen.size < maxDir && Date.now() < end) {
    const part = q.splice(0, 16), next = await Promise.all(part.map(async ([d, n]) => {
      if (seen.has(key(d))) return []; seen.add(key(d)); let L = []; try { L = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return []; }
      const sub = []; for (const e of L) { const p = path.join(d, e.name); if (e.isFile() && isPrj(e.name)) out.set(key(p), p); else if (e.isDirectory() && n < depth && !SKIP.test(e.name)) sub.push([p, n + 1]); } return sub;
    })); q = q.concat(next.flat());
  }
  return [...out.values()];
}
// ringkasan satu berkas: cukup untuk mengenali proyeknya tanpa membukanya
async function info(p) {
  const r = { path: p, name: path.basename(p).replace(/\.mgsv?$/i, '') }; let st; try { st = await fs.promises.stat(p); } catch { return { ...r, miss: true }; }
  r.t = st.mtimeMs; if (!st.isFile() || st.size > 200e6) return { ...r, bad: true };
  try {
    const j = JSON.parse(await fs.promises.readFile(p, 'utf8')); if (!j || !/^MineGeo Survey/.test(j.app || '')) return { ...r, bad: true };
    const n = (x) => (Array.isArray(x) ? x.length : 0), T = j.trav || {}; return { ...r, title: String(j.name || ''), nSet: n(j.setups), nObs: n(j.obs), nLv: n(j.level && j.level.slags), nKal: n(j.cal && j.cal.pts), nBm: (Array.isArray(j.points) ? j.points : []).filter(q => q && q.ctl && !q.off).length, ctl: String(T.ctl || 'auto'), ls: T.view === 'ls', net: !!T.net, ses: n(j.join && j.join.ses) };
  } catch { return { ...r, bad: true }; }
}
// paths = pernah dibuka (tetap dilaporkan walau berkasnya sudah tidak ada); dirs = folder yang dicari
async function projects({ paths = [], dirs = [], max = 200, ...o } = {}) {
  const known = new Map(paths.filter(p => typeof p === 'string' && isPrj(p)).map(p => [key(p), p])), L = (await find(dirs.filter(d => typeof d === 'string' && path.isAbsolute(d)), o)).filter(p => !known.has(key(p))), all = [...known.values()];
  const T = await Promise.all(L.map(async p => { try { return [p, (await fs.promises.stat(p)).mtimeMs]; } catch { return [p, 0]; } })); all.push(...T.sort((a, b) => b[1] - a[1]).slice(0, max).map(q => q[0]));
  const out = []; for (let i = 0; i < all.length; i += 8) out.push(...await Promise.all(all.slice(i, i + 8).map(info))); return out.filter(r => !r.bad || known.has(key(r.path)));
}
module.exports = { find, info, projects, isPrj };
