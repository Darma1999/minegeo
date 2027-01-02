// MineGeo Survey — jaringan poligon: banyak poligon yang saling menempel, jalur antar-BM, dan cabang. Mencari sendiri tiap poligon di
// jaringan lalu memeriksa penutupnya dari ukuran mentah; cabang yang tidak menutup disebutkan. Perataannya tetap least square. Modul murni.
import * as C from './svcore.js';
import * as N from './svnet.js';
const D2R = N.D2R, n360 = (x) => ((x % 360) + 360) % 360, az = (a, b) => n360(Math.atan2(b.e - a.e, b.n - a.n) / D2R), key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const known = (P, k) => { const p = C.ptOf(P, k); return !!p && !p.off && String(p.ctl || '').includes('XY') && C.hasXY(p); };

/* semua berdiri alat di titik yang sama dijadikan satu lingkaran arah lewat sasaran yang sama-sama dibidik, supaya sudut antara sisi
   dari dua kali berdiri alat tetap bisa dihitung. → { red, sh: { set: geseran Hz } } */
export function mergeSets(red) {
  const by = {}, sh = {}, to = {}; for (const g of red) if (!g.free && g.hz != null) ((by[g.from] || (by[g.from] = {}))[g.set] || (by[g.from][g.set] = [])).push(g);
  for (const st in by) {
    const left = new Set(Object.keys(by[st])); let have = null, root = 0;
    while (left.size) {
      let s = null, com = []; if (have) for (const k of left) { const c = by[st][k].filter(g => have[g.to] !== undefined); if (c.length > com.length) { s = k; com = c; } }
      if (s == null) { s = [...left][0]; have = {}; root = by[st][s][0].set; }   // tidak ada sasaran yang sama: lingkaran arahnya tetap sendiri
      let x = 0, y = 0; for (const g of com) { const d = (have[g.to] - g.hz) * D2R; x += Math.cos(d); y += Math.sin(d); }
      sh[s] = com.length ? Math.atan2(y, x) / D2R : 0; to[s] = root; left.delete(s); for (const g of by[st][s]) if (have[g.to] === undefined) have[g.to] = g.hz + sh[s];
    }
  }
  return { red: red.map(g => (to[g.set] === undefined || g.hz == null || to[g.set] === g.set ? g : { ...g, hz: n360(g.hz + sh[g.set]), set: to[g.set] })), sh, to };
}

// sisi = jarak yang terukur antara dua titik; stn = titik yang didirikan alat
function graph(P, red) {
  const stn = new Set(red.filter(g => !g.free).map(g => g.from)), ed = new Map(), adj = {}, sum = {};
  for (const g of red) if (!g.free && g.hd != null && g.from !== g.to) { const k = key(g.from, g.to), e = sum[k] || (sum[k] = { a: g.from, b: g.to, s: 0, n: 0 }); e.s += g.hd; e.n++; }
  for (const k in sum) { const e = { k, a: sum[k].a, b: sum[k].b, d: sum[k].s / sum[k].n }; ed.set(k, e); (adj[e.a] || (adj[e.a] = [])).push([e.b, e]); (adj[e.b] || (adj[e.b] = [])).push([e.a, e]); } return { stn, ed, adj };
}
// pohon jalur terpendek dari r; pass(k) = boleh dilewati
function tree(G, r, pass) {
  const d = { [r]: 0 }, par = {}, done = new Set(), Q = [[0, r]]; while (Q.length) { let bi = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[bi][0]) bi = i; const [q, c] = Q.splice(bi, 1)[0]; if (done.has(c)) continue; done.add(c); if (c !== r && !pass(c)) continue; for (const [t, e] of G.adj[c] || []) { const x = q + e.d; if (d[t] === undefined || x < d[t] - 1e-9) { d[t] = x; par[t] = [c, e]; Q.push([x, t]); } } }
  return { d, par, path(t) { const L = [t]; while (L[0] !== r) { if (!par[L[0]]) return null; L.unshift(par[L[0]][0]); } return L; } };
}
/* poligon-poligon terkecil yang saling bebas (minimum cycle basis, Horton): jumlahnya = sisi − titik + 1. Hanya lewat titik yang didirikan alat. */
let memo = { k: '', v: null };
export function cycles(G) {
  const E = [...G.ed.values()].filter(e => G.stn.has(e.a) && G.stn.has(e.b)), sig = E.map(e => e.k + ':' + e.d.toFixed(2)).sort().join(';'); if (memo.k === sig) return memo.v; const adj = {}; for (const e of E) { (adj[e.a] || (adj[e.a] = [])).push([e.b, e]); (adj[e.b] || (adj[e.b] = [])).push([e.a, e]); }
  const H = { adj }, V = Object.keys(adj), seen = new Set(), comp = []; for (const v of V) if (!seen.has(v)) { const c = [v]; seen.add(v); for (let i = 0; i < c.length; i++) for (const [t] of adj[c[i]]) if (!seen.has(t)) { seen.add(t); c.push(t); } comp.push(c); }
  const nu = E.length - V.length + comp.length, out = []; if (nu > 0) {
    const ix = new Map(E.map((e, i) => [e.k, i])), cand = [], dup = new Set(); for (const c of comp) { const R = c.filter(v => adj[v].length > 2); for (const r of R.length ? R : c.slice(0, 1)) { const T = tree(H, r, () => true); for (const e of E) { if (T.d[e.a] === undefined || T.par[e.a]?.[1] === e || T.par[e.b]?.[1] === e) continue; const p = T.path(e.a), q = T.path(e.b), s = new Set(p); if (q.slice(1).some(x => s.has(x))) continue; const rt = p.concat(q.slice(1).reverse()), ks = rt.map((x, i) => ix.get(key(x, rt[(i + 1) % rt.length]))), id = ks.slice().sort((a, b) => a - b).join(); if (rt.length < 3 || dup.has(id)) continue; dup.add(id); cand.push({ rt, ks, d: T.d[e.a] + T.d[e.b] + e.d }); } } }
    cand.sort((a, b) => a.d - b.d || a.rt.length - b.rt.length); const piv = new Map(); for (const c of cand) { if (out.length >= nu) break; let v = 0n; for (const i of c.ks) v ^= 1n << BigInt(i); while (v) { const h = v.toString(2).length - 1, w = piv.get(h); if (w === undefined) { piv.set(h, v); out.push(c.rt); break; } v ^= w; } }
  }
  memo = { k: sig, v: out }; return out;
}

// satu poligon ditutup sendiri memakai hitungan poligon biasa; azimut dan titik awalnya dari hasil sementara, tidak memengaruhi penutupnya
function closeRing(P, red, rt, pos) {
  const o = pos(rt[0]) || { e: 500000, n: 9900000, z: 0 }, q = pos(rt[1]), A = { name: rt[0], e: o.e, n: o.n, z: o.z ?? 0, ctl: 'XYZ', sxy: 0, sz: 0 }, Q = { ...P, points: [A], azs: [{ id: -1, from: rt[0], to: rt[1], az: q ? az(o, q) : 0, on: true }] }, t = C.traverse(Q, { route: rt.concat(rt[0]), bs: '', fs: '', ang: 'rata', rule: 'bowditch', red }); return { t, Q };
}
const pass = (t) => t.okA !== false && t.okL !== false && t.okZ !== false;

/* → { is: bentuknya jaringan, loops: [{ n, route, t | err, ok, Q }], links: [{ route, t, ok }], br: [{ path: [[…]], from, pts, stn, rep, ce }], side: titik yang dibidik sekali, free } */
export function network(P, red, pos = () => null) {
  const none = { is: false, loops: [], links: [], br: [], side: [], loose: new Set() }; if (!red.length || red.some(g => g.free)) return none;
  const G = graph(P, red), ord = new Map([...G.stn].map((k, i) => [k, i])), M = mergeSets(red), L = C.legsOf(P, M.red), core = new Set(), on = (rt, ring) => rt.forEach((k, i) => { if (ring || i < rt.length - 1) core.add(key(k, rt[(i + 1) % rt.length])); });
  const loops = cycles(G).map(rt => { const s = rt.reduce((m, k) => (known(P, k) !== known(P, m) ? known(P, k) : ord.get(k) < ord.get(m)) ? k : m, rt[0]), i = rt.indexOf(s); let r = rt.slice(i).concat(rt.slice(0, i)); if (ord.get(r[r.length - 1]) < ord.get(r[1])) r = [r[0], ...r.slice(1).reverse()]; return r; }).sort((a, b) => a.reduce((s, k) => s + ord.get(k), 0) / a.length - b.reduce((s, k) => s + ord.get(k), 0) / b.length);
  for (const r of loops) on(r, true);
  // jalur antar-BM: BM yang saling membidik dianggap satu kelompok; tiap kelompok disambung lewat jalur terpendek
  const KN = Object.keys(G.adj).filter(k => known(P, k)), grp = Object.fromEntries(KN.map(k => [k, k])), root = (k) => { while (grp[k] !== k) k = grp[k]; return k; }, links = []; for (const e of G.ed.values()) if (grp[e.a] && grp[e.b]) grp[root(e.a)] = root(e.b);
  { const L2 = []; for (const a of KN) if (G.stn.has(a)) { const T = tree(G, a, k => G.stn.has(k) && !known(P, k)); for (const b of KN) if (b !== a && T.d[b] !== undefined && !(G.stn.has(b) && ord.get(b) < ord.get(a))) { const p = T.path(b); if (p && p.length > 2) L2.push([T.d[b], p]); } } L2.sort((x, y) => x[0] - y[0]); for (const [, p] of L2) { const a = root(p[0]), b = root(p[p.length - 1]); if (a === b) continue; grp[a] = b; links.push(p); on(p, false); } }
  // sisi yang tidak masuk poligon atau jalur mana pun = cabang; titik di belakangnya tidak terperiksa
  const rest = [...G.ed.values()].filter(e => !core.has(e.k) && !(known(P, e.a) && known(P, e.b))), cn = new Set([...core].flatMap(k => { const e = G.ed.get(k); return [e.a, e.b]; })); if (!cn.size) for (const k of KN) cn.add(k); for (const k of KN) cn.add(k);
  const br = [], side = [], used = new Set(); for (const e0 of rest) {
    if (used.has(e0)) continue; const S = [e0], nodes = new Set([e0.a, e0.b]); used.add(e0); for (let i = 0; i < S.length; i++) for (const x of [S[i].a, S[i].b]) if (!cn.has(x)) for (const [t, e] of G.adj[x]) if (!used.has(e)) { used.add(e); S.push(e); nodes.add(t); }
    const at = [...nodes].filter(k => cn.has(k)), from = at.slice().sort((a, b) => (known(P, b) - known(P, a)) || (ord.get(a) ?? 1e9) - (ord.get(b) ?? 1e9))[0] || [...nodes].sort((a, b) => (ord.get(a) ?? 1e9) - (ord.get(b) ?? 1e9))[0], ks = new Set(S.map(e => e.k)), T = tree({ adj: Object.fromEntries([...nodes].map(k => [k, G.adj[k].filter(([, e]) => ks.has(e.k))])) }, from, () => true), leaf = [...nodes].filter(k => k !== from && !Object.values(T.par).some(p => p[0] === k)), paths = leaf.map(k => T.path(k)).filter(Boolean);
    const inner = [...nodes].filter(k => k !== from && G.stn.has(k)); if (!inner.length) { side.push({ from, to: [...nodes].filter(k => k !== from) }); continue; }
    // diukur dua kali (pergi–pulang): tiap sudut di cabang punya ukuran kedua dari berdiri alat lain
    const L0 = C.legsOf(P, red), twice = paths.every(p => p.slice(0, -1).every((s, i) => { const nx = p[i + 1], bk = i ? [p[i - 1]] : (G.adj[s] || []).map(x => x[0]).filter(k => !nodes.has(k)); return bk.some(b => (L0.ang(b, s, nx)?.k || 0) > 1); }));
    const cut = new Set([...ks]), seen = new Set(KN.length ? KN : [from]), Q = [...seen]; for (let i = 0; i < Q.length; i++) for (const [t, e] of G.adj[Q[i]] || []) if (!cut.has(e.k) && !seen.has(t)) { seen.add(t); Q.push(t); }
    br.push({ from, paths, rep: twice, pts: Object.keys(G.adj).filter(k => !seen.has(k)), stn: inner.length, len: S.reduce((s, e) => s + e.d, 0) });
  }
  const nl = loops.length, occ = br.length > 0, loose = new Set(br.filter(b => !b.rep).flatMap(b => b.pts).concat(side.flatMap(s => s.to)));
  const is = nl > 1 || (nl === 1 && (links.length > 0 || occ)) || (links.length > 0 && occ), bsOf = (s, no) => (G.adj[s] || []).map(x => x[0]).find(k => known(P, k) && k !== no && L.ang(k, s, no)) || '';
  return { is, br, side, loose, get loops() { const v = loops.map((route, i) => { const { t, Q } = closeRing(P, M.red, route, pos); return { n: i + 1, route, t: t.ok ? t : null, err: t.ok ? '' : t.err, vars: t.vars, ok: t.ok ? pass(t) : null, Q, sus: t.ok && !pass(t) ? C.suspects(Q, t, M.red) : null }; }); Object.defineProperty(this, 'loops', { value: v }); return v; }, get links() { const v = links.map(p => { const e = p.length - 1, r = G.stn.has(p[0]) ? p : p.slice().reverse(), t = C.traverse(P, { route: r, bs: bsOf(r[0], r[1]), fs: G.stn.has(r[e]) ? bsOf(r[e], r[e - 1]) : '', ang: 'rata', rule: 'bowditch', red: M.red }); return { route: r, t: t.ok ? t : null, err: t.ok ? '' : t.err, vars: t.vars, ok: t.ok ? pass(t) : null, Q: P, sus: t.ok && !pass(t) ? C.suspects(P, t, M.red) : null }; }); Object.defineProperty(this, 'links', { value: v }); return v; }, nLoop: nl, nLink: links.length, red: M.red };
}

/* koreksi perataan di tiap titik: koordinat akhir dikurangi hitungan maju dari BM tanpa koreksi (jalur terpendek).
   Titik detail ikut bergeser dan berputar bersama alatnya. → { C: { nama: { de, dn, dz } }, d: sejajar dengan det.pts } | null */
export function corrections(P, red, F, det) {
  if (!red.length || red.some(g => g.free)) return null; const G = graph(P, red), M = mergeSets(red), L = C.legsOf(P, M.red); let s0 = '', b0 = ''; for (const s of G.stn) if (known(P, s) && F[s]) { const b = (G.adj[s] || []).map(x => x[0]).find(k => known(P, k) && F[k]); if (b) { s0 = s; b0 = b; break; } } if (!s0) return null;
  const A = F[s0], R = { [s0]: { e: A.e, n: A.n, z: A.z ?? null, par: b0, az: az(A, F[b0]) } }, Q = [[0, s0]]; const done = new Set();
  while (Q.length) { let bi = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[bi][0]) bi = i; const [q, s] = Q.splice(bi, 1)[0]; if (done.has(s)) continue; done.add(s); const p = R[s]; if (!G.stn.has(s)) continue; for (const [t, e] of G.adj[s]) { if (done.has(t) || t === p.par || (R[t] && R[t].q <= q + e.d)) continue; const a = L.ang(p.par, s, t), d = a && L.dist(s, t, A.e, A.z || 0), h = L.dz(s, t); if (!a || !d) continue; const w = (p.az + a.a) * D2R; R[t] = { e: p.e + d.d * Math.sin(w), n: p.n + d.d * Math.cos(w), z: p.z != null && h ? p.z + h.d : null, par: s, az: n360(p.az + a.a + 180), q: q + e.d }; Q.push([q + e.d, t]); } }
  const out = {}; for (const k in R) if (F[k]) out[k] = { de: F[k].e - R[k].e, dn: F[k].n - R[k].n, dz: F[k].z != null && R[k].z != null ? F[k].z - R[k].z : null };
  const hz = {}; for (const g of M.red) if (g.hz != null) hz[g.from + '|' + g.to] ??= g.hz; const d = det.map(q => { const p = R[q.from], f = F[q.from], h = p && hz[q.from + '|' + p.par]; if (!p || !f || h == null || q.o == null || q.e == null) return null; const o = (p.az - h + (M.sh[q.set] || 0)) * D2R, w = o - q.o, x = q.e - f.e, y = q.n - f.n; return { de: q.e - (p.e + x * Math.cos(w) + y * Math.sin(w)), dn: q.n - (p.n - x * Math.sin(w) + y * Math.cos(w)), dz: out[q.from]?.dz ?? null }; });
  return { C: out, d, from: s0 };
}
