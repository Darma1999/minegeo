// MineGeo Survey — mencari salah tulis di data mentah dan menjelaskannya dengan bahasa biasa: baris mana, apa yang salah,
// dan angka yang mungkin benar. Tidak mengubah data; perbaikan dijalankan jendela Survey bila pengguna menekannya. Modul murni.
import * as C from './svcore.js';
import * as N from './svnet.js';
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
  for (const o of P.obs) if (o.role !== 'X' && o.v != null && o.face && ((o.face === 1 && o.v > 200) || (o.face === 2 && o.v < 160))) add('bad', 'Baris #{i} ({a} → {b}) ditulis {f}, tetapi sudut V-nya {v} berarti {g}', { i: no.get(o.id), a: stn[o.set], b: o.to, f: o.face === 1 ? 'B' : 'LB', g: o.face === 1 ? 'LB' : 'B', v: show(o.v) }, { ids: [o.id], fix: [{ t: 'Jadikan {g}', v: { g: o.face === 1 ? 'LB' : 'B' }, set: [[o.id, 'face', 3 - o.face]] }] });
  // pasangan B dan LB
  const red = C.reduce(P, 'KSX'), noZ = new Set(), all = C.legsOf(P, red), dzOne = (g, v) => { const h = g.sd * Math.sin(v * N.D2R); return g.sd * Math.cos(v * N.D2R) + (P.set.curv === false ? 0 : (1 - P.set.k) / (2 * N.R_BUMI) * h * h) + g.hi - g.ht; };
  for (const g of red) {
    const L = g.ids.map(i => byId.get(i)), B = L.filter(o => C.faceOf(o) === 1), K = L.filter(o => C.faceOf(o) === 2); if (!B.length || !K.length) continue; const off = L.every(o => o.role === 'X'), back = red.filter(q => q.from === g.to && q.to === g.from);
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
  // jarak dan beda tinggi maju–balik
  const seen = new Set(); for (const g of m.red) {
    const key = [g.from, g.to].sort().join('|'); if (seen.has(key)) continue; seen.add(key); const d = all.dist(g.from, g.to), z = all.dz(g.from, g.to), ids = m.red.filter(q => [q.from, q.to].sort().join('|') === key).flatMap(q => q.ids); if (!d || d.diff == null || noZ.has(key)) continue;   // jarak datar ikut salah bila V salah tulis
    const t = Math.max(3 * T.dist, 15) / 1000; if (Math.abs(d.diff) > t) add('bad', 'Jarak {a} – {b} maju dan balik berbeda {d} mm', { a: g.from, b: g.to, d: Math.round(Math.abs(d.diff) * 1000) }, { ids, h: 'Periksa jarak miring yang ditulis, konstanta prisma, dan nama titiknya.' });
    else if (z && z.diff != null && Math.abs(z.diff) > Math.max(0.02, 3 * T.h / 1000 * Math.sqrt(d.d / 1000))) add('warn', 'Beda tinggi {a} – {b} maju dan balik berbeda {d} mm', { a: g.from, b: g.to, d: Math.round(Math.abs(z.diff) * 1000) }, { ids, h: 'Periksa tinggi alat di kedua titik dan tinggi prisma. Koordinat E dan N tidak terpengaruh.' });
  }
  // nama yang hampir sama: beda huruf besar, spasi, atau tanda hubung
  const nm = {}, plain = (s) => String(s).toLowerCase().replace(/[\s_.\-]+/g, ''), put = (s) => { if (s) (nm[plain(s)] || (nm[plain(s)] = new Set())).add(s); }; for (const o of P.obs) if (o.role !== 'X') put(o.to); for (const s of P.setups) put(s.stn); for (const p of P.points) put(p.name);
  for (const S of Object.values(nm)) if (S.size > 1) { const L = [...S], n = (x) => P.obs.filter(o => o.to === x).length + P.setups.filter(s => s.stn === x).length, to = L.find(x => C.ptOf(P, x)?.ctl) || L.slice().sort((a, b) => n(b) - n(a))[0]; for (const x of L) if (x !== to) add('bad', 'Nama "{a}" dan "{b}" dianggap dua titik berbeda', { a: x, b: to }, { ids: P.obs.filter(o => o.to === x).map(o => o.id), fix: [{ t: 'Samakan jadi {b}', v: { b: to }, name: [x, to] }] }); }
  // tinggi alat / prisma yang kosong
  if (m.red.length && !split) { const H = P.setups.filter(s => !s.free && (s.hi == null || s.hi === '') && m.red.some(g => g.set === s.id && g.v != null)).map(s => stn[s.id]); if (H.length) add('warn', 'Tinggi alat kosong di {s}: elevasi dihitung dengan tinggi alat 0', { s: [...new Set(H)].join(', ') }, { h: 'Isi di Data mentah → Berdiri alat. Koordinat E dan N tidak terpengaruh.', go: 'set' }); }
  return out.sort((a, b) => (a.lv === 'bad' ? 0 : 1) - (b.lv === 'bad' ? 0 : 1));
}
// jalankan satu perbaikan ke data proyek; setObs menjaga nilai asli
export function applyFix(P, f, setObs) {
  if (f.join) joinSets(P, f.join); if (f.name) { for (const o of P.obs) if (o.to === f.name[0]) setObs(o, 'to', f.name[1]); for (const s of P.setups) if (s.stn === f.name[0]) s.stn = f.name[1]; P.points = P.points.filter(p => p.name !== f.name[0] || P.points.every(q => q.name !== f.name[1])); for (const p of P.points) if (p.name === f.name[0]) p.name = f.name[1]; C.classify(P); }
  for (const [id, k, v] of f.set || []) { const o = P.obs.find(q => q.id === id); if (!o) continue; if (k === 'role') { o.role = v; o.man = true; delete o.why; } else setObs(o, k, v); }
}

// jenis pengukuran yang cocok dengan data: dipakai sebagai saran
export function kindOf(P, m) {
  if (!P.obs.length && P.level.slags.length) return 'level'; if (!P.obs.length && P.cal?.pts?.length) return 'kal'; if (!m.red.length) return ''; if (P.setups.filter(s => P.obs.some(o => o.set === s.id)).every(s => s.free)) return 'ls';
  const c = P.trav.ctl && P.trav.ctl !== 'auto' ? C.traverse(P, { ...C.autoRoute(P, m.red), red: m.red }) : m.trav; if (c.ok && c.type === 'terikat' && c.bs && c.route[c.route.length - 1] === c.bs && (c.fs === c.route[0] || !c.fs)) return 'kring';   // kembali ke pasangan titik yang sama
  return !c.ok ? (c.noBack ? 'pp' : 'awal') : { 'pergi-pulang': 'pp', kring: 'kring', lepas: 'awal' }[c.type] || '4bm';
}
