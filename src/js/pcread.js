// MineGeo - pembaca awan titik pemindai laser (fungsi murni): LAS, LAZ, E57, PLY, PTX, PTS, XYZ / TXT / CSV / ASC
//
//  readCloud(src, add, o) → { count, scanners, format, note }
//    src = { name, size, read(offset, length) → Uint8Array }   dibaca sepotong-sepotong, jadi berkas beberapa GB tidak dimuat utuh
//    add(x, y, z)  dipanggil untuk tiap titik; o.tick(kemajuan 0–1)
//  scanners = posisi alat (E57, PTX): pasti berada di dalam bukaan, dipakai sebagai petunjuk ruang mana yang kosong.
export const CLOUD_EXT = ['las', 'laz', 'e57', 'ply', 'ptx', 'pts', 'xyz', 'txt', 'csv', 'asc'];
let lazLoader = null; export const setLazLoader = (fn) => { lazLoader = fn; };
const MB = 1048576, dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength), td = new TextDecoder(), err = (m, v) => Object.assign(new Error(m), v || {});

export async function readCloud(src, add, o = {}) {
  const tick = o.tick || (async () => {}), ext = (/\.([a-z0-9]+)$/i.exec(src.name || '') || [])[1]?.toLowerCase() || '', hd = await src.read(0, Math.min(src.size, 400)), sig = td.decode(hd.subarray(0, 8));
  let n = 0; const scanners = [], A = (x, y, z) => { n++; add(x, y, z); };
  let r = {}, format = ext.toUpperCase();
  try {
    if (sig.startsWith('LASF')) { format = (hd[104] & 0x80) ? 'LAZ' : 'LAS'; r = await readLas(src, hd, A, tick); }
    else if (sig.startsWith('ASTM-E57')) { format = 'E57'; r = await readE57(src, hd, A, tick, scanners); }
    else if (/^ply\s/.test(sig)) { format = 'PLY'; r = await readPly(src, A, tick); }
    else if (['las', 'laz', 'e57', 'ply'].includes(ext)) throw err('Isi berkas bukan {f} yang benar', { v: { f: ext.toUpperCase() } });
    else { const ptx = ext === 'ptx'; format = ptx ? 'PTX' : ext.toUpperCase() || 'TXT'; await readText(src, A, tick, ptx ? scanners : null); }
  } catch (e) { if (e instanceof Error && !(e instanceof RangeError)) throw e; throw err('Berkas {f} rusak atau terpotong', { v: { f: format } }); }   // pembaca biner / WASM keluar batas
  if (!n) throw err('Tidak ada titik yang bisa dibaca dari berkas ini');
  return { count: n, scanners, format, ...r };
}

// ---------- LAS / LAZ ----------
async function readLas(src, hd, add, tick) {
  const d = dv(hd), fmt = hd[104] & 0x3f, rl = d.getUint16(105, true), off = d.getUint32(96, true), v14 = hd[25] >= 4; let cnt = v14 ? Number(d.getBigUint64(247, true)) : 0; if (!cnt) cnt = d.getUint32(107, true);
  const sc = [0, 1, 2].map(i => d.getFloat64(131 + 8 * i, true)), of = [0, 1, 2].map(i => d.getFloat64(155 + 8 * i, true)), cb = fmt >= 6 ? 16 : 15; let noise = 0;
  const put = (w, p) => { const c = fmt >= 6 ? w.getUint8(p + cb) : w.getUint8(p + cb) & 31; if (c === 7 || c === 18) { noise++; return; } add(w.getInt32(p, true) * sc[0] + of[0], w.getInt32(p + 4, true) * sc[1] + of[1], w.getInt32(p + 8, true) * sc[2] + of[2]); };
  if (rl < 20 || !cnt) throw err('Berkas LAS rusak atau kosong');
  if (!(hd[104] & 0x80)) {
    const per = Math.floor(8 * MB / rl); const all = cnt; cnt = Math.min(cnt, Math.floor((src.size - off) / rl));
    for (let i = 0; i < cnt; i += per) { const k = Math.min(per, cnt - i), b = await src.read(off + i * rl, k * rl), w = dv(b); for (let j = 0; j < k; j++) put(w, j * rl); await tick((i + k) / cnt); }
    return { noise, missing: all - cnt };
  }
  if (!lazLoader) throw err('Pembaca LAZ belum tersedia'); if (src.size > 1500 * MB) throw err('Berkas LAZ lebih besar dari 1,5 GB. Simpan dulu sebagai LAS atau E57, atau bagi menjadi beberapa berkas.');
  const M = await lazLoader(), ptr = M._malloc(src.size), rec = M._malloc(rl), z = new M.LASZip();
  try {
    for (let p = 0; p < src.size; p += 16 * MB) { M.HEAPU8.set(await src.read(p, Math.min(16 * MB, src.size - p)), ptr + p); await tick(0.3 * p / src.size); }
    z.open(ptr, src.size); for (let i = 0; i < cnt; i++) { z.getPoint(rec); put(new DataView(M.HEAPU8.buffer, rec, rl), 0); if (i % 200000 === 0) await tick(0.3 + 0.7 * i / cnt); }
  } finally { try { z.delete(); M._free(ptr); M._free(rec); } catch { } }
  return { noise };
}

// ---------- PLY ----------
const PT = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
async function readPly(src, add, tick) {
  const h = td.decode(await src.read(0, Math.min(src.size, 65536))), m = /end_header\r?\n/.exec(h); if (!m) throw err('Kepala berkas PLY tidak lengkap');
  const L = h.slice(0, m.index).split(/\r?\n/), els = []; let fm = 'ascii'; for (const l of L) { const t = l.trim().split(/\s+/); if (t[0] === 'format') fm = t[1]; else if (t[0] === 'element') els.push({ name: t[1], n: +t[2], p: [] }); else if (t[0] === 'property') els[els.length - 1].p.push(t[1] === 'list' ? { list: 1 } : { t: t[1], name: t[2] }); }
  const V = els[0], start = new TextEncoder().encode(h.slice(0, m.index + m[0].length)).length; if (!V || V.name !== 'vertex' || V.p.some(p => p.list)) throw err('Susunan berkas PLY ini belum didukung');
  const ix = ['x', 'y', 'z'].map(k => V.p.findIndex(p => p.name === k)); if (ix.some(i => i < 0)) throw err('Berkas PLY tidak punya kolom x, y, z');
  if (fm === 'ascii') { let n = 0; await lines(src, start, (l) => { if (n >= V.n) return; const t = l.trim().split(/\s+/); n++; add(+t[ix[0]], +t[ix[1]], +t[ix[2]]); }, tick); return { missing: V.n - n }; }
  const le = fm.includes('little'), of = []; let rl = 0; for (const p of V.p) { of.push(rl); rl += PT[p.t] || 4; } const g = (w, p, t) => PT[t] === 8 ? w.getFloat64(p, le) : /float/.test(t) ? w.getFloat32(p, le) : w.getInt32(p, le), per = Math.floor(8 * MB / rl);
  for (let i = 0; i < V.n; i += per) { const k = Math.min(per, V.n - i), b = await src.read(start + i * rl, k * rl), w = dv(b), q = Math.floor(b.length / rl); for (let j = 0; j < q; j++) add(...ix.map(c => g(w, j * rl + of[c], V.p[c].t))); await tick((i + k) / V.n); if (q < k) return { missing: V.n - i - q }; }
  return {};
}

// ---------- teks ----------
async function lines(src, start, fn, tick) {
  let rest = ''; const dec = new TextDecoder(); for (let p = start; p < src.size; p += 4 * MB) { const s = rest + dec.decode(await src.read(p, Math.min(4 * MB, src.size - p)), { stream: true }), L = s.split(/\r\n|\n|\r/); rest = L.pop(); for (const l of L) fn(l); await tick(Math.min(1, (p + 4 * MB) / src.size)); } if (rest) fn(rest);
}
async function readText(src, add, tick, ptx) {
  let sep = null, comma = false, ix = [0, 1, 2], st = 0, left = 0, M = [], T = null, head = [];
  const num = (s) => +(comma ? s.replace(',', '.') : s), split = (l) => l.trim().split(sep);
  const col = (t) => { const f = (re) => t.findIndex(c => re.test(c.trim().replace(/^["#/]+|"$/g, ''))), r = [f(/^(x|e|east(ing)?|timur)\b/i), f(/^(y|n|north(ing)?|utara)\b/i), f(/^(z|h|elev(ation|asi)?|rl|height|tinggi)\b/i)]; return r.every(i => i >= 0) && new Set(r).size === 3 ? r : null; };
  await lines(src, 0, (l) => {
    if (!l || !l.trim()) return;
    if (!sep) { const t = l; sep = /;/.test(t) ? /\s*;\s*/ : /\t/.test(t) ? /\t+/ : /,/.test(t) && !/^\s*-?\d+,\d+\s+-?\d+,\d+/.test(t) ? /\s*,\s*/ : /\s+/; comma = sep.source !== '\\s*,\\s*' && /\d,\d/.test(t); }
    const t = split(l);
    if (ptx) {   // kepala PTX: kolom, baris, posisi alat, 3 sumbu, matriks 4×4
      if (st < 2) { if (t.length !== 1) return; head.push(+t[0]); if (++st === 2) { left = head[0] * head[1]; head = []; M = []; } return; }
      if (st < 10) { M.push(t.map(Number)); if (++st === 10) { const R = M.slice(4); T = (x, y, z) => [0, 1, 2].map(k => x * R[0][k] + y * R[1][k] + z * R[2][k] + R[3][k]); ptx.push([R[3][0], R[3][1], R[3][2]]); if (!left) st = 0; } return; }
      const x = +t[0], y = +t[1], z = +t[2]; if (x || y || z) add(...T(x, y, z)); if (--left <= 0) st = 0; return;
    }
    if (t.length < 3) return; const x = num(t[ix[0]]), y = num(t[ix[1]]), z = num(t[ix[2]]); if (isFinite(x) && isFinite(y) && isFinite(z) && t[ix[2]] !== '') { add(x, y, z); return; } const c = col(t); if (c) { ix = c; if (!comma && sep.source !== '\\s*,\\s*') comma = false; }
    else if (!comma && /\d,\d/.test(l) && sep.source !== '\\s*,\\s*') { comma = true; const v = ix.map(i => num(t[i])); if (v.every(isFinite)) add(...v); }
  }, tick);
}

// ---------- E57 (ASTM E2807) ----------
// Halaman 1024 byte, 4 byte terakhir CRC. offset fisik → data tanpa CRC.
function pager(src, ps) {
  const pay = ps - 4; return async (phys, n) => { const o = phys % ps, first = phys - o, pages = Math.ceil((o + n) / pay) + 1, raw = await src.read(first, Math.min(pages * ps, src.size - first)), out = new Uint8Array(n); let w = 0, p = 0, s = o; while (w < n && p < raw.length) { const e = Math.min(p + pay, raw.length), a = p + s, k = Math.min(e - a, n - w); if (k > 0) { out.set(raw.subarray(a, a + k), w); w += k; } s = 0; p += ps; } return out; };
}
const toPhys = (phys, log, ps) => { const pay = ps - 4, o = phys % ps, L = Math.floor(phys / ps) * pay + o + log; return Math.floor(L / pay) * ps + L % pay; };
function xmlTree(s) { const root = { tag: '', kids: [], at: {}, text: '' }, st = [root]; for (const m of s.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) { const t = st[st.length - 1]; if (m[3]) { if (m[2]) { if (st.length > 1) st.pop(); } else { const e = { tag: m[3], kids: [], at: {}, text: '' }; for (const a of (m[4] || '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) e.at[a[1]] = a[2] ?? a[3]; t.kids.push(e); if (!m[5]) st.push(e); } } else t.text += m[1] ?? m[6] ?? ''; } return root; }
const kid = (e, ...p) => p.reduce((q, k) => q && q.kids.find(c => c.tag === k), e), val = (e, d = 0) => (e ? (e.text.trim() === '' ? d : +e.text) : d);
async function readE57(src, hd, add, tick, scanners) {
  const u = (b, p) => Number(dv(b).getBigUint64(p, true)), xo = u(hd, 24), xl = u(hd, 32), ps = u(hd, 40) || 1024, get = pager(src, ps), root = xmlTree(td.decode(await get(xo, xl))), D3 = kid(root, 'e57Root', 'data3D');
  if (xo + xl > src.size) throw err('Berkas {f} rusak atau terpotong', { v: { f: 'E57' } }); if (!D3 || !D3.kids.length) throw err('Berkas E57 tidak berisi awan titik'); const tot = D3.kids.reduce((s, k) => s + (+kid(k, 'points')?.at.recordCount || 0), 0) || 1; let done = 0;
  for (const sc of D3.kids) {
    const P = kid(sc, 'points'); if (!P) continue; const n = +P.at.recordCount || 0, q = kid(sc, 'pose', 'rotation'), tr = kid(sc, 'pose', 'translation'), t = ['x', 'y', 'z'].map(k => val(kid(tr, k))), [w, x, y, z] = q ? [val(kid(q, 'w'), 1), ...['x', 'y', 'z'].map(k => val(kid(q, k)))] : [1, 0, 0, 0];
    if (sc.kids.some(k => k.tag === 'pose')) scanners.push(t); const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
    const F = (kid(P, 'prototype')?.kids || []).map(f => { const ty = f.at.type; if (ty === 'Float') return { name: f.tag, size: f.at.precision === 'single' ? 4 : 8, v: [], c: new Uint8Array(0) }; const lo = BigInt(f.at.minimum ?? '-9223372036854775808'), hi = BigInt(f.at.maximum ?? '9223372036854775807'); let bits = 0, r = hi - lo; while (r > 0n) { bits++; r >>= 1n; } return { name: f.tag, bits, lo: Number(lo), sc: ty === 'ScaledInteger' ? +(f.at.scale ?? 1) : 1, of: ty === 'ScaledInteger' ? +(f.at.offset ?? 0) : 0, v: [], c: new Uint8Array(0), bp: 0 }; });
    if (kid(P, 'codecs')?.kids.some(c => c.kids.length)) throw err('E57 dengan pemampatan khusus belum didukung. Ekspor ulang sebagai E57 standar atau LAS.');
    const idx = (k) => F.findIndex(f => f.name === k), ca = ['cartesianX', 'cartesianY', 'cartesianZ'].map(idx), sp = ['sphericalRange', 'sphericalAzimuth', 'sphericalElevation'].map(idx), useC = ca.every(i => i >= 0), I = useC ? ca : sp; if (I.some(i => i < 0)) continue; const bad = idx(useC ? 'cartesianInvalidState' : 'sphericalInvalidState'), need = bad >= 0 ? [...I, bad] : I;
    for (const f of need) F[f].need = true; const so = +P.at.fileOffset, sh = await get(so, 32), dp = u(sh, 16); let pos = dp, left = n, used = 0;
    while (left > 0 && pos < src.size) {
      const ph = await get(pos, 6), plen = (ph[2] | ph[3] << 8) + 1; if (ph[0] !== 1) { pos = toPhys(pos, plen, ps); if (plen < 4) break; continue; }
      const b = await get(pos, plen), bc = b[4] | b[5] << 8; let o = 6 + 2 * bc; for (let i = 0; i < bc; i++) { const l = b[6 + 2 * i] | b[7 + 2 * i] << 8; if (F[i] && F[i].need) feed(F[i], b.subarray(o, o + l)); o += l; }
      let k = left; for (const i of need) if (F[i].bits !== 0) k = Math.min(k, F[i].v.length); const g = (i, j) => (F[i].bits === 0 ? F[i].lo * F[i].sc + F[i].of : F[i].v[j]);
      for (let j = 0; j < k; j++) { if (bad >= 0 && g(bad, j)) continue; let p = [g(I[0], j), g(I[1], j), g(I[2], j)]; if (!useC) { const [r, az, el] = p; p = [r * Math.cos(el) * Math.cos(az), r * Math.cos(el) * Math.sin(az), r * Math.sin(el)]; } add(R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2] + t[0], R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2] + t[1], R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2] + t[2]); }
      for (const i of need) if (F[i].bits !== 0) F[i].v = k === F[i].v.length ? [] : F[i].v.slice(k); left -= k; done += k; pos = toPhys(pos, plen, ps); if ((++used & 63) === 0) await tick(done / tot);
    }
  }
}
// sambung potongan aliran byte sebuah kolom lalu uraikan nilainya (bit rendah lebih dulu)
function feed(f, b) {
  const c = new Uint8Array(f.c.length + b.length); c.set(f.c); c.set(b, f.c.length);
  if (f.size) { const n = Math.floor(c.length / f.size), w = dv(c); for (let i = 0; i < n; i++) f.v.push(f.size === 4 ? w.getFloat32(4 * i, true) : w.getFloat64(8 * i, true)); f.c = c.slice(n * f.size); return; }
  if (!f.bits) return; let p = f.bp; const tot = c.length * 8; while (p + f.bits <= tot) { let v = 0, m = 1, left = f.bits, q = p; while (left > 0) { const o = q & 7, k = Math.min(8 - o, left); v += ((c[q >> 3] >> o) & ((1 << k) - 1)) * m; m *= 2 ** k; q += k; left -= k; } f.v.push((v + f.lo) * f.sc + f.of); p += f.bits; }
  f.c = c.slice(p >> 3); f.bp = p & 7;
}
