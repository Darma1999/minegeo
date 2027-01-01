// MineGeo Survey — kalibrasi titik: data yang hanya berupa koordinat (X Y Z) disesuaikan ke BM yang benar.
// Geser / geser + putar / geser + putar + skala untuk posisi, geser / bidang miring untuk tinggi. Data asli tidak diubah. Modul murni.
import { hasXY, hasZ, num } from './svcore.js';
import { mapHead, splitCSV } from './svio.js';
import { parseSTR } from './io.js';

export const newCal = () => ({ pts: [], ctl: [], srcs: [], opt: { xy: 'rigid', z: 'shift', tolXY: 30, tolZ: 30 }, over: '' });
export const fixCal = (c) => { const b = newCal(); c = { ...b, ...(c || {}) }; c.opt = { ...b.opt, ...(c.opt || {}) }; for (const k of ['pts', 'ctl', 'srcs']) if (!Array.isArray(c[k])) c[k] = []; return c; };
export const XYM = [['shift', 'Geser saja'], ['rigid', 'Geser + putar (skala tetap 1)'], ['sim', 'Geser + putar + skala']], ZM = [['shift', 'Geser rata'], ['tilt', 'Bidang miring (min. 3 BM)'], ['none', 'Tinggi tidak diubah']];
export const normName = (s) => String(s ?? '').toUpperCase().replace(/[\s\-_.]+/g, '').replace(/(^|[A-Z])0+(?=\d)/g, '$1');
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

// A = [[e, n]] data, B = [[e, n]] benar → { f, k, rot (°, searah jarum jam), s0, dof, … }
export function fitXY(A, B, mode = 'rigid') {
  const n = A.length; if (!n) return null; if (n === 1) mode = 'shift'; const a = [mean(A.map(p => p[0])), mean(A.map(p => p[1]))], b = [mean(B.map(p => p[0])), mean(B.map(p => p[1]))]; let s = 0, c = 0, d2 = 0;
  for (let i = 0; i < n; i++) { const x = A[i][0] - a[0], y = A[i][1] - a[1], X = B[i][0] - b[0], Y = B[i][1] - b[1]; c += x * X + y * Y; s += X * y - Y * x; d2 += x * x + y * y; }
  if (mode !== 'shift' && d2 < 0.01) return null; const t = mode === 'shift' ? 0 : Math.atan2(s, c), k = mode === 'sim' ? Math.hypot(s, c) / d2 : 1, C = k * Math.cos(t), S = k * Math.sin(t), f = (e, m) => { const x = e - a[0], y = m - a[1]; return [b[0] + C * x + S * y, b[1] - S * x + C * y]; };
  const v = A.map((p, i) => { const q = f(p[0], p[1]); return [q[0] - B[i][0], q[1] - B[i][1]]; }), vv = v.reduce((q, w) => q + w[0] ** 2 + w[1] ** 2, 0), dof = 2 * n - { shift: 2, rigid: 3, sim: 4 }[mode];
  return { f, mode, n, k, kFree: d2 > 0.01 && n > 1 ? Math.hypot(s, c) / d2 : null, rot: t * 180 / Math.PI, a, b, d2, v, dof, vv, s0: dof > 0 ? Math.sqrt(vv / dof) : null, max: Math.max(...v.map(w => Math.hypot(...w))) };
}
// D = [[e, n, dz]] → koreksi tinggi
export function fitZ(D, mode = 'shift') {
  const n = D.length; if (!n || mode === 'none') return null; const e0 = mean(D.map(p => p[0])), n0 = mean(D.map(p => p[1])), z0 = mean(D.map(p => p[2])); let b = 0, c = 0, m = 'shift';
  if (mode === 'tilt' && n >= 3) { let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0; for (const [e, q, z] of D) { const x = e - e0, y = q - n0; xx += x * x; xy += x * y; yy += y * y; xz += x * (z - z0); yz += y * (z - z0); } const det = xx * yy - xy * xy, tr = xx + yy; if (tr > 0 && det / (tr * tr) > 1e-4) { b = (xz * yy - yz * xy) / det; c = (yz * xx - xz * xy) / det; m = 'tilt'; } }
  const f = (e, q) => z0 + b * (e - e0) + c * (q - n0), v = D.map(p => f(p[0], p[1]) - p[2]), dof = n - (m === 'tilt' ? 3 : 1), vv = v.reduce((s, x) => s + x * x, 0);
  return { f, mode: m, want: mode, n, z0, b, c, e0, n0, v, dof, s0: dof > 0 ? Math.sqrt(vv / dof) : null, max: Math.max(...v.map(Math.abs)) };
}
const lv = (L, l, t, v) => L.push({ lv: l, t, v });
export function calibrate(cal) {
  const O = cal.opt, tol = Math.max(1e-6, +O.tolXY / 1000 || 0.03), tolZ = Math.max(1e-6, +O.tolZ / 1000 || 0.03), ix = new Map(), dup = new Map(); cal.pts.forEach((p, i) => { const k = normName(p.name); if (!k) return; if (!ix.has(k)) ix.set(k, i); else { const q = cal.pts[ix.get(k)]; if (Math.hypot(q.e - p.e, q.n - p.n) > 0.001 || Math.abs((q.z ?? 0) - (p.z ?? 0)) > 0.001) dup.set(k, (dup.get(k) || 1) + 1); } });
  const rows = cal.ctl.map((c, i) => { const j = ix.get(normName(c.name)), p = j == null ? null : cal.pts[j]; return { i, name: c.name, c, p, dup: dup.get(normName(c.name)) || 0, xy: !!p && hasXY(c) && c.onXY !== false, z: !!p && hasZ(c) && hasZ(p) && c.onZ !== false }; }), X = rows.filter(r => r.xy), msg = [], R = { rows, msg, xy: null, zz: null, n: cal.pts.length, ok: false };
  const fit = (L) => fitXY(L.map(r => [r.p.e, r.p.n]), L.map(r => [+r.c.e, +r.c.n]), O.xy), F = R.xy = X.length ? fit(X) : null;
  if (!cal.pts.length) { lv(msg, 'warn', 'Belum ada titik. Impor dulu berkas koordinatnya.'); return R; } if (cal.pts.filter(p => Math.abs(p.e) <= 180 && Math.abs(p.n) <= 90).length === cal.pts.length && cal.pts.some(p => p.e % 1 && p.n % 1) && cal.pts.some(p => Math.abs(p.e) > 90)) lv(msg, 'bad', 'Koordinatnya terlihat seperti lintang–bujur (derajat). Ubah dulu ke UTM (meter).');
  if (!F && !rows.some(r => r.z)) { lv(msg, 'warn', X.length ? 'BM yang dipakai berada di satu tempat, putaran tidak bisa dihitung' : 'Isi koordinat yang benar untuk minimal satu BM yang namanya ada di data'); return R; } if (X.length && !F) { lv(msg, 'bad', 'BM yang dipakai berada di satu tempat, putaran tidak bisa dihitung'); return R; }
  const at = (p) => (F ? F.f(p.e, p.n) : [p.e, p.n]), ZL = rows.filter(r => r.z), G = R.zz = fitZ(ZL.map(r => [...at(r.p), +r.c.z - r.p.z]), O.z);
  for (const r of rows) if (r.p) { const q = at(r.p); if (hasXY(r.c)) { r.de = q[0] - r.c.e; r.dn = q[1] - r.c.n; r.d = Math.hypot(r.de, r.dn); } if (hasZ(r.c) && hasZ(r.p)) r.dz = r.p.z + (G ? G.f(...q) : 0) - r.c.z; }
  // uji tiap BM: dilepas, dihitung ulang dari BM lain
  const loo = (L, f, set) => { for (const r of L) { const q = L.filter(x => x !== r), w = q.length ? f(q) : null; if (w) set(r, w); } };
  loo(X, fit, (r, w) => { const q = w.f(r.p.e, r.p.n); r.out = Math.hypot(q[0] - r.c.e, q[1] - r.c.n); r.rest = w.dof > 0 ? w.max : null; }); if (G) loo(ZL, (q) => fitZ(q.map(r => [...at(r.p), +r.c.z - r.p.z]), O.z), (r, w) => { r.outZ = r.p.z + w.f(...at(r.p)) - r.c.z; r.restZ = w.dof > 0 ? w.max : null; });
  const find = (L, mx, t, rest, out, key) => { if (!(mx > t)) return; const s = L.filter(r => r[rest] != null && r[rest] <= t && Math.abs(r[out]) > t); if (s.length === 1) { s[0][key] = 'main'; return s; } const c = s.length ? s : L.some(r => r[rest] != null) ? [L.filter(r => r[rest] != null).sort((a, b) => a[rest] - b[rest])[0]] : L; c.forEach(r => { r[key] = 'maybe'; }); return s; };
  if (F) { const s = find(X, F.max, tol, 'rest', 'out', 'bad'); if (F.max > tol) lv(msg, 'bad', s && s.length === 1 ? '{t} tidak cocok dengan BM lain: meleset {d} mm bila dihitung dari BM lain. Periksa koordinat dan namanya, atau matikan.' : 'Sisa selisih BM sampai {m} mm, melebihi batas. Belum bisa ditunjuk pasti BM mana yang salah; tambah BM pemeriksa.', { t: s && s[0]?.name, d: s && s[0] ? Math.round(s[0].out * 1000) : 0, m: Math.round(F.max * 1000) });
    if (F.max > tol && F.mode !== 'sim' && F.n > 2) { const up = F.mode === 'shift' ? ['rigid', 'sim'] : ['sim'], k = up.find(m => { const w = fitXY(X.map(r => [r.p.e, r.p.n]), X.map(r => [+r.c.e, +r.c.n]), m); return w && w.dof > 0 && w.max <= tol; }); if (k) { X.forEach(r => { delete r.bad; }); msg.pop(); lv(msg, 'bad', k === 'rigid' ? 'Geser saja menyisakan {m} mm. Dengan geser + putar semua BM cocok: ganti cara Posisi.' : 'Skala data berbeda dari BM, tersisa {m} mm. Dengan geser + putar + skala semua BM cocok: ganti cara Posisi bila skalanya memang wajar.', { m: Math.round(F.max * 1000) }); } }
    if (F.n === 1) lv(msg, 'warn', 'Hanya 1 BM: titik digeser saja. Putaran dan kesalahan BM tidak bisa diperiksa.'); else if (F.mode === 'sim' && F.n === 2) lv(msg, 'warn', '2 BM dengan skala bebas selalu cocok sempurna: kesalahan BM tidak terlihat. Tambah BM ke-3 atau pakai skala tetap 1.'); else if (F.n === 2) lv(msg, 'warn', '2 BM hanya memeriksa jaraknya. Dengan 3 BM atau lebih, BM yang salah bisa ditunjuk.');
    if (F.kFree && Math.abs(F.kFree - 1) > 5e-4 && F.n > 1) lv(msg, 'warn', 'Skala data terhadap BM {p} ppm. Skala grid UTM biasanya di bawah 500 ppm; periksa satuan dan koordinat BM.', { p: Math.round((F.kFree - 1) * 1e6) });
    if (F.n > 1) { const sw = fitXY(X.map(r => [r.p.n, r.p.e]), X.map(r => [+r.c.e, +r.c.n]), O.xy); R.swap = !!sw && F.max > 1 && sw.max < F.max * 0.1; if (R.swap) lv(msg, 'bad', 'Kolom E dan N di data sepertinya tertukar. Tekan "Tukar E dan N".'); }
  }
  if (G) { const s = find(ZL, G.max, tolZ, 'restZ', 'outZ', 'badZ'); if (G.max > tolZ) lv(msg, 'bad', s && s.length === 1 ? 'Tinggi {t} tidak cocok dengan BM lain: meleset {d} mm. Periksa tingginya, atau matikan kolom Z.' : 'Sisa selisih tinggi BM sampai {m} mm, melebihi batas. Belum bisa ditunjuk pasti BM mana yang salah; tambah BM pemeriksa.', { t: s && s[0]?.name, d: s && s[0] ? Math.round(Math.abs(s[0].outZ) * 1000) : 0, m: Math.round(G.max * 1000) }); if (G.want === 'tilt' && G.mode !== 'tilt') lv(msg, 'warn', 'Bidang miring perlu minimal 3 BM bertinggi yang tidak segaris; sementara tinggi digeser rata'); else if (G.mode === 'tilt' && !G.dof) lv(msg, 'warn', 'Bidang miring dari 3 BM selalu cocok sempurna: kesalahan tinggi tidak terlihat. Tambah BM ke-4.'); else if (G.n === 1) lv(msg, 'warn', 'Hanya 1 BM bertinggi: tinggi digeser rata, kesalahannya tidak bisa diperiksa'); }
  else if (O.z !== 'none' && cal.pts.some(hasZ)) lv(msg, 'warn', 'Tinggi tidak diubah: belum ada BM yang tingginya diisi');
  for (const r of rows) if (r.dup) lv(msg, 'warn', 'Nama {t} dipakai {n} titik berbeda di data; yang dipakai titik pertama', { t: r.name, n: r.dup }); const lost = rows.filter(r => !r.p && r.name).map(r => r.name); if (lost.length) lv(msg, 'warn', 'BM tanpa pasangan di data: {t}. Samakan namanya.', { t: lost.slice(0, 8).join(', ') });
  // jangkauan: jauh di luar BM, galat putaran membesar
  const rad = F && F.n > 1 ? Math.max(...X.map(r => Math.hypot(r.p.e - F.a[0], r.p.n - F.a[1]))) : 0, sig = F && F.s0 != null && F.n > 1 ? (e, n) => F.s0 * Math.sqrt(1 / F.n + (F.mode === 'shift' ? 0 : ((e - F.a[0]) ** 2 + (n - F.a[1]) ** 2) / F.d2)) : null; let far = 0, mxS = 0;
  R.sig = sig; R.out = cal.pts.map((p) => { const q = at(p), z = hasZ(p) ? +p.z + (G ? G.f(...q) : 0) : null; if (rad && Math.hypot(p.e - F.a[0], p.n - F.a[1]) > 1.5 * rad) far++; if (sig) mxS = Math.max(mxS, sig(p.e, p.n)); return { e: q[0], n: q[1], z }; }); R.far = far; R.maxSig = sig ? mxS : null;
  if (far) lv(msg, 'warn', '{n} titik berada jauh di luar area BM: di sana ketelitiannya turun. Tambah BM di dekatnya.', { n: far });
  R.ok = true; R.checked = !!((F && F.dof > 0) || (G && G.dof > 0)); R.st = msg.some(m => m.lv === 'bad') ? 'bad' : R.checked ? 'ok' : 'free'; return R;
}
// pasangkan otomatis: titik data yang bernama sama dengan titik berkoordinat benar
export function autoPair(cal, list) { const have = new Set(cal.ctl.map(c => normName(c.name))), data = new Map(cal.pts.map(p => [normName(p.name), p.name])); let n = 0; for (const p of list) { const k = normName(p.name); if (!k || have.has(k) || !data.has(k) || (!hasXY(p) && !hasZ(p))) continue; cal.ctl.push({ name: data.get(k), e: hasXY(p) ? +p.e : null, n: hasXY(p) ? +p.n : null, z: hasZ(p) ? +p.z : null, onXY: true, onZ: true }); have.add(k); n++; } return n; }

// ---------- pembaca titik ----------
export const ORDER = [['P,E,N,Z,D', 'Nama, E (X), N (Y), Z, kode'], ['P,N,E,Z,D', 'Nama, N (Y), E (X), Z, kode'], ['E,N,Z,D', 'E (X), N (Y), Z, kode'], ['N,E,Z,D', 'N (Y), E (X), Z, kode']];
const fin = (s) => { const v = num(s); return isFinite(v) ? v : null; };
export function guessOrder(rows) {   // tanpa kepala kolom: tebak dari isi; null = bukan tabel koordinat
  const R = rows.filter(r => r.filter(c => fin(c) != null).length >= 2).slice(0, 200); if (!R.length) return null; const isN = (j) => R.filter(r => fin(r[j]) != null).length > R.length * 0.9, avg = (j) => mean(R.map(r => Math.abs(fin(r[j]) || 0)));
  const named = !isN(0) || (isN(3) && isN(1) && isN(2) && R.every(r => /^\d{1,7}$/.test(String(r[0]).trim())) && avg(1) > 1000); const a = named ? 1 : 0; if (!isN(a) || !isN(a + 1)) return null; const x = avg(a), y = avg(a + 1), sw = x > 1e6 && y < 1e6 && y > 1e5; return { order: (named ? 'P,' : '') + (sw ? 'N,E' : 'E,N') + ',Z,D', sure: (x > 1e5 && x < 1e6 && y > 1e6) || sw, sample: R.slice(0, 3).map(r => r.slice(0, 5).join('   ')) };
}
export function rowsToPts(rows, order) { const k = order.split(','), at = (r, c) => { const i = k.indexOf(c); return i < 0 ? '' : r[i] ?? ''; }, out = []; let bad = 0; for (const r of rows) { if (!r.some(c => String(c ?? '').trim())) continue; const e = fin(at(r, 'E')), n = fin(at(r, 'N')); if (e == null || n == null) { bad++; continue; } out.push({ name: String(at(r, 'P')).trim(), e, n, z: fin(at(r, 'Z')), code: String(at(r, 'D') ?? '').trim() }); } return { pts: out, bad }; }
export function headPts(rows) {   // tabel berkepala kolom; null bila kepalanya tidak ada
  for (let i = 0; i < Math.min(40, rows.length); i++) { const m = mapHead(rows[i] || []); if (m.e == null || m.n == null) continue; const nm = m.pt ?? m.to, out = []; let bad = 0; for (const r of rows.slice(i + 1)) { if (!r || !r.some(c => String(c ?? '').trim())) continue; const e = fin(r[m.e]), n = fin(r[m.n]); if (e == null || n == null) { if (nm != null && String(r[nm] ?? '').trim() && (m.z == null || fin(r[m.z]) == null)) bad++; else if (nm != null && m.z != null && fin(r[m.z]) != null && String(r[nm] ?? '').trim()) out.push({ name: String(r[nm]).trim(), e: null, n: null, z: fin(r[m.z]), code: '' }); continue; } out.push({ name: nm == null ? '' : String(r[nm] ?? '').trim(), e, n, z: m.z == null ? null : fin(r[m.z]), code: m.code == null ? '' : String(r[m.code] ?? '').trim() }); } return { pts: out, bad }; }
  return null;
}
export function strPts(text, name) {   // string Surpac: garis tetap garis setelah dikalibrasi
  const out = []; let g = 0; for (const l of parseSTR(text, name).layers) for (const it of l.items) { const line = it.type === 'line'; if (line) g++; it.pts.forEach((p, i) => out.push({ name: String(p[3] || '').split(',')[0].trim(), e: p[0], n: p[1], z: p[2], code: '', sn: it.sn, ...(line ? { g, cl: it.closed ? 1 : 0 } : {}) })); } return out;
}
// hasil baca satu berkas: { pts, ctl (lembar BM), ask (perlu tanya urutan kolom), rows }
const isBM = (n) => /\b(bm|benar|kontrol|control|ikat|correct)\b/i.test(n);
export function readPts(name, src) {
  if (src.sheets) { const o = { pts: [], ctl: [], bad: 0 }; let raw = null; for (const s of src.sheets) { if (/petunjuk|contoh|instructions|example/i.test(s.name)) continue; const h = headPts(s.rows); if (h) { const k = isBM(s.name) && src.sheets.length > 1 ? 'ctl' : 'pts'; o[k].push(...h.pts.filter(p => k === 'ctl' || p.e != null)); o.bad += h.bad; } else if (!raw && guessOrder(s.rows)) raw = s.rows; } if (!o.pts.length && !o.ctl.length && raw) return { ask: guessOrder(raw), rows: raw }; return o; }
  const t = src.text; if (/\.str$/i.test(name)) return { pts: strPts(t, name), ctl: [], bad: 0 }; const rows = splitCSV(t), h = headPts(rows); if (h && h.pts.length) return { pts: h.pts.filter(p => p.e != null), zOnly: h.pts.filter(p => p.e == null), ctl: [], bad: h.bad }; const g = guessOrder(rows); return g ? { ask: g, rows } : { pts: [], ctl: [], bad: 0 };
}
export function addPts(cal, src, list) { const n0 = cal.pts.length, g0 = cal.pts.reduce((m, p) => Math.max(m, p.g || 0), 0); cal.srcs.push({ name: src, n: list.length }); cal.pts = cal.pts.concat(list.map((p, i) => ({ ...p, name: p.name || String(n0 + i + 1), ...(p.g ? { g: p.g + g0 } : {}) }))); return list.length; }

// ---------- keluaran ----------
export function calLayers(cal, R, pre, tr = (s) => s) {
  const g = new Map(), P = [], D = new Set(cal.ctl.map(c => normName(c.name))); cal.pts.forEach((p, i) => { const q = R.out[i], v = [q.e, q.n, q.z ?? 0, [p.name, p.code].filter(Boolean).join(' ')]; if (p.g) { let L = g.get(p.g); if (!L) g.set(p.g, L = { type: 'line', sn: p.sn || 1, closed: !!p.cl, pts: [] }); L.pts.push(p.cl || /\D/.test(p.name) ? v : [v[0], v[1], v[2], '']); } else P.push([p.sn || 1, v]); });
  const by = new Map(); for (const [sn, v] of P) { if (!by.has(sn)) by.set(sn, { type: 'points', sn, pts: [] }); by.get(sn).pts.push(v); } const L = [{ name: `${pre} ${tr('terkalibrasi')}`.trim(), color: '#34d399', items: [...g.values(), ...by.values()] }], B = cal.ctl.filter(c => hasXY(c) && D.has(normName(c.name))); if (B.length) L.push({ name: `${pre} BM`.trim(), color: '#facc15', items: [{ type: 'points', sn: 1, pts: B.map(c => [+c.e, +c.n, hasZ(c) ? +c.z : 0, c.name]) }] }); return L;
}
export function calCSV(cal, R) { const f = (v, d = 4) => (v == null ? '' : v.toFixed(d)), q = (s) => (/[",\n]/.test(s) ? `"${String(s).replace(/"/g, '""')}"` : s); return '\ufeff' + ['PT,E,N,Z,CODE,E_ASLI,N_ASLI,Z_ASLI'].concat(cal.pts.map((p, i) => { const o = R.out[i]; return [q(p.name), f(o.e), f(o.n), f(o.z), q(p.code || ''), f(p.e), f(p.n), f(p.z)].join(','); })).join('\r\n') + '\r\n'; }
export function calScene(cal, R) {   // peta: hasil kalibrasi (bila belum terhitung, data asli)
  const D = new Set(cal.ctl.map(c => normName(c.name))), step = Math.max(1, Math.ceil(cal.pts.length / 20000)), pos = (i) => (R.ok ? R.out[i] : cal.pts[i]), pts = [], lines = []; cal.pts.forEach((p, i) => { if (i % step || D.has(normName(p.name))) return; const q = pos(i); lines.push({ x0: q.e, y0: q.n, x1: q.e, y1: q.n, r: 'S', ids: [], name: p.name, from: '', key: i, z: q.z, code: p.code });  });
  for (const r of R.rows) if (r.p && hasXY(r.c) && R.ok) pts.push({ k: r.name, x: +r.c.e, y: +r.c.n, z: hasZ(r.c) ? +r.c.z : null, desc: r.p.code || '', st: r.bad === 'main' || r.badZ === 'main' ? 'bad' : r.bad || r.badZ ? 'cek' : !r.xy && !r.z ? 'no' : 'fix' }); else if (r.p) pts.push({ k: r.name, x: r.p.e, y: r.p.n, z: r.p.z ?? null, desc: r.p.code || '', st: 'no' }); return { pts, lines, local: false };
}
const h = (v) => ({ v, s: 'head' }), I = (s = 'in') => ({ v: '', s });
export function calTemplate(n = 500, tr = (s) => s) {
  const pet = [tr('CARA MENGISI'), '', tr('1. Lembar "Titik data": salin koordinat titik yang akan dikalibrasi (Titik, E, N, Z, Kode). Titik BM yang ikut terukur harus ada di sini juga.'), tr('2. Lembar "BM benar": koordinat BM yang dianggap benar. Nama harus sama dengan nama di lembar "Titik data".'), tr('3. Minimal 2 BM untuk memutar, 3 BM atau lebih supaya BM yang salah bisa ditunjuk.'), tr('4. Satuan meter (UTM atau lokal), bukan derajat lintang–bujur.'), '', tr('Setelah selesai: MineGeo → menu Survey → Kalibrasi titik → Impor titik.')];
  const sheet = (name, title, sub, H, m) => ({ name, rows: [[{ v: title, s: 'title' }], [{ v: sub, s: 'sub' }], H.map(x => h(tr(x))), ...Array.from({ length: m }, () => [I(), I('in3'), I('in3'), I('in3'), I()])], cols: [16, 16, 16, 12, 26], freeze: 'A4', merges: ['A1:E1', 'A2:E2'], heights: { 2: 30 } });
  return [{ name: tr('Petunjuk'), rows: pet.map((t, i) => [{ v: t, s: i ? 'note' : 'title' }]), cols: [120], grid: false, portrait: true }, sheet(tr('Titik data'), tr('TITIK YANG AKAN DIKALIBRASI'), tr('Isi kolom kuning. Termasuk BM sebagaimana tercatat di data ini.'), ['Titik', 'E', 'N', 'Z', 'Kode'], n), sheet(tr('BM benar'), tr('KOORDINAT BM YANG BENAR'), tr('Z boleh kosong bila tingginya tidak diketahui.'), ['Titik', 'E', 'N', 'Z', 'Keterangan'], 50)];
}
