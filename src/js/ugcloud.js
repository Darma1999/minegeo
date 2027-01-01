// MineGeo - SOLID BUKAAN DARI AWAN TITIK pemindai laser (fungsi murni; diuji di tests/ug-tests.mjs)
//
//  Thin(cell)                  → pengumpul titik: tiap sel disimpan rata-ratanya (jutaan titik → ratusan ribu, noise berkurang)
//  solidFromCloud(xyz, o)      → solid tertutup rapat untuk bentuk apa pun: drift, persimpangan, stope, shaft
//
// Cara kerja: ruang dibagi menjadi kubus sisi h. Ruang kosong dianggap BUKAAN bila dari sana dinding terlihat di sebagian besar arah (26 arah,
// dengan bentang paling besar o.reach). Karena itu mulut terowongan yang terbuka dan bagian yang tidak terpindai tertutup datar tepat di batas data. Kulit ruang
// itu lalu ditarik ke permukaan titik (bidang terdekat, kuadrat terkecil), jadi ketelitiannya tidak dibatasi ukuran kubus.

// tabel hash bilangan bulat (kunci ≥ 0) → bilangan bulat
export class IntHash {
  constructor(n = 1024) { let c = 1024; while (c < n * 2) c *= 2; this.k = new Float64Array(c).fill(-1); this.v = new Int32Array(c); this.m = c - 1; this.n = 0; }
  slot(key) { let i = (Math.imul((key % 4294967291) | 0, 0x9E3779B1) ^ Math.imul((key / 65536) | 0, 0x85EBCA6B)) >>> 0 & this.m; while (this.k[i] !== key && this.k[i] !== -1) i = (i + 1) & this.m; return i; }
  get(key) { const i = this.slot(key); return this.k[i] === -1 ? -1 : this.v[i]; }
  set(key, val) { if (this.n * 2 > this.m) this.grow(); const i = this.slot(key); if (this.k[i] === -1) { this.k[i] = key; this.n++; } this.v[i] = val; }
  grow() { const k = this.k, v = this.v, c = k.length * 2; this.k = new Float64Array(c).fill(-1); this.v = new Int32Array(c); this.m = c - 1; this.n = 0; for (let i = 0; i < k.length; i++) if (k[i] !== -1) this.set(k[i], v[i]); }
}

// Penipisan sambil membaca. Asal koordinat = titik pertama (dibulatkan), supaya angka UTM tetap teliti.
export class Thin {
  constructor(cell = 0.05) { this.c = cell; this.o = null; this.h = new IntHash(1 << 16); this.cap = 1 << 16; this.s = new Float64Array(this.cap * 3); this.w = new Uint32Array(this.cap); this.n = 0; this.total = 0; this.bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; }
  add(x, y, z) {
    if (!(isFinite(x) && isFinite(y) && isFinite(z))) return;
    const o = this.o || (this.o = [Math.round(x), Math.round(y), Math.round(z)]), b = this.bb; this.total++;
    if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z; if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
    x -= o[0]; y -= o[1]; z -= o[2]; const i = Math.floor(x / this.c) + 131072, j = Math.floor(y / this.c) + 131072, k = Math.floor(z / this.c) + 65536;
    if (i < 0 || j < 0 || k < 0 || i > 262143 || j > 262143 || k > 131071) { this.far = (this.far || 0) + 1; return; }
    const key = (i * 262144 + j) * 131072 + k; let q = this.h.get(key);
    if (q < 0) { q = this.n++; if (q >= this.cap) { this.cap *= 2; const s = new Float64Array(this.cap * 3); s.set(this.s); this.s = s; const w = new Uint32Array(this.cap); w.set(this.w); this.w = w; } this.h.set(key, q); }
    this.s[3 * q] += x; this.s[3 * q + 1] += y; this.s[3 * q + 2] += z; this.w[q]++;
  }
  // { xyz: Float32Array relatif terhadap origin, n, origin, total }
  done(min = 1) { const X = new Float32Array(this.n * 3); let m = 0; for (let i = 0; i < this.n; i++) { if (this.w[i] < min) continue; const w = this.w[i]; X[3 * m] = this.s[3 * i] / w; X[3 * m + 1] = this.s[3 * i + 1] / w; X[3 * m + 2] = this.s[3 * i + 2] / w; m++; } return { xyz: X.slice(0, 3 * m), n: m, origin: this.o || [0, 0, 0], total: this.total, bbox: this.bb, far: this.far || 0 }; }
}

const DIRS = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) DIRS.push([x, y, z]);
export const MAXCELL = 160e6;
// ukuran kubus bawaan: ± 3 × jarak titik, dibatasi 0,15 – 0,5 m dan oleh memori
export function suggestCell(C) {
  const b = ext(C.xyz, C.n), V = (b[3] - b[0] + 2) * (b[4] - b[1] + 2) * (b[5] - b[2] + 2); let h = Math.max(0.15, Math.min(0.5, spacing(C.xyz, C.n) * 3)); while (V / h ** 3 > MAXCELL * 0.8) h *= 1.1; return Math.ceil(h * 20 - 1e-9) / 20;
}
const ext = (X, n) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = X[3 * i + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } return b; };
// jarak antartitik (median jarak ke tetangga terdekat dari contoh)
export function spacing(X, n) {
  if (n < 10) return 1; const b = ext(X, n), a = Math.max(0.05, Math.cbrt((b[3] - b[0] + 0.1) * (b[4] - b[1] + 0.1) * (b[5] - b[2] + 0.1) / n)), H = new Map(), key = (i, j, k) => (i * 8192 + j) * 8192 + k, ci = (i) => [0, 1, 2].map(k => Math.floor((X[3 * i + k] - b[k]) / a) + 1);
  for (let i = 0; i < n; i++) { const c = ci(i), k = key(...c); let L = H.get(k); if (!L) H.set(k, L = []); if (L.length < 400) L.push(i); }
  const D = [], st = Math.max(1, Math.floor(n / 400)); for (let i = 0; i < n; i += st) { const c = ci(i); let m = Infinity; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const j of H.get(key(c[0] + x, c[1] + y, c[2] + z)) || []) if (j !== i) { const d = Math.hypot(X[3 * i] - X[3 * j], X[3 * i + 1] - X[3 * j + 1], X[3 * i + 2] - X[3 * j + 2]); if (d < m) m = d; } if (isFinite(m)) D.push(m); }
  D.sort((p, q) => p - q); return D.length ? D[D.length >> 1] : a;
}

// bentang bukaan terbesar dicari sendiri: beberapa nilai dicoba kasar, dipilih yang kulitnya paling banyak didukung titik dan titiknya paling
// banyak terpakai (terlalu kecil: tengah stope besar dianggap batuan; terlalu besar: batuan di antara dua level dianggap bukaan)
export async function suggestReach(C, o = {}) {
  const T = new Thin(0.25); for (let i = 0; i < C.n; i++) T.add(C.xyz[3 * i], C.xyz[3 * i + 1], C.xyz[3 * i + 2]); const D = T.done(); D.origin = T.o.map((v, k) => v + C.origin[k]);
  const b = ext(D.xyz, D.n), V = (b[3] - b[0] + 4) * (b[4] - b[1] + 4) * (b[5] - b[2] + 4), h = Math.max(0.5, spacing(D.xyz, D.n) * 1.6, Math.cbrt(V / 12e6)), big = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]); let best = null; const all = [];
  for (const r of [5, 7, 10, 14, 20, 28, 40, 56, 80]) { if (r > 10 && r > big * 1.5) break; let q; try { q = await solidFromCloud(D, { h, reach: r, seeds: o.seeds, probe: true }); } catch { continue; } all.push({ reach: r, ...q }); if (!best || q.score < best.score - 0.01) best = all[all.length - 1]; if (o.tick) await o.tick(null); }
  if (!best) return { reach: 10, all }; const top = all.filter(a => a.score <= best.score + 0.01 && a.reach <= best.reach * 1.45).pop();   // sedikit longgar selama hasilnya sama baik
  return { ...top, all };
}

// C = { xyz, n, origin }. o: h sisi kubus, reach = lebar / tinggi bukaan terbesar (m), seeds = titik yang pasti di dalam bukaan, tick(kemajuan 0–1)
export async function solidFromCloud(C, o = {}) {
  const X = C.xyz, n = C.n, tick = o.tick || (async () => {}); if (n < 50) throw new Error('Titik terlalu sedikit untuk dibuat solid');
  const h = o.h || suggestCell(C), reach = o.reach || 10, b = ext(X, n), pad = 4 * h, x0 = b[0] - pad, y0 = b[1] - pad, z0 = b[2] - pad, ev = (v) => 2 * Math.ceil((v + 2 * pad) / h / 2), nx = ev(b[3] - b[0]), ny = ev(b[4] - b[1]), nz = ev(b[5] - b[2]), N = nx * ny * nz;
  if (N > MAXCELL) { const e = new Error('Area terlalu besar untuk ketelitian ini. Pakai ukuran kubus minimal {h} m, atau potong awan titiknya.'); e.h = Math.ceil(h * Math.cbrt(N / MAXCELL) * 20) / 20; throw e; }
  const sy = nz, sx = ny * nz, G = new Uint8Array(N);   // 1 = ada titik, 2 = ruang bukaan
  const cell = (i) => (Math.floor((X[3 * i] - x0) / h) * ny + Math.floor((X[3 * i + 1] - y0) / h)) * nz + Math.floor((X[3 * i + 2] - z0) / h);
  const head = new IntHash(1 << 16), next = new Int32Array(n); for (let i = 0; i < n; i++) { const c = cell(i); G[c] = 1; next[i] = head.get(c); head.set(c, i); }
  await tick(0.05);
  // 1. pemungutan suara arah pada kisi 2h
  const cx = nx / 2, cy = ny / 2, cz = nz / 2, M = cx * cy * cz, O = new Uint8Array(M), V = new Uint8Array(M), D = new Uint8Array(M), ty = cz, tx = cy * cz;
  for (let i = 0; i < n; i++) { const c = cell(i), z = c % nz, y = ((c - z) / nz) % ny, x = Math.floor(c / sx); O[((x >> 1) * cy + (y >> 1)) * cz + (z >> 1)] = 1; }
  // tiap sumbu diperiksa dua arah sekaligus: bentang kedua dinding yang melebihi o.reach bukan bukaan (mis. batuan di antara dua level)
  const UP = 64, D2 = new Uint8Array(M), lim = Math.max(2, Math.min(250, Math.round(reach / (2 * h)) + 1)); let dn = 0;
  const sweep = (D, dx, dy, dz) => {
    const off = dx * tx + dy * ty + dz, multi = Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1, a = dx * tx, e = dy * ty, f = dz, fw = off < 0; D.fill(0);   // tetangga (x + d) harus sudah dihitung
    for (let p = 1; p < cx - 1; p++) { const x = fw ? p : cx - 1 - p; for (let q = 1; q < cy - 1; q++) { const y = fw ? q : cy - 1 - q; for (let r = 1; r < cz - 1; r++) {
      const z = fw ? r : cz - 1 - r, c = (x * cy + y) * cz + z, t = c + off;
      if (O[t] || (multi && ((a && O[c + a]) || (e && O[c + e]) || (f && O[c + f])))) D[c] = 1; else if (D[t] && D[t] < lim) D[c] = D[t] + 1;
    } } }
  };
  for (const [dx, dy, dz] of DIRS.slice(13)) {   // setengah arah; lawannya = −d
    sweep(D, dx, dy, dz); sweep(D2, -dx, -dy, -dz); const up = !dx && !dy;
    for (let c = 0; c < M; c++) { const a = D[c], b = D2[c]; if (a && b) { if (a + b <= lim + 1) V[c] += up ? UP + 2 : 2; } else if (a) V[c] += up ? UP + 1 : 1; else if (b) V[c]++; }
    if (++dn % 2 === 0) await tick(0.05 + 0.35 * dn / 13);
  }
  const good = (c) => { const v = V[c], k = v & 63; return v >= UP ? k >= 14 : k >= 19; };
  // 2. ruang kosong yang terhubung
  const comps = [], stack = new Int32Array(Math.min(N, 1 << 26)); const coarse = (c) => { const z = c % nz, r = (c - z) / nz, y = r % ny, x = (r - y) / ny; return ((x >> 1) * cy + (y >> 1)) * cz + (z >> 1); };
  const nb = [1, -1, sy, -sy, sx, -sx];
  const flood = (s, mark) => { let t = 0, m = 0; stack[t++] = s; G[s] = mark; while (t) { const c = stack[--t]; m++; for (const d of nb) { const e = c + d; if (e < 0 || e >= N || G[e] !== 0 || t >= stack.length - 6) continue; if (!good(coarse(e))) continue; G[e] = mark; stack[t++] = e; } } return m; };
  if (o.seeds && o.seeds.length) {
    for (const s of o.seeds) {
      const g = [Math.floor((s[0] - C.origin[0] - x0) / h), Math.floor((s[1] - C.origin[1] - y0) / h), Math.floor((s[2] - C.origin[2] - z0) / h)], R = Math.ceil(1.5 / h); let best = -1, bd = Infinity;
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) { const x = g[0] + i, y = g[1] + j, z = g[2] + k, d = i * i + j * j + k * k; if (d >= bd || x < 2 || y < 2 || z < 2 || x >= nx - 2 || y >= ny - 2 || z >= nz - 2) continue; const c = (x * ny + y) * nz + z; if (G[c] === 1) continue; if (G[c] === 2) { best = -1; bd = d; continue; } if (good(coarse(c))) { best = c; bd = d; } }
      if (best >= 0) comps.push({ cells: flood(best, 2), s: best });
    }
    if (!comps.length) throw new Error('Garis / titik terpilih tidak berada di dalam bukaan pada awan titik ini');
  } else {
    const L = []; for (let x = 2; x < nx - 2; x++) { for (let y = 2; y < ny - 2; y++) for (let z = 2; z < nz - 2; z++) { const c = (x * ny + y) * nz + z; if (G[c] === 0 && good(((x >> 1) * cy + (y >> 1)) * cz + (z >> 1))) L.push({ s: c, cells: flood(c, 2) }); } }
    L.sort((p, q) => q.cells - p.cells); const min = Math.max((L[0]?.cells || 0) * (o.minPart ?? 0.02), 1 / h ** 3);   // bagian < 1 m³ atau < 2 % terbesar dibuang
    for (const c of L) { if (c.cells >= min) { comps.push(c); continue; } let t = 0; stack[t++] = c.s; G[c.s] = 0; while (t) { const q = stack[--t]; for (const d of nb) if (G[q + d] === 2) { G[q + d] = 0; stack[t++] = q + d; } } }
  }
  if (!comps.length) throw new Error('Tidak ditemukan ruang bukaan. Periksa ukuran bukaan terbesar, atau awan titiknya terlalu jarang.');
  const G1 = o.probe ? G.map(v => v === 1 ? 1 : 0) : null;
  await tick(0.5);
  // 3. benda di dalam bukaan (alat, orang, ventilasi yang menggantung) yang tidak menempel batuan: diisi
  { let t = 0; stack[t++] = 0; G[0] |= 4; const fits = (e) => e >= 0 && e < N && !(G[e] & 6); while (t) { const c = stack[--t]; for (const d of nb) { const e = c + d; if (fits(e) && t < stack.length - 6) { G[e] |= 4; stack[t++] = e; } } } }
  let filled = 0; for (let c = 0; c < N; c++) { const v = G[c]; if (!(v & 6)) { G[c] = 2; filled++; } else G[c] = v & 2; }
  // 4. hilangkan sisi yang hanya bersinggungan di satu rusuk, supaya kulitnya satu permukaan utuh
  for (let it = 0; it < 12; it++) { let ch = 0; for (const [p, q] of [[1, sy], [1, sx], [sy, sx]]) for (let c = 0; c + p + q < N; c++) { const a = G[c], d = G[c + p + q]; if (a !== d) continue; const u = G[c + p], v = G[c + q]; if (u === v && u !== a) { if (a) G[c + p] = 2; else G[c] = 2; ch++; } } if (!ch) break; }
  if (o.probe) {   // nilai kecocokan: kulit bukaan tanpa titik + titik yang tidak dipakai kulit mana pun
    let f = 0, bf = 0, oc = 0, far = 0; const has = (c, d) => { for (let i = 0, e = c + d; i < 2; i++, e += d) { if (e < 0 || e >= N) return false; if (G1[e]) return true; } return false; };
    for (let c = 0; c < N; c++) { if (G[c]) for (const d of nb) { if (G[c + d]) continue; f++; if (!G1[c] && !has(c, d)) bf++; } if (G1[c]) { oc++; if (!G[c] && !nb.some(d => G[c + d] || G[c + 2 * d])) far++; } }
    return { score: (f ? bf / f : 1) + (oc ? far / oc : 1), bare: f ? bf / f : 1, unused: oc ? far / oc : 1, cells: comps.reduce((q, c) => q + c.cells, 0) };
  }
  await tick(0.6);
  // 5. kulit kubus → jaring
  const vh = new IntHash(1 << 16), P = [], quads = [], wy = nz + 1, wx = (ny + 1) * (nz + 1), vid = (x, y, z) => { const k = x * wx + y * wy + z; let v = vh.get(k); if (v < 0) { v = P.length / 3; P.push(x0 + x * h, y0 + y * h, z0 + z * h); vh.set(k, v); } return v; };
  for (let x = 1; x < nx - 1; x++) for (let y = 1; y < ny - 1; y++) for (let z = 1; z < nz - 1; z++) {
    const c = (x * ny + y) * nz + z; if (!G[c]) continue;
    if (!G[c + sx]) quads.push(vid(x + 1, y, z), vid(x + 1, y + 1, z), vid(x + 1, y + 1, z + 1), vid(x + 1, y, z + 1)); if (!G[c - sx]) quads.push(vid(x, y, z), vid(x, y, z + 1), vid(x, y + 1, z + 1), vid(x, y + 1, z));
    if (!G[c + sy]) quads.push(vid(x, y + 1, z), vid(x, y + 1, z + 1), vid(x + 1, y + 1, z + 1), vid(x + 1, y + 1, z)); if (!G[c - sy]) quads.push(vid(x, y, z), vid(x + 1, y, z), vid(x + 1, y, z + 1), vid(x, y, z + 1));
    if (!G[c + 1]) quads.push(vid(x, y, z + 1), vid(x + 1, y, z + 1), vid(x + 1, y + 1, z + 1), vid(x, y + 1, z + 1)); if (!G[c - 1]) quads.push(vid(x, y, z), vid(x, y + 1, z), vid(x + 1, y + 1, z), vid(x + 1, y, z));
  }
  const nv = P.length / 3, A = Float64Array.from(P), B = new Float64Array(nv * 3), W = new Uint16Array(nv), Nn = new Float64Array(nv * 3), hit = new Uint8Array(nv); let rms = 0, rn = 0;
  await tick(0.65);
  const lap = (k, keepHit) => { B.fill(0); W.fill(0); for (let i = 0; i < quads.length; i += 4) for (let j = 0; j < 4; j++) { const a = quads[i + j], c = quads[i + (j + 1) % 4]; for (let d = 0; d < 3; d++) { B[3 * a + d] += A[3 * c + d]; B[3 * c + d] += A[3 * a + d]; } W[a]++; W[c]++; } for (let v = 0; v < nv; v++) { const m = keepHit && hit[v] ? k * 0.35 : k; for (let d = 0; d < 3; d++) A[3 * v + d] += m * (B[3 * v + d] / W[v] - A[3 * v + d]); } };
  const norm = () => { Nn.fill(0); for (let i = 0; i < quads.length; i += 4) { const [a, c, e, g] = [quads[i], quads[i + 1], quads[i + 2], quads[i + 3]], ux = A[3 * e] - A[3 * a], uy = A[3 * e + 1] - A[3 * a + 1], uz = A[3 * e + 2] - A[3 * a + 2], vx = A[3 * g] - A[3 * c], vy = A[3 * g + 1] - A[3 * c + 1], vz = A[3 * g + 2] - A[3 * c + 2], X1 = uy * vz - uz * vy, Y1 = uz * vx - ux * vz, Z1 = ux * vy - uy * vx; for (const v of [a, c, e, g]) { Nn[3 * v] += X1; Nn[3 * v + 1] += Y1; Nn[3 * v + 2] += Z1; } } for (let v = 0; v < nv; v++) { const l = Math.hypot(Nn[3 * v], Nn[3 * v + 1], Nn[3 * v + 2]) || 1; Nn[3 * v] /= l; Nn[3 * v + 1] /= l; Nn[3 * v + 2] /= l; } };
  // tarik ke permukaan titik: bidang kuadrat terkecil berbobot di sekitar sudut, sepanjang normal
  const snap = async (rl, rn0, last) => {
    const R = Math.ceil(Math.max(rl, rn0) / h), s2 = (rl * 0.5) ** 2 * 2; rms = 0; rn = 0;
    for (let v = 0; v < nv; v++) {
      if (v % 20000 === 19999) await tick(null);
      const px = A[3 * v], py = A[3 * v + 1], pz = A[3 * v + 2], a = Nn[3 * v], e = Nn[3 * v + 1], c = Nn[3 * v + 2];
      if (!(a * a + e * e + c * c > 0.5)) { hit[v] = 0; continue; }   // sudut lipatan: arah kulitnya tidak tentu, cukup mengikuti tetangganya
      let tx1, ty1, tz1; if (Math.abs(c) < 0.9) { const l = Math.hypot(a, e); tx1 = -e / l; ty1 = a / l; tz1 = 0; } else { const l = Math.hypot(c, a); tx1 = c / l; ty1 = 0; tz1 = -a / l; } const ux = e * tz1 - c * ty1, uy = c * tx1 - a * tz1, uz = a * ty1 - e * tx1;
      const gx = Math.floor((px - x0) / h), gy = Math.floor((py - y0) / h), gz = Math.floor((pz - z0) / h);
      let S = 0, Su = 0, Sv = 0, Suu = 0, Suv = 0, Svv = 0, Sd = 0, Sud = 0, Svd = 0, Sdd = 0, m = 0;
      for (let i = gx - R; i <= gx + R; i++) { if (i < 0 || i >= nx) continue; for (let j = gy - R; j <= gy + R; j++) { if (j < 0 || j >= ny) continue; for (let k = gz - R; k <= gz + R; k++) {
        if (k < 0 || k >= nz) continue; const ox = x0 + (i + 0.5) * h - px, oy = y0 + (j + 0.5) * h - py, oz = z0 + (k + 0.5) * h - pz, od = ox * a + oy * e + oz * c; if (Math.abs(od) > rn0 + h * 0.87 || ox * ox + oy * oy + oz * oz - od * od > (rl + h * 0.87) ** 2) continue;
        for (let q = head.get((i * ny + j) * nz + k); q >= 0; q = next[q]) { const qx = X[3 * q] - px, qy = X[3 * q + 1] - py, qz = X[3 * q + 2] - pz, d = qx * a + qy * e + qz * c; if (Math.abs(d) > rn0) continue; const u = qx * tx1 + qy * ty1 + qz * tz1, w1 = qx * ux + qy * uy + qz * uz, r2 = u * u + w1 * w1; if (r2 > rl * rl) continue; const w = Math.exp(-r2 / s2); S += w; Su += w * u; Sv += w * w1; Suu += w * u * u; Suv += w * u * w1; Svv += w * w1 * w1; Sd += w * d; Sud += w * u * d; Svd += w * w1 * d; Sdd += w * d * d; m++; }
      } } }
      hit[v] = m >= 3 ? 1 : 0; if (m < 3) continue; let off = Sd / S;
      if (m >= 6) { // d = p + q·u + r·w
        const cu = Suu - Su * Su / S, cv = Svv - Sv * Sv / S, cw = Suv - Su * Sv / S, du = Sud - Su * Sd / S, dv = Svd - Sv * Sd / S, det = cu * cv - cw * cw; if (det > 0.02 * (cu + cv) ** 2) { const q = (du * cv - dv * cw) / det, r = (dv * cu - du * cw) / det, p = (Sd - q * Su - r * Sv) / S; if (Math.abs(p - off) < rl) off = p; if (last) { rms += Math.max(0, (Sdd - p * Sd - q * Sud - r * Svd) / S); rn++; } }
      }
      const lim = Math.max(-rn0, Math.min(rn0, off)); A[3 * v] += a * lim; A[3 * v + 1] += e * lim; A[3 * v + 2] += c * lim;
    }
  };
  for (let i = 0; i < 4; i++) lap(0.6, false);
  norm(); await snap(1.6 * h, 2.6 * h); await tick(0.75); lap(0.5, true); lap(0.5, true); norm(); await snap(1.4 * h, 2 * h); await tick(0.83); lap(0.4, true); norm(); await snap(1.2 * h, 1.5 * h); await tick(0.9); for (let i = 0; i < 6; i++) { lap(0.5, true); } norm(); await snap(1.1 * h, 1.2 * h, true); await tick(0.97);
  const pts = new Array(nv); for (let v = 0; v < nv; v++) pts[v] = [A[3 * v] + C.origin[0], A[3 * v + 1] + C.origin[1], A[3 * v + 2] + C.origin[2]];
  const tris = []; let bare = 0, area = 0; const d3 = (p, q) => (A[3 * p] - A[3 * q]) ** 2 + (A[3 * p + 1] - A[3 * q + 1]) ** 2 + (A[3 * p + 2] - A[3 * q + 2]) ** 2;
  for (let i = 0; i < quads.length; i += 4) {
    const [a, c, e, g] = [quads[i], quads[i + 1], quads[i + 2], quads[i + 3]]; if (d3(a, e) <= d3(c, g)) tris.push(a, c, e, a, e, g); else tris.push(a, c, g, c, e, g);
    const ux = A[3 * e] - A[3 * a], uy = A[3 * e + 1] - A[3 * a + 1], uz = A[3 * e + 2] - A[3 * a + 2], vx = A[3 * g] - A[3 * c], vy = A[3 * g + 1] - A[3 * c + 1], vz = A[3 * g + 2] - A[3 * c + 2], ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; area += ar; if (hit[a] + hit[c] + hit[e] + hit[g] < 3) bare += ar;
  }
  await tick(1);
  return { pts, tris, info: { h, parts: comps.length, partVol: comps.map(c => c.cells * h ** 3), filled: filled * h ** 3, rms: rn ? Math.sqrt(rms / rn) : 0, area, bare, points: n } };
}
