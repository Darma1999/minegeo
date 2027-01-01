// Uji: citra / ortofoto yang sudah dimuat tidak dibaca ulang saat zoom out → zoom in, digeser lalu kembali, atau disembunyikan sebentar.
// Pembacaan berkas dihitung di proses utama (fs.read); satelit dari peladen petak tiruan di komputer ini.
//   node tests/e2e/citra-simpan.mjs [--out <folder>] [--ukur]     (Linux: lewat xvfb-run)
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { tulisTiff, warna } from '../tiffbesar.mjs';
const require = createRequire(import.meta.url), { _electron: electron } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), IS_WIN = process.platform === 'win32';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }, UKUR = process.argv.includes('--ukur');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-simpan-')), OUT = arg('--out', path.join(T, 'laporan')); fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (n, c, note = '') => { if (!c) bad++; console.log(`${c ? 'LULUS' : 'GAGAL'}  ${n}${note !== '' ? '  — ' + note : ''}`); }, sleep = (ms) => new Promise(r => setTimeout(r, ms));
const HOME = path.join(T, 'home'), env = { ...process.env };
if (IS_WIN) { env.APPDATA = path.join(HOME, 'AppData', 'Roaming'); env.LOCALAPPDATA = path.join(HOME, 'AppData', 'Local'); } else { env.HOME = HOME; delete env.XDG_CONFIG_HOME; delete env.XDG_CACHE_HOME; }
const lic = JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() }), appData = IS_WIN ? env.APPDATA : path.join(HOME, '.config');
for (const base of [appData, ...(IS_WIN ? [path.join(os.homedir(), 'AppData', 'Roaming')] : [])]) for (const n of ['MineGeo', 'minegeo']) { const f = path.join(base, n, 'license.json'); if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, lic); } }
const upd = IS_WIN ? path.join(env.LOCALAPPDATA, 'MineGeo-Updater') : path.join(HOME, '.cache', 'MineGeo-Updater'); fs.mkdirSync(upd, { recursive: true }); fs.writeFileSync(path.join(upd, 'state.json'), JSON.stringify({ autoCheck: false }));

const W = 16384, H = 12288, GSD = 0.05, F = path.join(T, 'besar.tif'), G = tulisTiff(F, W, H, { gsd: GSD }), STR = path.join(T, 'strip.tif'), GS = tulisTiff(STR, 9000, 7000, { gsd: GSD, strip: true, x: 540000 });
// peladen petak satelit tiruan: PNG 256×256 satu warna menurut z/x/y
const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }, chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); };
const png = (c) => { const h = Buffer.alloc(13); h.writeUInt32BE(256, 0); h.writeUInt32BE(256, 4); h[8] = 8; h[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(256).fill(Buffer.from(c)))]); return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(256).fill(row)))), chunk('IEND', Buffer.alloc(0))]); };
let hits = 0; const srv = http.createServer((q, r) => { hits++; const [z, x, y] = q.url.split('/').slice(1).map(Number); r.setHeader('content-type', 'image/png'); r.end(png([z * 12, (x * 40) & 255, (y * 40) & 255])); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const URL0 = `http://127.0.0.1:${srv.address().port}/{z}/{x}/{y}`;

// profil sendiri: tidak bentrok dengan MineGeo lain yang belum tertutup (kunci satu jendela)
const PROF = path.join(T, 'profil'); fs.mkdirSync(PROF, { recursive: true }); fs.writeFileSync(path.join(PROF, 'license.json'), lic);
const app = await electron.launch({ executablePath: require(path.join(ROOT, 'node_modules', 'electron')), args: [...(IS_WIN ? [] : ['--no-sandbox']), '--user-data-dir=' + PROF, ROOT], cwd: ROOT, env, timeout: 60000 }), errs = [];
const hard = setTimeout(() => { console.log('GAGAL  batas waktu uji'); app.process().kill('SIGKILL'); process.exit(1); }, 200000);
try {
  let w = null; for (let i = 0; i < 200 && !w; i++) { w = app.windows().find(x => /index\.html/.test(x.url())); if (!w) await sleep(200); } w.on('pageerror', e => errs.push(String(e))); w.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 200)); });
  await w.waitForFunction(() => window.__mg && window.__mg.IMG, null, { timeout: 60000 }); await sleep(600);
  const SIZE = arg('--size', ''); if (SIZE) { await app.evaluate(({ BrowserWindow }, z) => { const q = BrowserWindow.getAllWindows()[0]; q.unmaximize(); q.setMinimumSize(400, 300); q.setSize(...z); }, SIZE.split('x').map(Number)); await sleep(600); }      // mis. 1024x768 = mesin uji Windows
  await app.evaluate(() => { const fs = process.getBuiltinModule('fs'), rd = fs.read; globalThis.__rb = 0; fs.read = function (fd, buf, off, len, ...a) { globalThis.__rb += len; return rd.call(this, fd, buf, off, len, ...a); }; });
  const bytes = () => app.evaluate(() => globalThis.__rb), busy = () => w.evaluate(() => (document.querySelector('#stImg') || {}).textContent || '');
  // lama tulisan "Memuat detail citra…" tampil (yang dirasakan pengguna sebagai loading)
  await w.evaluate(() => { const e = document.querySelector('#stImg'); window.__ms = 0; let t = 0; new MutationObserver(() => { const on = !!e.textContent; if (on && !t) t = performance.now(); else if (!on && t) { window.__ms += performance.now() - t; t = 0; } }).observe(e, { childList: true, characterData: true, subtree: true }); });
  const ms = () => w.evaluate(() => Math.round(window.__ms));
  const settle = async () => { let n = 0, last = -1; const t0 = Date.now(); await sleep(600); while (n < 3 && Date.now() - t0 < 30000) { const b = await bytes() + hits; n = b === last && !(await busy()) ? n + 1 : 0; last = b; await sleep(150); } };
  const view = (cx, cy, m) => w.evaluate(([cx, cy, m]) => { const V = window.__mg.V; V.fit([cx - m, cy - m * 0.6, cx + m, cy + m * 0.6, 0, 1]); V.render(); }, [cx, cy, m]);
  // jalankan f lalu tunggu diam: { MB dibaca, petak diunduh }
  const run = async (f) => { const a = await bytes(), h = hits, t = await ms(); await f(); await settle(); return { ms: await ms() - t, mb: +((await bytes() - a) / 1e6).toFixed(2), n: hits - h }; };
  const load = (f) => w.evaluate(async (p) => { const M = window.__mg, r = await M.IMG.loadImageFile({ path: p, name: p.split(/[\\/]/).pop() }, window.mg), im = r.img || r; im.z = 0; M.V.setView('plan'); M.emit('images'); return im.id; }, f);
  // warna yang benar-benar tergambar di beberapa titik dunia
  const seen = (P) => w.evaluate(async (P) => { const V = window.__mg.V; for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r)); V.renderNow(); V.renderNow(); const gl = V.renderer.getContext(), cv = V.renderer.domElement, b = new Uint8Array(4); return P.map(([x, y]) => { const q = V.project([x, y, 0]), k = cv.width / V.W; gl.readPixels(Math.round(q[0] * k), Math.round(cv.height - q[1] * k), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return [...b.slice(0, 3)]; }); }, P);
  const C = [G.x + W * GSD / 2, G.y - H * GSD / 2], A = [C[0] - 90, C[1] + 60];
  const benar = async (G, c, m, tol = 3) => { const P = [], E = []; for (const [a, b] of [[-0.5, -0.4], [0.3, 0.2], [0.05, -0.1], [-0.2, 0.35], [0.6, -0.3]]) { const px = Math.floor((c[0] + a * m - G.x) / G.gsd / 64) * 64 + 40, py = Math.floor((G.y - (c[1] + b * m)) / G.gsd / 64) * 64 + 40; P.push([G.x + (px + 0.5) * G.gsd, G.y - (py + 0.5) * G.gsd]); E.push(warna(px, py)); } const S = await seen(P); return { ok: S.every((s, i) => s.every((v, k) => Math.abs(v - E[i][k]) <= (k < 2 ? tol : 6))), S, E }; };
  const img = await load(F); await view(...C, 420); await settle();
  const r = {}; r.masuk = await run(() => view(...A, 22)); r.keluar = await run(() => view(...C, 420)); r.masuk2 = await run(() => view(...A, 22));
  r.tengah = await run(() => view(...A, 60)); r.masuk3 = await run(() => view(...A, 22)); r.geser = await run(() => view(A[0] + 40, A[1], 22)); r.balik = await run(() => view(...A, 22));
  for (const k of ['mb', 'ms']) console.log((k === 'mb' ? 'MB dibaca  ' : 'ms loading ') + JSON.stringify(Object.fromEntries(Object.entries(r).map(([n, v]) => [n, v[k]]))));
  if (UKUR) throw 'ukur';
  const nol = (x) => x.ms === 0 && x.mb === 0 && x.n === 0, st = () => w.evaluate(() => window.__mg.IMG.tileStats()), J = JSON.stringify;
  ok('GeoTIFF: zoom in pertama memuat detail', r.masuk.ms > 0 && r.masuk.mb > 0, J(r.masuk));
  ok('zoom out lalu zoom in lagi: tidak ada yang dimuat ulang', nol(r.keluar) && nol(r.masuk2) && nol(r.masuk3), J([r.keluar, r.masuk2, r.masuk3]));
  ok('digeser lalu kembali: bagian yang sudah dimuat tidak dimuat ulang', nol(r.balik), J(r.balik));
  let q = await benar(G, A, 22); ok('warna di peta sama dengan berkas (resolusi asli)', q.ok, J(q.S)); await w.screenshot({ path: path.join(OUT, '1-dekat.png') });
  // langsung tajam pada bingkai pertama sesudah zoom in, sebelum pembacaan apa pun dimulai. Tingkat yang benar tergantung layar (nps = piksel berkas per piksel layar)
  const lihat = () => w.evaluate(() => { const V = window.__mg.V, L = [...V.tileM.values()].filter(m => m.visible), nps = V.upp / (window.devicePixelRatio || 1) / 0.05; return { n: L.length, lv: [...new Set(L.map(m => +m.userData.tkey.split('|')[1].split('/')[0]))].join(), perlu: String(Math.max(0, Math.floor(Math.log2(nps) + 0.05))), nps: +nps.toFixed(2) }; });
  await view(...A, 8); await settle(); await view(...C, 420); await settle(); const t0 = await st();
  for (const m of [22, 8]) { await view(...A, m); q = await benar(G, A, m); const z = await lihat(); ok(m === 8 ? 'zoom in lagi sampai piksel asli: tampil seketika' : 'zoom in lagi: resolusi layar tampil seketika', q.ok && z.n > 0 && z.lv === z.perlu && (m !== 8 || z.lv === '0'), JSON.stringify(z)); } await settle(); await view(...A, 22);
  // bangun ulang tampilan (menggambar objek) dan sembunyi → tampil
  r.a = await run(() => w.evaluate(() => { const V = window.__mg.V; V.needsRebuild = true; V.render(); })); r.b = await run(() => w.evaluate(async (id) => { const M = window.__mg, i = M.S.images.find(q => q.id === id); i.visible = false; M.emit('images'); M.V.render(); await new Promise(r => setTimeout(r, 400)); i.visible = true; M.emit('images'); M.V.render(); }, img)); q = await benar(G, A, 22);
  ok('menggambar objek atau menyembunyikan citra sebentar tidak memuat ulang', nol(r.a) && nol(r.b) && q.ok && (await st()).read === t0.read, J([r.a, r.b]));
  // tembus pandang: tidak menjadi lebih pekat di bagian yang detailnya sudah ada
  const op = await w.evaluate(async (id) => { const M = window.__mg, i = M.S.images.find(q => q.id === id); i.opacity = 0.5; M.emit('images'); M.V.render(); await new Promise(r => setTimeout(r, 300)); return M.V.imgG.children.filter(m => m.visible && !m.userData.detailOf).length; }, img); ok('citra tembus pandang: tekstur dasar tidak ikut tergambar di bawah detail', op === 0, op); await w.evaluate((id) => { const M = window.__mg; M.S.images.find(q => q.id === id).opacity = 1; M.emit('images'); }, img);
  // tingkat resolusi di antaranya disusun dari petak di memori / dibaca benar
  let semua = true; for (const m of [30, 48, 75, 110]) { await view(...A, m); await settle(); const c = await benar(G, A, m, 5); if (!c.ok) { semua = false; console.log(m, J(c)); } } ok('semua tingkat zoom: letak & warna benar', semua);
  // 3D: dimiringkan & diputar
  await view(...A, 22); await w.evaluate(() => { const V = window.__mg.V; V.setAngles(30, 55); V.render(); }); await settle(); q = await benar(G, A, 22); const n3 = await w.evaluate(() => [...window.__mg.V.tileM.values()].filter(m => m.visible).length); ok('tampilan 3D: detail tetap dipakai & letaknya benar', q.ok && n3 > 0, `${n3} petak ${q.ok ? '' : J(q)}`);
  await w.evaluate(() => { const V = window.__mg.V; V.setView('plan'); V.render(); });
  // drape di DTM
  await w.evaluate(([id, X, Y, W, H]) => { const M = window.__mg, pts = [], tris = [], N = 60; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pts.push([X + W * i / N, Y - H * j / N, 0.02 * Math.sin(i) + 0.02 * Math.cos(j)]); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; tris.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); } const d = { id: M.S.project.nextId++, name: 'topo', visible: true, pts, tris, mode: 'shade' }; M.S.project.dtms.push(d); const i = M.S.images.find(q => q.id === id); i.mode = 'drape'; i.dtmId = d.id; M.emit('visual'); M.emit('images'); }, [img, G.x, G.y, W * GSD, H * GSD]);
  r.d = await run(() => view(...A, 22)); q = await benar(G, A, 22); const nd = await w.evaluate(() => [...window.__mg.V.tileM.values()].filter(m => m.visible && m.userData.drape).length); ok('citra menempel di DTM: petak yang sama dipakai, letak & warna benar', nol(r.d) && q.ok && nd > 0, `${nd} petak ${q.ok ? '' : J(q)}`); await w.screenshot({ path: path.join(OUT, '2-drape.png') });
  await w.evaluate((id) => { const M = window.__mg; M.S.project.dtms.length = 0; const i = M.S.images.find(q => q.id === id); i.mode = 'plane'; i.dtmId = null; M.emit('visual'); M.emit('images'); }, img);
  // berkas berbentuk strip tanpa overview
  await load(STR); const B = [GS.x + 9000 * GSD / 2, GS.y - 7000 * GSD / 2]; await view(...B, 200); await settle(); r.s1 = await run(() => view(...B, 20)); q = await benar(GS, B, 20); await run(() => view(...B, 200)); r.s2 = await run(() => view(...B, 20)); ok('GeoTIFF strip tanpa overview: benar & tidak dimuat ulang', q.ok && r.s1.ms > 0 && nol(r.s2), J([r.s1, r.s2]));
  // satelit
  await w.evaluate(async (u) => { const M = window.__mg; for (const i of M.S.images) i.visible = false; const r = await M.IMG.loadXYZ({ b: [560000, 9930000, 562000, 9931500], zone: 50, south: true, z: 15, url: u, api: window.mg }); r.img.z = 0; M.emit('images'); }, URL0); const D = [561000, 9930750]; await view(...D, 900); await settle();
  r.x1 = await run(() => view(...D, 60)); const wx = await seen([D, [D[0] + 30, D[1] + 10]]); await run(() => view(...D, 900)); r.x2 = await run(() => view(...D, 60)); r.x3 = await run(() => view(D[0] + 40, D[1], 60)); r.x4 = await run(() => view(...D, 60)); const zz = await w.evaluate(() => Math.max(...[...window.__mg.V.tileM.values()].filter(m => m.visible).map(m => +m.userData.tkey.split('|-')[1].split('/')[0])));
  ok('satelit: diunduh sekali, zoom & geser kembali tidak mengunduh lagi', r.x1.n > 0 && [r.x2, r.x4].every(nol), J([r.x1, r.x2, r.x3, r.x4])); ok('satelit: petak zoom tinggi yang tampil', wx.every(c => Math.abs(c[0] - zz * 12) <= 3), `z${zz} ${J(wx)}`);
  // memori penuh: petak terlama dilepas, tampilan tetap benar, tidak ada galat
  await w.evaluate(() => { const M = window.__mg; M.S.images.forEach((i, k) => { i.visible = k === 0; }); M.emit('images'); M.IMG.setTileLimit(48); }); let penuh = true; for (let i = 0; i < 5; i++) { const c = [C[0] - 250 + i * 110, C[1] - 80 + 30 * i]; await view(...c, 22); await settle(); const z = await benar(G, c, 22); if (!z.ok) penuh = false; } const s1 = await st(); ok('jatah memori penuh: yang terlama dilepas, tampilan tetap benar', penuh && s1.mb <= 60, J(s1));
  const s2 = await w.evaluate(async () => { const M = window.__mg; for (const i of M.S.images.slice()) M.IMG.removeImage(i.id); M.emit('images'); M.V.render(); await new Promise(r => setTimeout(r, 400)); return M.IMG.tileStats(); }); ok('citra dihapus: memorinya dilepas', s2.tiles === 0 && s2.mb === 0, J(s2));
  const e = errs.filter(x => !/Electron Security|gvt1|ERR_|Content-Security|swiftshader|GL Driver/i.test(x)); ok('tidak ada galat JavaScript', !e.length, e.slice(0, 3).join(' | '));
} catch (e) { if (e !== 'ukur') ok('Uji berjalan sampai akhir', false, e.stack || e); }
clearTimeout(hard); srv.close(); try { app.process().kill('SIGKILL'); } catch { } if (!UKUR) console.log(bad ? `\n${bad} GAGAL` : '\nSEMUA LULUS · ' + OUT); process.exit(bad ? 1 : 0);
