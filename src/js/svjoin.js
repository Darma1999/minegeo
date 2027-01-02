// MineGeo Survey — menggabungkan beberapa proyek (sesi ukur) menjadi satu jaringan: nama titik dicocokkan menurut posisinya,
// titik irisan dijadikan tetap / tetap dengan toleransi / dihitung ulang, lalu semuanya diratakan bersama. Modul murni.
import * as C from './svcore.js';
import { calc } from './svcalc.js';
import { pairOf } from './svbm.js';

export const MODES = [['hitung', 'Dihitung ulang'], ['tetap', 'Tetap'], ['tol', 'Tetap dengan toleransi'], ['beda', 'Bukan titik yang sama']];
export const MATCH = { sama: 'Cocok', geser: 'Selisih besar', nama: 'Hanya dicocokkan menurut nama', beda: 'Nama sama, posisi berbeda', mirip: 'Posisi sama, nama berbeda', manual: 'Dipasangkan sendiri' };
const SET = ['sfMode', 'sf', 'geoid', 'zone', 'south', 'k', 'curv', 'sh', 'cw'], ACC = ['sHz', 'sV', 'sD', 'ppm', 'ci', 'ct'], R5 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 1e5) / 1e5);
const fin = (v) => v != null && v !== '' && isFinite(v), xy = (c) => !!c && fin(c.e) && fin(c.n), nn = (v) => (fin(v) ? +v : null), pos = (c) => ({ e: nn(c.e), n: nn(c.n), z: nn(c.z), s: c.s || 0, sz: c.sz || 0 });
const sigOf = (stn, o) => (o.hz != null && (o.sd != null || o.hd != null) ? [stn, o.to, o.hz.toFixed(6), (o.v ?? 0).toFixed(6), (o.sd ?? o.hd).toFixed(4)].join('|') : ''), slagSig = (s) => [s.from, s.to, s.b?.bt, s.m?.bt, s.b2, s.m2, s.dh].join('|');

// ---------- satu sesi: apa saja titiknya dan di mana letaknya menurut hitungan sesi itu sendiri ----------
export function session(P, name) {
  P = C.fixProject(P); const m = calc(P), o2 = m.trav.opt || {}, az2 = o2.hold === 'az' ? pairOf(P, o2) : ''; if (az2) P = { ...P, points: P.points.map(p => (p.name === az2 && !p.bmu ? { ...p, bmu: 'az' } : p)) };   // azimut saja ikut ke gabungan
  const stn = C.setupNames(P), free = new Set(P.setups.filter(s => s.free || !String(s.stn || '').trim()).map(s => stn[s.id])), K = {}, D = {}, ctl = {}, net = new Set();
  for (const p of P.points) if (!p.off) { if (p.ctl) ctl[p.name] = p; net.add(p.name); if (xy(p) || fin(p.z)) K[p.name] = pos(p); }
  const F = m.fin.C, R = m.red.length ? m.red : [], all = new Set(R.flatMap(g => [g.from, g.to])); for (const s of P.setups) if (!s.free && stn[s.id]) net.add(stn[s.id]); for (const k of all) net.add(k);
  for (const a of P.azs) { net.add(a.from); net.add(a.to); } const tp = C.globs(P.set.lev.scoped); for (const s of P.level.slags) if (s.kind !== 'D') for (const k of [s.from, s.to]) if (k && !tp.some(r => r.test(k))) net.add(k);
  for (const [k, c] of Object.entries(F)) if (xy(c)) K[k] = { ...pos(c), s: c.st ? Math.hypot(c.st.se || 0, c.st.sn || 0) / Math.SQRT2 : 0, sz: c.st?.sz || 0 }; if (m.fin.Z) for (const [k, z] of Object.entries(m.fin.Z)) if (!K[k]) K[k] = pos({ z });
  // tanpa titik ikat yang cukup: bentuknya tetap diketahui dari jaringan bebas, letaknya belum
  let local = false, det = m.det.pts; if (R.length && [...all].filter(k => xy(F[k])).length < all.size / 2 && m.free.ok) { local = true; const Q = {}; for (const [k, p] of Object.entries(m.free.pts)) if (!m.free.B.net.pts[k]?.noXY) Q[k] = { e: p.e, n: p.n, z: m.free.B.net.pts[k]?.noZ ? null : p.z }; for (const k in Q) K[k] = { ...pos(Q[k]), s: 0, sz: 0 }; det = C.details(P, Q, m.free, m.red).pts; }
  for (const d of det) if (!net.has(d.name) && xy(d)) (D[d.name] || (D[d.name] = [])).push(pos(d)); for (const o of P.obs) if (o.role === 'S' && !net.has(o.to) && !D[o.to]) D[o.to] = [];
  for (const k of free) net.delete(k); const dt = P.obs.map(o => o.date).concat(P.setups.map(s => s.date)).filter(Boolean).sort()[0] || P.date || '';
  return { P, name: name || P.name || '', date: String(dt).slice(0, 10), C: K, D, net, free, ctl, stn, local, use: m.fin.use, raw: P.obs.length + P.level.slags.length > 0, nSet: P.setups.length, nObs: P.obs.length, nSlag: P.level.slags.length };
}
// sesi yang meminjam titik hasil sesi lain sebagai titik ikat diletakkan sesudahnya; selain itu urutannya dibiarkan
export function order(S) {
  const gives = (a, k) => a.net.has(k) && !a.ctl[k] && a.raw, L = S.slice();
  for (let t = 0, i = 0; i < L.length && t < S.length * S.length; t++) {
    const need = Object.keys(L[i].ctl).filter(k => !L.slice(0, i).some(a => a.net.has(k))), j = L.findIndex((a, q) => q > i && need.some(k => gives(a, k)) && !Object.keys(a.ctl).some(k => gives(L[i], k)));
    if (j < 0) i++; else L.splice(i, 0, L.splice(j, 1)[0]);
  } return L;
}

// putar + geser tanpa skala dari pasangan titik; titik yang tidak cocok dibuang
function rigid(A) {
  const n = Math.min(A.length, 60); let best = null; const near = (f) => A.filter(q => { const p = f(q.a); return Math.hypot(p[0] - q.b.e, p[1] - q.b.n) <= 0.15; }), mk = (L) => { const k = L.length, m = (g) => L.reduce((s, q) => s + g(q), 0) / k, ae = m(q => q.a.e), an = m(q => q.a.n), be = m(q => q.b.e), bn = m(q => q.b.n); let c = 0, s = 0; for (const q of L) { const x = q.a.e - ae, y = q.a.n - an, u = q.b.e - be, v = q.b.n - bn; c += x * u + y * v; s += x * v - y * u; } const h = Math.hypot(c, s) || 1, co = c / h, si = s / h; return (p) => [be + co * (p.e - ae) - si * (p.n - an), bn + si * (p.e - ae) + co * (p.n - an)]; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = A[i], b = A[j], da = Math.hypot(a.a.e - b.a.e, a.a.n - b.a.n), db = Math.hypot(a.b.e - b.b.e, a.b.n - b.b.n); if (da < 1 || Math.abs(da - db) > Math.max(0.05, da / 2000)) continue; const f = mk([a, b]), L = near(f); if (L.length >= 2 && (!best || L.length > best.length)) best = L; }
  if (!best) return null; const f = mk(best), z = best.filter(q => q.a.z != null && q.b.z != null).map(q => q.b.z - q.a.z).sort((a, b) => a - b), dz = z.length ? z[z.length >> 1] : null; return { n: best.length, f: (c) => { if (!xy(c)) return { ...c, z: dz == null ? null : c.z }; const p = f(c); return { ...c, e: p[0], n: p[1], z: c.z == null || dz == null ? null : c.z + dz }; } };
}

// ---------- rencana penggabungan ----------
// o.pts[kunci] = { mode, ref, s }, o.pairs = [{ k, nm, to }] (titik sama beda nama), o.lepas[k] = titik ikat sesi k tidak dipakai
export function plan(S, o = {}) {
  const O = { pts: o.pts || {}, pairs: o.pairs || [], lepas: o.lepas || {} }, CF = +S[0]?.P.set.tol.conflict || 0.5, G = new Map(), warn = [], raw = new Set(S.flatMap(s => [...s.net, ...Object.keys(s.D)])), hash = new Map(), sig = new Set(), ssig = new Set(), ren = [], ses = [], rows = []; let nD = 0;
  const uniq = (nm, k) => { let t = `${nm}-S${k + 1}`, i = 2; while (raw.has(t) || G.has(t)) t = `${nm}-S${k + 1}_${i++}`; return t; };
  S.forEach((s, k) => {
    // data yang sama persis dengan sesi sebelumnya (proyek lanjutan dari salinan proyek lama) tidak dihitung dua kali
    const src = new Map(s.P.sources.map(q => [q.id, q])), dup = new Set(), ds = new Set(), nS = new Set(), nL = new Set(); let edited = 0;
    for (const b of s.P.obs) { const g = sigOf(s.stn[b.set], b), h = src.get(b.src)?.hash; if (g && sig.has(g)) dup.add(b.id); else if (h && hash.has(h)) { dup.add(b.id); edited++; } else if (g) nS.add(g); }
    for (const q of s.P.level.slags) { const g = slagSig(q), h = src.get(q.src)?.hash; if (ssig.has(g) || (h && hash.has(h))) ds.add(q.id); else nL.add(g); } nS.forEach(g => sig.add(g)); nL.forEach(g => ssig.add(g)); for (const q of s.P.sources) if (q.hash && !hash.has(q.hash)) hash.set(q.hash, k);
    const live = new Set(Object.keys(s.ctl)), lx = new Set(); for (const b of s.P.obs) if (!dup.has(b.id) && b.role !== 'X') { live.add(b.to); lx.add(b.to); const n = s.stn[b.set]; live.add(n); lx.add(n); } for (const q of s.P.level.slags) if (!ds.has(q.id)) { live.add(q.from); live.add(q.to); } for (const a of s.P.azs) { live.add(a.from); live.add(a.to); } if (!s.raw) for (const p of s.P.points) live.add(p.name);
    // sistem koordinat sesi ini dibanding gabungan sesi sebelumnya
    const pair = new Map(O.pairs.filter(q => q.k === k && G.has(q.to)).map(q => [q.nm, q.to])), com = [...s.net].map(nm => ({ nm, a: s.C[nm], b: G.get(pair.get(nm) || nm) })).filter(q => q.b && q.b.net && xy(q.a) && xy(q.b.c)).map(q => ({ a: q.a, b: q.b.c })), close = com.filter(q => Math.hypot(q.a.e - q.b.e, q.a.n - q.b.n) <= CF).length;
    const T = k && (s.local || (com.length > 1 && !close)) ? rigid(com) : null, kind = !k ? 'awal' : T ? 'putar' : s.local ? (com.length > 1 ? 'tak' : 'lokal') : 'sama', lepas = !s.local && (O.lepas[k] ?? kind === 'putar'), at = (c) => (!c ? null : T ? T.f(c) : s.local && k ? { ...c, e: null, n: null, z: null } : c), N = ren[k] = {}, mine = new Set();
    const put = (nm, g, c, net) => { N[nm] = g; mine.add(g); const q = G.get(g); if (!q) G.set(g, { c, net, org: nm, mem: [{ k, nm, c }] }); else { q.mem.push({ k, nm, c }); q.net = q.net || net; if (!xy(q.c) && xy(c)) q.c = c; } };
    const far = (c, g) => { const b = g.c, q = xy(c) && xy(b) ? Math.hypot(c.e - b.e, c.n - b.n) : null, z = c && b && c.z != null && b.z != null ? c.z - b.z : null; return { d: q, dz: z, s: c && b ? Math.hypot(c.s || 0, b.s || 0) : 0, sz: c && b ? Math.hypot(c.sz || 0, b.sz || 0) : 0 }; };
    const grade = (f, net) => (f.d != null ? (f.d > CF ? 'beda' : f.d > Math.max(0.01, 3 * f.s) || (f.dz != null && Math.abs(f.dz) > Math.max(0.01, 3 * f.sz)) ? 'geser' : 'sama') : !net ? 'beda' : f.dz == null ? 'nama' : Math.abs(f.dz) > 1 ? 'beda' : Math.abs(f.dz) > Math.max(0.01, 3 * f.sz) ? 'geser' : 'sama');
    for (const nm of [...s.net, ...Object.keys(s.D)]) {
      if (!live.has(nm) || N[nm]) continue; const net = s.net.has(nm), c = at(net ? s.C[nm] : s.D[nm][0]), L = [...G].filter(([g, q]) => q.org === nm && !mine.has(g)).map(([g, q]) => ({ g, q, f: far(c, q) })).sort((a, b) => (a.f.d ?? 1e9) - (b.f.d ?? 1e9)); let x = L[0], st, key;
      if (pair.has(nm)) { const g = pair.get(nm); x = { g, q: G.get(g), f: far(c, G.get(g)) }; st = 'manual'; key = `g|${g}`; }
      else if (x) { st = grade(x.f, net && x.q.net); key = st === 'beda' ? `c|${k}|${nm}` : `g|${x.g}`; }
      else if (net && xy(c)) { const y = [...G].filter(([g, q]) => q.net && !mine.has(g) && !s.net.has(g)).map(([g, q]) => ({ g, q, f: far(c, q) })).filter(q => q.f.d != null && q.f.d <= 0.05 && Math.abs(q.f.dz || 0) <= 0.1).sort((a, b) => a.f.d - b.f.d)[0]; if (y) { x = y; st = 'mirip'; key = `m|${k}|${nm}`; } }
      if (!x) { put(nm, G.has(nm) ? uniq(nm, k) : nm, c, net); continue; }
      const sep = st === 'beda' || st === 'mirip', both = net && x.q.net, want = O.pts[key]?.mode, same = sep ? !!want && want !== 'beda' : want !== 'beda' || (st !== 'manual' && !both), new_ = st === 'mirip' ? nm : uniq(nm, k);
      if (same && (both || !sep)) put(nm, x.g, c, net); else { put(nm, new_, c, net); if (!both) nD++; }
      if (both || (!sep && (net || x.q.net))) { const r0 = rows.find(r => r.key === key), me = { k, nm, c, ...x.f, st }; if (r0) r0.mem.push(me); else rows.push({ key, g: x.g, sep, mem: [{ ...x.q.mem[0] }, me] }); }
    }
    ses.push({ k, name: s.name || `S${k + 1}`, kind, lepas, dup, ds, edited, local: s.local, nTie: T ? T.n : 0, at, lx });
  });
  // perlakuan tiap titik irisan
  const OK = ['sama', 'manual', 'nama', 'mirip', 'geser', 'beda'];
  for (const r of rows) {
    const w = O.pts[r.key] || {}, f = r.mem[0], own = !ses[f.k].lepas ? S[f.k].ctl[f.nm] || (!S[f.k].raw && S[f.k].P.points.find(p => p.name === f.nm)) || null : null; r.st = r.mem.slice(1).map(q => q.st).sort((a, b) => OK.indexOf(b) - OK.indexOf(a))[0]; r.own = own ? { k: f.k, e: nn(own.e), n: nn(own.n), z: nn(own.z), ctl: own.ctl || (xy(own) ? 'XY' : '') + (fin(own.z) ? 'Z' : ''), sxy: +own.sxy || 0, sz: +own.sz || 0, ...(own.bmu ? { bmu: own.bmu } : {}) } : null;
    const has = r.mem.filter(q => q.c && (xy(q.c) || q.c.z != null)); r.def = r.sep ? 'beda' : r.own && r.own.bmu !== 'cek' ? 'tetap' : 'hitung'; r.mode = w.mode || r.def; if ((r.mode === 'tetap' || r.mode === 'tol') && !has.length) r.mode = 'hitung'; r.refs = has.map(q => q.k); r.ref = r.refs.includes(w.ref) ? w.ref : r.refs[0] ?? f.k; r.s = +w.s > 0 ? +w.s : 5; r.d = Math.max(...r.mem.slice(1).map(q => q.d ?? 0)); r.dz = r.mem.slice(1).reduce((a, q) => (Math.abs(q.dz || 0) > Math.abs(a) ? q.dz : a), 0);
  }
  rows.sort((a, b) => a.g.localeCompare(b.g, 'id', { numeric: true }));
  // perlakuan akhir per titik gabungan: baris utamanya, atau baris nama yang disatukan pengguna
  const pts = {}; for (const r of rows) if (r.mode !== 'beda' && G.get(r.g).mem.length > 1 && (!pts[r.g] || r.key[0] === 'g')) pts[r.g] = r;
  // tiap sesi perlu dua titik (atau satu titik dan satu azimut) yang letaknya diketahui dari luar sesi itu
  S.forEach((s, k) => {
    const q = ses[k], v = { s: q.name }; if (q.dup.size + q.ds.size) warn.push({ lv: 'info', t: '{s}: {n} bacaan sama dengan sesi sebelumnya, dipakai sekali saja', v: { ...v, n: q.dup.size + q.ds.size } }); if (q.edited) warn.push({ lv: 'warn', t: '{s}: {n} bacaan dari berkas yang sama sudah diubah di sesi ini. Yang dipakai versi sesi sebelumnya', v: { ...v, n: q.edited } });
    if (q.kind === 'putar') warn.push(q.local ? { lv: 'info', t: '{s} belum punya titik ikat sendiri. Letaknya ditentukan dari {n} titik irisan', v: { ...v, n: q.nTie } } : { lv: 'warn', t: '{s} memakai sistem koordinat lain. Bentuknya cocok di {n} titik irisan, jadi titik ikatnya dilepas dan letaknya mengikuti sesi lain', v: { ...v, n: q.nTie } }); if (q.kind === 'tak') warn.push({ lv: 'bad', t: '{s}: jarak antartitik irisannya tidak cocok dengan sesi lain. Periksa nama titiknya', v });
    if (s.use === 'trav') warn.push({ lv: 'info', t: '{s} dulu dihitung dengan Bowditch. Setelah digabung semuanya dihitung dengan least square, jadi titik yang tidak dikunci bisa bergeser', v });
    const df = k ? SET.filter(x => String(s.P.set[x]) !== String(S[0].P.set[x])) : []; if (df.length && s.raw) warn.push({ lv: 'warn', t: '{s}: pengaturan skala, refraksi, atau geoidnya berbeda. Yang dipakai pengaturan {a}', v: { ...v, a: ses[0].name } });
    if (S.length < 2 || !q.lx.size || !s.nSet) return; const A = new Set(); for (const nm of q.lx) { const g = ren[k][nm], t = g && G.get(g), p = s.ctl[nm]; if (!t || !s.net.has(nm)) continue; if ((t.mem.length > 1 && t.mem.some(x => x.k !== k && (S[x.k].raw || S[x.k].ctl[x.nm] || xy(x.c)))) || (!q.lepas && p && String(p.ctl).includes('XY'))) A.add(g); } const gy = !q.lepas && s.P.azs.some(a => a.on !== false && a.az != null), fr = s.P.setups.some(x => x.free);
    if (!A.size) warn.push({ lv: 'bad', t: '{s} tidak tersambung ke sesi lain: tidak ada titik irisan dan tidak ada titik ikat', v }); else if (A.size < 2 && !gy) warn.push({ lv: 'bad', t: '{s} hanya tersambung lewat satu titik ({p}), jadi arahnya bisa berputar. Tambahkan titik kedua atau azimut', v: { ...v, p: [...A][0] } }); void fr;
  });
  const geser = rows.filter(r => r.st === 'geser' && r.mode !== 'beda').map(r => r.g); if (geser.length) warn.push({ lv: 'warn', t: 'Koordinat {p} berbeda jauh antarsesi. Bisa karena patok bergeser atau ada salah ukur; periksa sebelum digabung', v: { p: geser.slice(0, 6).join(', ') } });
  const ov = Object.keys(pts).length; if (S.length > 1 && !ov) warn.push({ lv: 'warn', t: 'Tidak ada titik irisan: sesi-sesi ini hanya diletakkan berdampingan' }); if (nD) warn.push({ lv: 'info', t: '{n} nama titik detail dipakai di tempat berbeda, diberi akhiran nomor sesi', v: { n: nD } });
  return { rows, pts, ren, ses, warn, nD, names: G };
}

// ---------- membuat proyek gabungan ----------
function treat(p, j) {   // j = { mode, ref, s, c: { sesi: {e,n,z} }, own }
  const c = j.c[j.ref] || Object.values(j.c)[0] || {}, o = j.own; delete p.bmu; if (j.mode === 'tetap' && o && o.k === j.ref) return Object.assign(p, o.bmu === 'az' ? { bmu: 'az' } : {}, { e: o.e, n: o.n, z: o.z, ctl: o.ctl, sxy: o.sxy, sz: o.sz }); const q = j.mode === 'hitung' && o ? o : c; Object.assign(p, { e: nn(q.e), n: nn(q.n), z: nn(q.z), sxy: 0, sz: 0 });
  p.ctl = j.mode === 'hitung' ? '' : (xy(p) ? 'XY' : '') + (fin(p.z) ? 'Z' : ''); if (j.mode === 'tol') p.sxy = p.sz = j.s; return p;
}
export function setMode(P, g, q) { const j = P.join?.pts?.[g]; if (!j) return false; Object.assign(j, q); let p = C.ptOf(P, g); if (!p) P.points.push(p = { name: g, note: '' }); delete p.off; treat(p, j); C.classify(P); return true; }
// perlakuan yang sedang berlaku: dibaca dari titik ikatnya, karena tabel Titik ikat juga bisa diubah langsung
export function joined(P) {
  return Object.entries(P.join?.pts || {}).filter(([g]) => C.ptOf(P, g)).map(([g, j]) => { const p = C.ptOf(P, g), s = Math.max(+p.sxy || 0, +p.sz || 0), own = j.own && j.own.k === j.ref && p.ctl === j.own.ctl && +p.sxy === j.own.sxy && +p.sz === j.own.sz; return [g, { ...j, mode: !p.ctl || p.off ? 'hitung' : own || !s ? 'tetap' : 'tol', s: s || j.s }]; }).sort((a, b) => a[0].localeCompare(b[0], 'id', { numeric: true }));
}
export function build(S, pl, name = '') {
  const B = S[0].P, P = { ...C.newProject(name), surveyor: B.surveyor, company: B.company, location: B.location, set: JSON.parse(JSON.stringify(B.set)) }, role = new Map(), oldC = [], lines = new Set(), id = () => C.nid(P); P.set.final = 'ls'; P.trav.view = 'ls'; P.trav.net = true; P.rej = []; if (S.some(s => s.P.cal?.pts?.length)) P.cal = S.find(s => s.P.cal?.pts?.length).P.cal;
  S.forEach((s, k) => {
    const q = pl.ses[k], N = pl.ren[k], nm = (x) => N[x] || x, src = new Map(), set = new Map(), ob = new Map(), sl = new Map(), Q = s.P, tag = `S${k + 1} · `, used = new Set(Q.obs.filter(b => !q.dup.has(b.id)).map(b => b.src).concat(Q.level.slags.filter(x => !q.ds.has(x.id)).map(x => x.src)));
    for (const x of Q.sources) if (used.has(x.id)) { const i = id(), y = { ...x, id: i, name: tag + String(x.name || '').replace(/^(S\d+ · )+/, ''), ses: k }; if (k) for (const a of ACC) if ((y[a] == null || y[a] === '') && +Q.set[a] !== +P.set[a]) y[a] = +Q.set[a]; src.set(x.id, i); P.sources.push(y); } const srcOf = (x) => { if (!src.has(x)) { const i = id(); src.set(x, i); P.sources.push({ id: i, name: tag + (s.name || ''), kind: 'manual', pcAdd: 0, ppmAdd: 0, ses: k }); } return src.get(x); };
    const keep = new Set(Q.obs.filter(b => !q.dup.has(b.id)).map(b => b.set)), lost = new Set(Q.obs.filter(b => q.dup.has(b.id)).map(b => b.set));
    for (const x of Q.setups) if (keep.has(x.id) || !lost.has(x.id)) { const i = id(); set.set(x.id, i); P.setups.push({ ...x, id: i, src: srcOf(x.src), stn: x.free ? x.stn : nm(x.stn) }); }
    for (const b of Q.obs) if (!q.dup.has(b.id)) { const i = id(), y = { ...b, id: i, src: srcOf(b.src), set: set.get(b.set), to: nm(b.to) }; ob.set(b.id, i); role.set(i, [b.role, b.to !== y.to || (pl.names.get(y.to)?.mem.length || 0) > 1]); P.obs.push(y); }
    const lr = {}; for (const x of Q.level.slags) if (!q.ds.has(x.id)) { const l = String(x.line || 1); if (!(l in lr)) { let t = l, i = 2; while (lines.has(t)) t = `${l}-${i++}`; lr[l] = t; } sl.set(x.id, id()); } Object.values(lr).forEach(t => lines.add(t)); for (const x of Q.level.slags) if (sl.has(x.id)) P.level.slags.push({ ...x, id: sl.get(x.id), src: srcOf(x.src), line: lr[String(x.line || 1)], from: x.from && nm(x.from), to: nm(x.to), ...(x.ref != null ? { ref: sl.get(x.ref) ?? null } : {}) });
    if (!q.lepas) for (const a of Q.azs) { const f = nm(a.from), t = nm(a.to); if (!P.azs.some(y => y.from === f && y.to === t && Math.abs(y.az - a.az) < 1e-9)) P.azs.push({ ...a, id: id(), from: f, to: t }); }
    for (const x of Q.points) { const g = nm(x.name); if (pl.pts[g] || P.points.some(y => y.name === g)) continue; const c = q.lepas ? q.at(pos(x)) : x; P.points.push({ ...x, name: g, e: c.e, n: c.n, z: c.z, ...(q.lepas ? { ctl: '' } : {}), src: src.get(x.src) ?? null }); }
    for (const e of Q.rej || []) { const cut = e.cut && e.cut.filter(c => ob.has(c[0])).map(c => [ob.get(c[0]), c[1]]); if (e.cut ? cut.length !== e.cut.length : e.slag ? !sl.has(e.slag) : !e.pt) continue; const v = Object.fromEntries(Object.entries(e.v || {}).map(([a, b]) => [a, typeof b === 'string' && N[b] ? N[b] : b])); P.rej.push({ ...e, id: id(), v, was: null, ...(cut ? { cut } : {}), ...(e.pt ? { pt: nm(e.pt) } : {}), ...(e.slag ? { slag: sl.get(e.slag) } : {}) }); }
    for (const h of Q.hist || []) P.hist.push({ ...h, ses: k }); oldC[k] = { s, q, set };
  });
  const J = P.join = { ses: [], pts: {} }; for (const [g, r] of Object.entries(pl.pts)) { const c = {}; for (const q of pl.names.get(g).mem) if (q.c && (xy(q.c) || q.c.z != null)) c[q.k] = { e: R5(q.c.e), n: R5(q.c.n), z: R5(q.c.z) }; J.pts[g] = { mode: r.mode, ref: r.ref, s: r.s, c, own: r.own, st: r.st }; const old = S.flatMap((s, k) => s.P.points.filter(p => (pl.ren[k][p.name] || p.name) === g))[0]; P.points.push(treat({ name: g, note: old?.note || '', src: null }, J.pts[g])); }
  // yang dulu detail tetap detail walau namanya kini ada di beberapa sesi
  C.classify(P); for (const b of P.obs) { const [r, x] = role.get(b.id); if (b.role !== r && !x) { b.role = r; b.man = true; } }
  const nw = C.setupNames(P); oldC.forEach(({ s, q, set }, k) => { const O = {}, fr = {}; for (const [a, b] of set) if (s.free.has(s.stn[a])) fr[s.stn[a]] = nw[b]; if (!s.local || q.kind === 'putar') for (const [a, c] of Object.entries(s.C)) { const g = fr[a] || pl.ren[k][a]; if (!g || (s.free.has(a) && !fr[a])) continue; const y = q.at(c); if (y && (xy(y) || y.z != null)) O[g] = [R5(y.e), R5(y.n), R5(y.z)]; } J.ses.push({ name: q.name, date: s.date, nSet: s.nSet, nObs: s.nObs - q.dup.size, nSlag: s.nSlag - q.ds.size, use: s.use, kind: q.kind, lepas: !!q.lepas, C: O }); });
  return P;
}
// pergeseran titik dari hasil lama tiap sesi
export function shifts(P, m) {
  const out = [], Z = m.fin.Z || {}; (P.join?.ses || []).forEach((s, k) => { for (const [g, [e, n, z]] of Object.entries(s.C)) { const f = m.fin.C[g] || (Z[g] != null ? { z: Z[g] } : null); if (!f) continue; const de = e != null && xy(f) ? f.e - e : null, dn = de == null ? null : f.n - n, dz = z != null && f.z != null ? f.z - z : null; if (de == null && dz == null) continue; out.push({ name: g, k, e, n, z, de, dn, dz, d: de == null ? null : Math.hypot(de, dn), fix: !!C.ptOf(P, g)?.ctl }); } }); return out;
}
