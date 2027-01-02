// MineGeo Survey — saran penolakan: tiap ukuran yang dicurigai dicoba ditolak, seluruh hitungan diulang, lalu akibatnya dibandingkan.
// Data asli tidak diubah; penolakan baru berlaku setelah disetujui pengguna dan bisa dipakai lagi. Modul murni.
import * as C from './svcore.js';
import { calc } from './svcalc.js';

const NM = { h: 'Hz', v: 'V' };
/* calon: { key, kind, t, v, cut: [[id bidikan, komponen]], pt | slag, rows }
   kind: h | v (satu bacaan) · a (sudut di satu berdiri alat) · d (jarak satu arah) · z (beda tinggi satu arah) · bm · slag */
export function candidates(P, m) {
  const out = new Map(), by = new Map(P.obs.map(o => [o.id, o])), no = new Map(P.obs.map((o, i) => [o.id, i + 1])), stn = C.setupNames(P), sets = {}; for (const g of m.red) (sets[g.set] || (sets[g.set] = [])).push(g);
  const put = (c) => { c.key = c.pt ? 'bm|' + c.pt : c.slag ? 'L|' + c.slag : c.cut.map(x => x.join(':')).sort().join(','); if ((c.cut ? c.cut.length : true) && !out.has(c.key)) out.set(c.key, { rows: (c.cut || []).map(x => x[0]), ...c }); };
  const one = (id, k) => { const o = by.get(id); if (o) put({ kind: k, t: 'Tolak {q} {f} baris #{i}: {a} → {b}', v: { q: NM[k], f: C.faceOf(o) === 2 ? 'LB' : 'B', i: no.get(id), a: stn[o.set], b: o.to }, cut: [[id, k]] }); };
  const leg = (G, k) => { if (G.length) put({ kind: k, t: k === 'd' ? 'Tolak jarak {a} → {b}' : 'Tolak beda tinggi {a} → {b}', v: { a: G[0].from, b: G[0].to }, cut: G.flatMap(g => g.ids).map(i => [i, k]) }); };
  const pick = (ids) => { const S = new Set(ids); return m.red.filter(g => g.ids.some(i => S.has(i))); }, dirs = (G, k, sep) => { const o = {}; for (const g of G) { const q = g.from + '|' + (sep ? g.set : ''); (o[q] || (o[q] = [])).push(g); } Object.values(o).forEach(L => leg(L, k)); };
  // sudut antara dua sasaran: kedua arahnya dilepas, karena tidak bisa diketahui sasaran mana yang salah dibidik
  const angle = (G) => { const o = {}; for (const g of G) if (g.hz != null) (o[g.set] || (o[g.set] = [])).push(g); const many = Object.keys(o).length > 1, L = P.setups; for (const s in o) { const t = [...new Set(o[s].map(g => g.to))], i = L.filter(x => stn[x.id] === o[s][0].from).findIndex(x => String(x.id) === s) + 1; if (t.length > 1) put({ kind: 'a', t: many ? 'Tolak sudut di {s} ({a} → {b}), berdiri alat ke-{i}' : 'Tolak sudut di {s} ({a} → {b})', v: { s: o[s][0].from, a: t[0], b: t[1], i }, cut: o[s].flatMap(g => g.ids).map(x => [x, 'h']) }); } };
  for (const f of m.find) {
    if (f.off || f.k === 'split') continue; const G = f.ids.length ? pick(f.ids) : [];
    if (f.k === 'V' || f.k === 'Hz') f.ids.forEach(i => one(i, f.k === 'V' ? 'v' : 'h')); else if (f.k === 'ulang') f.ids.forEach(i => one(i, f.q === 'V' ? 'v' : 'h'));
    else if (f.k === 'mb') dirs(G, 'd'); else if (f.k === 'mbz') dirs(G, 'z'); else if (f.k === 'seri') angle(G); else if (f.k === 'pp') { if (f.c === 'a') angle(G); else dirs(G, f.c, true); }
  }
  for (const S of m.net.on ? m.net.loops.concat(m.net.links).map(q => q.sus) : [m.sus]) if (S) for (const x of S.L.slice(0, 4).concat(S.all ? S.all.slice(0, 3).filter(x => !S.L.includes(x)) : [])) { if (S.kind === 'sudut') angle(m.red.filter(g => g.from === x.st && (x.dup ? true : g.to === x.bs || g.to === x.fs))); else { const G = m.red.filter(g => (g.from === x.a && g.to === x.b) || (g.from === x.b && g.to === x.a)); dirs(G, 'd'); if (new Set(G.map(g => g.from)).size > 1) put({ kind: 'd', t: 'Tolak jarak {a} – {b}, kedua arah', v: { a: x.a, b: x.b }, cut: G.flatMap(g => g.ids).map(i => [i, 'd']) }); } }
  // residu terbesar di least square; yang sama besarnya ikut dicoba, karena tidak bisa dibedakan dari residunya saja
  const snoop = (R) => { if (!R || !R.ok || !(R.dof > 0)) return []; const L = R.obs.filter(o => o.r > 0.02 && o.id !== 'P' && Math.abs(o.w) > (+P.set.crit || 3.29)).sort((a, b) => Math.abs(b.w) - Math.abs(a.w)); return L.filter((o, i) => i < 10 && Math.abs(o.w) > 0.8 * Math.abs(L[0].w)); };
  for (const o of snoop(m.ls)) { if (/^L/.test(o.id)) { slag(o.id.slice(1)); continue; } const g = m.red.find(r => r.key === o.id); if (!g) continue; if (o.t === 'dir') { const L = sets[g.set].filter(x => x.hz != null); if (new Set(L.map(x => x.to)).size === 2) angle(L); else put({ kind: 'h', t: 'Tolak arah Hz {a} → {b}', v: { a: g.from, b: g.to }, cut: g.ids.map(i => [i, 'h']) }); } else leg([g], o.t === 'sd' || o.t === 'hd' ? 'd' : 'z'); }
  for (const o of snoop(m.lev)) if (/^L/.test(o.id)) slag(o.id.slice(1));
  function slag(id) { const s = P.level.slags.find(x => String(x.id) === id); if (s) put({ kind: 'slag', slag: s.id, t: 'Tolak slag {a} → {b}', v: { a: s.from, b: s.to } }); }
  // koordinat BM yang tidak cocok: dicoba dilepas satu per satu, lalu dihitung sebagai titik biasa
  const k = m.bmk; if (k && !k.fit && !k.small && k.n > 2) for (const nm of [k.a, ...k.list.map(x => x.name)]) put({ kind: 'bm', pt: nm, t: 'Jangan pakai koordinat {b} sebagai titik tetap', v: { b: nm } });
  return [...out.values()].slice(0, 24);
}

const addCut = (o, c) => [...new Set((o.cut || '') + c)].sort().join('');
// terapkan satu calon ke salinan (atau ke data proyek bila sudah disetujui). plan 'ls': rantai poligon terputus, dilanjutkan dengan least square
export function applyReject(P, c, plan, opt) {
  if (c.parts) { const Q = c.parts.reduce((q, x) => applyReject(q, x, ''), P); return plan ? applyReject(Q, {}, plan, opt) : Q; }
  const Q = { ...P, set: { ...P.set }, trav: { ...P.trav } }; if (c.cut) { const M = {}; for (const [i, k] of c.cut) M[i] = (M[i] || '') + k; Q.obs = P.obs.map(o => (M[o.id] ? { ...o, cut: addCut(o, M[o.id]) } : o)); }
  if (c.pt) Q.points = P.points.map(p => (p.name === c.pt ? { ...p, ctl: '' } : p)); if (c.slag) Q.level = { ...P.level, slags: P.level.slags.map(s => (s.id === c.slag ? { ...s, on: false } : s)) };
  if (plan === 'ls') { Q.set.final = 'ls'; Q.trav.view = 'ls'; if (opt) { Q.trav.bm = { ...P.trav.bm, b1: opt.b, b2: opt.a }; } else Q.trav.ctl = 'auto'; }
  return Q;
}
// seberapa jauh dari syarat: 1 = tepat di batas. null = tidak ada yang bisa dinilai
export function score(P, m) {
  const t = m.trav, R = m.ls, T = P.set.tol, r = []; for (const q of m.net.on ? m.net.loops.concat(m.net.links).map(x => x.t).filter(Boolean) : t.ok && P.trav.view !== 'ls' ? [t] : []) { if (q.fb != null) r.push(Math.abs(q.fb) / q.tolA); if (q.lin != null) r.push(q.lin * T.lin / q.per); if (q.fz != null) r.push(Math.abs(q.fz) * 1000 / q.tolZ); }
  if (P.trav.ctl !== 'awal') for (const x of [R, m.lev]) if (x.ok && x.dof > 0 && x.chi) r.push(Math.sqrt(x.chi.x / x.chi.hi)); return r.length ? Math.max(...r) : null;
}
const bads = (m, all) => m.find.filter(f => f.lv === 'bad' && !f.off && (all || f.k !== 'tutup')).length, dofOf = (m) => (m.ls.ok ? m.ls.dof : 0) + (!m.red.length && m.lev.ok ? m.lev.dof : 0);
export function measure(P, m) { const t = m.trav, l = P.trav.view === 'ls' || m.net.on || !t.ok; return { st: m.verdict.st, n: bads(m), dof: dofOf(m), score: score(P, m), ls: l, fb: l ? null : t.fb, lin: l ? null : t.lin, ratio: l ? null : t.ratio, fz: l ? null : t.fz, s0: m.ls.ok && m.ls.dof ? m.ls.s0 : m.lev.ok && m.lev.dof ? m.lev.s0 : null }; }
function tryOne(P, m, a0, c, plan) {
  const Q = applyReject(P, c, plan, m.azp), q = calc(Q), b = measure(Q, q), A = m.fin.C, B = q.fin.C, xy = (k, O) => C.hasXY(O[k] || {}), nm = Object.keys(A).filter(k => xy(k, A)), lost = nm.filter(k => !xy(k, B)), lostZ = nm.filter(k => A[k].z != null && B[k] && B[k].z == null);
  let mv = 0, at = '', dz = 0; for (const k of nm) if (xy(k, B)) { const d = Math.hypot(A[k].e - B[k].e, A[k].n - B[k].n); if (d > mv) { mv = d; at = k; } if (A[k].z != null && B[k].z != null) dz = Math.max(dz, Math.abs(A[k].z - B[k].z)); }
  const open = P.trav.ctl === 'awal', whole = !lost.length && !lostZ.length, good = whole && !bads(q, true) && (open ? b.st === 'open' : b.st === 'ok' && b.dof > 0), s0 = a0.score ?? Infinity, better = whole && b.st !== 'none' && (open || b.dof > 0) && (b.score ?? 0) <= s0 * 1.05 && (b.n < a0.n || (b.score ?? 0) < 0.5 * s0);
  const det = (c.cut || (c.parts || []).flatMap(x => x.cut || [])).some(x => x[1] === 'h') ? Math.max(0, m.det.pts.length - q.det.pts.length) : 0; return { ...c, plan, after: b, lost, lostZ, mv, at, dz, det, good, better };
}
// satu calon: dengan cara hitung sekarang; bila rantainya putus atau belum memenuhi, dicoba juga dengan least square
export function evaluate(P, m, c, a0 = measure(P, m)) {
  const r = tryOne(P, m, a0, c, ''); if (r.good || P.trav.view === 'ls' || P.trav.ctl === 'awal' || c.kind === 'slag' || !m.red.length) return r; const s = tryOne(P, m, a0, c, 'ls'); return s.good || (s.better && !r.better) ? s : r;
}
/* urutan saran. rec = satu-satunya penolakan yang membuat semuanya cocok; tie = beberapa sama baiknya, jadi penutup tidak bisa membuktikan yang mana */
export function rank(L) {
  const S = (x) => x.after.score ?? 0, K = { bm: 1 }, set = (x) => (x.cut || (x.parts || []).flatMap(p => p.cut || [])).map(q => q.join(':')), sub = (a, b) => { const A = set(a), B = new Set(set(b)); return A.length > 0 && A.length < B.size && A.every(q => B.has(q)); };
  // yang menolak lebih banyak untuk hasil yang sama tidak ditawarkan; yang belum cukup hanya tampil bila tidak ada yang berhasil
  const ok = L.filter(x => x.good), pool = ok.length ? ok.filter(x => !ok.some(y => sub(y, x) && S(y) <= S(x) + 0.1)) : L.filter(x => x.better), list = pool.sort((a, b) => b.good - a.good || (K[a.kind] || 0) - (K[b.kind] || 0) || S(a) - S(b)), g = list.filter(x => x.good).sort((a, b) => S(a) - S(b)), sure = g.length === 1 || (g.length > 1 && S(g[1]) > 3 * S(g[0]) + 0.2);
  for (const x of list) { x.rec = sure && x === g[0]; x.tie = !sure && x.good; } return list.sort((a, b) => b.rec - a.rec).slice(0, ok.length ? 8 : 4);
}
/* dua kesalahan sekaligus: hanya dicari bila tidak ada satu penolakan pun yang cukup */
export function pairs(L, max = 60) {
  const C2 = L.filter(c => !c.slag).sort((a, b) => (a.after.score ?? 1e9) - (b.after.score ?? 1e9)).slice(0, 12), out = []; for (let i = 0; i < C2.length; i++) for (let j = i + 1; j < C2.length; j++) { const a = C2[i], b = C2[j], S = new Set((a.cut || []).map(x => x.join())); if ((b.cut || []).some(x => S.has(x.join()))) continue; const p = [a, b].map(({ key, kind, t, v, cut, pt, rows }) => ({ key, kind, t, v, cut, pt, rows })); out.push({ key: p.map(x => x.key).join('+'), kind: 'two', parts: p, rows: p.flatMap(x => x.rows) }); } return out.slice(0, max);
}
// dijalankan bertahap supaya jendela tetap bisa dipakai: next() menghitung satu calon; selesai bila mengembalikan false
export function search(P, m) {
  const before = measure(P, m), q = candidates(P, m), one = [], two = []; let Q = q.slice(), at2 = false; const S = { before, done: false, n: 0, get list() { return rank(one.some(x => x.good) ? one : one.concat(two)); }, next() {
    if (!Q.length) { if (at2 || one.some(x => x.good) || one.length < 2) { S.done = true; return false; } at2 = true; Q = pairs(one); if (!Q.length) { S.done = true; return false; } } (at2 ? two : one).push(evaluate(P, m, Q.shift(), before)); S.n++; return true; } }; return S;
}
export function suggest(P, m) { const S = search(P, m); while (S.next()); return S; }

// ---------- penolakan yang sudah disetujui ----------
export function commit(P, m, r, why) {
  if (r.parts) { const was = r.plan === 'ls' ? { ...r.parts[0], plan: 'ls' } : r.parts[0]; commit(P, m, was, why); return commit(P, m, { ...r.parts[1], plan: '' }, why); }
  const was = r.plan === 'ls' ? { final: P.set.final, view: P.trav.view || '', ctl: P.trav.ctl, bm: P.trav.bm } : null, e = { id: C.nid(P), kind: r.kind, t: r.t, v: r.v, why, was }; if (r.cut) e.cut = r.cut; if (r.pt) { e.pt = r.pt; e.ctl = C.ptOf(P, r.pt).ctl; } if (r.slag) e.slag = r.slag;
  const Q = applyReject(P, r, r.plan, m.azp); if (r.cut) { const S = new Map(Q.obs.map(o => [o.id, o.cut])); for (const o of P.obs) if (S.get(o.id)) o.cut = S.get(o.id); } if (r.pt) C.ptOf(P, r.pt).ctl = ''; if (r.slag) P.level.slags.find(s => s.id === r.slag).on = false; P.set.final = Q.set.final; Object.assign(P.trav, Q.trav); (P.rej || (P.rej = [])).push(e); return e;
}
// yang masih berlaku: bacaan yang sudah dibetulkan atau dihapus tidak dihitung lagi
export function active(P) { const by = new Map(P.obs.map(o => [o.id, o])); return (P.rej || []).filter(e => (e.cut ? e.cut.some(([i, k]) => by.get(i) && C.cutOf(by.get(i), k)) : e.pt ? C.ptOf(P, e.pt) && !C.ptOf(P, e.pt).ctl : P.level.slags.some(s => s.id === e.slag && s.on === false))); }
export function restore(P, id) {
  const e = (P.rej || []).find(x => x.id === id); if (!e) return false; P.rej = P.rej.filter(x => x !== e); const keep = new Set(active(P).flatMap(x => (x.cut || []).map(q => q.join(':'))));
  if (e.cut) for (const [i, k] of e.cut) { const o = P.obs.find(q => q.id === i); if (o && o.cut && !keep.has(i + ':' + k)) { o.cut = o.cut.replace(k, ''); if (!o.cut) delete o.cut; } } if (e.pt && C.ptOf(P, e.pt)) C.ptOf(P, e.pt).ctl = e.ctl; if (e.slag) { const s = P.level.slags.find(x => x.id === e.slag); if (s) delete s.on; }
  if (e.was && P.trav.view === 'ls') { const n = active(P).find(x => x.kind === 'a' || x.kind === 'h' || x.kind === 'd'); if (n) n.was = n.was || e.was; else { P.set.final = e.was.final; P.trav.view = e.was.view; P.trav.ctl = e.was.ctl; P.trav.bm = e.was.bm; } } return true;
}
