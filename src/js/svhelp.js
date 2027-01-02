// MineGeo Survey — mencari salah tulis di data mentah dan menjelaskannya dengan bahasa biasa: baris mana, apa yang salah,
// dan angka yang mungkin benar. Tidak mengubah data; perbaikan dijalankan jendela Survey bila pengguna menekannya. Modul murni.
import * as C from './svcore.js';
import * as N from './svnet.js';
import { faceRows } from './svface.js';
const deg180 = (x) => ((x + 540) % 360 + 360) % 360 - 180, mean = (a) => a.reduce((s, x) => s + x, 0) / a.length, nrm = (x) => ((x % 360) + 360) % 360;

// berdiri alat yang terpecah: nama alat ditulis ulang di tiap sasaran, sehingga sudut antar-sasaran hilang
export function splitSets(P) {
  const out = [], tg = {}; for (const o of P.obs) (tg[o.set] || (tg[o.set] = new Set())).add(o.to + '|' + C.faceOf(o)); let cur = null;
  for (const s of P.setups) {
    const T = tg[s.id] || new Set(), h = s.hi == null || s.hi === '' ? null : +s.hi;
    if (cur && !s.free && s.stn && s.stn === cur.stn && s.src === cur.src && (s.dir || '') === cur.dir && (h == null || cur.hi == null || Math.abs(h - cur.hi) < 5e-4) && ![...T].some(k => cur.T.has(k))) { cur.ids.push(s.id); for (const k of T) cur.T.add(k); if (cur.ids.length === 2) out.push(cur); } else cur = s.free ? null : { stn: s.stn, src: s.src, dir: s.dir || '', hi: h, T: new Set(T), ids: [s.id] };
  }
  return out.map(({ stn, ids }) => ({ stn, ids }));
}
export function joinSets(P, ids) { const S = new Set(ids), a = P.setups.find(s => S.has(s.id)); for (const o of P.obs) if (S.has(o.set)) o.set = a.id; for (const s of P.setups) if (S.has(s.id) && a.hi == null && s.hi != null) a.hi = s.hi; P.setups = P.setups.filter(s => s.id === a.id || !S.has(s.id)); }

// satu salah ketik (satu angka berbeda, atau dua angka tertukar) yang membuat sudut a mendekati w. tol dalam detik.
export function typo(a, w, tol = 30) {
  let s = Math.round(a * 36000) / 10; const d = Math.floor(s / 3600), m = Math.floor((s - d * 3600) / 60), q = Math.round((s - d * 3600 - m * 60) * 10) / 10, p2 = (x) => String(x).padStart(2, '0'), F = [String(d).padStart(3, '0'), p2(m), p2(Math.floor(q))], fr = q - Math.floor(q), lim = [360, 60, 60]; let best = null;
  const tryF = (i, t, c) => { const x = +t; if (x >= lim[i]) return; const G = F.slice(); G[i] = t; const v = +G[0] + +G[1] / 60 + (+G[2] + fr) / 3600, e = Math.abs(deg180(v - w)) * 3600; if (e <= tol && (!best || e + c < best.e)) best = { v, e: e + c }; };
  F.forEach((t, i) => { for (let j = 0; j < t.length; j++) for (let k = 0; k < 10; k++) if (String(k) !== t[j]) tryF(i, t.slice(0, j) + k + t.slice(j + 1), 0); for (let j = 1; j < t.length; j++) if (t[j] !== t[j - 1]) tryF(i, t.slice(0, j - 1) + t[j] + t[j - 1] + t.slice(j + 1), 2); });
  return best ? best.v : null;
}

/* daftar temuan: { lv: 'bad' | 'warn', t, v, ids, fix: [{ t, v, set: [[id, kolom, nilai]], join: [id alat] }], h: petunjuk } — teks memakai kunci terjemahan */
export function findings(P, m, run = null) {
  const out = [], no = new Map(P.obs.map((o, i) => [o.id, i + 1])), T = P.set.tol, byId = new Map(P.obs.map(o => [o.id, o])), stn = C.setupNames(P), show = (x) => C.showAng(x, P.set.angFmt, 0), add = (lv, t, v, o = {}) => out.push({ lv, t, v, ids: [], fix: [], h: '', ...o });
  for (const s of splitSets(P)) add('bad', 'Alat di {s} tercatat berdiri {n} kali, padahal sasarannya berbeda-beda: sudut di {s} tidak bisa dihitung', { s: s.stn, n: s.ids.length }, { ids: P.obs.filter(o => s.ids.includes(o.set)).map(o => o.id), fix: [{ t: 'Gabungkan jadi satu', v: {}, join: s.ids }], h: 'Nama titik alat ditulis lagi di tiap sasaran. Cukup ditulis satu kali, di baris pertama.', k: 'split' });
  const split = out.length > 0;
  // muka ditulis terbalik terhadap zenitnya
  for (const o of P.obs) if (o.role !== 'X' && o.v != null && !C.cutOf(o, 'v') && o.face && ((o.face === 1 && o.v > 200) || (o.face === 2 && o.v < 160))) add('bad', 'Baris #{i} ({a} → {b}) ditulis {f}, tetapi sudut V-nya {v} berarti {g}', { i: no.get(o.id), a: stn[o.set], b: o.to, f: o.face === 1 ? 'B' : 'LB', g: o.face === 1 ? 'LB' : 'B', v: show(o.v) }, { ids: [o.id], fix: [{ t: 'Jadikan {g}', v: { g: o.face === 1 ? 'LB' : 'B' }, set: [[o.id, 'face', 3 - o.face]] }] });
  // pasangan B dan LB
  const red = C.reduce(P, 'KSX'), noZ = new Set(), all = C.legsOf(P, red), dzOne = (g, v) => { const h = g.sd * Math.sin(v * N.D2R); return g.sd * Math.cos(v * N.D2R) + (P.set.curv === false ? 0 : (1 - P.set.k) / (2 * N.R_BUMI) * h * h) + g.hi - g.ht; };
  for (const g of red) {
    const L = g.ids.map(i => byId.get(i)), B = L.filter(o => C.faceOf(o) === 1 && !(C.cutOf(o, 'h') && C.cutOf(o, 'v'))), K = L.filter(o => C.faceOf(o) === 2 && !(C.cutOf(o, 'h') && C.cutOf(o, 'v'))); if (!B.length || !K.length) continue; const off = L.every(o => o.role === 'X'), back = red.filter(q => q.from === g.to && q.to === g.from && q.hz != null);
    for (const k of ['v', 'hz']) {
      const d = k === 'v' ? g.dVx : g.dHzx; if (d == null || Math.abs(d) <= Math.max(60, 2 * T.face)) continue; if (k === 'v') noZ.add([g.from, g.to].sort().join('|'));
      const b = B[0], l = K[0], one = B.length === 1 && K.length === 1, wb = k === 'v' ? 360 - l.v : nrm(l.hz + 180), wl = k === 'v' ? 360 - b.v : nrm(b.hz + 180); let cand = one ? [[b, typo(b[k], wb)], [l, typo(l[k], wl)]].filter(c => c[1] != null) : [];
      // bacaan mana yang salah: dicocokkan dengan bidikan balik dari titik seberang
      if (cand.length === 2 && back.length) {
        const q = back[0]; let e = null; if (k === 'hz') e = cand.map(([o, v]) => Math.abs(deg180((o === b ? v : b.hz) - q.hz - 180)) * 3600); else if (g.sd != null && q.sd != null && q.v != null && g.dVx != null && Math.abs(q.dVx || 0) <= 60) e = cand.map(([o, v]) => Math.abs(dzOne(g, ((o === b ? v : b.v) + (360 - (o === l ? v : l.v))) / 2) + dzOne(q, q.v)) * 1000);
        if (e && (k === 'v' || Math.min(...e) < 1200)) { const i = e[0] < e[1] ? 0 : 1; if (e[1 - i] > 3 * e[i] && e[1 - i] - e[i] > (k === 'v' ? 15 : 60)) cand = [cand[i]]; }
      }
      // belum pasti juga: bila poligonnya punya penutup sudut, pilih yang membuat penutupnya jauh lebih kecil
      if (cand.length === 2 && k === 'hz' && run && !off) { const e = cand.map(([o, v]) => { const t = run({ ...P, obs: P.obs.map(x => (x === o ? { ...o, hz: v } : x)) }); return t.ok && t.fb != null ? Math.abs(t.fb) : NaN; }), i = e[0] < e[1] ? 0 : 1; if (e.every(isFinite) && e[i] < 300 && e[1 - i] > 5 * e[i] + 60) cand = [cand[i]]; }
      const nm = k === 'v' ? 'V' : 'Hz', sure = cand.length === 1, f = cand.map(([o, v]) => ({ t: 'Ubah #{i} menjadi {v}', v: { i: no.get(o.id), v: show(v) }, set: [[o.id, k, v], ...(off ? [[b.id, 'role', 'K'], [l.id, 'role', 'K']] : [])] }));
      add(off ? 'warn' : 'bad', k === 'v' ? 'V {a} → {b}: B (#{i}) {x} dan LB (#{j}) {y} bila dijumlah harus 360°, ternyata berbeda {d}' : 'Hz {a} → {b}: B (#{i}) {x} dan LB (#{j}) {y} harus berbeda 180°, ternyata meleset {d}', { a: g.from, b: g.to, i: no.get(b.id), j: no.get(l.id), x: show(b[k]), y: show(l[k]), d: show(Math.abs(d) / 3600) }, { ids: [b.id, l.id], fix: f, sure, h: !cand.length ? 'Cocokkan kedua baris ini dengan buku ukur.' : sure ? 'Kemungkinan besar salah ketik di #{i}: {x} seharusnya {y}. Cocokkan dengan buku ukur.' : 'Salah satu dari dua baris ini salah ketik. Cocokkan dengan buku ukur, lalu pilih.', hv: sure ? { i: no.get(cand[0][0].id), x: show(cand[0][0][k]), y: show(cand[0][1]) } : {}, k: nm, off });
    }
  }
  // di luar toleransi tetapi belum tentu salah tulis: satu temuan saja, rinciannya di halaman Cek B / LB
  { const big = Math.max(60, 2 * T.face), R = faceRows(P).filter(r => r.st === 'warn'), w = (r) => Math.max(...[r.h, r.v].map(x => (x && x.lv === 'warn' ? Math.abs(x.r) : 0))), m0 = R.reduce((a, r) => (!a || w(r) > w(a) ? r : a), null);
    if (m0 && big > T.face) add('warn', '{n} pasang bacaan B dan LB di luar toleransi {t}″, terbesar {d}″ di {a} → {b}', { n: R.length, t: +T.face, d: w(m0).toFixed(0), a: m0.from, b: m0.to }, { ids: R.flatMap(r => r.ids), h: 'Belum tentu salah tulis. Cocokkan tiap pasang dengan buku ukur, lalu betulkan, tandai sudah dicek, atau ukur ulang selagi masih di lapangan.', k: 'face', go: 'face' }); }
  // bacaan yang diulang dari alat yang sama (beberapa seri): lingkaran boleh digeser per seri, asal semua sasaran ikut bergeser sama
  const rep = {}; for (const o of P.obs) if (o.role !== 'X' && o.to) { const k = o.set + '|' + C.faceOf(o); ((rep[k] || (rep[k] = {}))[o.to] || (rep[k][o.to] = [])).push(o); }
  for (const k in rep) for (const q of ['hz', 'v']) {
    const G = Object.entries(rep[k]).map(([to, L]) => [to, L.filter(o => o[q] != null && !C.cutOf(o, q === 'v' ? 'v' : 'h'))]).filter(([, L]) => L.length > 1), tol = Math.max(60, 2 * T.face); if (!G.length) continue;
    G.forEach(([to, L], gi) => { const dev = (M, i) => deg180(M[i][q] - M[0][q]) * 3600, D = L.map((_, i) => { const d = dev(L, i), ot = G.filter((x, j) => j !== gi && x[1].length === L.length).map(x => dev(x[1], i)); return q === 'hz' && ot.some(x => Math.abs(d - x) <= tol) ? 0 : d; }), lo = D.indexOf(Math.min(...D)), hi = D.indexOf(Math.max(...D)); if (D[hi] - D[lo] <= tol) return;
      const s = D.slice().sort((a, b) => a - b), md = s[s.length >> 1], far = L.length > 2 ? (Math.abs(D[hi] - md) > Math.abs(D[lo] - md) ? hi : lo) : -1, nm = q === 'v' ? 'V' : 'Hz'; add('bad', '{q} {a} → {b} dibaca {n} kali dan berbeda {d}', { q: nm, a: stn[L[0].set], b: to, n: L.length, d: show((D[hi] - D[lo]) / 3600) }, { ids: L.map(o => o.id), h: far < 0 ? 'Salah satu dari dua bacaan ini salah. Cocokkan dengan buku ukur, lalu ubah atau matikan barisnya.' : 'Yang menyimpang dari bacaan lain adalah #{i}: {x}. Cocokkan dengan buku ukur.', hv: far < 0 ? {} : { i: no.get(L[far].id), x: show(L[far][q]) }, k: 'ulang', q: nm }); });
  }
  // jarak dan beda tinggi maju–balik
  const which = (d, g) => {   // penutup jarak poligon menunjukkan arah mana yang benar
    const o = { h: 'Periksa jarak miring yang ditulis, konstanta prisma, dan nama titiknya.' }, t = m.trav, i = t.ok && t.fe != null && t.okA !== false ? t.rows.findIndex(r => r.diff != null && ((r.from === g.from && r.to === g.to) || (r.from === g.to && r.to === g.from))) : -1; if (i < 0 || t.pp || t.raw.d.length < 3) return o; const r = t.rows[i], z = r.az * N.D2R, f = (e) => Math.hypot(t.fe + e * Math.sin(z), t.fn + e * Math.cos(z)), a = f(r.diff / 2), b = f(-r.diff / 2), lim = Math.max(0.015, t.per / 20000); if (Math.min(a, b) > lim || Math.max(a, b) < 3 * Math.min(a, b)) return o; const fw = a < b, x = fw ? r.from : r.to, y = fw ? r.to : r.from;
    return { h: 'Penutup poligon cocok dengan ukuran {x} → {y}. Jadi yang salah kemungkinan besar ukuran {y} → {x}.', hv: { x, y } };
  };
  const seen = new Set(); for (const g of m.red) {
    const key = [g.from, g.to].sort().join('|'); if (seen.has(key)) continue; seen.add(key); const d = all.dist(g.from, g.to), z = all.dz(g.from, g.to), ids = m.red.filter(q => [q.from, q.to].sort().join('|') === key).flatMap(q => q.ids); if (!d || d.diff == null || noZ.has(key)) continue;   // jarak datar ikut salah bila V salah tulis
    const t = Math.max(3 * T.dist, 15) / 1000; if (Math.abs(d.diff) > t) add('bad', 'Jarak {a} – {b} maju dan balik berbeda {d} mm', { a: g.from, b: g.to, d: Math.round(Math.abs(d.diff) * 1000) }, { ids, k: 'mb', ...which(d, g) });
    else if (z && z.diff != null && Math.abs(z.diff) > Math.max(0.02, 3 * T.h / 1000 * Math.sqrt(d.d / 1000))) add('warn', 'Beda tinggi {a} – {b} maju dan balik berbeda {d} mm', { a: g.from, b: g.to, d: Math.round(Math.abs(z.diff) * 1000) }, { ids, k: 'mbz', h: 'Periksa tinggi alat di kedua titik dan tinggi prisma. Koordinat E dan N tidak terpengaruh.' });
  }
  // nama yang hampir sama: beda huruf besar, spasi, atau tanda hubung
  const nm = {}, plain = (s) => String(s).toLowerCase().replace(/[\s_.\-]+/g, ''), put = (s) => { if (s) (nm[plain(s)] || (nm[plain(s)] = new Set())).add(s); }; for (const o of P.obs) if (o.role !== 'X') put(o.to); for (const s of P.setups) put(s.stn); for (const p of P.points) put(p.name);
  for (const S of Object.values(nm)) if (S.size > 1) { const L = [...S], n = (x) => P.obs.filter(o => o.to === x).length + P.setups.filter(s => s.stn === x).length, to = L.find(x => C.ptOf(P, x)?.ctl) || L.slice().sort((a, b) => n(b) - n(a))[0]; for (const x of L) if (x !== to) add('bad', 'Nama "{a}" dan "{b}" dianggap dua titik berbeda', { a: x, b: to }, { ids: P.obs.filter(o => o.to === x).map(o => o.id), fix: [{ t: 'Samakan jadi {b}', v: { b: to }, name: [x, to] }] }); }
  // tinggi alat / prisma yang kosong
  if (m.red.length && !split) { const H = P.setups.filter(s => !s.free && (s.hi == null || s.hi === '') && m.red.some(g => g.set === s.id && g.v != null)).map(s => stn[s.id]); if (H.length) add('warn', 'Tinggi alat kosong di {s}: elevasi dihitung dengan tinggi alat 0', { s: [...new Set(H)].join(', ') }, { h: 'Isi di Data mentah → Berdiri alat. Koordinat E dan N tidak terpengaruh.', go: 'set' }); }
  const raw = out.some(f => f.lv === 'bad'); loopFind(P, m, add, { show, raw });
  return out.sort((a, b) => (a.lv === 'bad' ? 0 : 1) - (b.lv === 'bad' ? 0 : 1));
}
// temuan dari hubungan antar-ukuran: seri, pergi–pulang, penutup poligon, dan pasangan BM
function loopFind(P, m, add, { show, raw }) {
  const t = m.trav, red = m.red, mm = (v) => Math.round(Math.abs(v) * 1000), sec = (v) => show(Math.abs(v) / 3600);
  const rows = (st, to, back = null) => red.filter(g => g.from === st && to.includes(g.to) && (back == null || !t.dirs || !t.dirs[g.set] || (t.dirs[g.set] === 'pl') === back)).flatMap(g => g.ids), leg = (a, b, back = null) => rows(a, [b], back).concat(rows(b, [a], back));
  for (const d of m.sdif) if (!d.ok) add('bad', 'Sudut di {s} ({a} → {b}) diukur dua kali dan berbeda {d}', { s: d.st, a: d.from, b: d.to, d: sec(d.d) }, { ids: d.ids, h: 'Kedua ukuran ini dari berdiri alat yang berbeda: {x} dan {y}. Salah satunya salah bidik, salah baca, atau alatnya bergeser.', hv: { x: show(d.a), y: show(d.b) }, k: 'seri' });
  if (m.net.is && !m.net.on && P.set.final === 'trav' && !oneRing(P, m)) add('warn', 'Data ini berbentuk jaringan: {n} poligon dan {c} cabang. Cara ini hanya mengoreksi satu rute; titik di poligon dan cabang lain tidak ikut dikoreksi.', { n: m.net.nLoop, c: m.net.br.length }, { k: 'net', go: 'net', h: 'Hitung sebagai jaringan supaya semua poligon, cabang, dan titik detailnya dikoreksi sekaligus dengan least square.' });
  if (m.net.on) { if (!raw) netFind(m, add, { rows, leg, sec, mm }); return; }
  if (!t.ok) return; const S = raw ? null : m.sus;
  if (t.pp) {
    // penutup poligon tidak bisa membedakan pergi atau pulang: keduanya memutar terhadap titik yang sama
    for (const a of t.pp.ang) if (!a.ok) add('bad', 'Sudut di {s} ({a} → {b}) pergi dan pulang berbeda {d}', { s: a.st, a: a.from, b: a.to, d: sec(a.d) }, { ids: rows(a.st, [a.from, a.to]), h: 'Pergi {x}, pulang {y}. Periksa kedua berdiri alat ini dengan buku ukur, atau ukur ulang di titik ini saja.', hv: { x: show(a.go), y: show(a.back) }, k: 'pp', c: 'a' });
    for (const l of t.pp.leg) { if (!l.ok) add('bad', 'Jarak {a} – {b} pergi dan pulang berbeda {d} mm', { a: l.a, b: l.b, d: mm(l.d) }, { ids: leg(l.a, l.b), h: 'Pergi {x} m, pulang {y} m.', hv: { x: l.go.toFixed(3), y: l.back.toFixed(3) }, k: 'pp', c: 'd' }); if (l.okZ === false) add('warn', 'Beda tinggi {a} – {b} pergi dan pulang berbeda {d} mm', { a: l.a, b: l.b, d: mm(l.dz) }, { ids: leg(l.a, l.b), h: 'Periksa tinggi alat di kedua titik dan tinggi prisma. Koordinat E dan N tidak terpengaruh.', k: 'pp', c: 'z' }); }
  }
  // dua BM yang tidak cocok: tawarkan BM kedua untuk azimut saja
  const b = t.bm[0]; if (P.trav.ctl === 'kring' && !C.ptOf(P, t.opt.bs)?.cek && P.trav.hold !== 'az' && b && b.ok === false) add('warn', 'Jarak {a} – {b} menurut TS dan menurut koordinat berbeda {d} mm, batasnya {t} mm', { a: b.a, b: b.b, d: mm(b.dd), t: mm(b.tol) }, { ids: leg(b.a, b.b), fix: [{ t: 'Pakai {b} untuk azimut saja', v: { b: t.opt.bs }, hold: 'az' }], h: 'Periksa dulu nama BM, koordinatnya, dan konstanta prisma. Bila semuanya benar, selisih ini dari koordinat GNSS: pakai BM kedua untuk azimut saja supaya poligon tidak ikut tertarik.', k: 'bm' });
  if (!S || (t.pp && t.pp.ang.concat(t.pp.leg).some(x => !x.ok))) return; const one = (x) => (S.kind === 'sudut' ? x.st : `${x.a} – ${x.b}`), [p, q] = S.L, lv = P.trav.ctl !== 'auto' || P.set.final === 'trav' ? 'bad' : 'warn';
  const ids = (x) => (S.kind === 'sudut' ? x.dup ? rows(x.st, t.angs.filter(a => a.st === x.st).flatMap(a => [a.bs, a.fs])) : rows(x.st, [x.bs, x.fs], t.pp ? x.i > t.route.indexOf(t.pp.turn) : null) : leg(x.a, x.b)), mis = { kind: S.kind, k: 'tutup' };
  if (S.kind === 'sudut') {
    const v = { s: p?.st, t: q?.st, d: sec(S.v), x: p?.bs, y: p?.fs, a: mm(t.lin), b: p ? mm(p.lin) : 0 }, ujung = p && !S.none && ((p.i === 0 && p.bs === t.bs) || (p.i === t.route.length - 1 && p.fs === t.fs));
    if (S.none) add(lv, 'Salah penutup sudut {d} tidak bisa dijelaskan oleh satu sudut yang salah', v, { h: 'Kemungkinan ada lebih dari satu kesalahan, atau koordinat BM yang dipakai salah. Periksa dulu nama dan koordinat BM.', ...mis });
    else if (S.sure) add(lv, 'Kemungkinan besar sudut di {s} salah sekitar {d}', v, { ids: ids(p), h: p.dup ? 'Ada dua sudut di {s}: saat berangkat dan saat kembali. Penutup tidak bisa membedakan keduanya, jadi periksa bidikan awal dan bidikan akhir di {s}. Titik lain tidak perlu diukur ulang.' : ujung ? 'Periksa bidikan {s} ke {x} dan ke {y}, juga nama dan koordinat BM yang dibidik. Titik lain tidak perlu diukur ulang.' : 'Bila hanya sudut ini yang dibetulkan, salah penutup jarak menjadi {b} mm. Cocokkan bidikan {s} ke {x} dan ke {y} dengan buku ukur, atau ukur ulang di {s} saja.', hv: v, ...mis });
    else add(lv, q ? 'Salah penutup sudut {d}: paling dicurigai sudut di {s}, lalu di {t}' : 'Salah penutup sudut {d}: paling dicurigai sudut di {s}', v, { ids: ids(p).concat(q ? ids(q) : []), h: !q ? 'Cocokkan dengan buku ukur, atau ukur ulang di sana.' : 'Keduanya belum bisa dibedakan dari penutupnya. Cocokkan dua titik ini dulu dengan buku ukur, atau ukur ulang di sana.', ...mis });
  } else {
    const v = { s: p && one(p), t: q && one(q), d: p ? mm(p.v) : 0, l: mm(t.lin), x: p ? p.d.toFixed(3) : '', y: p ? (p.d - p.v).toFixed(3) : '' };
    if (S.none) add(lv, 'Salah penutup jarak {l} mm tidak bisa dijelaskan oleh satu jarak yang salah', v, { h: t.rows.every(r => r.diff != null) ? 'Jarak maju dan balik semuanya cocok. Periksa koordinat BM, konstanta prisma, dan skala jarak.' : 'Kemungkinan ada lebih dari satu kesalahan. Periksa koordinat BM, konstanta prisma, dan skala jarak.', ...mis });
    else if (S.sure) add(lv, 'Kemungkinan besar jarak {s} salah sekitar {d} mm', v, { ids: ids(p), h: 'Tertulis {x} m, seharusnya sekitar {y} m. Cocokkan dengan buku ukur, atau ukur ulang jarak ini saja.', hv: v, ...mis });
    else add(lv, q ? 'Salah penutup jarak {l} mm: paling dicurigai jarak {s}, lalu {t}' : 'Salah penutup jarak {l} mm: paling dicurigai jarak {s}', v, { ids: ids(p).concat(q ? ids(q) : []), h: !q ? 'Cocokkan dengan buku ukur, atau ukur ulang di sana.' : 'Kedua sisi ini hampir searah, jadi belum bisa dibedakan. Ukur ulang dua jarak ini, atau ukur dari arah sebaliknya.', ...mis });
  }
}
// jaringan: tiap poligon yang tidak menutup menunjuk ukuran yang dicurigai; satu titik yang dicurigai semua poligon gagal didahulukan
function netFind(m, add, { rows, leg, sec, mm }) {
  const F = m.net.loops.concat(m.net.links).filter(q => q.sus), nm = (q) => (q.n ? String(q.n) : q.route.join(' → ')), A = F.filter(q => q.sus.kind === 'sudut' && !q.sus.none), D = F.filter(q => q.sus.kind === 'jarak' && !q.sus.none), mis = { k: 'tutup' };
  const near = (q) => q.sus.L.filter(x => x.lin <= Math.max(q.sus.lim, 3 * q.sus.L[0].lin)), id = (q, x) => (q.sus.kind === 'sudut' ? x.st : [x.a, x.b].sort().join(' – '));
  const say = (L, one, two, many) => { const com = L.length > 1 ? near(L[0]).filter(x => L.slice(1).every(q => near(q).some(y => id(q, y) === id(L[0], x)))) : []; if (com.length) { const x = com[0], s = id(L[0], x); add('bad', many, { s, n: L.map(nm).join(', ') }, { ids: L.flatMap(q => near(q).filter(y => id(q, y) === s).flatMap(y => (q.sus.kind === 'sudut' ? rows(y.st, [y.bs, y.fs]) : leg(y.a, y.b)))), h: 'Cocokkan dengan buku ukur, atau ukur ulang di sana.', ...mis }); return; }
    for (const q of L) { const [x, y] = near(q), v = { n: nm(q), s: id(q, x), t: y && id(q, y), d: q.sus.kind === 'sudut' ? sec(q.sus.v) : mm(x.v) }, i = (z) => (q.sus.kind === 'sudut' ? rows(z.st, [z.bs, z.fs]) : leg(z.a, z.b)); add('bad', y ? two : one, v, { ids: i(x).concat(y ? i(y) : []), h: 'Cocokkan dengan buku ukur, atau ukur ulang di sana.', ...mis }); } };
  say(A, 'Poligon {n} tidak menutup {d}: paling dicurigai sudut di {s}', 'Poligon {n} tidak menutup {d}: paling dicurigai sudut di {s}, lalu di {t}', 'Poligon {n} sama-sama tidak menutup, dan sama-sama menunjuk sudut di {s}'); say(D, 'Poligon {n} tidak menutup: paling dicurigai jarak {s}, selisih sekitar {d} mm', 'Poligon {n} tidak menutup: paling dicurigai jarak {s}, lalu {t}, selisih sekitar {d} mm', 'Poligon {n} sama-sama tidak menutup, dan sama-sama menunjuk jarak {s}');
  for (const q of F) if (q.sus.none) add('bad', 'Poligon {n} tidak menutup, dan satu ukuran saja tidak cukup untuk menjelaskannya', { n: nm(q) }, { h: 'Kemungkinan ada lebih dari satu kesalahan di poligon ini. Periksa dulu nama titik dan bacaan yang ditandai.', ...mis });
}
// jalankan satu perbaikan ke data proyek; setObs menjaga nilai asli
export function applyFix(P, f, setObs) {
  if (f.hold) P.trav.hold = f.hold; if (f.join) joinSets(P, f.join); if (f.name) { for (const o of P.obs) if (o.to === f.name[0]) setObs(o, 'to', f.name[1]); for (const s of P.setups) if (s.stn === f.name[0]) s.stn = f.name[1]; P.points = P.points.filter(p => p.name !== f.name[0] || P.points.every(q => q.name !== f.name[1])); for (const p of P.points) if (p.name === f.name[0]) p.name = f.name[1]; C.classify(P); }
  for (const [id, k, v] of f.set || []) { const o = P.obs.find(q => q.id === id); if (!o) continue; if (k === 'role') { o.role = v; o.man = true; delete o.why; } else setObs(o, k, v); }
}

// jenis pengukuran yang cocok dengan data: dipakai sebagai saran
// satu poligon tertutup, sisanya hanya bidikan ke BM dari samping: tetap poligon tertutup, bukan jaringan
export const oneRing = (P, m) => m.net.nLoop === 1 && (m.net.br || []).every(b => b.paths.every(x => x.length === 2 && x.some(k => C.ptOf(P, k)?.ctl))) && (m.net.links || []).every(q => q.route.slice(1, -1).every(k => m.net.loops[0].route.includes(k)));
export function kindOf(P, m) {
  if (!P.obs.length && P.level.slags.length) return 'level'; if (!P.obs.length && P.cal?.pts?.length) return 'kal'; if (!m.red.length) return ''; if (P.setups.filter(s => P.obs.some(o => o.set === s.id)).every(s => s.free)) return 'ls';
  if (m.net.is && !oneRing(P, m)) return 'jar'; if (m.net.is) return 'kring';
  const c = P.trav.ctl && P.trav.ctl !== 'auto' ? C.traverse(P, { ...C.autoRoute(P, m.red), red: m.red }) : m.trav; if (c.ok && c.type === 'terikat' && c.bs && c.route[c.route.length - 1] === c.bs && (c.fs === c.route[0] || !c.fs)) return 'kring';   // kembali ke pasangan titik yang sama
  if (c.ok && c.type === 'kring' && !c.ring && !c.tie && c.fb != null && c.bs) return '2bm';   // alat berdiri lagi di titik awal dan membidik BM, bukan titik pertama
  return !c.ok ? (c.noBack ? 'pp' : 'awal') : { 'pergi-pulang': 'pp', kring: 'kring', lepas: 'awal' }[c.type] || '4bm';
}
