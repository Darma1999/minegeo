// MineGeo - penampang banyak (cross section) dari garis yang dipilih pengguna
// Urutan penampang = urutan garis dipilih (tidak diurutkan otomatis). Garis penampang boleh berupa polyline
// (chainage diukur sepanjang garis). Profil DTM diambil di setiap perpotongan dengan sisi segitiga TIN (eksak
// untuk TIN linear) + vertex garis; string lain yang memotong garis ditandai sebagai titik.
import { segIntersect } from './geom.js';

export const XS_DEFAULTS = {
  vexag: 2, hscale: 1, gap: 20, layout: 'stack', cols: 2, chStep: 0, zStep: 0,
  textColor: '#e2e8f0', textSize: 11, frameColor: '#64748b', gridColor: '#334155', hitSize: 3,
  lineWidth: 2, lineStyle: 'solid', showGrid: true, showHits: true, showLabels: true, title: 'Penampang',
  // rentang elevasi: auto = per penampang, same = sama untuk semua penampang, manual = zMin..zMax (profil dipotong)
  zRange: 'auto', zMin: 0, zMax: 0, zPad: 0,
  // ujung penampang: koordinat X / Y dan Z tiap profil; titik potong diberi elevasi
  showEnds: true, endDec: 3, hitZ: true, hitColor: '', strFilter: '', styles: {},
  // judul & label arah penampang: ukuran judul sendiri (tidak ikut label koordinat), huruf A–A', B–B', … di gambar & di garis peta
  titleSize: 14, dirLabels: true, dirStart: 'A', dirOnMap: true
};
// huruf arah ke-k: A, B, … Z, AA, AB, … (mulai dari huruf start)
export function secLetter(k, start = 'A') {
  let n = k + Math.max(0, (String(start || 'A').toUpperCase().charCodeAt(0) - 65) | 0), out = '';
  do { out = String.fromCharCode(65 + (n % 26)) + out; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return out;
}
export const secDir = (s) => s.letter ? [s.letter, s.letter + "'"] : null;
export const XS_COLORS = ['#10b981', '#f97316', '#3b82f6', '#e11d48', '#a855f7', '#0ea5e9'];

// titik di sepanjang polyline pada chainage ch
export function pointAtCh(line, ch) {
  let acc = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (ch <= acc + L || i === line.length - 1) { const t = L > 0 ? Math.max(0, Math.min(1, (ch - acc) / L)) : 0; return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; }
    acc += L;
  }
  return line[0] ? [line[0][0], line[0][1]] : [0, 0];
}
export function lineLen(line) { let L = 0; for (let i = 1; i < line.length; i++) L += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return L; }

// profil eksak sepanjang polyline: perpotongan dengan sisi TIN (index = TinIndex) + vertex garis
export function profileAlong(dtm, index, line) {
  const T = dtm.tris, P = dtm.pts;
  const segs = [];
  let acc = 0;
  const all = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L <= 0) continue;
    const ts = new Set([0, 1]);
    const bx0 = Math.min(a[0], b[0]), bx1 = Math.max(a[0], b[0]), by0 = Math.min(a[1], b[1]), by1 = Math.max(a[1], b[1]);
    for (let t = 0; t < T.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const p = P[T[t + e]], q = P[T[t + (e + 1) % 3]];
        if (Math.max(p[0], q[0]) < bx0 || Math.min(p[0], q[0]) > bx1 || Math.max(p[1], q[1]) < by0 || Math.min(p[1], q[1]) > by1) continue;
        const r = segIntersect(a, b, p, q); if (r) ts.add(r.t);
      }
    }
    const sorted = [...ts].sort((x, y) => x - y);
    for (const t of sorted) {
      const x = a[0] + t * (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]);
      // sedikit ke dalam agar titik tepat di sisi tetap terbaca
      let z = index.zAt(x, y);
      if (z == null && (t === 0 || t === 1)) z = index.zAt(x + (b[0] - a[0]) * 1e-9 * (t === 0 ? 1 : -1), y + (b[1] - a[1]) * 1e-9 * (t === 0 ? 1 : -1));
      all.push([acc + t * L, z]);
    }
    acc += L;
  }
  let cur = [];
  for (const p of all) {
    if (p[1] == null) { if (cur.length > 1) segs.push(cur); cur = []; continue; }
    if (cur.length && Math.abs(cur[cur.length - 1][0] - p[0]) < 1e-9) continue;
    cur.push(p);
  }
  if (cur.length > 1) segs.push(cur);
  return segs;
}
// perpotongan string lain dengan polyline penampang
export function hitsAlong(line, pts, closed) {
  const out = []; let acc = 0;
  const n = pts.length, m = closed ? n : n - 1;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let k = 0; k < m; k++) {
      const p = pts[k], q = pts[(k + 1) % n];
      const r = segIntersect(a, b, p, q);
      if (r) out.push([acc + r.t * L, (+p[2] || 0) + r.u * ((+q[2] || 0) - (+p[2] || 0))]);
    }
    acc += L;
  }
  return out;
}
// elevasi profil pada chainage ch (interpolasi linear di antara titik profil = eksak pada TIN)
export function zAtCh(segs, ch) {
  for (const s of segs) {
    if (ch < s[0][0] - 1e-9 || ch > s[s.length - 1][0] + 1e-9) continue;
    for (let i = 1; i < s.length; i++) if (ch <= s[i][0] + 1e-12) { const a = s[i - 1], b = s[i]; const t = b[0] > a[0] ? (ch - a[0]) / (b[0] - a[0]) : 0; return a[1] + t * (b[1] - a[1]); }
  }
  return null;
}
// potong segmen profil [[ch, z], ...] ke rentang elevasi lo..hi (titik potong diinterpolasi)
export function clipSegsZ(segs, lo, hi) {
  const out = [];
  for (const sg of segs) {
    let cur = [];
    const inR = (z) => z >= lo - 1e-9 && z <= hi + 1e-9;
    const cross = (a, b, zc) => { const t = (zc - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), zc]; };
    for (let i = 0; i < sg.length; i++) {
      const p = sg[i], q = i ? sg[i - 1] : null;
      if (q) {
        const ins = inR(p[1]), inq = inR(q[1]);
        if (inq && !ins) { cur.push(cross(q, p, p[1] > hi ? hi : lo)); if (cur.length > 1) out.push(cur); cur = []; continue; }
        if (!inq && ins) cur.push(cross(q, p, q[1] > hi ? hi : lo));
        if (!inq && !ins && (q[1] - hi) * (p[1] - hi) < 0 && (q[1] - lo) * (p[1] - lo) < 0) { out.push([cross(q, p, q[1] > hi ? hi : lo), cross(q, p, q[1] > hi ? lo : hi)]); continue; }
      }
      if (inR(p[1])) cur.push(p);
    }
    if (cur.length > 1) out.push(cur);
  }
  return out;
}
// nomor string "1,3,5-9" → fungsi uji (kosong = semua)
export function snFilter(txt) {
  const t = String(txt || '').trim(); if (!t) return () => true;
  const R = t.split(/[,; ]+/).filter(Boolean).map(x => { const m = x.match(/^(\d+)\s*-\s*(\d+)$/); return m ? [+m[1], +m[2]] : [+x, +x]; }).filter(r => isFinite(r[0]));
  return (sn) => R.some(r => sn >= r[0] && sn <= r[1]);
}
// hitung semua penampang. lines: [{ name, pts }], dtms: [{ d, index, color, width, style }], strings: [{ pts, closed, color, label }]
// o (opsional): zRange auto / same / manual, zMin, zMax, zPad
export function computeSections(lines, dtms, strings, o = {}) {
  const secs = lines.map((ln, k) => {
    const line = ln.pts.map(p => [p[0], p[1]]);
    const L = lineLen(line);
    const prof = dtms.map(x => ({ name: x.d.name, color: x.color, width: x.width, style: x.style, segs: profileAlong(x.d, x.index, line) }));
    const hits = [];
    for (const s of strings) for (const h of hitsAlong(line, s.pts, s.closed)) hits.push({ ch: h[0], z: h[1], color: s.color, label: s.label });
    let zmin = Infinity, zmax = -Infinity;
    prof.forEach(p => p.segs.forEach(sg => sg.forEach(q => { if (q[1] < zmin) zmin = q[1]; if (q[1] > zmax) zmax = q[1]; })));
    hits.forEach(h => { if (h.z < zmin) zmin = h.z; if (h.z > zmax) zmax = h.z; });
    if (!isFinite(zmin)) { zmin = 0; zmax = 1; }
    if (zmax - zmin < 1) { zmax += 0.5; zmin -= 0.5; }
    const pad = +o.zPad > 0 ? +o.zPad : 0; zmin -= pad; zmax += pad;
    return { k, name: ln.name, line, L, prof, hits, zmin, zmax, letter: o.dirLabels === false ? '' : secLetter(k, o.dirStart) };
  });
  if (o.zRange === 'same' && secs.length) { const lo = Math.min(...secs.map(s => s.zmin)), hi = Math.max(...secs.map(s => s.zmax)); secs.forEach(s => { s.zmin = lo; s.zmax = hi; }); }
  if (o.zRange === 'manual' && +o.zMax > +o.zMin) {
    const lo = +o.zMin, hi = +o.zMax;
    for (const s of secs) { s.zmin = lo; s.zmax = hi; s.prof.forEach(p => { p.segs = clipSegsZ(p.segs, lo, hi); }); s.hits = s.hits.filter(h => h.z >= lo - 1e-9 && h.z <= hi + 1e-9); }
  }
  // ujung penampang: koordinat & elevasi tiap profil di CH 0 dan CH L
  for (const s of secs) s.ends = [0, s.L].map(ch => { const xy = pointAtCh(s.line, ch); return { ch, x: xy[0], y: xy[1], zs: s.prof.map(p => ({ name: p.name, color: p.color, z: zAtCh(p.segs, ch) })) }; });
  return secs;
}
export function niceStep(raw) { const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9)))); const m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }

// tata letak kertas dunia (satuan meter peta) — dipakai untuk plot ke layer DAN untuk pratinjau
export function layoutSections(secs, o) {
  const hs = o.hscale || 1, vs = hs * (o.vexag || 1);
  const boxes = secs.map(s => ({ w: s.L * hs, h: (s.zmax - s.zmin) * vs, s }));
  const out = []; const gap = o.gap ?? 20; const pad = gap * 0.6;
  if (o.layout === 'row') { let x = 0; for (const b of boxes) { out.push({ ...b, x, y: 0 }); x += b.w + gap + pad * 2; } }
  else if (o.layout === 'grid') {
    const cols = Math.max(1, o.cols | 0 || 2); const cw = Math.max(...boxes.map(b => b.w)) + gap + pad * 2;
    let top = 0;
    for (let r = 0; r * cols < boxes.length; r++) { const row = boxes.slice(r * cols, (r + 1) * cols); const rh = Math.max(...row.map(b => b.h)); row.forEach((b, c) => out.push({ ...b, x: c * cw, y: top })); top -= rh + gap + pad * 2; }
  } else { let y = 0; for (const b of boxes) { out.push({ ...b, x: 0, y }); y -= b.h + gap + pad * 2; } }
  return out;
}
// geometri 2D untuk ditulis ke layer: item MineGeo (koordinat peta) — bingkai, grid, profil, titik potong, label (deskripsi)
// sn: 9000 bingkai & grid, 9001.. profil per DTM, 9100 titik potong, 9200 judul, 9300 label ujung (X / Y & Z)
// setiap item membawa gaya sendiri (warna bingkai / grid / profil / teks sesuai pengaturan penampang)
export function plotItems(secs, o, origin) {
  const hs = o.hscale || 1, vs = hs * (o.vexag || 1);
  const lay = layoutSections(secs, o);
  const items = []; const [ox, oy] = origin;
  const dec = o.endDec ?? 3, fx = (v) => (+v).toFixed(dec);
  const sty = (color, extra = {}) => ({ color, ...extra });
  const ts = +o.textSize > 0 ? +o.textSize : 11, tts = +o.titleSize > 0 ? +o.titleSize : 14;
  // label teks: ukuran px, perataan (left / right / center) & baseline (top / bottom) — label ujung tetap di dalam bingkai
  const txt = (align = 'left', base = 'bottom', size = ts, bold = false, dy = 0) => sty(o.textColor || '#e2e8f0', { lblDesc: true, marker: 'none', line: 'none', lblSize: size, lblAlign: align, lblBase: base, lblBold: bold, ...(dy ? { lblDy: dy } : {}) });
  for (const b of lay) {
    const s = b.s; const x0 = ox + b.x, yTop = oy + b.y;   // sudut kiri atas kotak
    const X = (ch) => x0 + ch * hs, Y = (z) => yTop - (s.zmax - z) * vs;
    const zt = s.zmax, zb = s.zmin;
    items.push({ type: 'line', sn: 9000, closed: true, style: sty(o.frameColor || '#64748b', { lblDesc: false }), pts: [[X(0), Y(zb), zb, `${s.name}`], [X(s.L), Y(zb), zb, ''], [X(s.L), Y(zt), zt, ''], [X(0), Y(zt), zt, '']] });
    if (o.showGrid !== false) {
      const cs = o.chStep > 0 ? o.chStep : niceStep(s.L / 8), zs = o.zStep > 0 ? o.zStep : niceStep((zt - zb) / 5);
      // semua label grid DI DALAM bingkai. Chainage di tepi atas, rata kanan terhadap garisnya (teks tidak pernah
      // melewati tepi kanan); elevasi di tepi kiri, di atas garisnya. Label yang akan menimpa label elevasi ujung
      // atau jalur koordinat di dasar bingkai dilewati.
      const hz = zt - zb, endZ = j => (s.ends && o.showEnds !== false ? (s.ends[j]?.zs || []).map(q => q.z).filter(z => z != null) : []);
      const nearTop = j => endZ(j).some(z => zt - z < Math.min(0.15 * hz, 1.5 * zs));
      const g = sty(o.gridColor || '#334155', { lblDesc: true, lblSize: ts, lblAlign: 'right', lblBase: 'top' });
      for (let c = cs; c < s.L - 1e-9; c += cs) {
        const skip = (c < 0.12 * s.L && nearTop(0)) || (c > 0.85 * s.L && nearTop(1)) || c < 0.06 * s.L;
        items.push({ type: 'line', sn: 9000, closed: false, style: { ...g }, pts: [[X(c), Y(zt), zt, skip ? '' : `CH ${+c.toFixed(3)}`], [X(c), Y(zb), zb, '']] });
      }
      const gz = { ...g, lblAlign: 'left', lblBase: 'bottom' }, zl = endZ(0);
      for (let z = Math.ceil(zb / zs - 1e-9) * zs; z <= zt + 1e-9; z += zs) {
        // dilewati HANYA bila benar-benar menimpa: tepat di garis dasar (jalur koordinat ujung) / tepi atas (label CH),
        // atau dalam setengah interval dari label Z ujung kiri. Batas berbasis interval grid, bukan persentase tinggi
        // penampang (dulu 15–22 % tinggi → puluhan meter label hilang pada penampang yang tinggi)
        const skip = z - zb < 0.5 * zs || zt - z < 0.5 * zs || zl.some(q => Math.abs(q - z) < 0.5 * zs);
        items.push({ type: 'line', sn: 9000, closed: false, style: { ...gz }, pts: [[X(0), Y(z), z, skip ? '' : `${+z.toFixed(3)}`], [X(s.L), Y(z), z, '']] });
      }
    }
    s.prof.forEach((p, i) => p.segs.forEach(sg => items.push({ type: 'line', sn: 9001 + i, closed: false, style: sty(p.color, { width: p.width || o.lineWidth || 1, line: p.style || o.lineStyle || 'solid', lblDesc: true }), pts: sg.map((q, j) => [X(q[0]), Y(q[1]), q[1], j === 0 ? p.name : '']) })));
    if (o.showHits !== false && s.hits.length) {
      const byC = new Map(); for (const h of s.hits) { const c = o.hitColor || h.color || '#f59e0b'; if (!byC.has(c)) byC.set(c, []); byC.get(c).push(h); }
      for (const [c, H] of byC) items.push({ type: 'points', sn: 9100, closed: false, style: sty(c, { lblDesc: true }), pts: H.map(h => [X(h.ch), Y(h.z), h.z, [h.label || '', o.hitZ !== false ? (+h.z).toFixed(2) : ''].filter(Boolean).join(' ')]) });
    }
    if (o.showEnds !== false && s.ends) {
      s.ends.forEach((e, j) => {
        const al = j ? 'right' : 'left';   // ujung kiri: teks ke kanan, ujung kanan: teks ke kiri → di dalam bingkai
        items.push({ type: 'points', sn: 9300, closed: false, style: txt(al, 'bottom'), pts: [[X(e.ch), Y(zb), zb, `X ${fx(e.x)}  Y ${fx(e.y)}`]] });
        // elevasi ujung: di separuh atas teks di bawah titik; di separuh bawah teks di atas titik, naik satu baris
        // agar tidak menimpa koordinat di dasar bingkai
        for (const z of e.zs) if (z.z != null) { const up = z.z > (zb + zt) / 2; items.push({ type: 'points', sn: 9300, closed: false, style: txt(al, up ? 'top' : 'bottom', ts, false, up ? 0 : -(ts + 4)), pts: [[X(e.ch), Y(z.z), z.z, fx(z.z)]] }); }
      });
    }
    const dir = secDir(s);
    if (o.showLabels !== false) {
      const t = `${s.name}   L=${s.L.toFixed(3)} m   VE ${o.vexag}×`;
      items.push({ type: 'points', sn: 9200, closed: false, style: txt(dir ? 'center' : 'left', 'bottom', tts, true), pts: [[X(dir ? s.L / 2 : 0), Y(zt), zt, t]] });
    }
    if (dir) {   // huruf arah di pojok atas kiri (A) & kanan (A')
      items.push({ type: 'points', sn: 9400, closed: false, style: txt('left', 'bottom', tts, true), pts: [[X(0), Y(zt), zt, dir[0]]] });
      items.push({ type: 'points', sn: 9400, closed: false, style: txt('right', 'bottom', tts, true), pts: [[X(s.L), Y(zt), zt, dir[1]]] });
      if (o.dirOnMap !== false && s.line.length > 1) {   // huruf arah di ujung garis penampang pada peta (posisi sebenarnya)
        const a = s.line[0], b = s.line[s.line.length - 1];
        items.push({ type: 'points', sn: 9400, closed: false, style: txt('right', 'bottom', tts, true), pts: [[a[0], a[1], 0, dir[0]]] });
        items.push({ type: 'points', sn: 9400, closed: false, style: txt('left', 'bottom', tts, true), pts: [[b[0], b[1], 0, dir[1]]] });
        items.push({ type: 'line', sn: 9401, closed: false, style: sty(o.frameColor || '#64748b', { line: 'dash', lblDesc: false }), pts: s.line.map(q => [q[0], q[1], 0, '']) });
      }
    }
  }
  return items;
}
