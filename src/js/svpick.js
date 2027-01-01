// MineGeo Survey — seleksi titik di peta: koordinat, elevasi, deskripsi, panjang baseline, dan semua selisihnya. Hitungan murni, tanpa DOM.
import { D2R } from './svnet.js';

/* titik yang bisa dipilih: titik jaringan (p:nama) dan ujung bidikan situasi (d:…). Nama situasi boleh kembar, jadi kuncinya bukan nama. */
export function nodesOf(sc) {
  const m = new Map(); for (const p of sc.pts) m.set('p:' + p.k, { id: 'p:' + p.k, k: p.k, x: p.x, y: p.y, z: p.z ?? null, desc: p.desc || '', note: p.note || '', ce: p.ce ?? null, net: true });
  for (const l of sc.lines) if (l.r === 'S') { const id = 'd:' + (l.key ?? `${l.from}|${l.name}|${l.ids[0] ?? ''}`); m.set(id, { id, k: l.name, x: l.x1, y: l.y1, z: l.z ?? null, desc: l.code || '', note: '', ce: null, net: false }); } return m;
}
// selisih a → b dari koordinat; azimut grid searah jarum jam dari utara
export function legOf(a, b) {
  const de = b.x - a.x, dn = b.y - a.y, d = Math.hypot(de, dn), dz = a.z != null && b.z != null ? b.z - a.z : null;
  return { a, b, de, dn, d, dz, az: d > 1e-6 ? (Math.atan2(de, dn) / D2R + 360) % 360 : null, sd: dz == null ? null : Math.hypot(d, dz), grade: dz == null || d < 1e-6 ? null : dz / d * 100 };
}
/* ids = urutan pilihan. o.meas(a, b) → { d, dz } hasil ukur lapangan antara dua titik (nama) atau null; o.sf(e, z) = skala lapangan → grid */
export function pickInfo(N, ids, o = {}) {
  const pts = ids.map(i => N.get(i)).filter(Boolean), legs = [];
  for (let i = 1; i < pts.length; i++) {
    const g = legOf(pts[i - 1], pts[i]), q = g.a.net && g.b.net && o.meas ? o.meas(g.a.k, g.b.k) : null; if (q && q.d != null) { g.md = q.d; g.dd = q.d - g.d; } if (q && q.dz != null) { g.mz = q.dz; g.ddz = g.dz == null ? null : q.dz - g.dz; }
    if (o.sf) { const k = o.sf((g.a.x + g.b.x) / 2, ((g.a.z || 0) + (g.b.z || 0)) / 2); if (k > 0 && Math.abs(k - 1) > 1e-9) g.gd = g.d / k; } legs.push(g);
  }
  return { pts, legs, sum: legs.length > 1 ? legs.reduce((s, g) => s + g.d, 0) : null, direct: legs.length > 1 && pts[0] !== pts[pts.length - 1] ? legOf(pts[0], pts[pts.length - 1]) : null };
}
// klik titik = masuk / keluar pilihan; klik garis = kedua ujungnya ikut terpilih (yang sudah terpilih tidak dilepas)
export const toggle = (ids, id) => (ids.includes(id) ? ids.filter(x => x !== id) : ids.concat(id));
export const addAll = (ids, more) => [...new Set(ids.concat(more))];
// dua tabel untuk ditempel di Excel: titik, lalu baseline. t = penerjemah, ang = penulis sudut
export function pickTSV(R, t, ang) {
  const f = (v, d = 3) => (v == null || !isFinite(v) ? '' : (+v).toFixed(d)), L = [[t('Titik'), 'E (m)', 'N (m)', 'Z (m)', t('Deskripsi')], ...R.pts.map(p => [p.k, f(p.x), f(p.y), f(p.z), p.desc])];
  if (R.legs.length) L.push([], [t('Dari'), t('Ke'), t('Jarak datar (m)'), t('Azimut'), 'ΔE (m)', 'ΔN (m)', 'ΔZ (m)', t('Jarak miring (m)'), t('Kemiringan (%)'), t('Jarak hasil ukur (m)'), t('Selisih jarak (mm)'), t('ΔZ hasil ukur (m)'), t('Selisih ΔZ (mm)')], ...R.legs.concat(R.direct || []).map(g => [g.a.k, g.b.k, f(g.d), g.az == null ? '' : ang(g.az), f(g.de), f(g.dn), f(g.dz), f(g.sd), f(g.grade, 2), f(g.md), f(g.dd == null ? null : g.dd * 1000, 1), f(g.mz), f(g.ddz == null ? null : g.ddz * 1000, 1)]));
  return L.map(r => r.map(c => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
}
