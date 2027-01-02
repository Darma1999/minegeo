// Uji format angka di Electron: selalu titik desimal, apa pun Region Windows-nya ("English (Indonesia)" = koma).
// 1. alur "Edit titik": tampil, ketik koma, ▲▼   2. semua perintah menu, jendela Survey, ODM, dan foto udara dibuka: tidak ada angka berkoma
//   node tests/e2e/kotak-angka.mjs [--out <folder>] [--lang en] [--koma] [--bagian 1/3] (bagian = sebagian perintah; boleh dijalankan bersamaan)     (Linux: lewat xvfb-run; --koma = wajib dijalankan di Windows ber-Region koma)
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), { _electron: electron } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..'), IS_WIN = process.platform === 'win32', arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-angka-')), OUT = path.resolve(arg('--out', path.join(T, 'laporan'))), HOME = path.join(T, 'home'), lang = arg('--lang', 'id'); fs.mkdirSync(OUT, { recursive: true });
const env = { ...process.env, MINEGEO_PG_HOME: path.join(T, 'odm') }; if (IS_WIN) { env.APPDATA = path.join(HOME, 'AppData', 'Roaming'); env.LOCALAPPDATA = path.join(HOME, 'AppData', 'Local'); } else { env.HOME = HOME; delete env.XDG_CONFIG_HOME; delete env.XDG_CACHE_HOME; }
const PROF = path.join(T, 'profil'); fs.mkdirSync(PROF, { recursive: true }); fs.writeFileSync(path.join(PROF, 'license.json'), JSON.stringify({ key: 'UJIO-TOMA-TISO-DM00', name: 'uji', chk: Date.now(), at: Date.now() }));
const upd = IS_WIN ? path.join(env.LOCALAPPDATA, 'MineGeo-Updater') : path.join(HOME, '.cache', 'MineGeo-Updater'); fs.mkdirSync(upd, { recursive: true }); fs.writeFileSync(path.join(upd, 'state.json'), JSON.stringify({ autoCheck: false }));
let bad = 0, n = 0; const ok = (nm, c, x = '') => { n++; if (!c) bad++; console.log(`${c ? 'LULUS' : 'GAGAL'}  ${nm}${x !== '' ? '  — ' + x : ''}`); }, sleep = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (f, ms, label) => { const t0 = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('waktu habis: ' + label); await sleep(100); } };

// teks yang benar-benar tergambar di kotak angka (pohon aksesibilitas), juga untuk kotak bawaan Chromium yang nilainya selalu bertitik di JavaScript
const [PART, PARTS] = arg('--bagian', '1/1').split('/').map(Number);
const drawn = async (page) => { const c = await page.context().newCDPSession(page); const { nodes } = await c.send('Accessibility.getFullAXTree'); await c.detach(); const M = new Map(nodes.map(x => [x.nodeId, x])), txt = (x) => (x.role?.value === 'StaticText' ? String(x.name?.value ?? '') : (x.childIds || []).map(i => M.get(i)).filter(Boolean).map(txt).join('')); return nodes.filter(x => /spinbutton|textbox/i.test(x.role?.value)).map(txt).filter(Boolean); };
// angka berkoma di layar + kotak angka bawaan yang tersisa. "1, 2" / "1,2,3" = daftar, bukan desimal
const audit = (page) => page.evaluate(() => {
  const out = [], rx = /(^|[^\d,.])-?\d+,\d+(?![\d,])/, vis = (e) => e.getClientRects().length > 0, V = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  document.querySelectorAll('input[type=number]').forEach(e => out.push('kotak bawaan: ' + (e.id || e.outerHTML.slice(0, 90))));
  document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file])').forEach(e => { if (vis(e) && (rx.test(V.get.call(e)) || (e.hasAttribute('data-num') && /,/.test(e.placeholder)))) out.push('isian: ' + V.get.call(e) + e.placeholder); });
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode, p = t.parentElement; if (!p || /SCRIPT|STYLE|KBD|CODE/.test(p.tagName) || !rx.test(t.data) || !vis(p)) continue; out.push('teks: ' + t.data.trim().slice(0, 90)); }
  return { out: [...new Set(out)], n: document.querySelectorAll('input[data-num]').length };
});

const errs = [], app = await electron.launch({ executablePath: require(path.join(ROOT, 'node_modules', 'electron')), args: [...(IS_WIN ? [] : ['--no-sandbox']), '--user-data-dir=' + PROF, ROOT], cwd: ROOT, env });
const hard = setTimeout(() => { console.log('GAGAL  batas waktu uji'); app.process().kill('SIGKILL'); process.exit(1); }, 600000);
let code = 1, w; try {
  w = await until(() => app.windows().find(x => /index\.html/.test(x.url())), 60000, 'jendela utama'); await w.waitForFunction(() => window.__mg, null, { timeout: 60000 }); w.on('pageerror', e => errs.push(String(e)));
  await app.evaluate(({ BrowserWindow, dialog, shell }) => { const q = BrowserWindow.getAllWindows().find(x => /index/.test(x.webContents.getURL())); q.unmaximize(); q.setSize(1500, 900); dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); dialog.showSaveDialog = async () => ({ canceled: true }); dialog.showMessageBox = async () => ({ response: 1 }); shell.openExternal = async () => { }; });
  await w.evaluate((l) => { localStorage.setItem('mg-lang', l); localStorage.setItem('mg-theme', 'dark'); localStorage.setItem('mg-sv-more', '1'); }, lang); await w.reload(); await w.waitForFunction(() => window.__mg, null, { timeout: 60000 }); await sleep(500);
  const ev = (f, a) => w.evaluate(f, a), modal = '.modal-back .modal', raw = (q) => q.evaluate(e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get.call(e));

  // ---- 0. pembanding: kotak angka bawaan Chromium di komputer ini
  const id0 = await app.evaluate(async ({ BrowserWindow }) => { const q = new BrowserWindow({ show: false }); await q.loadURL('data:text/html,<title>banding</title><input type=number step=any value=539870.916>'); return q.id; });
  const cmp = await until(() => app.windows().find(x => /banding/.test(x.url())), 10000, 'halaman pembanding'), nat = (await drawn(cmp)).join(); const loc = await app.evaluate(({ app }) => [app.getLocale(), app.getSystemLocale()].join(' / '));
  console.log(`info   kotak bawaan Chromium menggambar "${nat}" (bahasa aplikasi / Region: ${loc})`); if (process.argv.includes('--koma')) ok('Komputer uji ber-Region koma: masalah di kotak bawaan terulang', nat === '539870,916', nat);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.fromId(i).destroy(), id0);

  // ---- 1. Edit titik
  await ev(() => { const { S, V, emit } = window.__mg, l = S.project.layers[0], a = (type, sn, closed, pts) => { const id = S.project.nextId++; l.items.push({ id, type, sn, closed, pts }); return { layerId: l.id, itemId: id }; };
    l.name = 'Topo'; const p = a('points', 300, false, [[539870.916, 35181.51, 25.263, 'BM1']]); for (let k = 0; k < 6; k++) { const q = []; for (let i = 0; i < 40; i++) { const r = 60.25 + 22.4 * k, t = i / 40 * 2 * Math.PI; q.push([539900.125 + r * Math.cos(t), 35200.75 + r * Math.sin(t) * 0.8, 100.5 + 5.25 * k, '']); } a('line', k + 1, true, q); } S.sel = [p]; emit('changed'); emit('sel'); });
  await until(() => w.locator('#props').getByText('539870').count(), 8000, 'Properti titik'); await w.locator('#props tr').filter({ hasText: '539870' }).first().click(); if (!(await w.locator(modal).count())) await w.locator('#props tr').filter({ hasText: '539870' }).first().dblclick(); await w.waitForSelector(modal);
  const box = (i) => w.locator(modal + ' input').nth(i), d1 = await drawn(w); await w.screenshot({ path: path.join(OUT, `01-edit-titik-${lang}.png`) });
  ok('Edit titik: koordinat tergambar dengan titik', ['539870.916', '35181.510', '25.263'].every(x => d1.some(y => +y === +x && !/,/.test(y))), d1.join(' | '));
  ok('… isi kotak pertama langsung terpilih, siap diketik', await box(0).evaluate(e => document.activeElement === e && e.selectionStart === 0 && e.selectionEnd > 5));
  await w.keyboard.type('539871,25'); await w.keyboard.press('Tab'); await w.keyboard.type('35182.5'); await w.keyboard.press('Tab'); await w.keyboard.press('ArrowUp'); ok('… koma yang diketik menjadi titik, panah atas menaikkan Z', (await raw(box(0))) === '539871.25' && +(await raw(box(2))) > 25.263, [await raw(box(0)), await raw(box(1)), await raw(box(2))].join(' | '));
  await box(2).fill('30.125'); await w.locator(modal + ' .modal-foot .btn.primary').click(); await until(async () => !(await w.locator(modal).count()), 8000, 'dialog tertutup'); { const p = await ev(() => window.__mg.S.project.layers[0].items[0].pts[0].slice(0, 3)); ok('… tersimpan tepat', p.join() === '539871.25,35182.5,30.125', p.join()); }

  // ---- 2. semua perintah
  const J = (t) => { if (process.env.RINCI) console.log('  ', t, Date.now() % 1e6); }; J('dtm');
  await ev(() => { window.__mg.run('dtm-new'); }); await w.waitForSelector(modal); J('dialog'); await w.locator(modal + ' .modal-foot .btn.primary').last().click(); await until(() => ev(() => window.__mg.S.project.dtms.length === 1), 15000, 'DTM'); await w.keyboard.press('Escape');
  const src = fs.readFileSync(path.join(ROOT, 'src/js/app.js'), 'utf8'), skip = /^(quit|new$|open$|survey|odm|photo|update|py|pystudio|lang|palette|sat|v-|undo|redo|erase|cut|del|hide|clean|help|dtm-x)/;
  const cmds = [...new Set([...src.matchAll(/^ {2}\[\[[^\]]*\], '([\w-]+)'/gm), ...src.matchAll(/\bcmd: '([\w-]+)'/g)].map(m => m[1]))].filter(c => !skip.test(c)).filter((_, i) => i % PARTS === PART - 1), found = [], slow = [], block = []; let most = 0, seen = 0, dlg = 0;
  // tutup dengan cara pengguna (Esc / ✕); dialog yang tersisa membuat perintah berikutnya ditolak, dan itu dihitung sebagai kegagalan uji
  const open = () => w.locator('.modal-back, .ds-root').count(), clean = async () => { for (let i = 0; i < 6 && await open(); i++) { if (i < 3 || !(await ev(() => { const q = [...document.querySelectorAll('.modal-back, .ds-root')].pop(), b = q && [...q.querySelectorAll('button')].find(x => /^(✕|×|Batal|Cancel|Tutup|Close)/.test(x.textContent.trim()) || /close|tutup/i.test(x.className + x.title)); if (b) b.click(); return !!b; }))) await w.keyboard.press('Escape'); await sleep(80); } await ev(() => document.querySelectorAll('.toast').forEach(x => x.remove())); };
  const snap0 = await ev(() => JSON.stringify(window.__mg.S.project.layers[0].items));
  for (const c of cmds) { const t0 = Date.now();
    await ev(({ c, s }) => { const { S, run, emit } = window.__mg, l = S.project.layers[0]; if (!l || l.items.length < 7) { S.project.layers[0].items = JSON.parse(s); } S.sel = l.items.slice(1, 3).map(i => ({ layerId: l.id, itemId: i.id })); emit('sel'); Promise.resolve().then(() => run(c)).catch(() => { }); }, { c, s: snap0 }); await sleep(90);
    if (await ev(() => [...document.querySelectorAll('.toast, #toast > *')].some(x => /Selesaikan atau tutup dialog|Finish or close/.test(x.textContent)))) block.push(c); const r = await audit(w); most = Math.max(most, r.n); seen += r.n; if (await w.locator('.modal-back').count()) dlg++; for (const x of r.out) found.push(`${c}: ${x}`); await clean(); { const d = Date.now() - t0; if (process.env.RINCI) console.log('  ', c, d); if (d > 2500) slow.push(`${c} ${d} ms`); }
  }
  await ev(() => window.__mg.run('tool-select')); const uq = [...new Set(found.map(x => x.replace(/^[\w-]+: /, '')))];
  ok(`${cmds.length} perintah dijalankan (${dlg} dialog): tidak ada angka berkoma`, !found.length && dlg > 30 / PARTS && most > 5, uq.length ? uq.slice(0, 12).join(' ¦ ') + ' ← ' + found[0].split(':')[0] : `${seen} kotak angka diperiksa`);

  ok('Tidak ada perintah yang tertahan dialog sebelumnya', !block.length, block.slice(0, 8).join(', '));
  if (slow.length) console.log('info   lambat: ' + slow.join(', '));

  // ---- 3. jendela Survey
  if (PART === 1) {
  console.log('info   jendela: ' + app.windows().map(x => x.url().split('/').pop()).join(', ')); await ev(() => { window.__mg.run('survey'); }); const s = await until(() => app.windows().find(x => /survey\.html/.test(x.url())), 20000, 'jendela Survey'); s.on('pageerror', e => errs.push(String(e))); await s.waitForFunction(() => window.__sv, null, { timeout: 20000 }); await sleep(300);
  await s.locator('button').filter({ hasText: /^(Contoh|Examples?) ▾/ }).click(); await s.locator('.ctxmenu .dd-item').first().click(); await until(() => s.evaluate(() => window.__sv.P.obs.length > 0), 8000, 'contoh Survey');
  { const f = []; let k = 0; for (const t of ['data', 'ikat', 'hitung', 'report', 'cek', 'poligon', 'ls', 'level', 'kal', 'sim', 'set']) { await s.evaluate(t => window.__sv.go(t), t); await sleep(250); await s.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; })); await sleep(50); const r = await audit(s); k += r.n; f.push(...r.out.map(x => t + ': ' + x)); } await s.screenshot({ path: path.join(OUT, `02-survey-${lang}.png`) }); ok('Survey, 11 tab: tidak ada angka berkoma', !f.length && k > 5, f.length ? f.slice(0, 8).join(' ¦ ') : `${k} kotak angka`); }

  // ---- 4. Pengolah Foto Udara dan jendela foto
  await ev(() => { window.__mg.run('odm'); }); const o = await until(() => app.windows().find(x => /photo\.html/.test(x.url())), 20000, 'jendela ODM'); o.on('pageerror', e => errs.push(String(e))); await o.waitForFunction(() => window.__pg, null, { timeout: 20000 }); await sleep(500);
  { const f = []; let k = 0; for (const a of ['', 'new', 'cloud', 'opts', 'odm', 'install']) { if (a) { const b = o.locator(`[data-a="${a}"]:visible`).first(); if (!(await b.count())) continue; await b.click().catch(() => { }); await sleep(400); } const r = await audit(o); k = Math.max(k, r.n); f.push(...r.out.map(x => a + ': ' + x)); } await o.screenshot({ path: path.join(OUT, `03-odm-${lang}.png`) }); ok('Pengolah Foto Udara: tidak ada angka berkoma', !f.length, f.length ? f.slice(0, 8).join(' ¦ ') : `${k} kotak angka`); }
  await ev(() => { window.__mg.run('photo'); }); const q = await until(() => app.windows().find(x => /overlay\.html/.test(x.url())), 20000, 'jendela foto'); await q.waitForFunction(() => window.__ov, null, { timeout: 20000 }); await sleep(300); { const r = await audit(q); ok('Overlay foto: tidak ada angka berkoma', !r.out.length, r.out.length ? r.out.slice(0, 8).join(' ¦ ') : `${r.n} kotak angka`); }
  }
  ok('Tidak ada galat JavaScript', !errs.length, errs.slice(0, 4).join(' ¦ ')); code = bad ? 1 : 0;
} catch (e) { console.log('GAGAL  ' + (e && e.stack || e)); try { await w.screenshot({ path: path.join(OUT, 'galat.png') }); } catch { } }
console.log(code ? `ADA YANG GAGAL (${bad})` : `SEMUA LULUS (${n}) · ${OUT}`); clearTimeout(hard); try { app.process().kill('SIGKILL'); } catch { } try { fs.rmSync(T, { recursive: true, force: true }); } catch { } process.exit(code);
