// MineGeo Survey — rangkaian hitungan satu proyek: semua hasil dihitung saat dibutuhkan dan disimpan sampai data berubah. Modul murni.
import * as C from './svcore.js';
import * as N from './svnet.js';

export function calc(P) {
  const m = {}, L = (k, f) => Object.defineProperty(m, k, { configurable: true, enumerable: true, get() { const v = f(); Object.defineProperty(m, k, { value: v, enumerable: true }); return v; } });
  L('red', () => C.reduce(P, 'K')); L('flags', () => C.flagRaw(P));
  L('trav', () => trav(P, m.red)); L('ls', () => { const R = C.adjust(P, { red: m.red }); return m.red.length ? R : { ok: false, err: 'Belum ada bidikan kontrol untuk diratakan' }; });
  L('st', () => (m.ls.ok ? C.pointStatus(P, m.ls).filter(s => !m.ls.B.net.pts[s.name]?.noXY).sort(byName) : [])); L('free', () => (m.red.length ? C.adjust(P, { red: m.red, free: true }) : { ok: false, err: 'Belum ada bidikan kontrol untuk diratakan' }));
  L('lines', () => C.levelLines(P, m.lev.ok ? Object.fromEntries(Object.entries(m.lev.pts).map(([k, p]) => [k, p.z])) : null)); L('lev', () => (C.levelUse(P).length ? C.levelAdjust(P) : { ok: false, err: 'Belum ada data waterpass' })); L('levSt', () => (m.lev.ok ? C.pointStatus(P, m.lev).sort(byName) : []));
  L('cmp', () => compare(P, m)); L('res', () => C.resections(P, coords(P, m), m.red)); L('stab', () => (m.ls.ok ? C.stability(P, { red: m.red }) : { list: [], enough: false }));
  L('fin', () => finals(P, m)); L('det', () => { const R = P.set.final === 'trav' ? null : m.ls.ok ? m.ls : null, d = Object.keys(m.fin.C).length ? C.details(P, m.fin.C, R, m.red) : { pts: [], fail: [] }; if (m.fin.Z) d.pts.push(...C.levelDetails(P, m.fin.Z).map(p => ({ ...p, code: p.note, from: '', lev: true, e: null, n: null, ids: [], sxy: null, sz: null }))); return d; });
  L('conf', () => (Object.keys(m.fin.C).length ? C.conflicts(P, m.fin.C) : [])); L('snoop', () => (m.ls.ok ? N.snoop(m.ls.B.net, { base: m.ls, crit: +P.set.crit || 3.29, max: 8, alpha: (+P.set.alpha || 5) / 100, group: o => o.id }) : { list: [] })); L('robust', () => (m.ls.ok && m.ls.dof > 0 ? N.robustWeights(m.ls.B.net, { base: m.ls }) : null));
  L('zcmp', () => heightCompare(P, m)); L('verdict', () => verdict(P, m)); return m;
}
const coll = new Intl.Collator('id', { numeric: true }), byName = (a, b) => coll.compare(a.name, b.name); export { byName, coll };
// ctl: 'auto' | '4bm' (BM1 backsight · BM2 awal · BM3 akhir · BM4 foresight) | 'pp' (pergi–pulang ke BM awal)
export function travOpt(P, red) {
  const T = P.trav, ctl = T.ctl || 'auto', b = T.bm || {}, com = { ang: T.ang || 'rata', rule: T.rule || 'bowditch', zrule: T.zrule || 'jarak', red, ctl }, rt = T.route ? C.parseRoute(T.route) : null;
  if (ctl === '4bm') { const a = C.autoRoute(P, red, { start: b.b2, end: b.b3, bs: b.b1, fs: b.b4 }), route = rt || a.route; return { ...com, route, bs: b.b1 || a.bs, fs: b.b4 || a.fs, auto: !rt }; }
  if (ctl === 'pp') { const a = C.autoRoute(P, red, { start: b.b2, bs: b.b1, fs: b.b4, pp: true }); let route = rt || a.route; if (rt && rt.length > 1 && rt[0] !== rt[rt.length - 1]) route = rt.concat(rt.slice(0, -1).reverse()); const bs = b.b1 || a.bs; return { ...com, route, bs, fs: b.b4 || bs, auto: !rt }; }
  const a = rt ? null : C.autoRoute(P, red); return { ...com, route: rt || a.route, bs: rt || T.bs ? T.bs : a.bs, fs: rt || T.fs ? T.fs : a.fs, auto: !rt };
}
const trav = (P, red) => { if (!red.length) return { ok: false, err: 'Belum ada bidikan kontrol untuk diratakan' }; const o = travOpt(P, red); return { ...C.traverse(P, o), opt: o }; };
const coords = (P, m) => { const o = {}; if (m.ls.ok) for (const [k, p] of Object.entries(m.ls.pts)) o[k] = { e: p.e, n: p.n, z: p.z }; else for (const p of P.points) if (C.hasXY(p)) o[p.name] = { e: +p.e, n: +p.n, z: C.hasZ(p) ? +p.z : null }; return o; };
export const METH = [['bowditch', 'rata', 'Bowditch — koreksi sudut rata'], ['bowditch', 'bobot', 'Bowditch — koreksi sudut berbobot'], ['bowditch', 'tanpa', 'Bowditch — tanpa koreksi sudut'], ['transit', 'rata', 'Transit']];
function compare(P, m) {
  const t = m.trav; if (!t.ok) return null; const M = METH.map(([rule, ang, name]) => ({ name, rule, ang, r: C.traverse(P, { ...t.opt, rule, ang }) })).filter(x => x.r.ok), ref = m.ls.ok ? m.ls.pts : null, names = Object.keys(t.pts).filter(k => { const p = C.ptOf(P, k); return !(p && !p.off && String(p.ctl).includes('XY')); });
  return { M, names, ref };
}
function finals(P, m) {   // koordinat akhir menurut metode terpilih; tinggi waterpass didahulukan bila ada
  const O = {}, Z = m.lev.ok ? Object.fromEntries(Object.entries(m.lev.pts).filter(([, p]) => !p.noZ).map(([k, p]) => [k, p.z])) : null, use = P.set.final === 'trav' && m.trav.ok ? 'trav' : m.ls.ok ? 'ls' : m.trav.ok ? 'trav' : '';
  if (use === 'ls') for (const s of m.st) O[s.name] = { e: s.e, n: s.n, z: m.ls.B.net.pts[s.name]?.noZ ? null : s.z, src: 'Least square', st: s }; else if (use === 'trav') for (const [k, p] of Object.entries(m.trav.pts)) O[k] = { ...p, src: METH.find(q => q[0] === m.trav.rule && q[1] === m.trav.opt.ang)?.[2] || 'Bowditch' };
  for (const p of P.points) if (!O[p.name] && C.hasXY(p) && p.ctl) O[p.name] = { e: +p.e, n: +p.n, z: C.hasZ(p) ? +p.z : null, src: 'Titik ikat' };
  if (Z && P.set.zsrc !== 'gabung') for (const k in Z) if (O[k]) { O[k].z0 = O[k].z; O[k].z = Z[k]; O[k].zl = true; } return { C: O, Z, use };
}
function heightCompare(P, m) {   // tinggi trigonometris (tanpa waterpass) vs waterpass
  if (!m.lev.ok || !m.red.length) return []; const R = C.adjust(P, { red: m.red, level: false }); if (!R.ok) return []; const out = []; for (const [k, p] of Object.entries(R.pts)) { const q = m.lev.pts[k]; if (q && !R.B.net.pts[k].noZ && (p.freeZ || q.freeZ)) out.push({ name: k, trig: p.z, lev: q.z, d: p.z - q.z, s: Math.sqrt(Math.max(0, p.szz) + Math.max(0, q.szz)) }); } return out.sort(byName);
}
// kesimpulan: apa yang tidak memenuhi syarat
function verdict(P, m) {
  const L = [], add = (lv, t, v) => L.push({ lv, t, v }), t = m.trav, useT = P.set.final === 'trav' || !m.ls.ok;
  const cm = P.trav.ctl || 'auto', CT = cm !== 'auto';
  if (CT && m.red.length && !t.ok) add('bad', t.err, t.vars); else if (t.noBack) add('warn', t.err, t.vars);
  if (t.ok && cm === '4bm' && t.type !== 'terikat') add('bad', 'Kontrol 4 BM belum lengkap: perlu azimut awal (BM1–BM2), koordinat BM3, dan bidikan dari BM3 ke BM4');
  if (t.ok && cm === 'pp' && t.fb == null) add('warn', 'Pergi–pulang tanpa sudut penutup: saat kembali, dirikan alat di {t} dan bidik lagi backsight-nya', { t: t.route[0] });
  if (t.ok) for (const b of t.bm) { const mm = (v) => Math.round(Math.abs(v) * 1000); if (b.ok === false) add(CT ? 'bad' : 'warn', 'Jarak {a} – {b} di lapangan berbeda {d} mm dari koordinatnya: periksa nama BM, koordinatnya, atau konstanta prisma', { a: b.a, b: b.b, d: mm(b.dd) }); if (b.okZ === false) add(CT ? 'bad' : 'warn', 'Beda tinggi {a} – {b} di lapangan berbeda {d} mm dari koordinatnya: periksa tinggi BM, tinggi alat, atau tinggi prisma', { a: b.a, b: b.b, d: mm(b.ddz) }); }
  if (t.ok && t.pp) { for (const a of t.pp.ang) if (!a.ok) add('warn', 'Sudut di {s} pergi dan pulang berbeda {d}″', { s: a.st, d: Math.round(Math.abs(a.d)) }); for (const l of t.pp.leg) { if (!l.ok) add('warn', 'Jarak {a} – {b} pergi dan pulang berbeda {d} mm', { a: l.a, b: l.b, d: Math.round(Math.abs(l.d) * 1000) }); if (l.okZ === false) add('warn', 'Beda tinggi {a} – {b} pergi dan pulang berbeda {d} mm', { a: l.a, b: l.b, d: Math.round(Math.abs(l.dz) * 1000) }); } }
  if (t.ok) { const k = useT || CT ? 'bad' : 'warn'; if (t.okA === false) add(k, 'Salah penutup sudut poligon melebihi toleransi'); if (t.okL === false) add(k, 'Ketelitian linier poligon di bawah syarat'); if (t.okZ === false) add(k, 'Salah penutup beda tinggi poligon melebihi toleransi'); if (!t.control) add('warn', 'Poligon terbuka lepas: tidak ada titik akhir yang diketahui, hasil tanpa kontrol'); }
  if (m.ls.ok) { const x = m.ls.chi; if (x && !x.pass) add(m.ls.s0 > 1 ? 'bad' : 'warn', m.ls.s0 > 1 ? 'Uji chi-square tidak lulus: galat ukuran lebih besar dari ketelitian alat' : 'Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman)'); if (!m.ls.dof) add('warn', 'Tidak ada ukuran lebih, uji chi-square tidak bisa dilakukan'); const b = m.st.filter(s => s.st === 'bad').length, n = m.st.filter(s => s.st === 'no').length; if (b) add('bad', '{n} titik tidak memenuhi syarat', { n: b }); if (n) add('warn', '{n} titik tanpa ukuran pemeriksa', { n }); }
  for (const l of m.lines) { if (l.ok === false) add('bad', 'Waterpass jalur {l}: salah penutup melebihi toleransi', { l: l.line }); if (l.brk.length) add('bad', 'Waterpass jalur {l}: urutan titik terputus', { l: l.line }); if (l.bad) add('bad', 'Waterpass jalur {l}: ada bacaan yang belum lengkap', { l: l.line }); } if (m.lev.ok && m.lev.chi && !m.lev.chi.pass && m.lev.s0 > 1) add('bad', 'Uji chi-square waterpass tidak lulus');
  if (m.conf.length) add('warn', '{n} nama titik dipakai di tempat berbeda', { n: m.conf.length });
  // data ada tetapi tidak terhitung: tidak pernah disebut memenuhi syarat
  if (m.red.length && !m.ls.ok && !t.ok && !CT) add('bad', m.ls.err, m.ls.vars); if (m.lines.length && !m.lev.ok) add('bad', m.lev.err, m.lev.vars);
  const any = !!(t.ok || m.ls.ok || m.lev.ok || m.lines.some(l => l.ok != null)), chk = !!((t.ok && t.control) || (m.ls.ok && m.st.some(s => s.st !== 'fix' && s.st !== 'no')) || m.lines.some(l => l.ok != null) || (m.lev.ok && m.lev.dof > 0));
  if (any && !chk) add('warn', 'Tidak ada ukuran pemeriksa: benar atau salahnya hasil tidak bisa dibuktikan'); const ok = !L.some(x => x.lv === 'bad');
  return { list: L, ok, any, st: !any ? 'none' : !ok ? 'bad' : chk ? 'ok' : 'free' };
}
// ringkas untuk bilah status & riwayat "sebelum → sesudah"
export function brief(P, m) { const t = m.trav; return { fb: t.ok ? t.fb : null, tolA: t.ok ? t.tolA : null, okA: t.ok ? t.okA : null, lin: t.ok ? t.lin : null, ratio: t.ok ? t.ratio : null, okL: t.ok ? t.okL : null, fz: t.ok ? t.fz : null, okZ: t.ok ? t.okZ : null, s0: m.ls.ok ? m.ls.s0 : null, dof: m.ls.ok ? m.ls.dof : null, chi: m.ls.ok && m.ls.chi ? m.ls.chi.pass : null }; }
