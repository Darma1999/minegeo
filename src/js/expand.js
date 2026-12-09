// MineGeo - OFFSET / EXPAND STRING (perhitungan murni, tanpa DOM)
// Satu langkah expand dari sebuah string ke satu sisi, dengan 5 cara (mirip Surpac "Expand string", tapi satu alat):
//   dist  : jarak horizontal tetap, Z datar / ikut kemiringan / ΔZ tetap
//   bench : tinggi jenjang H + sudut lereng → jarak datar = H / tan(lereng)
//   berm  : lebar berm (datar)
//   elev  : sampai elevasi target — jarak per titik = |Z target − Z titik| / tan(lereng)
//   dtm   : sampai memotong permukaan DTM pada kemiringan lereng (naik / turun otomatis)
import polygonClipping from 'polygon-clipping';
const D2R = Math.PI / 180;

export const MODES = [
  { k: 'bench', label: 'Tinggi jenjang', short: 'Jenjang', key: 'H' },
  { k: 'berm', label: 'Lebar berm', short: 'Berm', key: 'B' },
  { k: 'dist', label: 'Jarak', short: 'Jarak', key: 'D' },
  { k: 'elev', label: 'Ke elevasi', short: 'Ke elevasi', key: 'E' },
  { k: 'dtm', label: 'Ke DTM', short: 'Ke DTM', key: 'T' }
];
export const UNITS = [{ k: 'deg', label: '°' }, { k: 'pct', label: '%' }, { k: 'hv', label: 'H:V' }];

export function defaultCfg() {
  return { mode: 'bench', vdir: 'up', slope: 65, unit: 'deg', h: 10, w: 5, dist: 5, zmode: 'flat', dz: 0, elev: 0, dtm: '', maxD: 300, both: false, alt: true, autoDesc: true, sn: '' };
}
export const DEFAULT_PRESETS = [
  { name: 'Lereng OB 65° · H 10 · B 5', cfg: { mode: 'bench', unit: 'deg', slope: 65, h: 10, w: 5, alt: true } },
  { name: 'Lereng batubara 45° · H 5 · B 3', cfg: { mode: 'bench', unit: 'deg', slope: 45, h: 5, w: 3, alt: true } },
  { name: 'Timbunan 1,5H:1V · H 10 · B 10', cfg: { mode: 'bench', unit: 'hv', slope: 1.5, h: 10, w: 10, alt: true } },
  { name: 'Jalan / ramp grade 8 %', cfg: { mode: 'dist', unit: 'pct', slope: 8, dist: 10, zmode: 'slope', alt: false } }
];

// ---------- kemiringan ----------
// tan(lereng) dari nilai & satuan: derajat, persen (grade), atau rasio H:V (mis. 1,5 → 1,5 m datar tiap 1 m naik)
export function slopeTan(v, unit) {
  v = Math.abs(+v || 0);
  if (unit === 'pct') return v / 100;
  if (unit === 'hv') return v > 0 ? 1 / v : Infinity;
  return Math.tan(Math.min(89.99, v) * D2R);
}
// ubah nilai kemiringan ke satuan lain (nilai sama secara geometri)
export function convertSlope(v, from, to) {
  if (from === to) return +v;
  const t = slopeTan(v, from);
  if (to === 'pct') return t * 100;
  if (to === 'hv') return t > 0 ? 1 / t : 0;
  return Math.atan(t) / D2R;
}
export function slopeText(v, unit, dec = 2) {
  const t = slopeTan(v, unit), deg = Math.atan(t) / D2R, pct = t * 100, hv = t > 0 ? 1 / t : 0;
  const f = (x) => (+x).toFixed(dec).replace(/\.?0+$/, '').replace('.', ',');
  return `${f(deg)}° · ${f(pct)} % · ${f(hv)}H:1V`;
}

// ---------- geometri bantu ----------
export const signedArea = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
// sisi "keluar" (+1 kanan / -1 kiri arah string) untuk garis tertutup
export const outSide = (pts) => (signedArea(pts) > 0 ? 1 : -1);
// vektor miter per titik (jarak tegak lurus ke segmen tetangga = 1 untuk t = 1), sisi kanan
export function miters(P, closed) {
  const n = P.length, m = closed ? n : n - 1, segN = [];
  for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % n]; const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); segN.push(L > 1e-12 ? [dy / L, -dx / L] : null); }
  const out = [];
  for (let i = 0; i < n; i++) {
    let nPrev = i > 0 ? segN[i - 1] : (closed ? segN[m - 1] : null), nNext = i < m ? segN[i] : null;
    // segmen nol (titik ganda): ambil segmen tetangga yang valid
    if (!nPrev) for (let k = i - 2; k >= (closed ? i - m : 0); k--) { const s = segN[(k + m) % m]; if (s) { nPrev = s; break; } }
    if (!nNext) for (let k = i + 1; k < (closed ? i + m : m); k++) { const s = segN[k % m]; if (s) { nNext = s; break; } }
    if (!closed && i === 0) nPrev = null; if (!closed && i === n - 1) nNext = null;
    if (nPrev && nNext) {
      const dot = 1 + nPrev[0] * nNext[0] + nPrev[1] * nNext[1];
      if (dot < 1e-6) out.push(nNext.slice());
      else { const k = Math.min(25, 1 / dot); out.push([(nPrev[0] + nNext[0]) * k, (nPrev[1] + nNext[1]) * k]); }
    } else out.push((nPrev || nNext || [0, 0]).slice());
  }
  return out;
}
function segInt(a, b, c, d) {
  const r1 = b[0] - a[0], r2 = b[1] - a[1], s1 = d[0] - c[0], s2 = d[1] - c[1];
  const den = r1 * s2 - r2 * s1; if (Math.abs(den) < 1e-14) return null;
  const t = ((c[0] - a[0]) * s2 - (c[1] - a[1]) * s1) / den, u = ((c[0] - a[0]) * r2 - (c[1] - a[1]) * r1) / den;
  if (t <= 1e-9 || t >= 1 - 1e-9 || u <= 1e-9 || u >= 1 - 1e-9) return null;
  return { t, p: [a[0] + t * r1, a[1] + t * r2, (+a[2] || 0) + t * ((+b[2] || 0) - (+a[2] || 0)), a[3] || ''] };
}
// garis terbuka: buang simpul / loop kecil di sudut cekung (offset melipat) — potong di titik silang
export function cleanOpen(P) {
  let pts = P.map(p => p.slice()); let guard = 0;
  outer: while (guard++ < 500) {
    const n = pts.length;
    for (let i = 0; i < n - 3; i++) for (let j = n - 2; j >= i + 2; j--) {
      const x = segInt(pts[i], pts[i + 1], pts[j], pts[j + 1]);
      if (x) { pts = [...pts.slice(0, i + 1), x.p, ...pts.slice(j + 1)]; continue outer; }
    }
    break;
  }
  return pts;
}
// garis tertutup: gabungkan lipatan → cincin bersih; Z dari offset mentah terdekat
export function cleanRing(raw, inward) {
  let g; try { g = polygonClipping.union([[[...raw.map(p => [p[0], p[1]]), [raw[0][0], raw[0][1]]]]]); } catch { return [raw]; }
  if (!g.length) return [];
  const near = (x, y) => {
    let best = Infinity, z = raw[0][2], ds = raw[0][3] || '';
    for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y); if (d < best) { best = d; z = (+a[2] || 0) + t * ((+b[2] || 0) - (+a[2] || 0)); ds = a[3] || ''; } }
    return [z, ds];
  };
  const A0 = signedArea(raw);
  const rings = g.map(poly => poly[0].slice(0, -1).map(p => { const [z, ds] = near(p[0], p[1]); return [p[0], p[1], z, ds]; }));
  return rings.filter(r => r.length > 2 && Math.abs(signedArea(r)) > (inward ? Math.abs(A0) * 0.001 : 0)).map(r => ((signedArea(r) > 0) === (A0 > 0) ? r : r.reverse()));
}

// ---------- satu langkah expand ----------
// src: { pts, closed } • side: +1 kanan / -1 kiri arah string • ctx.zAt(x, y) → Z DTM (untuk mode dtm)
// hasil: { lines: [pts…], d, dz, dMin, dMax, misses, desc, err }
export function expandStep(src, cfg, side, ctx = {}) {
  const P = src.pts, closed = !!src.closed, n = P.length;
  if (!P || n < 2) return { lines: [], err: 'String minimal 2 titik' };
  const tan = slopeTan(cfg.slope, cfg.unit), sg = cfg.vdir === 'down' ? -1 : 1;
  const D = new Array(n), DZ = new Array(n); let misses = 0, err = '';
  const mode = cfg.mode;
  if (mode === 'dist') {
    const d = Math.abs(+cfg.dist || 0); if (!(d > 0)) return { lines: [], err: 'Isi jarak > 0' };
    const dz = cfg.zmode === 'slope' ? sg * d * tan : cfg.zmode === 'dz' ? (+cfg.dz || 0) : 0;
    D.fill(d); DZ.fill(dz);
  } else if (mode === 'bench') {
    const h = Math.abs(+cfg.h || 0); if (!(h > 0)) return { lines: [], err: 'Isi tinggi jenjang > 0' };
    if (!(tan > 0)) return { lines: [], err: 'Kemiringan lereng harus > 0' };
    D.fill(isFinite(tan) ? h / tan : 0); DZ.fill(sg * h);
  } else if (mode === 'berm') {
    const w = Math.abs(+cfg.w || 0); if (!(w > 0)) return { lines: [], err: 'Isi lebar berm > 0' };
    D.fill(w); DZ.fill(0);
  } else if (mode === 'elev') {
    if (!isFinite(+cfg.elev) || cfg.elev === '' || cfg.elev === null) return { lines: [], err: 'Isi elevasi target' };
    if (!(tan > 0)) return { lines: [], err: 'Kemiringan lereng harus > 0' };
    for (let i = 0; i < n; i++) { const dz = +cfg.elev - (+P[i][2] || 0); DZ[i] = dz; D[i] = isFinite(tan) ? Math.abs(dz) / tan : 0; }
  } else if (mode === 'dtm') {
    if (!ctx.zAt) return { lines: [], err: 'Pilih DTM' };
    if (!(tan > 0) || !isFinite(tan)) return { lines: [], err: 'Kemiringan lereng harus antara 0 dan 90°' };
    const M = miters(P, closed), maxD = Math.max(1, +cfg.maxD || 300), step = Math.max(0.05, maxD / 3000);
    for (let i = 0; i < n; i++) {
      const p = P[i], z0 = +p[2] || 0, mx = M[i][0] * side, my = M[i][1] * side;
      const at = (t) => ctx.zAt(p[0] + mx * t, p[1] + my * t);
      const zd0 = at(0);
      if (zd0 == null) { misses++; D[i] = 0; DZ[i] = 0; continue; }
      if (Math.abs(zd0 - z0) < 1e-9) { D[i] = 0; DZ[i] = 0; continue; }
      const s = zd0 > z0 ? 1 : -1;               // DTM di atas → lereng naik, di bawah → turun
      const f = (t) => { const z = at(t); return z == null ? null : z0 + s * t * tan - z; };
      let a = 0, fa = f(0), found = false, last = 0;
      for (let t = step; t <= maxD + 1e-9; t += step) {
        const fb = f(t); if (fb == null) break; last = t;
        if ((fa <= 0) !== (fb <= 0)) { let lo = a, hi = t, flo = fa; for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2, fm = f(mid); if (fm == null) break; if ((flo <= 0) === (fm <= 0)) { lo = mid; flo = fm; } else hi = mid; } D[i] = (lo + hi) / 2; found = true; break; }
        a = t; fa = fb;
      }
      if (!found) { misses++; D[i] = last; }
      DZ[i] = s * D[i] * tan;
    }
  } else return { lines: [], err: 'Mode tidak dikenal' };
  // titik baru
  const M = miters(P, closed);
  let desc = null;
  if (cfg.autoDesc && (mode === 'bench' || mode === 'berm')) desc = (mode === 'bench') === (sg > 0) ? 'crest' : 'toe';
  const raw = P.map((p, i) => [p[0] + M[i][0] * side * D[i], p[1] + M[i][1] * side * D[i], (+p[2] || 0) + DZ[i], desc ?? (p[3] || '')]);
  let lines;
  if (closed) lines = cleanRing(raw, side !== outSide(P));
  else lines = [cleanOpen(raw)];
  if (closed && desc != null) lines.forEach(l => l.forEach(p => { p[3] = desc; }));
  const dMin = Math.min(...D), dMax = Math.max(...D);
  if (!lines.length) err = 'Offset ke dalam habis (area terlalu kecil)';
  return { lines, d: (dMin + dMax) / 2, dMin, dMax, dz: DZ.reduce((s, v) => s + v, 0) / n, dzMin: Math.min(...DZ), dzMax: Math.max(...DZ), misses, desc, err };
}

// mode berikutnya bila "selang-seling jenjang ⇄ berm" aktif
export const nextMode = (cfg) => (cfg.alt && cfg.mode === 'bench' ? 'berm' : cfg.alt && cfg.mode === 'berm' ? 'bench' : cfg.mode);

// ringkasan langkah untuk ditampilkan (Bahasa Indonesia)
export function describe(cfg) {
  const f = (x, d = 2) => (+x).toFixed(d).replace('.', ',');
  const tan = slopeTan(cfg.slope, cfg.unit), sl = `${f(Math.atan(tan) / D2R, 1)}°`;
  const arah = cfg.vdir === 'down' ? 'turun' : 'naik';
  switch (cfg.mode) {
    case 'bench': return `Jenjang H ${f(cfg.h)} m ${arah}, lereng ${sl} → jarak datar ${f(isFinite(tan) && tan > 0 ? cfg.h / tan : 0, 3)} m`;
    case 'berm': return `Berm ${f(cfg.w)} m (datar)`;
    case 'dist': return `Jarak ${f(cfg.dist)} m, Z ${cfg.zmode === 'slope' ? `ikut lereng ${sl} ${arah} (ΔZ ${f((cfg.vdir === 'down' ? -1 : 1) * cfg.dist * tan, 3)} m)` : cfg.zmode === 'dz' ? `ΔZ ${f(cfg.dz, 3)} m` : 'datar'}`;
    case 'elev': return `Sampai elevasi ${f(cfg.elev, 3)} m, lereng ${sl}`;
    case 'dtm': return `Sampai permukaan DTM, lereng ${sl} (maks ${f(cfg.maxD, 0)} m)`;
  }
  return '';
}

// teks ketik di baris perintah: h12, a65, g8 / 8%, r1.5 (H:V), b6, d10, e120, z-2, up/down, x (kedua sisi)
// mengembalikan patch cfg atau null
export function parseTyped(t, cfg) {
  const s = String(t || '').trim().toLowerCase().replace(',', '.'); if (!s) return null;
  const num = (x) => { const v = parseFloat(x); return isFinite(v) ? v : null; };
  let m;
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*%$/))) return { unit: 'pct', slope: +m[1] };
  if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:h:v|:1|h)$/))) return { unit: 'hv', slope: +m[1] };
  if ((m = s.match(/^([a-z]+)\s*(-?\d+(?:\.\d+)?)?$/))) {
    const k = m[1], v = m[2] != null ? num(m[2]) : null;
    if ((k === 'h' || k === 'jenjang') && v != null) return { mode: 'bench', h: Math.abs(v) };
    if ((k === 'b' || k === 'berm') && v != null) return { mode: 'berm', w: Math.abs(v) };
    if ((k === 'd' || k === 'jarak') && v != null) return { mode: 'dist', dist: Math.abs(v) };
    if ((k === 'e' || k === 'el') && v != null) return { mode: 'elev', elev: v };
    if ((k === 'a' || k === 's' || k === 'sudut') && v != null) return { unit: 'deg', slope: Math.abs(v) };
    if ((k === 'g' || k === 'grade') && v != null) return { unit: 'pct', slope: Math.abs(v) };
    if ((k === 'r' || k === 'hv') && v != null) return { unit: 'hv', slope: Math.abs(v) };
    if (k === 'z' && v != null) return { mode: 'dist', zmode: 'dz', dz: v };
    if (v == null) {
      if (k === 'h') return { mode: 'bench' }; if (k === 'b') return { mode: 'berm' }; if (k === 'd') return { mode: 'dist' };
      if (k === 'e') return { mode: 'elev' }; if (k === 't' || k === 'dtm') return { mode: 'dtm' };
      if (k === 'up' || k === 'naik') return { vdir: 'up' }; if (k === 'down' || k === 'turun') return { vdir: 'down' };
      if (k === 'x' || k === 'both') return { both: !cfg.both };
    }
  }
  if ((m = s.match(/^-?\d+(?:\.\d+)?$/))) {   // angka saja → nilai utama mode aktif
    const v = +m[0];
    if (cfg.mode === 'bench') return { h: Math.abs(v) }; if (cfg.mode === 'berm') return { w: Math.abs(v) };
    if (cfg.mode === 'dist') return { dist: Math.abs(v) }; if (cfg.mode === 'elev') return { elev: v }; if (cfg.mode === 'dtm') return { maxD: Math.abs(v) };
  }
  return null;
}
