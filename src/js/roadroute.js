// MineGeo - RUTE JALAN OTOMATIS (fungsi murni, tanpa DOM; diuji di tests/accuracy.mjs)
// Hybrid A*: keadaan = posisi + ARAH; langkah = potongan lurus / busur dengan jari-jari ≥ R min (tikungan balik boleh
// memakai R switchback). Elevasi desain ikut dibawa (naik / turun maksimal grade per langkah), biaya = panjang + galian /
// timbunan + belokan. Rute hanya dianggap sampai bila titik akhir tercapai DENGAN Z akhir yang bisa dicapai (grade ≤ maks),
// jadi bila beda tinggi besar, rute otomatis memanjang / berkelok (serpentin) — tidak berhenti di tengah.
// Hasil berupa elemen alinemen (garis + busur) yang halus, lalu profil dioptimalkan (galian / timbunan minimum).
import { alignFromEls, mergeEls, alignAt, optimizeProfile, densify, smoothAlign, crossSlopes, seedField } from './roadeng.js';
const TAU = Math.PI * 2;

class Heap {
  constructor() { this.f = new Float64Array(1024); this.v = new Int32Array(1024); this.n = 0; }
  push(f, v) { if (this.n >= this.f.length) { const F = new Float64Array(this.f.length * 2); F.set(this.f); this.f = F; const V = new Int32Array(this.v.length * 2); V.set(this.v); this.v = V; } let c = this.n++; this.f[c] = f; this.v[c] = v; while (c > 0) { const p = (c - 1) >> 1; if (this.f[p] <= this.f[c]) break; this.sw(p, c); c = p; } }
  pop() { const v = this.v[0]; this.n--; if (this.n > 0) { this.f[0] = this.f[this.n]; this.v[0] = this.v[this.n]; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < this.n && this.f[l] < this.f[m]) m = l; if (r < this.n && this.f[r] < this.f[m]) m = r; if (m === c) break; this.sw(m, c); c = m; } } return v; }
  sw(a, b) { const f = this.f[a]; this.f[a] = this.f[b]; this.f[b] = f; const v = this.v[a]; this.v[a] = this.v[b]; this.v[b] = v; }
}

// A, B: [x, y]; o: { G (fraksi), Rmin, Rsw, W (lebar), zA, zB, startH (rad), startHs ([rad]), endH (rad, arah tiba),
//   bbox [x0,y0,x1,y1], margin, earthW, turnW, swPen, nb, maxStates, guide [[x,y]…] (garis panduan), guideW, smooth }
export function hybridRoute(zAt, A, B, o = {}) {
  // garis panduan terlalu ketat bisa membuat pencarian buntu (elevasi tidak bisa dicapai tanpa menjauh dari garis):
  // coba ulang dengan panduan lebih longgar, lalu tanpa panduan
  if (o.guide && o.guide.length >= 2 && !o._gtry) {
    const w0 = o.guideW ?? 1.5; let err = null;
    for (const w of [w0, w0 * 0.3, w0 * 0.1]) { try { const r = hybridRoute(zAt, A, B, { ...o, guideW: w, _gtry: 1 }); r.guideW = w; return r; } catch (e) { err = e; } }
    try { const r = hybridRoute(zAt, A, B, { ...o, guide: null, _gtry: 1 }); r.guideW = 0; return r; } catch (e) { throw err || e; }
  }
  const G = Math.max(0.005, o.G ?? 0.1), Rmin = Math.max(5, o.Rmin ?? 30), Rsw = Math.max(3, Math.min(Rmin, o.Rsw ?? Rmin / 2)), W = o.W ?? 20;
  const NB = o.nb || 36, dth = TAU / NB, Ls = Rmin * dth;
  // arah awal tetap (menyambung jalan lama) yang tidak jatuh tepat di kelas arah: putar bidang pencarian agar arah awal = 0
  // → sambungan benar-benar menerus (tanpa patahan kecil)
  if (o.startH != null && !o._rot && Math.abs(o.startH - Math.round(o.startH / dth) * dth) > 1e-9) {
    const r = o.startH, c = Math.cos(r), sn = Math.sin(r);
    const toL = (p) => [(p[0] - A[0]) * c + (p[1] - A[1]) * sn, -(p[0] - A[0]) * sn + (p[1] - A[1]) * c];
    const toW = (p) => [A[0] + p[0] * c - p[1] * sn, A[1] + p[0] * sn + p[1] * c];
    const res = hybridRoute((x, y) => { const w = toW([x, y]); return zAt(w[0], w[1]); }, [0, 0], toL(B), { ...o, startH: 0, endH: o.endH != null ? o.endH - r : null, bbox: undefined, guide: o.guide ? o.guide.map(toL) : undefined, _rot: true });
    const els = res.AL.els.map(e => { const q = { ...e }; delete q.s0; delete q.s1; if (q.t === 'L') { q.a = toW(q.a); q.b = toW(q.b); } else { q.c = toW(q.c); q.a0 += r; if (q.ts) q.ts = toW(q.ts); if (q.te) q.te = toW(q.te); } return q; });
    els[els.length - 1].t === 'L' ? (els[els.length - 1].b = [B[0], B[1]]) : 0;
    const AL = alignFromEls(els);
    return { ...res, AL, els: AL.els, pts: res.pts.map(p => [...toW(p), p[2]]), overlaps: res.overlaps };
  }
  const zA = o.zA ?? zAt(A[0], A[1]), zB = o.zB ?? zAt(B[0], B[1]);
  if (zA == null || zB == null) throw new Error('Titik awal / akhir di luar DTM');
  const D = Math.hypot(B[0] - A[0], B[1] - A[1]); if (!(D > 1e-6)) throw new Error('Titik awal dan akhir sama');
  const Lreq = Math.abs(zB - zA) / G;
  // area pencarian: cukup luas untuk serpentin bila perlu
  const margin = o.margin ?? Math.max(150, D * 0.6, (Lreq - D) * 0.5 + 120, Rmin * 4);
  let x0 = Math.min(A[0], B[0]) - margin, y0 = Math.min(A[1], B[1]) - margin, x1 = Math.max(A[0], B[0]) + margin, y1 = Math.max(A[1], B[1]) + margin;
  if (o.bbox) { x0 = Math.max(x0, o.bbox[0]); y0 = Math.max(y0, o.bbox[1]); x1 = Math.min(x1, o.bbox[2]); y1 = Math.min(y1, o.bbox[3]); }
  // raster elevasi (bilinear) untuk pencarian cepat
  const cz = Math.max(1, Math.min(Ls / 2, Math.sqrt((x1 - x0) * (y1 - y0) / 4e5)));
  const nzx = Math.ceil((x1 - x0) / cz) + 1, nzy = Math.ceil((y1 - y0) / cz) + 1;
  const Zr = new Float32Array(nzx * nzy);
  for (let j = 0; j < nzy; j++) for (let i = 0; i < nzx; i++) { const z = zAt(x0 + i * cz, y0 + j * cz); Zr[j * nzx + i] = z == null ? NaN : z; }
  const zg = (x, y) => {
    const fx = (x - x0) / cz, fy = (y - y0) / cz, i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= nzx - 1 || j >= nzy - 1) return NaN;
    const tx = fx - i, ty = fy - j, k = j * nzx + i;
    return (Zr[k] * (1 - tx) + Zr[k + 1] * tx) * (1 - ty) + (Zr[k + nzx] * (1 - tx) + Zr[k + nzx + 1] * tx) * ty;
  };
  // garis panduan (opsional): rute dibiaskan mengikuti garis yang sudah ada (koridor ± lebar jalan bebas biaya)
  let guideD = null;
  if (o.guide && o.guide.length >= 2) {
    const gx = [], gy = [];
    for (let i = 1; i < o.guide.length; i++) { const a = o.guide[i - 1], b = o.guide[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 2)); for (let k = 0; k < n; k++) { gx.push(a[0] + (b[0] - a[0]) * k / n); gy.push(a[1] + (b[1] - a[1]) * k / n); } }
    gx.push(o.guide.at(-1)[0]); gy.push(o.guide.at(-1)[1]);
    const nf = seedField(gx, gy, x0, y0, x1, y1, Math.max(cz, 2));
    guideD = (x, y) => { const r = nf(x, y); return r ? r.d : 0; };
  }
  const guideW = o.guideW ?? 1.5, hW = o.hWeight ?? (guideD ? 1 + Math.min(0.6, guideW * 0.2) : 1);   // A* berbobot bila ada panduan (pencarian lebih cepat)
  // grid keadaan
  let cb = Ls * 0.9;
  const maxStates = o.maxStates ?? 3.2e6;
  if (((x1 - x0) / cb) * ((y1 - y0) / cb) * NB > maxStates) cb = Math.sqrt((x1 - x0) * (y1 - y0) * NB / maxStates);
  const nx = Math.ceil((x1 - x0) / cb) + 1, ny = Math.ceil((y1 - y0) / cb) + 1, NS = nx * ny * NB;
  const gS = new Float32Array(NS).fill(Infinity), par = new Int32Array(NS).fill(-1), sx = new Float32Array(NS), sy = new Float32Array(NS), szz = new Float32Array(NS), prim = new Int8Array(NS), closed = new Uint8Array(NS);
  const key = (x, y, hb) => { const i = Math.round((x - x0) / cb), j = Math.round((y - y0) / cb); if (i < 0 || j < 0 || i >= nx || j >= ny) return -1; return ((j * nx + i) * NB) + ((hb % NB) + NB) % NB; };
  // langkah: 0 lurus, ±1 busur R min, ±2.. busur lebih kecil (tikungan balik) bila R ≥ R switchback
  const P = [0, 1, -1]; for (let m = 2; m <= 4; m++) if (Rmin / m >= Rsw - 1e-9) P.push(m, -m);
  const xoff = W / 2 + 6;
  const earthW = o.earthW ?? 1, turnW = o.turnW ?? 0.04, swPen = o.swPen ?? 0.6, chgW = o.chgW ?? 0.12;   // chgW: ganti arah belok (cegah liuk-liuk)
  const hfun = (x, y, z) => Math.max(Math.hypot(B[0] - x, B[1] - y), Math.abs(z - zB) / G);
  const heap = new Heap();
  const starts = o.startH != null ? [o.startH] : o.startHs && o.startHs.length ? o.startHs : [...Array(NB).keys()].map(k => k * dth);
  for (const h of starts) { const hb = Math.round(h / dth); const k = key(A[0], A[1], hb); if (k < 0) continue; gS[k] = 0; sx[k] = A[0] - x0; sy[k] = A[1] - y0; szz[k] = zA; prim[k] = 0; heap.push(hfun(A[0], A[1], zA), k); }
  if (!heap.n) throw new Error('Titik awal di luar area pencarian');
  const endTol = (o.endHTol ?? 20) * Math.PI / 180;
  let goal = -1, iter = 0, best = -1, bestH = Infinity;
  while (heap.n) {
    const k = heap.pop(); if (closed[k]) continue; closed[k] = 1;
    if (++iter > (o.maxIter ?? 2.5e6)) break;
    const x = sx[k] + x0, y = sy[k] + y0, z = szz[k], hb = k % NB, th = hb * dth;
    const dB = Math.hypot(B[0] - x, B[1] - y);
    const hh = hfun(x, y, z); if (hh < bestH) { bestH = hh; best = k; }
    if (dB <= cb * 1.2 && Math.abs(z - zB) <= G * dB + 0.05) {
      if (o.endH == null) { goal = k; break; }
      let d = Math.abs(((th - o.endH) % TAU + TAU + Math.PI) % TAU - Math.PI); if (d <= endTol) { goal = k; break; }
    }
    for (const m of P) {
      const da = m * dth;
      let nxp, nyp;
      if (m === 0) { nxp = x + Ls * Math.cos(th); nyp = y + Ls * Math.sin(th); }
      else { const r = Ls / da; nxp = x + r * (Math.sin(th + da) - Math.sin(th)); nyp = y + r * (Math.cos(th) - Math.cos(th + da)); }
      const zt = zg(nxp, nyp); if (!(zt === zt)) continue;
      const mx = m === 0 ? x + Ls / 2 * Math.cos(th) : x + (Ls / da) * (Math.sin(th + da / 2) - Math.sin(th)), my = m === 0 ? y + Ls / 2 * Math.sin(th) : y + (Ls / da) * (Math.cos(th) - Math.cos(th + da / 2));
      const zm = zg(mx, my); if (!(zm === zm)) continue;
      const nk = key(nxp, nyp, hb + m); if (nk < 0 || closed[nk]) continue;
      // elevasi desain: ikut tanah sedekat mungkin, dibatasi grade; condong ke Z akhir bila sisa jarak menipis
      let nz = Math.max(z - G * Ls, Math.min(z + G * Ls, zt));
      const rem = Math.hypot(B[0] - nxp, B[1] - nyp);
      const need = Math.abs(nz - zB) - G * rem; if (need > 0) nz += Math.sign(zB - nz) * Math.min(need, G * Ls * 2 - Math.abs(nz - z));
      nz = Math.max(z - G * Ls, Math.min(z + G * Ls, nz));
      // kedalaman galian / timbunan di as DAN di kedua sisi (kemiringan melintang): rute lebih suka menyusur kontur
      const thm = th + (m === 0 ? 0 : m * dth / 2), ox = -Math.sin(thm) * xoff, oy = Math.cos(thm) * xoff, zdm = (z + nz) / 2;
      const zl = zg(mx + ox, my + oy), zr = zg(mx - ox, my - oy);
      const dep = Math.abs(zt - nz), depm = Math.abs(zm - zdm), depx = (zl === zl ? Math.abs(zl - zdm) : depm) / 2 + (zr === zr ? Math.abs(zr - zdm) : depm) / 2;
      const de = (dep + depm) / 2 * 0.6 + depx * 0.4;
      const gpen = guideD ? guideW * Math.max(0, guideD(mx, my) - W / 2) / W : 0;
      const c = Ls * (1 + earthW * 0.25 * de * (1 + de / Math.max(5, W)) + turnW * Math.abs(m) + chgW * Math.abs(m - prim[k]) + (Math.abs(m) >= 2 ? swPen : 0) + gpen);
      const ng = gS[k] + c;
      if (ng < gS[nk]) { gS[nk] = ng; par[nk] = k; sx[nk] = nxp - x0; sy[nk] = nyp - y0; szz[nk] = nz; prim[nk] = m; heap.push(ng + hW * hfun(nxp, nyp, nz), nk); }
    }
  }
  if (goal < 0) {
    const msg = Lreq > D * 0.98
      ? `Rute tidak ditemukan: beda tinggi ${Math.abs(zB - zA).toFixed(1)} m pada grade ${(G * 100).toFixed(1)} % butuh jalan ≥ ${Lreq.toFixed(0)} m (jarak lurus ${D.toFixed(0)} m) — area di sekitar tidak cukup untuk berkelok. Coba: naikkan grade maks, perlebar koridor, perkecil R min / R switchback, atau tambah titik lewat.`
      : `Rute tidak ditemukan dalam batas pencarian (${iter} langkah) — perlebar koridor atau periksa DTM menutupi area antara titik awal & akhir.`;
    const e = new Error(msg); e.best = best; throw e;
  }
  // rangkai elemen
  const chain = []; for (let k = goal; k >= 0; k = par[k]) chain.push(k); chain.reverse();
  const els = []; const zs = [zA];
  for (let i = 1; i < chain.length; i++) {
    const a = chain[i - 1], b = chain[i], m = prim[b];
    const ax = sx[a] + x0, ay = sy[a] + y0, th = (a % NB) * dth;
    if (m === 0) els.push({ t: 'L', a: [ax, ay], b: [sx[b] + x0, sy[b] + y0], len: Ls });
    else { const da = m * dth, R = Ls / Math.abs(da), dir = Math.sign(da); const c = [ax - Math.sin(th) * R * dir, ay + Math.cos(th) * R * dir]; els.push({ t: 'A', c, R, a0: Math.atan2(ay - c[1], ax - c[0]), da, dir, len: Ls }); }
    zs.push(szz[b]);
  }
  // sambung lurus ke titik akhir (koreksi kecil karena grid)
  const last = chain[chain.length - 1], lx = sx[last] + x0, ly = sy[last] + y0;
  const dl = Math.hypot(B[0] - lx, B[1] - ly);
  if (dl > 1e-6) els.push({ t: 'L', a: [lx, ly], b: [B[0], B[1]], len: dl });
  let AL = alignFromEls(mergeEls(fixChain(els)));
  // haluskan: rangkaian potongan pendek → alinemen PI (busur R min / R switchback), tetap dekat jalur hasil pencarian;
  // dipakai hanya bila panjangnya masih cukup untuk grade & seluruhnya di dalam DTM
  let smoothed = false;
  if (o.smooth !== false && AL.length > Rmin) {
    const dense = []; for (let s = 0; s < AL.length; s += 1) { const p = alignAt(AL, s); dense.push([p.x, p.y]); } dense.push([B[0], B[1]]);
    // makin kecil faktor → makin sedikit pergeseran (panjang & posisi lebih dekat jalur pencarian)
    // percobaan: pelurusan penuh → setengah → tanpa pelurusan (perapian makin ringan)
    const st0 = o.straighten || {}, tries = [...(st0.minDefl ? [[1, 1], [1, 0.5]] : []), [1, 0], [0.5, 0], [0.25, 0]];
    for (const [f, sf] of tries) {
      try {
        const st = { minDefl: (st0.minDefl || 0) * sf, straightDev: (st0.straightDev || 0) * sf }, mm = Math.max((o.maxMove ?? Math.max(3, Rmin * 0.35)) * f, st.straightDev * 0.6), sm = smoothAlign(dense, { Rmin, Rsw, lockStart: o.startH != null || !!(o.startHs && o.startHs.length), lockEnd: o.endH != null, maxMove: mm, tol: Math.max(0.3, Rmin * 0.08 * f), minDefl: st.minDefl, straightDev: st.straightDev });
        const A2 = sm.AL; let ok = A2 && A2.length >= Lreq * 1.002 && A2.curves.every(c => c.R >= Rsw * 0.99 && !(c.below && !c.switchback && st.minDefl));
        if (ok) for (let s = 0; s <= A2.length && ok; s += 4) { const p = alignAt(A2, s); if (!(zg(p.x, p.y) === zg(p.x, p.y)) && zAt(p.x, p.y) == null) ok = false; }
        if (ok) { AL = A2; smoothed = true; break; }
      } catch { /* coba faktor berikutnya / tetap pakai jalur mentah */ }
    }
  }
  // profil akhir: optimasi galian / timbunan, ujung tetap
  const iv = Math.max(2, Math.min(10, AL.length / 200));
  const S = []; for (let s = 0; s < AL.length; s += iv) S.push(s); S.push(AL.length);
  const zgS = S.map(s => { const p = alignAt(AL, s); const z = zg(p.x, p.y); return z === z ? z : (zAt(p.x, p.y) ?? zA); });
  let Z = optimizeProfile(S, zgS, { G: G * 0.999, zs: zA, ze: zB, W, aCut: o.aCut ?? 60, aFill: o.aFill ?? 37, xs: crossSlopes(AL, S, (x, y) => { const v = zg(x, y); return v === v ? v : zAt(x, y); }, W) });
  if (!Z) { // cadangan: Z dari pencarian
    const cum = [0]; for (let i = 0; i < AL.els.length; i++) cum.push(cum[i] + AL.els[i].len);
    Z = S.map(s => zA + (zB - zA) * s / AL.length);
  }
  const prof = (s) => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const t = S[i] > S[i - 1] ? (s - S[i - 1]) / (S[i] - S[i - 1]) : 0; return Z[i - 1] + (Z[i] - Z[i - 1]) * Math.max(0, Math.min(1, t)); };
  const pts = densify(AL, prof, 5).map(p => [p[0], p[1], p[2]]);
  let gmax = 0, maxCut = 0, maxFill = 0;
  for (let i = 1; i < S.length; i++) gmax = Math.max(gmax, Math.abs(Z[i] - Z[i - 1]) / Math.max(1e-9, S[i] - S[i - 1]));
  S.forEach((s, i) => { const d = zgS[i] - Z[i]; if (d > maxCut) maxCut = d; if (-d > maxFill) maxFill = -d; });
  const minR = AL.els.filter(e => e.t === 'A').reduce((m, e) => Math.min(m, e.R), Infinity);
  return { AL, els: AL.els, pts, prof, S, Z, smoothed, length: AL.length, straight: D, zStart: zA, zEnd: Z[Z.length - 1], reqLen: Lreq, gradeMax: gmax * 100, maxCut, maxFill, minR, iter, overlaps: overlapCheck(pts, W) };
}
// pastikan ujung tiap elemen menyambung tepat ke awal elemen berikutnya (hindari celah pembulatan)
function fixChain(els) {
  for (let i = 1; i < els.length; i++) {
    const p = els[i - 1], e = els[i];
    const end = p.t === 'L' ? p.b : [p.c[0] + p.R * Math.cos(p.a0 + p.da), p.c[1] + p.R * Math.sin(p.a0 + p.da)];
    if (e.t === 'L') e.a = end.slice(); else { const dx = end[0] - (e.c[0] + e.R * Math.cos(e.a0)), dy = end[1] - (e.c[1] + e.R * Math.sin(e.a0)); e.c = [e.c[0] + dx, e.c[1] + dy]; }
    if (e.t === 'L') e.len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
  }
  return els.filter(e => e.len > 1e-6);
}
// bagian jalan yang saling berdekatan (< lebar) padahal jauh di sepanjang rute → badan jalan tumpang tindih
export function overlapCheck(pts, W) {
  const out = []; const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (let i = 0; i < pts.length; i += 2) for (let j = i + 2; j < pts.length; j += 2) {
    if (cum[j] - cum[i] < W * 3) continue;
    if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < W * 0.98 && Math.abs(pts[i][2] - pts[j][2]) < 6) { out.push({ s1: cum[i], s2: cum[j], x: pts[i][0], y: pts[i][1] }); i += 10; break; }
  }
  return out;
}
