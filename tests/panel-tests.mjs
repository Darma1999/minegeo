// Panel kiri: nama tidak kembar, grup layer, pencarian layer, urutan, dan simpan / buka proyek.
import * as LG from '../src/js/layergrp.js'; import * as ST from '../src/js/state.js';

const mk = (...defs) => defs.map((d, i) => { const [name, grp] = d.split('@'); return { id: i + 1, name, visible: true, items: [], ...(grp ? { grp } : {}) }; });
const sh = (L) => L.map(l => l.name + (l.grp ? '@' + l.grp : '')).join(' ');
// grup selalu berurutan di daftar
const packed = (L) => { const done = new Set(); let p = null; for (const l of L) { const g = LG.grpOf(l); if (g !== p) { if (p) done.add(p); if (g && done.has(g)) return false; p = g; } } return true; };

export default async function ({ sec, checkTrue }) {
  sec('91. Nama DTM, solid, dan layer tidak kembar');
  const nm = (n, L) => LG.freeName(n, L.map(name => ({ name })));
  checkTrue('Nama baru dipakai apa adanya; yang sudah ada diberi (2), (3)', nm('DTM A', ['DTM B']) === 'DTM A' && nm('DTM A', ['DTM A']) === 'DTM A (2)' && nm('DTM A', ['DTM A', 'DTM A (2)']) === 'DTM A (3)' && nm('DTM A (2)', ['DTM A', 'DTM A (2)']) === 'DTM A (3)');
  checkTrue('Tahun dalam kurung bukan nomor urut; spasi di ujung dianggap sama', nm('PIT (2026)', ['PIT (2026)']) === 'PIT (2026) (2)' && nm('A', ['A ']) === 'A (2)' && nm('', ['x']) === '');
  { const o = { name: 'A' }; checkTrue('Ganti nama menjadi namanya sendiri tidak berubah', LG.freeName('A', [o, { name: 'B' }], o) === 'A' && LG.freeName('B', [o, { name: 'B' }], o) === 'B (2)'); }
  const P0 = ST.S.project, I0 = ST.S.images, A0 = ST.S.activeLayerId;
  ST.resetProject(); const tri = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
  for (let i = 0; i < 3; i++) { ST.addDTM('DTM Topo', tri, [0, 1, 2]); ST.addLayer('Layer'); }
  checkTrue('DTM & layer yang dibuat berulang bernama beda', ST.S.project.dtms.map(d => d.name).join() === 'DTM Topo,DTM Topo (2),DTM Topo (3)' && ST.S.project.layers.map(l => l.name).join() === 'Layer,Layer (2),Layer (3)');
  // proyek lama: nama kembar, tanpa grup
  const old = JSON.stringify({ app: 'MineGeo', name: 'Lama', nextId: 20, layers: [{ id: 1, name: 'A', items: [] }, { id: 2, name: 'A', items: [] }], dtms: [{ id: 3, name: 'DTM X', pts: tri, tris: [0, 1, 2] }, { id: 4, name: 'Solid', solid: 'solid', pts: tri, tris: [0, 1, 2] }, { id: 5, name: 'DTM X', pts: tri, tris: [0, 1, 2] }, { id: 6, name: 'DTM X (2)', pts: tri, tris: [0, 1, 2] }] });
  const r = ST.loadProject(old), D = ST.S.project.dtms;
  checkTrue('Proyek lama: DTM kembar diberi nomor saat dibuka, id & isinya tetap', D.map(d => d.name).join() === 'DTM X,Solid,DTM X (3),DTM X (2)' && D.map(d => d.id).join() === '3,4,5,6' && r.twins.length === 1 && r.twins[0].to === 'DTM X (3)' && D[2].pts.length === 3, D.map(d => d.name).join());
  checkTrue('Proyek lama: nama layer tidak diubah, tanpa grup', ST.S.project.layers.map(l => l.name).join() === 'A,A' && !LG.groupNames(ST.S.project.layers).length && !ST.S.dirty);

  sec('92. Grup layer: urutan, seret, masuk / keluar, simpan');
  const L = () => mk('a', 'b@G', 'c@G', 'd@G', 'e', 'f@H');
  checkTrue('Unit & anggota grup dikumpulkan di tempat anggota pertama', sh(LG.gather(mk('a', 'b@G', 'x', 'c@G'))) === 'a b@G c@G x' && LG.units(L()).map(u => u.g || u.ls[0].name).join() === 'a,G,e,H');
  checkTrue('Layer dalam grup naik / turun di dalam grupnya saja', sh(LG.shiftLayers(L(), [3], 'up')) === 'a c@G b@G d@G e f@H' && sh(LG.shiftLayers(L(), [2], 'up')) === sh(L()) && sh(LG.shiftLayers(L(), [2], 'bottom')) === 'a c@G d@G b@G e f@H');
  checkTrue('Seluruh grup terpilih bergerak utuh; layer biasa melompati grup', sh(LG.shiftLayers(L(), [2, 3, 4], 'up')) === 'b@G c@G d@G a e f@H' && sh(LG.shiftLayers(L(), [1], 'down')) === 'b@G c@G d@G a e f@H' && sh(LG.shiftLayers(L(), [6], 'top')) === 'f@H a b@G c@G d@G e');
  checkTrue('Pilihan campuran: tiap bagian bergerak di tempatnya', sh(LG.shiftLayers(L(), [1, 4], 'down')) === 'b@G c@G d@G a e f@H' && sh(LG.shiftLayers(L(), [4, 5], 'up')) === 'a e b@G d@G c@G f@H');
  const drop = (ids, t, pos, g) => { const q = LG.dropLayers(L(), ids, t, pos, g); if (!q) return null; if (q.grp !== undefined) for (const l of q.list) if (ids.includes(l.id)) { if (q.grp) l.grp = q.grp; else delete l.grp; } return sh(q.list); };
  checkTrue('Seret ke dalam grup = masuk grup; ke luar = keluar', drop([1], { id: 3 }, 'after') === 'b@G c@G a@G d@G e f@H' && drop([3], { id: 5 }, 'after') === 'a b@G d@G e c f@H' && drop([1, 5], { g: 'H' }, 'into') === 'b@G c@G d@G a@H e@H f@H');
  checkTrue('Seret ke tepi atas judul grup = di atas grup, tanpa masuk', drop([5], { g: 'G' }, 'before') === 'a e b@G c@G d@G f@H');
  checkTrue('Judul grup diseret: grup pindah utuh dan tidak masuk ke grup lain', drop([6], { id: 3 }, 'before', true) === 'a f@H b@G c@G d@G e' && drop([2, 3, 4], { g: 'H' }, 'after', true) === 'a e f@H b@G c@G d@G' && drop([2, 3, 4], { id: 2 }, 'after', true) === null);
  checkTrue('Masuk grup lama = di bawah anggotanya; grup baru = di tempat layer pertama', sh(LG.assignGroup(L(), [1, 5], 'G')) === 'b@G c@G d@G a@G e@G f@H' && sh(LG.assignGroup(L(), [5, 1], 'N')) === 'a@N e@N b@G c@G d@G f@H');
  checkTrue('Keluar grup = tepat setelah grup asalnya', sh(LG.assignGroup(L(), [3], null)) === 'a b@G d@G c e f@H' && sh(LG.assignGroup(L(), [2, 3, 4], null)) === 'a b c d e f@H');
  // operasi acak: layer tidak pernah hilang / ganda, anggota grup selalu berurutan, urutan layer lain tetap
  { let s = 12345; const rnd = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 2147483648 * n); }; let bad = '', n = 0;
    for (let t = 0; t < 400 && !bad; t++) {
      let X = LG.gather(Array.from({ length: 1 + rnd(14) }, (_, i) => ({ id: i + 1, name: 'n' + i, visible: true, items: [], ...(rnd(2) ? { grp: 'G' + rnd(4) } : {}) }))); const ids0 = X.map(l => l.id).sort((a, b) => a - b).join();
      for (let k = 0; k < 12; k++) {
        const ids = X.filter(() => rnd(3) === 0).map(l => l.id), op = rnd(4), g = LG.groupNames(X), rest = X.filter(l => !ids.includes(l.id)), before = rest.map(l => l.id).join(); n++;
        if (op === 0) X = LG.shiftLayers(X, ids, ['up', 'down', 'top', 'bottom'][rnd(4)]);
        else if (op === 1) X = LG.assignGroup(X, ids, rnd(3) ? 'G' + rnd(5) : null);
        else { const asG = g.length && rnd(3) === 0 ? g[rnd(g.length)] : null, use = asG ? X.filter(l => l.grp === asG).map(l => l.id) : ids, tg = g.length && rnd(2) ? { g: g[rnd(g.length)] } : { id: 1 + rnd(X.length) }, q = LG.dropLayers(X, use, tg, ['before', 'after', 'into'][rnd(tg.g && !asG ? 3 : 2)], !!asG); if (q) { if (q.grp !== undefined) for (const l of q.list) if (use.includes(l.id)) { if (q.grp) l.grp = q.grp; else delete l.grp; } X = q.list; } }
        if (X.map(l => l.id).sort((a, b) => a - b).join() !== ids0) bad = `layer hilang / ganda (operasi ${op})`; else if (!packed(X)) bad = `grup terpecah (operasi ${op}): ${sh(X)}`; else if (op === 0 && !LG.units(X).some(u => u.g) && X.filter(l => !ids.includes(l.id)).map(l => l.id).join() !== before) bad = 'urutan layer lain berubah';
        if (bad) break;
      }
    }
    checkTrue('4800 operasi acak: tidak ada layer hilang / ganda, grup tidak pernah terpecah', !bad && n >= 4800, bad || n + ' operasi'); }
  { const X = mk('a@G', 'b@G', 'c@G'), st = {}; X[1].visible = false; const a = LG.toggleGroup(X, st), off = X.every(l => !l.visible), b = LG.toggleGroup(X, st); checkTrue('Mata grup: sembunyi semua, lalu hanya yang tadinya tampil muncul lagi', !a && off && b && X.map(l => +l.visible).join('') === '101' && !st.vis); }
  { const X = mk('a@G', 'b@G'); X.forEach(l => { l.visible = false; }); LG.toggleGroup(X, {}); checkTrue('Mata grup tanpa riwayat menampilkan semua', X.every(l => l.visible)); }
  checkTrue('Usulan nama grup dari awalan yang sama', LG.suggestGroup(['PIT_W51', 'PIT_W52']) === 'PIT' && LG.suggestGroup(['Progres Minggu 1', 'Progres Minggu 2']) === 'Progres Minggu' && LG.suggestGroup(['PITA', 'PITB']) === '' && LG.suggestGroup(['a', 'b']) === '' && LG.suggestGroup(['PIT_1', 'PIT_2'], ['PIT']) === 'PIT (2)', [LG.suggestGroup(['PIT_W51', 'PIT_W52']), LG.suggestGroup(['PITA', 'PITB'])].join('|'));
  // simpan → buka, undo
  ST.resetProject(); for (const n of ['a', 'b', 'c', 'd']) ST.addLayer(n); const pr = ST.S.project, id = (n) => ST.S.project.layers.find(l => l.name === n).id;
  ST.checkpoint(); pr.layers = LG.assignGroup(pr.layers, [id('b'), id('d')], 'Pit'); pr.lygrp = { Pit: { closed: true } }; const js = ST.serialize();
  ST.undo(); checkTrue('Undo mengembalikan grup & urutan', sh(ST.S.project.layers) === 'a b c d'); ST.redo(); checkTrue('Redo memasang grup lagi', sh(ST.S.project.layers) === 'a b@Pit d@Pit c');
  ST.loadProject(js); checkTrue('Grup, urutan, dan keadaan dilipat tersimpan di proyek', sh(ST.S.project.layers) === 'a b@Pit d@Pit c' && ST.S.project.lygrp.Pit.closed === true);
  ST.loadProject(JSON.stringify({ ...JSON.parse(js), lygrp: 'rusak', layers: [{ id: 1, name: 'a', grp: 'G', items: [] }, { id: 2, name: 'x', items: [] }, { id: 3, name: 'b', grp: 'G', items: [] }, { id: 4, name: 'y', grp: 7, items: [] }] })); checkTrue('Berkas dengan grup terpisah atau rusak tetap terbuka rapi', ST.S.project.layers.map(l => l.name).join() === 'a,b,x,y' && LG.rows(ST.S.project.layers, '', ST.S.project.lygrp).filter(q => q.g).length === 1);

  sec('93. Pencarian layer & baris panel');
  const F = mk('PIT_DESIGN_W52', 'Topo original', 'ROAD-HAUL@Jalan tambang', 'PIT_W51@Progres'); F[1].file = { path: 'C:\\data\\situasi_des.str' }; F[2].src = 'hauling.dxf'; const q = (t) => F.filter(l => LG.layerMatch(l, t)).map(l => l.id).join();
  checkTrue('Cocok di nama, grup, dan nama file; semua kata harus ada; _ dan - sama dengan spasi', q('pit') === '1,4' && q('pit w52') === '1' && q('road haul') === '3' && q('jalan') === '3' && q('situasi des') === '2' && q('HAULING') === '3' && q('data') === '' && q('  ') === '1,2,3,4');
  const S1 = { G: { closed: true } }, sr = (L2, t, s) => LG.rows(L2, t, s).map(x => (x.g ? `[${x.g}${x.open ? '' : '+'}:${x.n}]` : x.l.name)).join(' ');
  checkTrue('Grup dilipat menyembunyikan isinya; saat mencari grup terbuka sendiri', sr(L(), '', S1) === 'a [G+:3] e [H:1] f' && sr(L(), 'c', S1) === '[G:1] c' && sr(L(), 'zzz', S1) === '' && sr(L(), '', undefined) === 'a [G:3] b c d e [H:1] f');

  sec('94. Menu pendek & ruang kerja per pekerjaan');
  const fs = await import('fs'), rd = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8'), APP = rd('../src/js/app.js'), UICS = rd('../src/js/uicustom.js'), ROAD = rd('../src/js/roadui.js');
  const grab = (src, a, z) => { const i = src.indexOf(a) + a.length; return (0, eval)('(' + src.slice(i, src.indexOf(z, i) + z.trimEnd().length - 1) + ')'); }, MENUS = grab(APP, 'const MENUS = ', '\n];'), OLD = JSON.parse(rd('./menu-v6.20.json'));
  const cmds = (m) => m.items.filter(x => x.cmd), flat = Object.fromEntries(MENUS.map(m => [m.label, cmds(m).filter(x => !x.cmd.startsWith('ws-')).map(x => x.cmd + '|' + x.label).sort()]));
  checkTrue('Semua 245 perintah menu v6.20 tetap ada di menu yang sama, tidak ada yang hilang / ganda', JSON.stringify(flat) === JSON.stringify(OLD), Object.keys(OLD).filter(k => JSON.stringify(flat[k]) !== JSON.stringify(OLD[k])).join());
  const rowsOf = (m) => { let n = 0, sub = false; for (const it of m.items) { if (it === '-') sub = false; else if (it.h) { sub = !!it.sub; if (sub) n++; } else if (!sub) n++; } return n; }, most = Math.max(...MENUS.map(rowsOf));
  checkTrue('Tiap menu paling banyak 17 baris (v6.20: 42)', most <= 17, String(most));
  let sub = 0, empty = 0; for (const m of MENUS) m.items.forEach((it, i) => { if (it.sub) { sub++; if (!m.items[i + 1]?.cmd) empty++; } }); checkTrue('Tidak ada anak menu kosong', sub >= 20 && !empty, sub + ' anak menu');
  const JOBS = grab(UICS, 'export const JOBS = ', '\n];'), SH = UICS.slice(UICS.indexOf('const SHORT = '), UICS.indexOf('const jobOf')), known = new Set(MENUS.flatMap(cmds).map(x => x.cmd)), GR = new Set([...APP.matchAll(/name: '([^']+)'|dataset\.name = '([^']+)'/g)].map(x => x[1] || x[2]));
  const badC = JOBS.flatMap(j => j.cmds.filter(c => c !== '|' && !(known.has(c) && (SH.includes(`'${c}': '`) || SH.includes(` ${c}: '`))))), badG = JOBS.flatMap(j => j.show.filter(g => !GR.has(g))); checkTrue('Ruang kerja: semua tombol adalah perintah menu dan berlabel, semua kelompok toolbar ada', JOBS.length === 6 && !badC.length && !badG.length, [...badC, ...badG].join());
  checkTrue('Setiap ruang kerja punya perintah ketik (WS1–WS6, WS0)', JOBS.every(j => known.has('ws-' + j.id) && APP.includes(`'ws-${j.id}', 'Ruang kerja:`)) && known.has('ws-bawaan'));
  const STEPS = grab(ROAD, 'const STEPS = ', '\n];'), secs = STEPS.flatMap(s => s.sec), tit = [...ROAD.slice(ROAD.indexOf('const SEC_T = {'), ROAD.indexOf('const VIEW_KEY')).matchAll(/(\w+): '/g)].map(x => x[1]); checkTrue('Desain jalan: setiap bagian ada di tepat satu langkah', secs.slice().sort().join() === tit.slice().sort().join() && new Set(secs).size === secs.length, secs.join());
  const kinds = [...new Set([...rd('../src/js/roadeng.js').matchAll(/issues\.push\(\{ kind: '(\w+)'/g)].map(x => x[1]))]; checkTrue('Setiap jenis masalah jalan ditandai di salah satu langkah', kinds.length >= 5 && kinds.every(k => STEPS.some(s => (s.is || []).includes(k))), kinds.join());
  ST.resetProject(); ST.S.project = P0; ST.S.images = I0; ST.S.activeLayerId = A0; ST.clearHistory();

  sec('97. Tinggi panel: garis pemisah mengikuti kursor');
  const SRC = rd('../src/js/uicustom.js'), dh = new Function(SRC.slice(SRC.indexOf('export function dragHeights')).replace('export function dragHeights', 'return function'))(), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), sum = (a) => a.reduce((x, y) => x + y, 0);
  checkTrue('Ada ruang kosong: panel atas membesar, yang di bawahnya tetap', eq(dh([100, 98, 90], 2, 120, 400), [100, 218, 90]));
  checkTrue('Kolom penuh: panel di bawah garis mengecil berurutan, batas 70', eq(dh([300, 200, 150], 1, 180, 0), [480, 70, 100]) && eq(dh([300, 200, 150], 1, 999, 0), [510, 70, 70]));
  checkTrue('Ke atas: panel atas mengecil berurutan, panel di bawah garis membesar', eq(dh([300, 200, 150], 2, -180, 0), [250, 70, 330]) && eq(dh([300, 200, 150], 2, -999, 50), [70, 70, 510]));
  let okSum = true; for (let n = 0; n < 2000; n++) { const H = [0, 1, 2, 3].map(j => 36 + (n * 37 * (j + 3)) % 400), i = 1 + n % 3, dy = (n * 53) % 1400 - 700, f = (n * 29) % 300, r = dh(H, i, dy, f); okSum &&= sum(r) <= sum(H) + f + 1e-6 && sum(r) >= sum(H) - 1e-6 && r.every((v, j) => v >= Math.min(70, H[j]) - 1e-6); }
  checkTrue('2000 seretan acak: jumlah tinggi tidak pernah melebihi kolom, tidak ada panel yang hilang', okSum);
}
