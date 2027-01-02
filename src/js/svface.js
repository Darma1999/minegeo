// MineGeo Survey — memeriksa tiap pasang bacaan Biasa (B) dan Luar Biasa (LB) sejak data mentah: selisihnya, bagian yang tetap
// karena kolimasi / kesalahan indeks alat, sisanya terhadap toleransi, pengaruhnya di titik, dan apa yang perlu dicek. Modul murni.
import * as C from './svcore.js';
const RHO = 206264.806, D2R = Math.PI / 180, w180 = (x) => ((x + 540) % 360 + 360) % 360 - 180;
export const ST = { bad: 'Jauh di luar toleransi', warn: 'Di luar toleransi', unk: 'Belum bisa dipastikan', cek: 'Sudah dicek', one: 'Tanpa pasangan', ok: 'Memenuhi' };
// batas "jauh": di atas ini hampir pasti salah tulis, dijelaskan satu per satu oleh svhelp.js
export const bigOf = (P) => Math.max(60, 2 * P.set.tol.face);

/* satu baris = satu pasang bacaan: { key, set, from, to, b, l: bidikan, ib, il: nomor baris, d: jarak datar,
   h, v: { d: selisih, c: bagian tetap alat | null, r: sisa, lv } (″), mmH, mmV: pengaruh ke arah dan tinggi rata-rata, st, why: [[teks, nilai]] } */
export function faceRows(P) {
  const T = P.set.tol.face, big = bigOf(P), no = new Map(P.obs.map((o, i) => [o.id, i + 1])), by = new Map(P.obs.map(o => [o.id, o])), out = [], red = C.reduce(P, 'KS'), cutH = (o) => C.cutOf(o, 'h'), cutV = (o) => C.cutOf(o, 'v');
  const lvl = (d, c) => { if (d == null) return null; const r = d - (c ?? 0), a = Math.abs(r); return { d, c: c ?? null, r, lv: a > big ? 'bad' : a <= T ? 'ok' : c == null && a <= 60 ? 'unk' : 'warn' }; };
  for (const g of red) {
    const L = g.ids.map(i => by.get(i)), B = L.filter(o => C.faceOf(o) === 1), K = L.filter(o => C.faceOf(o) === 2), n = Math.min(B.length, K.length), com = { set: g.set, src: g.src, from: g.from, to: g.to, free: g.free, ht: g.ht, role: L[0].role, hd: g.hd ?? null, sd: g.sd ?? g.hd ?? null };
    for (let i = 0; i < n; i++) {
      const b = B[i], l = K[i], h = cutH(b) || cutH(l) ? null : lvl(w180(l.hz - b.hz - 180) * 3600, g.dHzc), v = b.v == null || l.v == null || cutV(b) || cutV(l) ? null : lvl((b.v + l.v - 360) * 3600, g.dVc), q = [h, v].filter(Boolean).map(x => x.lv);
      const st = q.includes('bad') ? 'bad' : q.includes('warn') ? 'warn' : q.includes('unk') ? 'unk' : 'ok', chk = !!(b.cek && l.cek);
      out.push({ ...com, key: b.id + '|' + l.id, ids: [b.id, l.id], b, l, ib: no.get(b.id), il: no.get(l.id), ser: n > 1 ? i + 1 : 0, h, v, cut: [...'hv'].filter(k => C.cutOf(b, k) || C.cutOf(l, k)).join(''), chk, mmH: h && com.hd ? com.hd * Math.abs(h.r) / 2 / RHO * 1000 : null, mmV: v && com.sd ? com.sd * Math.abs(v.r) / 2 / RHO * 1000 : null, st: chk && (st === 'warn' || st === 'unk') ? 'cek' : st });
    }
    if (com.role === 'K') for (const o of (B.length > K.length ? B : K).slice(n)) out.push({ ...com, key: String(o.id), ids: [o.id], b: C.faceOf(o) === 1 ? o : null, l: C.faceOf(o) === 2 ? o : null, ib: C.faceOf(o) === 1 ? no.get(o.id) : 0, il: C.faceOf(o) === 2 ? no.get(o.id) : 0, ser: 0, h: null, v: null, cut: '', chk: false, mmH: null, mmV: null, st: 'one' });
  }
  const sets = {}; for (const r of out) (sets[r.set] || (sets[r.set] = [])).push(r); for (const r of out) r.why = why(r, sets[r.set], T);
  return out.sort((a, b) => (a.ib || a.il) - (b.ib || b.il));
}
// petunjuk: apa yang mungkin terjadi dan apa yang dicek. [teks kunci terjemahan, nilai]
function why(r, S, T) {
  const W = [], f1 = (x) => Math.abs(x).toFixed(0), over = (x) => x && (x.lv === 'warn' || x.lv === 'bad');
  if (r.st === 'one') { const o = S.find(x => x !== r && x.to === r.to && x.st === 'one' && !!x.b !== !!r.b && x.ht !== r.ht); return [o ? ['Tinggi prisma B ({x} m) dan LB ({y} m) ditulis berbeda, jadi tidak dipasangkan. Samakan bila prismanya tidak diubah.', { x: (r.b ? r : o).ht.toFixed(3), y: (r.b ? o : r).ht.toFixed(3) }] : [r.b ? 'Hanya dibidik biasa (B): kesalahan kolimasi dan salah baca tidak bisa diperiksa.' : 'Hanya dibidik luar biasa (LB): kesalahan kolimasi dan salah baca tidak bisa diperiksa.', {}]]; }
  if (over(r.h)) {
    // semua sasaran dari alat ini meleset sama besar → lingkarannya yang bergeser; sudut antar-sasaran tidak ikut salah
    const H = S.filter(x => x.h), v = H.map(x => x.h.r), same = new Set(H.map(x => x.to)).size > 1 && v.every(x => Math.abs(x) > T && x * r.h.r > 0) && Math.max(...v) - Math.min(...v) <= T;
    if (same) W.push(['Semua bidikan dari {a} meleset hampir sama: alat atau lingkarannya bergeser antara B dan LB. Sudut antar-titik hampir tidak terpengaruh, tetapi periksa nivo dan penguncian alat.', { a: r.from }]);
    else if (r.h.lv === 'warn' && r.hd && r.mmH * 2 <= 2) W.push(['Jaraknya hanya {d} m: meleset {m} mm saat membidik sudah memberi selisih {s}″. Bidik ulang dengan lebih teliti; pengaruhnya ke posisi kecil.', { d: r.hd.toFixed(1), m: (r.mmH * 2).toFixed(1), s: f1(r.h.r) }]);
    else if (r.h.lv === 'warn') W.push(['Hz: cocokkan detik dan menit kedua baris dengan buku ukur. Bila sama, berarti salah bidik atau prisma bergerak: bidik ulang {a} → {b}.', { a: r.from, b: r.to }]);
  }
  if (r.v && r.v.lv === 'warn') W.push(['V: cocokkan dengan buku ukur. Bila sama, bidikan tegaknya tidak tepat di tengah prisma atau tinggi prismanya berubah antara B dan LB.', {}]);
  if ((r.h && r.h.lv === 'unk') || (r.v && r.v.lv === 'unk')) W.push(['Pasangan B dan LB dari alat ini kurang dari 3, jadi belum bisa dibedakan antara kolimasi alat dan salah bidik. Tambah bidikan B dan LB ke titik lain.', {}]);
  if (r.cut) W.push(['Bacaan {q} sudah ditolak sebagian, jadi tidak dibandingkan lagi.', { q: [...r.cut].map(k => (k === 'h' ? 'Hz' : 'V')).join(' + ') }]);
  return W;
}
/* ringkasan: n pasang, yang di luar toleransi, dan bagian tetap tiap alat (sumber). c2 = 2 × kolimasi, i2 = 2 × kesalahan indeks (″) */
export function faceSummary(P, R) {
  const med = (L) => { const s = L.filter(x => x != null).sort((a, b) => a - b); return s.length > 2 ? s[s.length >> 1] : null; }, pr = R.filter(r => r.st !== 'one'), n = (k) => R.filter(r => r.st === k).length;
  return { n: pr.length, bad: n('bad'), warn: n('warn'), over: n('bad') + n('warn'), unk: n('unk'), cek: n('cek'), one: n('one'), src: P.sources.map(s => { const L = pr.filter(r => r.src === s.id); return { id: s.id, name: s.name, inst: s.inst || '', n: L.length, over: L.filter(r => r.st === 'bad' || r.st === 'warn').length, c2: med(L.map(r => r.h && r.h.d)), i2: med(L.map(r => r.v && r.v.d)) }; }).filter(s => s.n) };
}
export const overOf = (r) => [r.h, r.v].map((x, i) => (x && (x.lv === 'warn' || x.lv === 'bad') ? 'hv'[i] : '')).join('');
