// MineGeo Survey — rangkaian hitungan satu proyek: semua hasil dihitung saat dibutuhkan dan disimpan sampai data berubah. Modul murni.
import * as C from './svcore.js';
import * as N from './svnet.js';
import { findings } from './svhelp.js';
import { faceRows, faceSummary } from './svface.js';
import { bmCheck, bmSay, bmRows, held, pairOf } from './svbm.js';
import { network, corrections } from './svloop.js';

export function calc(P0) {
  const P = held(P0);   // BM 'pemeriksa saja' dilepas; tanpa itu P adalah proyek aslinya
  const m = {}, L = (k, f) => Object.defineProperty(m, k, { configurable: true, enumerable: true, get() { const v = f(); Object.defineProperty(m, k, { value: v, enumerable: true }); return v; } });
  L('red', () => C.reduce(P, 'K')); L('flags', () => C.flagRaw(P)); L('face', () => faceRows(P)); L('faceSum', () => faceSummary(P, m.face));
  L('trav', () => trav(P, m.red)); L('azp', () => azPair(P, m.red)); L('ls', () => { const R = C.adjust(m.azp ? m.azp.P : P, { red: m.red }); return m.red.length ? R : { ok: false, err: 'Belum ada bidikan kontrol untuk diratakan' }; });
  // jaringan poligon: on = hasilnya memang dihitung sebagai jaringan (least square), is = bentuk datanya jaringan
  L('net', () => { const n = network(m.azp ? m.azp.P : P, m.red, k => (m.ls.ok ? m.ls.pts[k] : null)), on = P.set.final !== 'trav' && m.ls.ok && (P.trav.ctl || 'auto') === 'auto' && (n.is || !!P.trav.net); return Object.assign(n, { on }); });
  L('cor', () => (P.trav.ctl === 'awal' || !m.fin.use ? null : corrections(m.azp ? m.azp.P : P, m.red, m.fin.C, m.det.pts)));
  // perkiraan ketelitian poligon terbuka: hanya dari ukuran di rutenya sendiri
  L('openSt', () => { const t = m.trav; if (!t.ok || P.trav.ctl !== 'awal') return {}; const S = new Set(t.route), R = C.adjust(P, { red: m.red.filter(g => (S.has(g.from) && S.has(g.to)) || (g.from === t.route[0] && g.to === t.bs)), level: false }); return R.ok ? Object.fromEntries(C.pointStatus(P, R).map(s => [s.name, s])) : {}; });
  L('st', () => (m.ls.ok ? loose(m, C.pointStatus(P, m.ls)).filter(s => !m.ls.B.net.pts[s.name]?.noXY).map(s => (m.azp && m.azp.L.includes(s.name) ? given(P, s) : s)).sort(byRoute(m)) : [])); L('free', () => (m.red.length ? C.adjust(m.azp ? m.azp.P : P, { red: m.red, free: true }) : { ok: false, err: 'Belum ada bidikan kontrol untuk diratakan' }));
  L('lines', () => C.levelLines(P, m.lev.ok ? Object.fromEntries(Object.entries(m.lev.pts).map(([k, p]) => [k, p.z])) : null)); L('lev', () => (C.levelUse(P).length ? C.levelAdjust(P) : { ok: false, err: 'Belum ada data waterpass' })); L('levSt', () => (m.lev.ok ? C.pointStatus(P, m.lev).sort(byName) : []));
  L('order', () => { const t = m.trav, k = m.net.on ? [...P.points.filter(p => p.ctl).map(p => p.name), ...m.net.loops.flatMap(q => q.route), ...m.net.links.flatMap(q => q.route), ...m.net.br.flatMap(b => b.paths.flat())] : t.ok ? [t.bs, ...t.route, t.fs || t.opt.fs] : []; return new Map([...new Set(k.filter(Boolean))].map((n, i) => [n, i])); }); L('sus', () => C.suspects(P, m.trav, m.red)); L('sdif', () => (m.trav.pp ? [] : C.setDiffs(P, m.red)));
  L('cmp', () => compare(P, m)); L('res', () => C.resections(P, coords(P, m), m.red)); L('stab', () => (m.ls.ok ? C.stability(m.azp ? m.azp.P : P, { red: m.red }) : { list: [], enough: false }));
  L('bmk', () => { const t = m.trav, o = t.opt || {}, k = P.trav.ctl === 'awal' ? null : bmCheck(m.azp && m.azp.X.length ? { ...P, points: P.points.map(p => (m.azp.X.includes(p.name) ? { ...p, ctl: '' } : p)) } : P, m.red, { a: o.route && o.route[0], b: o.bs, tol: t.ok && t.type === 'terikat' && t.okL && t.okA !== false && t.bm.every(b => b.ok !== false) ? t.per / P.set.tol.lin : 0 }); if (!k) return null; const s = k.n > 2 && !k.fit ? m.stab.list.find(x => x.main) : null; return { ...k, say: bmSay(k, { hold: o.hold, use: m.fin.use, sus: s ? s.name : '', near: (P.trav.ctl || 'auto') !== 'auto' && k.base < 50 }) }; });
  L('bms', () => { const o = m.trav.opt || {}; return m.red.length ? bmRows(P0, m.red, { a: o.route && o.route[0], bs: o.bs0 || o.bs, pair: pairOf(P, o), sus: m.stab.enough ? m.stab.list.find(x => x.main)?.name || '' : '' }) : null; });
  L('fin', () => finals(P, m)); L('det', () => { const R = P.set.final === 'trav' ? null : m.ls.ok ? m.ls : null, d = Object.keys(m.fin.C).length ? C.details(P, m.fin.C, R, m.red) : { pts: [], fail: [] }; if (m.fin.Z) d.pts.push(...C.levelDetails(P, m.fin.Z).map(p => ({ ...p, code: p.note, from: '', lev: true, e: null, n: null, ids: [], sxy: null, sz: null }))); return d; });
  L('conf', () => (Object.keys(m.fin.C).length ? C.conflicts(P, m.fin.C) : [])); L('snoop', () => (m.ls.ok ? N.snoop(m.ls.B.net, { base: m.ls, crit: +P.set.crit || 3.29, max: 8, alpha: (+P.set.alpha || 5) / 100, group: o => o.id }) : { list: [] })); L('robust', () => (m.ls.ok && m.ls.dof > 0 ? N.robustWeights(m.ls.B.net, { base: m.ls }) : null));
  L('find', () => findings(P, m, (Q) => trav(Q, C.reduce(Q, 'K')))); L('zcmp', () => heightCompare(P, m)); L('verdict', () => verdict(P, m)); return m;
}
// titik di cabang yang tidak menutup: jaraknya mungkin terukur dua kali, tetapi sudut yang salah tetap tidak terlihat
const loose = (m, L) => (m.net.on ? L.map(s => (m.net.loose.has(s.name) && (s.st === 'ok' || s.st === 'cek') ? { ...s, st: 'no', why: ['Di cabang yang tidak menutup: sudut yang salah tidak akan terlihat', ...s.why] } : s)) : L);
const coll = new Intl.Collator('id', { numeric: true }), byName = (a, b) => coll.compare(a.name, b.name); export { byName, coll };
// urutan titik mengikuti jalannya poligon: backsight, titik awal, P1 …, titik akhir, bidik penutup; sisanya menurut nama
export const byRoute = (m) => (a, b) => { const x = m.order.get(a.name) ?? 1e9, y = m.order.get(b.name) ?? 1e9; return x - y || byName(a, b); };
const given = (P, s) => { const p = C.ptOf(P, s.name); return { ...s, e: +p.e, n: +p.n, z: C.hasZ(p) ? +p.z : s.z, st: 'fix', why: [], el: { a: 0, b: 0, az: 0 }, wmax: 0, sz: 0, se: 0, sn: 0, ce50: 0, ce90: 0, ce95: 0, le90: 0, le95: 0 }; };
// ctl: 'auto' | 'awal' (terbuka, terikat di awal saja) | 'kring' (kembali ke titik awal) | '4bm' (BM1 backsight · BM2 awal · BM3 akhir · BM4 foresight) | 'pp' (pergi–pulang ke BM awal)
export function travOpt(P, red) {
  const T = P.trav, ctl = T.ctl || 'auto', b = T.bm || {}, com = { ang: T.ang || 'rata', rule: T.rule || 'bowditch', zrule: T.zrule || 'jarak', red, ctl }, rt = T.route ? C.parseRoute(T.route) : null;
  if (ctl === '2bm' || (ctl === '4bm' && b.b3 && b.b3 === b.b2)) return backOpt(P, red, com, rt, b);
  if (ctl === '4bm') { const a = C.autoRoute(P, red, { start: b.b2, end: b.b3, bs: b.b1, fs: b.b4 }), route = rt || a.route; return { ...com, route, bs: b.b1 || a.bs, fs: b.b4 || a.fs, auto: !rt }; }
  if (ctl === 'pp') { const a = C.autoRoute(P, red, { start: b.b2, bs: b.b1, fs: b.b4, pp: true }); let route = rt || a.route; if (rt && rt.length > 1 && rt[0] !== rt[rt.length - 1]) route = rt.concat(rt.slice(0, -1).reverse()); const bs = b.b1 || a.bs; return { ...com, route, bs, fs: b.b4 || bs, auto: !rt }; }
  if (ctl === 'kring') return ringOpt(P, red, com, rt, b);
  if (ctl === 'awal') { const a = C.autoRoute(P, red, { start: b.b2, bs: b.b1, open: true }), route = rt || a.route; return { ...com, route, bs: b.b1 || a.bs, fs: '', auto: !rt }; }
  const a = rt ? null : C.autoRoute(P, red); return { ...com, route: rt || a.route, bs: rt || T.bs ? T.bs : a.bs, fs: rt || T.fs ? T.fs : a.fs, auto: !rt };
}
/* poligon tertutup. Rutenya boleh lewat BM kedua (backsight) sebelum kembali. hold:
   'dua' = kedua BM ditahan: poligon ditutup di BM kedua, azimut penutupnya dari pasangan BM
   'az'  = BM kedua hanya memberi azimut: poligon ditutup di titik awal sendiri, selisih koordinat kedua BM tidak ikut */
function ringOpt(P, red, com, rt, b) {
  const a = C.autoRoute(P, red, { start: b.b2, bs: b.b1, ring: true }), hold = P.trav.hold === 'az' ? 'az' : 'dua', auto = !rt; let route = rt || a.route, bs = b.b1 || (rt && P.trav.bs) || a.bs; const end = (r) => r[r.length - 1], ok = (k) => { const p = C.ptOf(P, k); return !!p && !p.off && String(p.ctl || '').includes('XY'); }, out = (o) => ({ ...com, hold, bs, bs0: bs, fs: '', auto, two: false, ...o });
  if (!bs || !ok(bs) || route.length < 3) return out({ route: rt && rt.length > 2 && rt[0] !== end(rt) ? rt.concat(rt[0]) : route });
  const L = C.legsOf(P, red), loop = route[0] === end(route), last = loop ? route[route.length - 2] : end(route), s = route[0]; let core = loop ? route.slice(0, -1) : route.slice();
  if (last !== bs && !loop && rt) { route = route.concat(s); } else if (last !== bs && !loop) return out({ route });
  if (core[1] === bs && ok(s) && core.length > 2 && last !== bs) { if (hold === 'az') return out({ route, two: true }); return out({ route: core.slice(1).concat(s), bs: s, fs: bs, two: true }); }   // BM kedua didirikan alat tepat sesudah titik awal
  if (last !== bs) return out({ route });
  if (hold === 'dua') return out({ route: core, fs: s, two: true });
  return L.dist(bs, s) ? out({ route: core.concat(s), two: true }) : out({ route: core, fs: s, two: true, endFree: true });   // jarak antar-BM tidak diukur: hanya azimutnya yang menutup
}
/* kembali ke 2 BM awal: BM1 ← BM2 → P1 … Pn → BM2 → BM1. Alat berdiri dua kali di BM2; posisi ditutup di BM2, azimut ditutup ke BM1.
   Koordinat kedua BM tetap, selisih jarak BM1–BM2 terhadap ukuran hanya dicatat */
function backOpt(P, red, com, rt, b) {
  const a = C.autoRoute(P, red, { start: b.b2, bs: b.b1, ring: true }); let route = rt || a.route; if (rt && rt.length > 2 && rt[0] !== rt[rt.length - 1]) route = rt.concat(rt[0]); const bs = b.b1 || (rt && P.trav.bs) || a.bs; return { ...com, route, bs, fs: b.b4 || bs, viaBm: true, back: true, hold: C.ptOf(P, bs)?.bmu === 'tetap' ? 'dua' : 'az', auto: !rt };
}
// 'azimut saja' untuk least square: BM kedua dilepas koordinatnya, diganti azimut dari pasangan BM
export function azPair(P, red) {
  const ok = (p) => p && !p.off && String(p.ctl || '').includes('XY') && C.hasXY(p), one = red.length > 0 && (P.trav.ctl === '2bm' || P.trav.ctl === '4bm' || (P.trav.ctl === 'kring' && P.trav.hold === 'az')); if (!red.length) return null; let a = null, b = null; if (one) { const o = travOpt(P, red); if (o.hold === 'az') { a = C.ptOf(P, o.route[0]); b = C.ptOf(P, o.bs); if (!ok(a) || !ok(b) || a === b) a = b = null; } }
  // BM lain yang ditandai 'azimut saja': arahnya dari BM yang ditahan dan membidiknya, kalau ada
  const X = P.points.filter(p => p.bmu === 'az' && ok(p) && p !== a && p !== b), H = P.points.filter(p => ok(p) && p !== b && !X.includes(p)); if (!b && (!X.length || !H.length)) return null; const sees = (x, y) => red.some(g => (g.from === x.name && g.to === y.name) || (g.from === y.name && g.to === x.name)), from = (p) => H.find(q => sees(q, p)) || a || H[0], L = [...(b ? [[a, b]] : []), ...(H.length ? X.map(p => [from(p), p]) : [])], S = new Set(L.map(q => q[1]));
  return { a: L[0][0].name, b: L[0][1].name, L: L.map(q => q[1].name), X: X.map(p => p.name), P: { ...P, points: P.points.map(p => (S.has(p) ? { ...p, ctl: '' } : p)), azs: P.azs.concat(L.map(([x, y], i) => ({ id: -1 - i, from: x.name, to: y.name, az: (Math.atan2(y.e - x.e, y.n - x.n) * 180 / Math.PI + 360) % 360, s: 0.5, on: true, note: '' }))) } };
}
const trav = (P, red) => { if (!red.length) return { ok: false, err: 'Belum ada bidikan kontrol untuk diratakan' }; const o = travOpt(P, red); return { ...C.traverse(P, o), opt: o }; };
const coords = (P, m) => { const o = {}; if (m.ls.ok) for (const [k, p] of Object.entries(m.ls.pts)) o[k] = { e: p.e, n: p.n, z: p.z }; else for (const p of P.points) if (C.hasXY(p)) o[p.name] = { e: +p.e, n: +p.n, z: C.hasZ(p) ? +p.z : null }; return o; };
export const METH = [['bowditch', 'rata', 'Bowditch — koreksi sudut rata'], ['bowditch', 'bobot', 'Bowditch — koreksi sudut berbobot'], ['bowditch', 'jarak', 'Bowditch — koreksi sudut menurut jarak'], ['bowditch', 'tanpa', 'Bowditch — tanpa koreksi sudut'], ['transit', 'rata', 'Transit']];
function compare(P, m) {
  const t = m.trav; if (!t.ok) return null; const M = METH.map(([rule, ang, name]) => ({ name, rule, ang, r: C.traverse(P, { ...t.opt, rule, ang }) })).filter(x => x.r.ok), ref = m.ls.ok ? m.ls.pts : null, names = Object.keys(t.pts).filter(k => { const p = C.ptOf(P, k); return !(p && !p.off && String(p.ctl).includes('XY')); }).map(name => ({ name })).sort(byRoute(m)).map(q => q.name);
  return { M, names, ref };
}
function finals(P, m) {   // koordinat akhir menurut metode terpilih; tinggi waterpass didahulukan bila ada
  const O = {}, Z = m.lev.ok ? Object.fromEntries(Object.entries(m.lev.pts).filter(([, p]) => !p.noZ).map(([k, p]) => [k, p.z])) : null, open = P.trav.ctl === 'awal', use = open ? (m.trav.ok ? 'trav' : '') : P.set.final === 'trav' && m.trav.ok ? 'trav' : m.ls.ok ? 'ls' : m.trav.ok ? 'trav' : '';
  if (use === 'ls') for (const s of m.st) O[s.name] = { e: s.e, n: s.n, z: m.ls.B.net.pts[s.name]?.noZ ? null : s.z, src: 'Least square', st: s }; else if (use === 'trav') for (const [k, p] of Object.entries(m.trav.pts)) O[k] = { ...p, src: open ? 'Poligon terbuka (tanpa koreksi)' : METH.find(q => q[0] === m.trav.rule && q[1] === m.trav.opt.ang)?.[2] || 'Bowditch' };
  if (use === 'trav') for (const p of P.points) { const o = O[p.name]; if (!o || p.off || !p.ctl) continue; if (String(p.ctl).includes('XY') && C.hasXY(p)) { o.e = +p.e; o.n = +p.n; o.src = 'Titik ikat'; } if (String(p.ctl).includes('Z') && C.hasZ(p)) o.z = +p.z; }   // titik ikat yang dilewati rute tetap memakai koordinat yang diketahui
  for (const p of P.points) if (!O[p.name] && C.hasXY(p) && p.ctl) O[p.name] = { e: +p.e, n: +p.n, z: C.hasZ(p) ? +p.z : null, src: 'Titik ikat' };
  if (use === 'trav') {   // titik kontrol yang dibidik tetapi tidak masuk rute: dihitung sebagai ikatan samping
    const no = new Set(m.red.map(g => g.to).filter(k => !O[k])), by = {}; if (no.size) for (const q of C.details({ ...P, obs: P.obs.map(b => (b.role === 'K' && no.has(b.to) ? { ...b, role: 'S' } : b.role === 'S' ? { ...b, role: 'X' } : b)) }, O, null, m.red.filter(g => !no.has(g.to))).pts) (by[q.name] || (by[q.name] = [])).push(q);
    const av = (L, k) => (L.some(q => q[k] == null) ? null : L.reduce((s, q) => s + q[k], 0) / L.length); for (const k in by) O[k] = { e: av(by[k], 'e'), n: av(by[k], 'n'), z: av(by[k], 'z'), src: 'Ikatan samping' };
  }
  if (Z && P.set.zsrc !== 'gabung') for (const k in Z) if (O[k]) { O[k].z0 = O[k].z; O[k].z = Z[k]; O[k].zl = true; } return { C: O, Z, use };
}
function heightCompare(P, m) {   // tinggi trigonometris (tanpa waterpass) vs waterpass
  if (!m.lev.ok || !m.red.length) return []; const R = C.adjust(P, { red: m.red, level: false }); if (!R.ok) return []; const out = []; for (const [k, p] of Object.entries(R.pts)) { const q = m.lev.pts[k]; if (q && !R.B.net.pts[k].noZ && (p.freeZ || q.freeZ)) out.push({ name: k, trig: p.z, lev: q.z, d: p.z - q.z, s: Math.sqrt(Math.max(0, p.szz) + Math.max(0, q.szz)) }); } return out.sort(byName);
}
// poligon tertutup yang alat pertamanya tidak di BM, atau BM awalnya hanya pemeriksa: least square tetap bisa menahan BM lainnya
const freed = (P) => P.points.filter(p => p.cek).map(p => p.name);   // BM yang dilepas pengguna
export const lsOnly = (P, m) => (P.trav.ctl === 'kring' || (/^([24]bm|pp)$/.test(P.trav.ctl) && P.points.some(p => p.bmu === 'cek' || p.cek))) && P.trav.view !== 'ls' && P.set.final === 'ls' && !m.trav.ok && m.ls.ok && /^(Azimut awal belum ada|Titik awal \{t\})/.test(m.trav.err || '');
// kesimpulan: apa yang tidak memenuhi syarat
function verdict(P, m) {
  const L = [], add = (lv, t, v) => L.push({ lv, t, v }), net = m.net.on ? m.net : null, t = net ? { ok: false, bm: [] } : m.trav, useT = P.set.final === 'trav' || !m.ls.ok;
  const cm = P.trav.ctl || 'auto', CT = cm !== 'auto' && P.trav.view !== 'ls', open = cm === 'awal';
  const noT = lsOnly(P, m); if (noT) add('info', 'Poligon ini tidak berangkat dari BM yang ditahan, jadi formulir poligon dan salah penutupnya tidak ada. Hasilnya dari least square.'); else if (CT && m.red.length && !t.ok) add('bad', t.err, t.vars); else if (t.noBack) add('warn', t.err, t.vars);
  const back = t.ok && !!t.opt.back, byLS = P.trav.view === 'ls' && m.ls.ok && P.obs.some(o => C.cutOf(o, 'h'));   // sudut penutupnya ditolak atas persetujuan: yang memeriksa least square
  if (back && (t.type !== 'kring' || t.fb == null)) add(byLS ? 'warn' : 'bad', 'Penutup di BM belum ada: saat kembali, dirikan alat lagi di {t}, bidik titik terakhir, lalu bidik {b}', { t: t.route[0], b: t.opt.bs || 'BM1' }); else if (back && m.red.length && new Set(m.red.filter(g => g.from === t.route[0]).map(g => g.set)).size < 2) add('info', 'Alat di {t} tercatat berdiri satu kali. Sudut penutupnya lebih terpercaya bila alat didirikan ulang saat kembali.', { t: t.route[0] });
  if (t.ok && cm === '4bm' && !back && t.type !== 'terikat' && m.ls.ok && P.set.final === 'ls' && freed(P).length) add('info', '{b} tidak ditahan sesuai pilihan pengguna, jadi penutup 4 BM tidak lengkap. Hasilnya dari least square.', { b: freed(P).join(', ') }); else if (t.ok && cm === '4bm' && !back && t.type !== 'terikat') add('bad', 'Kontrol 4 BM belum lengkap: perlu azimut awal (BM1–BM2), koordinat BM3, dan bidikan dari BM3 ke BM4');
  const two = cm === 'kring' && t.ok && t.opt.two, azo = t.ok && t.opt.hold === 'az'; if (t.ok && cm === 'kring' && (two ? t.fb == null : t.type !== 'kring')) add('bad', 'Rute belum kembali ke titik awal: untuk poligon tertutup, titik terakhir harus membidik {t}', { t: t.route[0] });
  // Bowditch hanya kenal titik awal, backsight, dan titik akhir: BM lain yang ditahan tidak ikut menarik poligonnya
  if (t.ok && CT && P.set.final === 'trav' && !net) { const X = (m.bms?.list || []).filter(x => /^t/.test(x.use) && ![t.route[0], t.route[t.route.length - 1], t.opt.bs0 || t.opt.bs, t.fs].includes(x.name)); if (X.length) add('warn', 'Bowditch tidak bisa menahan {b}. Supaya semua BM ikut ditahan, ubah cara membagi kesalahan ke Least square.', { b: X.map(x => x.name).join(', ') }); }
  if (t.ok && cm === 'pp' && t.fb == null) add('warn', 'Pergi–pulang tanpa sudut penutup: saat kembali, dirikan alat di {t} dan bidik lagi backsight-nya', { t: t.route[0] });
  if (t.ok) for (const b of t.bm) { const mm = (v) => Math.round(Math.abs(v) * 1000); if (azo && Math.abs(b.dd) > Math.max(0.1, 10 * b.tol0)) { add('warn', 'Jarak {a} – {b} berbeda {d} mm dari koordinatnya, terlalu besar untuk selisih GNSS biasa: periksa nama BM yang dibidik dan koordinatnya', { a: b.a, b: b.b, d: mm(b.dd) }); continue; } if (azo && b.dd != null) { add('info', 'Jarak {a} – {b}: menurut TS {x} m, menurut koordinat {y} m, berbeda {d} mm. Hanya dicatat; {k} dipakai untuk azimut saja.', { a: b.a, b: b.b, x: b.meas.toFixed(3), y: b.coord.toFixed(3), d: mm(b.dd), k: t.opt.bs }); continue; } if (b.ok === false) add(CT ? 'bad' : 'warn', 'Jarak {a} – {b} di lapangan berbeda {d} mm dari koordinatnya: periksa nama BM, koordinatnya, atau konstanta prisma', { a: b.a, b: b.b, d: mm(b.dd) }); if (b.okZ === false) add(CT && !open ? 'bad' : 'warn', 'Beda tinggi {a} – {b} di lapangan berbeda {d} mm dari koordinatnya: periksa tinggi BM, tinggi alat, atau tinggi prisma', { a: b.a, b: b.b, d: mm(b.ddz) }); }
  if (t.ok && t.type === 'azimut') add('warn', 'Jarak {a} – {b} belum diukur, jadi hanya sudut yang diperiksa. Ukur jaraknya saat alat berdiri di {a}.', { a: t.opt.bs, b: t.route[0] });
  // azimut awal yang tidak ikut diperiksa oleh penutup, dan pasangan BM yang terlalu dekat
  if (t.ok && cm === 'kring' && t.ring && t.bs && t.startAng && !(t.bm[0]?.ok) && m.red.filter(g => g.to === t.bs || g.from === t.bs).length < 2) add('info', 'Bidikan ke {b} hanya sekali dan tidak ikut diperiksa: bila salah bidik, semua titik berputar. Bidik {b} lagi sebelum alat dipindah.', { b: t.bs });
  if (t.ok && CT && t.bs) { const a = C.ptOf(P, t.route[0]), b = C.ptOf(P, t.bs), c = a && b && C.hasXY(a) && C.hasXY(b) ? Math.hypot(b.e - a.e, b.n - a.n) : 0, far = Math.max(...Object.values(t.pts).map(p => Math.hypot(p.e - a.e, p.n - a.n))); if (c > 0 && c < 50 && far > c) add('info', 'Jarak {a} – {b} hanya {c} m. Salah 10 mm di koordinatnya memutar poligon {x}″, atau {y} mm di titik terjauh. Pakai pasangan BM yang lebih jauh bila ada.', { a: t.bs, b: t.route[0], c: c.toFixed(1), x: Math.round(0.01 / c * N.RHO), y: Math.round(10 * far / c) }); }
  if (t.ok && t.pp) { for (const a of t.pp.ang) if (!a.ok) add('warn', 'Sudut di {s} pergi dan pulang berbeda {d}″', { s: a.st, d: Math.round(Math.abs(a.d)) }); for (const l of t.pp.leg) { if (!l.ok) add('warn', 'Jarak {a} – {b} pergi dan pulang berbeda {d} mm', { a: l.a, b: l.b, d: Math.round(Math.abs(l.d) * 1000) }); if (l.okZ === false) add('warn', 'Beda tinggi {a} – {b} pergi dan pulang berbeda {d} mm', { a: l.a, b: l.b, d: Math.round(Math.abs(l.dz) * 1000) }); } }
  if (t.ok) { const k = useT || CT ? 'bad' : 'warn'; if (t.okA === false) add(k, 'Salah penutup sudut poligon melebihi toleransi'); if (t.okL === false) add(k, 'Ketelitian linier poligon di bawah syarat'); if (t.okZ === false) add(k, 'Salah penutup beda tinggi poligon melebihi toleransi'); if (open) add('info', 'Poligon terbuka, terikat di awal saja: dihitung tanpa koreksi karena tidak ada titik akhir yang diketahui'); else if (!t.control && !(P.trav.view === 'ls' && m.ls.ok)) add('warn', 'Poligon terbuka lepas: tidak ada titik akhir yang diketahui, hasil tanpa kontrol'); }
  if (m.ls.ok && !open) { const x = m.ls.chi; if (x && !x.pass) add(m.ls.s0 > 1 ? 'bad' : 'warn', m.ls.s0 > 1 ? 'Uji chi-square tidak lulus: galat ukuran lebih besar dari ketelitian alat' : 'Chi-square di bawah batas: ketelitian alat di Pengaturan terlalu longgar (hasil tetap aman)'); if (!m.ls.dof) add('warn', 'Tidak ada ukuran lebih, uji chi-square tidak bisa dilakukan'); const b = m.st.filter(s => s.st === 'bad').length, n = m.st.filter(s => s.st === 'no' && !C.ptOf(P, s.name)?.cek).length; if (b) add('bad', '{n} titik tidak memenuhi syarat', { n: b }); if (n) add('warn', '{n} titik tanpa ukuran pemeriksa', { n }); }
  if (net) {
    const bad = (q, n, k) => { if (q.err) return add('warn', k ? 'Jalur {p} belum bisa diperiksa: ukurannya belum lengkap' : 'Poligon {n} ({p}) belum bisa diperiksa: ukurannya belum lengkap', { n, p: q.route.join(' → ') }); const v = { n, p: q.route.join(' → '), d: q.t.fb == null ? '' : q.t.fb.toFixed(0), r: q.t.ratio ? q.t.ratio.toFixed(0) : '', z: q.t.fz == null ? '' : (q.t.fz * 1000).toFixed(0) }; if (q.t.okA === false) add('bad', k ? 'Jalur {p}: salah penutup sudut {d}″ melebihi toleransi' : 'Poligon {n}: salah penutup sudut {d}″ melebihi toleransi', v); if (q.t.okL === false) add('bad', k ? 'Jalur {p}: ketelitian linier 1 : {r} di bawah syarat' : 'Poligon {n}: ketelitian linier 1 : {r} di bawah syarat', v); if (q.t.okZ === false) add('bad', k ? 'Jalur {p}: salah penutup beda tinggi {z} mm melebihi toleransi' : 'Poligon {n}: salah penutup beda tinggi {z} mm melebihi toleransi', v); };
    for (const q of net.loops) bad(q, q.n, false); for (const q of net.links) bad(q, 0, true);
    for (const b of net.br) if (!b.rep) add('warn', 'Cabang {p} tidak menutup: sudut yang salah di sana tidak akan terlihat', { p: b.paths.map(x => x.join(' → ')).join(' ; ') });
  }
  for (const l of m.lines) { if (l.ok === false) add('bad', 'Waterpass jalur {l}: salah penutup melebihi toleransi', { l: l.line }); if (l.brk.length) add('bad', 'Waterpass jalur {l}: urutan titik terputus', { l: l.line }); if (l.bad) add('bad', 'Waterpass jalur {l}: ada bacaan yang belum lengkap', { l: l.line }); } if (m.lev.ok && m.lev.chi && !m.lev.chi.pass && m.lev.s0 > 1) add('bad', 'Uji chi-square waterpass tidak lulus');
  if (m.conf.length) add('warn', '{n} nama titik dipakai di tempat berbeda', { n: m.conf.length });
  // data ada tetapi tidak terhitung: tidak pernah disebut memenuhi syarat
  if (m.red.length && !m.ls.ok && !t.ok && !CT) add('bad', m.ls.err, m.ls.vars); if (m.lines.length && !m.lev.ok) add('bad', m.lev.err, m.lev.vars);
  const any = !!(t.ok || m.ls.ok || m.lev.ok || m.lines.some(l => l.ok != null)), chk = !!((t.ok && t.control) || (!open && m.ls.ok && m.st.some(s => s.st !== 'fix' && s.st !== 'no')) || m.lines.some(l => l.ok != null) || (m.lev.ok && m.lev.dof > 0));
  if (any && !chk && !(open && t.ok)) add('warn', 'Tidak ada ukuran pemeriksa: benar atau salahnya hasil tidak bisa dibuktikan'); const ok = !L.some(x => x.lv === 'bad');
  return { list: L, ok, any, st: !any ? 'none' : !ok ? 'bad' : open && t.ok ? 'open' : chk ? 'ok' : 'free' };
}
// ringkas untuk bilah status & riwayat "sebelum → sesudah"
export function brief(P, m) { const t = m.trav; return { fb: t.ok ? t.fb : null, tolA: t.ok ? t.tolA : null, okA: t.ok ? t.okA : null, lin: t.ok ? t.lin : null, ratio: t.ok ? t.ratio : null, okL: t.ok ? t.okL : null, fz: t.ok ? t.fz : null, okZ: t.ok ? t.okZ : null, s0: m.ls.ok ? m.ls.s0 : null, dof: m.ls.ok ? m.ls.dof : null, chi: m.ls.ok && m.ls.chi ? m.ls.chi.pass : null }; }
