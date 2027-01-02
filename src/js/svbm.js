// MineGeo Survey — pemeriksaan BM dua tahap: ikatan minimal (1 BM + 1 azimut) dibandingkan dengan semua BM. Modul murni.
import * as C from './svcore.js';
import * as N from './svnet.js';

/* tahap 1: satu BM ditahan + satu azimut, BM lain dilepas → yang diuji hanya ukurannya.
   tahap 2: semua BM dipakai menurut σ-nya (0 = tetap) → tambahan vᵀPv diuji (χ², 99 %): apakah BM cocok satu sama lain.
   Bukan uji F: poligon antar-BM hanya punya sedikit ukuran lebih, uji F di sana meloloskan BM yang meleset puluhan mm.
   o.tol: batas selisih menurut syarat linier poligon (m), bila penutupnya masuk syarat.
   Tinggi diikat sama di kedua tahap, jadi yang dinilai hanya E dan N.
   angChk / dstChk: sudut / jarak ikut diperiksa di tahap 1? Poligon antar-BM: tidak, jadi selisih tahap 2 bisa berasal dari ukuran */
export function bmCheck(P, red, o = {}) {
  if (!red.length) return null; const nm = new Set(red.flatMap(g => [g.from, g.to])), K = P.points.filter(p => !p.off && nm.has(p.name) && String(p.ctl || '').includes('XY') && C.hasXY(p)); if (K.length < 2) return null;
  const a = K.find(p => p.name === o.a) || K[0], b = K.find(p => p.name === o.b && p !== a) || K.find(p => p !== a), gy = P.azs.some(q => q.on !== false && q.az != null && nm.has(q.from) && nm.has(q.to)), base = Math.hypot(b.e - a.e, b.n - a.n); if (!(base > 0)) return null;
  const zk = [a, ...P.points].find(p => !p.off && String(p.ctl || '').includes('Z') && C.hasZ(p)), zc = (p) => (p === zk ? 'Z' : ''), az = (Math.atan2(b.e - a.e, b.n - a.n) * 180 / Math.PI + 360) % 360;
  // BM yang hanya dibidik sudutnya dari a tidak bisa dihitung posisinya: menahannya sama dengan memberi azimut
  const sb = red.filter(g => g.from === b.name || g.to === b.name), arah = sb.length > 0 && sb.every(g => g.from === a.name && g.sd == null && g.hd == null);
  const one = { ...P, points: P.points.map(p => ({ ...p, ctl: (p === a || (arah && p === b) ? 'XY' : '') + zc(p), sxy: 0, sz: 0 })), azs: gy || arah ? P.azs : P.azs.concat({ id: -1, from: a.name, to: b.name, az, s: 0.1, on: true }) }, all = { ...P, points: P.points.map(p => ({ ...p, ctl: (K.includes(p) ? 'XY' : '') + zc(p), sz: 0 })) };
  const R1 = C.adjust(one, { red }); if (!R1.ok) return null; const R2 = C.adjust(all, { red }); if (!R2.ok) return null;
  const q = R2.dof - R1.dof; if (q < 1) return null; const T = Math.max(0, R2.vtpv - R1.vtpv), s2 = R1.dof > 0 ? Math.max(1, R1.s0 ** 2) : 1, lim = N.chi2inv(0.99, q) / q, F = T / q / s2, sum = (k) => R1.obs.reduce((s, x) => s + (k.includes(x.t) ? x.r || 0 : 0), 0);
  const list = K.filter(p => p !== a && !(arah && p === b)).map(p => { const c = R1.pts[p.name]; if (!c || c.noXY || R1.B.net.pts[p.name]?.noXY) return null; const de = c.e - p.e, dn = c.n - p.n, az1 = Math.atan2(p.e - a.e, p.n - a.n); return { name: p.name, e: c.e, n: c.n, de, dn, d: Math.hypot(de, dn), along: de * Math.sin(az1) + dn * Math.cos(az1), sx: +p.sxy || 0 }; }).filter(Boolean);
  if (!list.length) return null; const ok1 = !(R1.chi && !R1.chi.pass && R1.s0 > 1), angChk = sum(['dir']) > 0.5, dstChk = sum(['sd', 'hd']) > 0.5, d = Math.max(...list.map(x => x.d)), tol = Math.max(P.set.tol.dist / 1000, base / P.set.tol.lin / 2), far = Math.max(...Object.values(R1.pts).map(p => Math.hypot(p.e - a.e, p.n - a.n)));
  return { a: a.name, b: b.name, n: K.length, base, gyro: gy, s01: R1.s0, dof1: R1.dof, s02: R2.s0, dof2: R2.dof, q, F, lim, ok1, chk: angChk && dstChk, angChk, dstChk, fit: F <= lim, tol, small: d <= tol, adm: !!o.tol && d <= o.tol, far, sdir: Math.hypot(+a.sxy || 0, +b.sxy || 0) / 1000 / base, w: K.some(p => +p.sxy > 0), d, big: d > Math.max(0.1, 10 * tol), list };
}
// kesimpulan dalam kalimat: lv ok | warn | bad | info. hold: 'az' = BM kedua hanya azimut; use: 'trav' = Bowditch (BM selalu tetap) | 'ls'
export function bmSay(k, { hold = '', use = 'ls', sus = '', near = false } = {}) {
  const L = [], add = (lv, t, v) => L.push({ lv, t, v }), d = k.d * 1000 < 10 ? (k.d * 1000).toFixed(1) : String(Math.round(k.d * 1000));
  if (!k.ok1) add('bad', 'Ukurannya sendiri belum memenuhi syarat, jadi BM belum bisa dinilai. Perbaiki ukurannya dulu.');
  else if (k.fit && k.w) add('ok', use === 'trav' ? 'Selisih BM masih dalam ketelitian yang diisi (σ). Bowditch tetap menahan koordinat BM; pakai Least square supaya σ itu dipakai.' : 'Selisih BM masih dalam ketelitian yang diisi (σ), dan dibagi menurut bobotnya.');
  else if (k.fit) add('ok', 'BM cocok dengan ukurannya, jadi aman ditahan tetap.');
  else if (k.small) add('ok', 'BM berbeda {d} mm, masih di bawah batas {t} mm, jadi boleh ditahan.', { d, t: (k.tol * 1000).toFixed(1) });
  else if (hold !== 'az' && k.adm) add('warn', 'Selisih {d} mm masih masuk syarat poligon, tetapi lebih besar dari ketelitian alat. BM boleh ditahan; untuk hasil lebih teliti, isi σ BM di Titik ikat lalu pilih Least square.', { d });
  else if (hold !== 'az' && !k.chk) add('warn', 'BM dan ukuran berbeda {d} mm. Ukurannya sendiri belum terperiksa di tahap 1, jadi ini bisa dari BM, bisa juga dari sudut atau jarak yang salah. Periksa ukuran, nama BM, dan koordinat BM.', { d });
  else if (k.big) add(hold === 'az' ? 'warn' : 'bad', 'BM berbeda {d} mm, terlalu besar untuk selisih GNSS biasa. Periksa nama BM yang dibidik, koordinatnya, dan sistem koordinatnya.', { d });
  else if (hold === 'az') add('info', 'BM berbeda {d} mm. Titik poligon tidak ikut tertarik, karena {b} hanya dipakai untuk azimut.', { d, b: k.b });
  else add('warn', k.w ? 'BM berbeda {d} mm, lebih besar dari ketelitian yang diisi (σ). σ terlalu kecil, atau koordinat BM salah.' : 'BM berbeda {d} mm padahal ukurannya baik, jadi jangan ditahan keduanya. Pakai satu BM untuk azimut saja, atau isi σ XY dari laporan GNSS di Titik ikat lalu pilih Least square.', { d });
  if (k.ok1 && !k.fit && !k.small) { if (k.n === 2) add('info', 'Dengan 2 BM tidak bisa diketahui BM mana yang salah. Perlu BM ketiga.'); else if (sus && k.chk) add('info', 'Yang paling dicurigai: {b}.', { b: sus }); }
  if (k.n === 2 && !k.gyro && k.ok1) { const v = { a: k.b, b: k.a, y: Math.round(k.far / k.base * 10) };
    if (k.sdir > 0 && use === 'ls') add('info', 'Dengan σ itu dan jarak {a} – {b} {c} m, arah awalnya teliti ±{x}″, atau ±{y} mm di titik terjauh. Ini ikut dihitung di ketelitian titik.', { ...v, c: k.base.toFixed(1), x: Math.round(k.sdir * N.RHO), y: Math.round(k.sdir * k.far * 1000) });
    else if (!near) add('info', 'Arah {a} – {b} tidak bisa diperiksa dengan 2 BM: bila salah 10 mm menyamping, titik terjauh ikut bergeser {y} mm.', v); }
  return L;
}

// ---------- pemakaian tiap BM: berapa pun jumlahnya, masing-masing punya peran sendiri ----------
export const USE = [['tetap', 'Ditahan (fix)'], ['tol', 'Ditahan dengan toleransi'], ['az', 'Untuk azimut saja'], ['cek', 'Pemeriksa saja']];
const isXY = (p) => !!p && !p.off && String(p.ctl || '').includes('XY') && C.hasXY(p);
// BM kedua poligon tertutup menyimpan 'azimut saja' di P.trav.hold; di 'kembali ke 2 BM awal' itu bawaannya dan 'tetap' harus dipilih.
// BM lain menyimpannya di p.bmu. bs = nama BM kedua itu
const ring = (P, p, bs) => !!bs && p.name === bs && P.trav.ctl === 'kring', back = (P, p, bs) => !!bs && p.name === bs && (P.trav.ctl === '2bm' || P.trav.ctl === '4bm');
const tie = (p) => (+p.sxy > 0 || +p.sz > 0 ? 'tol' : 'tetap');
export const useOf = (P, p, bs = '') => (p.bmu === 'az' || p.bmu === 'cek' ? p.bmu : p.bmu === 'tetap' ? tie(p) : back(P, p, bs) || (ring(P, p, bs) && P.trav.hold === 'az') ? 'az' : tie(p));
// nama BM kedua yang perannya diatur jenis poligon; '' = tidak ada
export const pairOf = (P, o) => (!o ? '' : P.trav.ctl === 'kring' ? o.bs0 || o.bs || '' : o.back ? o.bs || '' : '');
// jenis pengukuran diganti: pilihan pengguna ikut pindah, tidak kembali ke bawaan. f = pengganti jenisnya, pair() = BM kedua sekarang
export function keepUse(P, f, pair) {
  const b = C.ptOf(P, pair()); if (b && P.trav.ctl === 'kring' && P.trav.hold === 'az') { b.bmu = 'az'; P.trav.hold = 'dua'; } f();
  const n = C.ptOf(P, pair()); if (n && P.trav.ctl === 'kring' && (n.bmu === 'az' || n.bmu === 'tetap')) { P.trav.hold = n.bmu === 'az' ? 'az' : 'dua'; delete n.bmu; }
}
// BM 'pemeriksa saja' tidak dipakai sebagai titik yang diketahui di hitungan mana pun; yang terakhir tersisa tetap ditahan
export function held(P) {
  const K = P.points.filter(isXY), L = K.filter(p => p.bmu === 'cek'); if (!L.length) return P; const keep = K.some(p => !/^(az|cek)$/.test(p.bmu || '')) ? null : K.find(p => p.bmu === 'az') || K[0];
  return { ...P, points: P.points.map(p => (L.includes(p) && p !== keep ? { ...p, ctl: '', cek: true } : p === keep ? { ...p, bmu: '' } : p)) };
}
export function setUse(P, name, v, o = {}) {
  const p = C.ptOf(P, name); if (!p) return false; const bs = o.bs || '', K = P.points.filter(isXY); if ((v === 'az' || v === 'cek') && !K.some(q => q !== p && !/^(az|cek)$/.test(useOf(P, q, bs)))) return false;
  const r = ring(P, p, bs), k = back(P, p, bs); delete p.bmu; if (r) P.trav.hold = v === 'az' ? 'az' : 'dua'; else if (k) { if (v !== 'az') p.bmu = 'tetap'; } else if (v === 'az') p.bmu = 'az'; if (v === 'cek') p.bmu = 'cek'; if (v === 'tol') p.sxy = p.sz = o.s > 0 ? +o.s : +p.sxy || +p.sz || 5; else if (v === 'tetap') p.sxy = p.sz = 0; return true;
}
// selisih koordinat tiap BM terhadap ukuran lapangan: hanya satu BM dan satu arah yang ditahan, sisanya dihitung
export function bmRows(P, red, { a: a0 = '', bs = '', pair = '', sus = '' } = {}) {
  const nm = new Set(red.flatMap(g => [g.from, g.to])), K = P.points.filter(p => isXY(p) && nm.has(p.name)); if (!K.length) return null; const use = new Map(K.map(p => [p, useOf(P, p, pair)])), H = K.filter(p => /^t/.test(use.get(p))), sees = (x, y) => red.some(g => (g.from === x.name && g.to === y.name) || (g.from === y.name && g.to === x.name));
  const a = H.find(p => p.name === a0) || H[0] || K[0], R = H.filter(p => p !== a), b = R.find(p => p.name === bs) || R.find(p => sees(a, p)) || R[0] || K.find(p => p !== a && use.get(p) === 'az') || K.find(p => p !== a), gy = P.azs.some(q => q.on !== false && q.az != null && nm.has(q.from) && nm.has(q.to)); let pts = null;
  if (b || gy) { const q = { ...P, points: P.points.map(p => ({ ...p, ctl: p === a ? String(p.ctl) : '', sxy: 0, sz: 0 })), azs: gy || !b ? P.azs : P.azs.concat({ id: -1, from: a.name, to: b.name, az: (Math.atan2(b.e - a.e, b.n - a.n) * 180 / Math.PI + 360) % 360, s: 0.1, on: true }) }, X = C.adjust(q, { red, level: false }); if (X.ok) pts = X; }
  return { pair, a: a.name, b: b && !gy ? b.name : '', gy, n: K.length, held: H.length, list: K.map(p => { const c = p !== a && pts && !pts.B.net.pts[p.name]?.noXY ? pts.pts[p.name] : null, de = c ? p.e - c.e : null, dn = c ? p.n - c.n : null, d = c ? Math.hypot(de, dn) : null, z = c && C.hasZ(p) && C.hasZ(a) && !pts.B.net.pts[p.name]?.noZ ? p.z - c.z : null, tol = Math.max(P.set.tol.dist / 1000, Math.hypot(p.e - a.e, p.n - a.n) / P.set.tol.lin / 2); return { name: p.name, use: use.get(p), s: Math.max(+p.sxy || 0, +p.sz || 0), ref: p === a, d, de, dn, dz: z, tol, ok: d == null ? null : d <= tol, sus: p.name === sus }; }) };
}
