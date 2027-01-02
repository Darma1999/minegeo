// Uji poligon tertutup dengan 1 sampai 5 BM (ditahan / toleransi / azimut saja / pemeriksa) dan daftar project Survey. Data buatan.
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as C from '../src/js/svcore.js';
import * as BM from '../src/js/svbm.js';
import * as RC from '../src/js/svrecent.js';
import * as RP from '../src/js/svreport.js';
import * as DM from '../src/js/svdemo.js';
import * as IO from '../src/js/svio.js';
import * as L from './survey-lib.mjs';
import * as J from '../src/js/svjoin.js';
import { calc, travOpt } from '../src/js/svcalc.js';
import { kindOf } from '../src/js/svhelp.js';
import { setLang, getLang } from '../src/js/i18n.js';
const SF = createRequire(import.meta.url)('../survey/svfiles.js');

export default async function ({ sec, check, checkTrue }) {
  sec('102. Survey: poligon tertutup dengan 1–5 BM, pemakaian tiap BM, dan daftar project');
  const E = 512000, N = 9912000, T = { BM1: [E - 62, N - 48, 101.2], BM2: [E, N, 100], P1: [E + 90, N + 20, 101], P2: [E + 150, N + 95, 102], BM3: [E + 110, N + 180, 103], P3: [E + 20, N + 150, 100.5], BM4: [E + 210, N + 130, 104], BM5: [E - 50, N + 190, 101] }, ALL = ['BM1', 'BM2', 'BM3', 'BM4', 'BM5'];
  const sets = [['BM2', ['BM1', 'P1', 'P3']], ['P1', ['BM2', 'P2']], ['P2', ['P1', 'BM3', 'BM4']], ['BM3', ['P2', 'P3', 'BM5']], ['P3', ['BM3', 'BM2']]];
  const mk = (bm, o = {}) => { const P = L.project(o.T || T, o.sets || sets, { fix: Object.fromEntries(bm.map(k => [k, 'XYZ'])), ...(o.noise ? { rnd: L.rng(o.seed || 4), noise: o.noise } : {}) }); P.trav.ctl = 'kring'; P.set.final = 'ls'; if (o.f) o.f(P); C.classify(P); return P; };
  const gap = (m, L = ['P1', 'P2', 'P3']) => Math.max(...L.map(k => (m.fin.C[k] ? Math.hypot(m.fin.C[k].e - T[k][0], m.fin.C[k].n - T[k][1], m.fin.C[k].z - T[k][2]) : 1e9))), az = (a, b, D = T) => (Math.atan2(D[b][0] - D[a][0], D[b][1] - D[a][1]) * 180 / Math.PI + 360) % 360, pt = (P, k) => C.ptOf(P, k), use = (P, k, v, s) => BM.setUse(P, k, v, { bs: 'BM1', s });
  const put = (k, d) => (P) => { const p = pt(P, k); p.e += d[0]; p.n += d[1]; }, sig = (m) => JSON.stringify(Object.entries(m.fin.C).map(([k, p]) => [k, p.e, p.n, p.z]));

  // ---- 1, 2, 3, 4, 5 BM: ukuran tanpa galat harus kembali persis
  const az1 = (P) => P.azs.push({ id: 900, from: 'BM2', to: 'P1', az: az('BM2', 'P1'), s: 1, on: true });
  for (let n = 1; n <= 5; n++) { const K = n === 1 ? ['BM2'] : ALL.slice(0, n), P = mk(K, { f: n === 1 ? az1 : null }), m = calc(P); check(`Tertutup, ${n} BM${n === 1 ? ' + 1 azimut' : ''}: koordinat kembali persis`, 0, gap(m), 2e-6, 'm'); checkTrue('… semua BM tertahan di koordinatnya, kesimpulannya memenuhi syarat', m.verdict.st === 'ok' && m.bms.n === n && m.bms.held === n && K.every(k => Math.hypot(m.fin.C[k].e - T[k][0], m.fin.C[k].n - T[k][1]) < 1e-9), m.verdict.st); }
  { const m = calc(mk(['BM2'])); checkTrue('1 BM tanpa azimut: ditolak dengan alasan yang jelas, BM-nya tetap tampil di tabel', !m.ls.ok && m.verdict.st !== 'ok' && m.verdict.list.some(x => /^Azimut awal belum ada/.test(x.t)) && m.bms.n === 1); }
  // makin banyak BM yang ditahan, galat poligonnya makin kecil (rata-rata 20 simulasi)
  { const R = [2, 3, 5].map(n => { let s = 0; for (let i = 1; i <= 20; i++) { const m = calc(mk(ALL.slice(0, n), { noise: 1, seed: 50 + i })); s += ['P1', 'P2', 'P3'].reduce((q, k) => q + (m.fin.C[k].e - T[k][0]) ** 2 + (m.fin.C[k].n - T[k][1]) ** 2, 0); } return Math.sqrt(s / 60) * 1000; }); checkTrue(`BM tambahan memperkuat poligon: galat ${R.map(x => x.toFixed(2)).join(' → ')} mm untuk 2, 3, 5 BM`, R[0] > R[1] && R[1] > R[2]); }

  // ---- alat tidak pernah berdiri di BM: BM hanya dibidik dari samping
  { const D = { ...T, BM1: [E - 62, N - 48, 101], BM2: [E + 180, N - 30, 100], BM3: [E + 110, N + 180, 103], P0: [E, N, 100] }, s = [['P0', ['BM1', 'P3', 'P1']], ['P1', ['P0', 'BM2', 'P2']], ['P2', ['P1', 'BM3', 'P3']], ['P3', ['P2', 'P0']]], P = mk(['BM1', 'BM2', 'BM3'], { T: D, sets: s }), m = calc(P), g = Math.max(...['P0', 'P1', 'P2', 'P3'].map(k => Math.hypot(m.fin.C[k].e - D[k][0], m.fin.C[k].n - D[k][1])));
    check('Tanpa alat di BM, 3 BM dibidik dari samping: koordinat kembali persis', 0, g, 2e-6, 'm'); checkTrue('… dikenali tertutup dan memenuhi syarat, dengan penjelasan bahwa formulir poligon tidak ada', kindOf(P, m) === 'kring' && m.verdict.st === 'ok' && m.verdict.list.some(x => x.lv === 'info' && /tidak berangkat dari BM yang ditahan/.test(x.t)), m.verdict.st);
    P.set.final = 'trav'; checkTrue('… dengan Bowditch tetap dinyatakan belum bisa', calc(P).verdict.st !== 'ok'); }

  // ---- satu BM salah 20 mm: ketahuan, lalu pengaruhnya hilang
  const bad = () => mk(ALL, { noise: 0.4, f: put('BM3', [0.02, 0]) });
  { const P = bad(), m = calc(P), g0 = gap(m), w = m.bms.list.find(x => x.sus); checkTrue('BM3 meleset 20 mm: hasil ditolak dan BM3 yang ditunjuk', m.verdict.st === 'bad' && w?.name === 'BM3' && m.bms.list.filter(x => x.sus).length === 1, w?.name); check('… selisihnya terbaca di tabel', 20, w.d * 1000, 3, 'mm');
    for (const [v, t] of [['cek', 'pemeriksa saja'], ['az', 'azimut saja'], ['tol', 'toleransi 20 mm']]) { const Q = bad(); use(Q, 'BM3', v, 20); const q = calc(Q); checkTrue(`BM3 dijadikan ${t}: memenuhi syarat, titik poligon tidak tertarik lagi`, q.verdict.st === 'ok' && gap(q) < 0.004 && g0 > 0.008, `${(g0 * 1000).toFixed(1)} → ${(gap(q) * 1000).toFixed(1)} mm`); } }
  // ---- pembanding mandiri: 'pemeriksa' = BM itu tidak diisi; 'azimut saja' = BM itu dihapus lalu azimutnya diketik
  { const P = bad(), Q = bad(); use(P, 'BM3', 'cek'); pt(Q, 'BM3').ctl = ''; const a = calc(P), b = calc(Q), G = (x, y) => Math.max(...Object.keys(x.fin.C).map(k => Math.hypot(x.fin.C[k].e - y.fin.C[k].e, x.fin.C[k].n - y.fin.C[k].n))); check('Pemeriksa saja = BM itu tidak diketahui sama sekali', 0, G(a, b), 1e-9, 'm'); check('… σ0 sama', b.ls.s0, a.ls.s0, 1e-9, '');
    const U = bad(), W = bad(); use(U, 'BM3', 'az'); const p = pt(W, 'BM3'), fr = calc(U).azp.P.azs.slice(-1)[0].from, o = pt(W, fr); W.azs.push({ id: 901, from: fr, to: 'BM3', az: (Math.atan2(p.e - o.e, p.n - o.n) * 180 / Math.PI + 360) % 360, s: 0.5, on: true }); p.ctl = ''; const u = calc(U), w = calc(W); check('Azimut saja = BM dihapus dan azimutnya diketik', 0, Math.max(...['P1', 'P2', 'P3'].map(k => Math.hypot(u.fin.C[k].e - w.fin.C[k].e, u.fin.C[k].n - w.fin.C[k].n))), 1e-9, 'm'); }
  // 'azimut saja': jarak BM yang salah tidak berpengaruh, arahnya tetap berpengaruh
  { const far = (d, side) => (P) => { const b = pt(P, 'BM1'), a = pt(P, 'BM2'), h = Math.hypot(b.e - a.e, b.n - a.n), u = [(b.e - a.e) / h, (b.n - a.n) / h]; b.e += side ? -u[1] * d : u[0] * d; b.n += side ? u[0] * d : u[1] * d; }, go = (f) => { const P = mk(['BM1', 'BM2'], { f }); use(P, 'BM1', 'az'); return calc(P); }; check('Azimut saja: BM1 meleset 36 mm searah garis BM → titik tidak bergeser', 0, gap(go(far(0.036))), 2e-6, 'm');
    const m = go(far(0.036, true)), h = Math.hypot(T.BM1[0] - E, T.BM1[1] - N), r = Math.hypot(T.P2[0] - E, T.P2[1] - N); check('… melesetnya 36 mm ke samping → poligon berputar sesuai sudutnya', 0.036 / h * r, Math.hypot(m.fin.C.P2.e - T.P2[0], m.fin.C.P2.n - T.P2[1]), 2e-5, 'm'); }

  // ---- aturan pemakaian
  { const P = mk(ALL); checkTrue('Minimal satu BM harus ditahan', ['BM1', 'BM2', 'BM3', 'BM4'].every(k => use(P, k, 'cek')) && !use(P, 'BM5', 'cek') && !use(P, 'BM5', 'az') && BM.useOf(P, pt(P, 'BM5'), 'BM1') === 'tetap');
    const Q = mk(ALL); use(Q, 'BM1', 'az'); checkTrue('BM kedua azimut saja memakai pengaturan lama, jadi proyek lama terbaca sama', Q.trav.hold === 'az' && !pt(Q, 'BM1').bmu && calc(Q).bms.list.find(x => x.name === 'BM1').use === 'az'); use(Q, 'BM1', 'tetap'); checkTrue('… kembali ditahan', Q.trav.hold === 'dua'); use(Q, 'BM4', 'tol', 7); checkTrue('Toleransi masuk ke σ titik ikat, dan dilepas lagi saat ditahan', pt(Q, 'BM4').sxy === 7 && pt(Q, 'BM4').sz === 7 && use(Q, 'BM4', 'tetap') && !pt(Q, 'BM4').sxy);
    const R = mk(ALL), a = sig(calc(R)), b = JSON.stringify(R); for (const v of ['cek', 'az', 'tol', 'tetap']) use(R, 'BM4', v); checkTrue('Bolak-balik mengganti pemakaian tidak meninggalkan bekas', sig(calc(R)) === a && JSON.stringify(R) === b); }
  // BM awal yang dilepas: least square tetap jalan dengan BM lain
  { const P = mk(ALL, { noise: 0.4 }); use(P, 'BM2', 'cek'); const m = calc(P); checkTrue('BM awal hanya pemeriksa: tetap terhitung dari BM lain', m.ls.ok && m.verdict.st === 'ok' && gap(m) < 0.005, m.verdict.st); }
  // Bowditch hanya kenal titik awal dan backsight: pengguna diberi tahu BM mana yang tidak ikut
  { const P = mk(ALL); P.set.final = 'trav'; const m = calc(P), w = m.verdict.list.find(x => /^Bowditch tidak bisa menahan/.test(x.t)); checkTrue('Bowditch dengan 5 BM: diberi tahu BM3, BM4, BM5 tidak ikut ditahan', w?.v.b === 'BM3, BM4, BM5', w?.v.b); const Q = mk(['BM1', 'BM2']); Q.set.final = 'trav'; checkTrue('… dengan 2 BM tidak ada peringatan itu', !calc(Q).verdict.list.some(x => /^Bowditch tidak bisa/.test(x.t))); }

  // ---- pilihan BM fix berlaku di semua jenis poligon dan tidak hilang saat jenisnya diganti, digabung, atau disimpan
  const demo = (k) => { const P = C.newProject(); IO.addSource(P, 'x', 'x', IO.parseSheets(DM.plainSheets(DM.demoSheets(k, s => s)))); C.classify(P); P.set.final = 'ls'; if (k === 'jar') { P.trav.view = 'ls'; P.trav.net = true; } else P.trav.ctl = /^kring/.test(k) ? 'kring' : k; return P; }, pos = (P) => calc(P).fin.C, held = (P, k) => { const q = pt(P, k), c = pos(P)[k]; return Math.hypot(c.e - q.e, c.n - q.n) < 1e-9; };
  for (const [k, b] of [['kringbm', 'BM3'], ['4bm', 'BM3'], ['jar', 'BM3']]) { const P = demo(k), pr = calc(P).bms.pair; BM.setUse(P, b, 'cek', { bs: pr }); const m = calc(P), ada = !held(P, b); BM.setUse(P, b, 'tetap', { bs: pr }); checkTrue(`${k}: ${b} dilepas lalu ditahan lagi, BM lain tetap persis`, ada && held(P, b) && m.ls.ok && !m.verdict.list.some(x => x.lv === 'bad' && /belum lengkap/.test(x.t)) && ['BM1', 'BM2'].every(q => Math.hypot(m.fin.C[q].e - pt(P, q).e, m.fin.C[q].n - pt(P, q).n) < 1e-9)); }
  { const P = demo('2bm'), m = calc(P), o = { bs: m.bms.pair }; checkTrue('Kembali ke 2 BM awal: BM1 bawaannya azimut saja', o.bs === 'BM1' && m.bms.list.find(x => x.name === 'BM1').use === 'az' && m.bms.held === 1); BM.setUse(P, 'BM1', 'tetap', o); const n = calc(P); checkTrue('… bisa ditahan (fix) kalau dipilih, dan BM1 yang meleset 36 mm langsung terlihat', n.bms.held === 2 && n.ls.pts.BM1 && Math.hypot(n.ls.pts.BM1.e - pt(P, 'BM1').e, n.ls.pts.BM1.n - pt(P, 'BM1').n) < 1e-9 && n.verdict.st === 'bad'); BM.setUse(P, 'BM1', 'az', o); checkTrue('… dan dikembalikan', !('bmu' in pt(P, 'BM1')) && sig(calc(P)) === sig(m)); }
  { const P = demo('kringbm'), pr = () => { const r = C.reduce(P); return BM.pairOf(P, travOpt(P, r)); }, to = (c, v = '') => BM.keepUse(P, () => { P.trav.ctl = c; P.trav.view = v; }, pr), u = () => { const m = calc(P); return m.bms.list.map(x => x.use).join(); }; BM.setUse(P, 'BM1', 'az', { bs: 'BM1' }); BM.setUse(P, 'BM4', 'cek', { bs: 'BM1' }); const a = u(), L = [a]; for (const [c, v] of [['auto', 'ls'], ['4bm'], ['2bm'], ['auto'], ['kring']]) { to(c, v); L.push(u()); } checkTrue('Jenis pengukuran diganti-ganti: pilihan tiap BM tetap', a === 'az,tetap,tetap,cek' && L.every(x => x === a), L.join(' / ')); const Q = C.fixProject(JSON.parse(JSON.stringify(P))); checkTrue('Disimpan dan dibuka lagi: pilihannya sama', sig(calc(Q)) === sig(calc(P)));
    const S = [J.session(JSON.parse(JSON.stringify(P)), 'a'), J.session(DM.demoSessions()[1], 'b')], m = calc(J.build(S, J.plan(S), 'g')); checkTrue('Digabung dengan sesi lain: pilihannya ikut', ['BM1:az', 'BM2:tetap', 'BM3:tetap', 'BM4:cek'].every(x => m.bms.list.some(y => `${y.name}:${y.use}` === x)), m.bms.list.map(y => `${y.name}:${y.use}`).join()); }

  // ---- contoh & laporan
  { const P = C.newProject(); IO.addSource(P, 'x', 'x', IO.parseSheets(DM.plainSheets(DM.demoSheets('kringbm', s => s)))); C.classify(P); P.trav.ctl = 'kring'; P.set.final = 'ls'; const m = calc(P); checkTrue('Contoh 4 BM: dikenali tertutup, 4 BM ditahan, memenuhi syarat', kindOf(P, m) === 'kring' && m.bms.held === 4 && m.verdict.st === 'ok' && m.bms.list.every(x => x.ref || x.ok), m.verdict.st);
    BM.setUse(P, 'BM4', 'cek', { bs: 'BM1' }); const lg = getLang(), tx = {}; for (const l of ['id', 'en']) { setLang(l); tx[l] = JSON.stringify(RP.buildReport(P, calc(P)).parts); } setLang(lg); checkTrue('Laporan menyebut pemakaian BM, di kedua bahasa', /Pemeriksa saja/.test(tx.id) && /Check only/.test(tx.en) && !/Pemeriksa saja/.test(tx.en) && !/undefined|NaN/.test(tx.id + tx.en)); }

  // ---- daftar project
  const mem = () => { const M = new Map(); return { getItem: k => M.get(k) ?? null, setItem: (k, v) => M.set(k, v) }; };
  { const s = mem(); RC.push(s, 'D:\\Kerja\\a.mgsv', 1); RC.push(s, 'D:\\Kerja\\b.mgsv', 2); RC.push(s, 'd:/kerja/A.mgsv', 3); checkTrue('Berkas yang sama tidak tercatat dua kali, yang terakhir di atas', RC.list(s).length === 2 && RC.list(s)[0].path === 'd:/kerja/A.mgsv');
    const F = [{ path: 'D:\\Kerja\\b.mgsv', name: 'b', t: 5 }, { path: 'D:\\Kerja\\A.mgsv', name: 'a', t: 1 }, { path: 'D:\\Kerja\\c.mgsv', name: 'c', t: 9 }, { path: 'D:\\x.mgsv', name: 'x', miss: true }], r = RC.rows(s, F); checkTrue('Urut dari yang terakhir dipakai, berkas hilang di bawah', r.map(x => x.name).join('') === 'cbax', r.map(x => x.name).join('')); RC.drop(s, 'D:\\Kerja\\c.mgsv'); checkTrue('Dihapus dari daftar: tidak muncul lagi walau berkasnya masih ada', RC.rows(s, F).map(x => x.name).join('') === 'bax'); RC.push(s, 'D:\\Kerja\\c.mgsv', 9); checkTrue('… dan muncul lagi setelah dibuka', RC.rows(s, F)[0].name === 'c');
    checkTrue('Folder yang dicari: folder project, bukan seluruh disk', RC.scanDirs(s, [{ path: 'E:\\Peta\\p.mgp' }, { path: 'E:\\q.mgp' }, { path: '/r.mgp' }]).join('|') === 'D:\\Kerja|E:\\Peta', RC.scanDirs(s, []).join('|')); const z = mem(); z.setItem(RC.KEY, '{rusak'); checkTrue('Daftar yang rusak tidak menggagalkan jendela', RC.list(z).length === 0); }
  { const D = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-prj-')), w = (p, j) => { const f = path.join(D, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof j === 'string' ? j : JSON.stringify(j)); return f; }; try {
    const P = mk(ALL), f1 = w('a/Pit utara.mgsv', P), lvl = C.newProject('wp'); lvl.level.slags = [{ id: 1 }, { id: 2 }]; w('a/b/Waterpass.mgs', lvl); w('gaya.mgs', { app: 'MineGeo', styles: [] }); w('rusak.mgsv', '{bukan'); w('node_modules/x.mgsv', P); w('.sembunyi/y.mgsv', P); w('1/2/3/4/5/6/jauh.mgsv', P); const gone = path.join(D, 'hilang.mgsv'), R = await SF.projects({ paths: [f1, gone], dirs: [D] }), by = Object.fromEntries(R.map(r => [r.name, r]));
    checkTrue('Pencarian folder: project Survey ketemu; berkas lain, rusak, tersembunyi, dan terlalu dalam tidak ikut', Object.keys(by).sort().join() === 'Pit utara,Waterpass,hilang', Object.keys(by).sort().join()); const q = by['Pit utara']; checkTrue('Ringkasan dibaca dari berkasnya', q.nBm === 5 && q.nSet === 5 && q.nObs === P.obs.length && RC.kindId(q) === 'kring' && RC.kindId(by.Waterpass) === 'level' && q.t > 0); checkTrue('Berkas yang pernah dibuka lalu hilang tetap dilaporkan hilang', by.hilang.miss === true); checkTrue('Isi folder tidak berubah', fs.readFileSync(f1, 'utf8') === JSON.stringify(P));
  } finally { fs.rmSync(D, { recursive: true, force: true }); } }
}
