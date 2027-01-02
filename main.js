// MineGeo - proses utama Electron
const { app, BrowserWindow, ipcMain, dialog, shell, net } = require('electron');
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const fs = require('fs');
const lic = require('./lisensi');
const updater = require('./updater/updater');
const photogram = require('./photogram/photogram');
const survey = require('./survey/surveywin');
require('./dialogfolder').install(dialog, app);      // dialog mulai dari folder terakhir (Electron ≥ 43 tidak lagi mengingatnya)

// Kotak isian angka Chromium mengikuti bahasa Windows (Indonesia = koma). Dikunci ke en-GB: desimal titik, tanggal tetap hari/bulan/tahun.
app.commandLine.appendSwitch('lang', 'en-GB');
// Tanpa kartu grafis yang didukung (remote desktop, mesin virtual, driver lama) Chromium baru menolak WebGL. Cadangan perangkat lunak
// (SwiftShader) dihidupkan seperti dulu: lebih lambat, tetapi MineGeo tetap terbuka. Aman karena hanya halaman MineGeo sendiri yang dimuat.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

let win = null;
let licWin = null;
let forceClose = false;
let closeAck = false, closeTimer = null;   // jendela utama sudah menerima permintaan tutup?

function startupFile(argv) {
  const f = (argv || []).slice(1).find(a => /\.mgp$/i.test(a));
  return f && fs.existsSync(f) ? f : null;
}
let pendingFile = startupFile(process.argv);

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: 'MineGeo',
    backgroundColor: '#0b1220',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.maximize());

  win.on('close', (e) => {
    if (forceClose) return;
    e.preventDefault();
    closeAck = false;
    win.webContents.send('app:close-request');
    // jendela macet / gagal dimuat tidak akan menjawab: jangan sampai MineGeo hanya bisa ditutup lewat Task Manager
    clearTimeout(closeTimer);
    closeTimer = setTimeout(async () => {
      if (closeAck || forceClose || !win || win.isDestroyed()) return;
      const r = await dialog.showMessageBox(win, {
        type: 'warning', title: 'MineGeo', noLink: true, defaultId: 0, cancelId: 0, buttons: [photogram.tx('Tunggu', 'Wait'), photogram.tx('Tutup paksa', 'Force close')],
        message: photogram.tx('Jendela MineGeo tidak merespons.', 'The MineGeo window is not responding.'),
        detail: photogram.tx('Tunggu bila sedang menghitung data besar. Tutup paksa: perubahan yang belum disimpan hilang.', 'Wait if a large calculation is running. Force close: unsaved changes are lost.')
      });
      if (r.response !== 1 || closeAck || !win || win.isDestroyed()) return;
      if (await survey.beforeQuit(win) === 'cancel') return;
      if (await photogram.beforeQuit(win) === 'cancel') return;
      survey.close(); photogram.closeWindow(); if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy();
      forceClose = true; win.destroy();
    }, 8000);
  });

  // renderer jendela utama berhenti (crash / kehabisan memori): tawarkan muat ulang; proses lain (ODM, jendela foto) tidak terpengaruh
  const w0 = win;
  w0.webContents.on('render-process-gone', async (_e, d) => {
    if (d.reason === 'clean-exit' || forceClose || w0.isDestroyed()) return;
    const r = await dialog.showMessageBox(w0, {
      type: 'error', title: 'MineGeo', buttons: [photogram.tx('Muat ulang MineGeo', 'Reload MineGeo'), photogram.tx('Tutup MineGeo', 'Close MineGeo')], defaultId: 0, cancelId: 0, noLink: true,
      message: photogram.tx('Jendela utama MineGeo berhenti tak terduga.', 'The MineGeo main window stopped unexpectedly.'),
      detail: photogram.tx(`Alasan: ${d.reason}. Perubahan sejak penyimpanan terakhir mungkin hilang. Pengolahan foto udara (ODM) yang sedang berjalan tidak terpengaruh.`, `Reason: ${d.reason}. Changes since the last save may be lost. Aerial photo processing (ODM) that is running is not affected.`)
    });
    if (w0.isDestroyed()) return;
    if (r.response === 0) w0.webContents.reload();
    else { if (await survey.beforeQuit(w0) === 'cancel') return; if (await photogram.beforeQuit(w0) === 'cancel') return; survey.close(); photogram.closeWindow(); if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy(); forceClose = true; w0.close(); }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // DevTools (F12) untuk diagnosa
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      win.webContents.toggleDevTools();
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const f = startupFile(argv);
    if (!win && licWin) { if (licWin.isMinimized()) licWin.restore(); licWin.focus(); return; }
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (f) win.webContents.send('app:open-project', f);
    }
  });
  app.whenReady().then(mulaiAplikasi);
}

app.on('window-all-closed', () => app.quit());

// ---------- Lisensi ----------
let pesanLisensi = '';
function bukaJendelaLisensi(pesan) {
  pesanLisensi = pesan || '';
  if (licWin) { licWin.focus(); return; }
  licWin = new BrowserWindow({
    width: 480, height: 600, resizable: false, maximizable: false, fullscreenable: false,
    title: 'Aktivasi MineGeo', backgroundColor: '#0b1220', autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'lisensi-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  licWin.setMenu(null);
  licWin.loadFile(path.join(__dirname, 'src', 'lisensi.html'));
  licWin.on('closed', () => { licWin = null; });
}

// tutup aman untuk pemasangan pembaruan (pekerjaan sudah disimpan / dikonfirmasi di jendela utama)
function quitForUpdate() {
  forceClose = true;
  for (const w of BrowserWindow.getAllWindows()) { try { w.destroy(); } catch { } }
  app.quit();
}

function mulaiAplikasi() {
  updater.init({ quit: quitForUpdate });
  if (updater.selftestActive) { updater.runSelftest(); return; }
  photogram.init({ getMain: () => win, fileHold, netRequest: updater.netRequest, psEnv: updater.psEnv });
  survey.init({ getMain: () => win, tx: photogram.tx });
  const s = lic.statusLokal();
  if (!s.ok) { bukaJendelaLisensi(s.pesan); return; }
  createWindow();
  // cek ulang diam-diam (tiap 3 hari saat online); tidak pernah mengunci karena offline
  setTimeout(async () => {
    const alasan = await lic.cekUlang();
    if (!alasan) return;
    bukaJendelaLisensi(alasan);
    if (win) { forceClose = true; win.destroy(); win = null; forceClose = false; }
  }, 8000);
}

ipcMain.handle('lisensi:awal', async () => ({ pesan: pesanLisensi }));
ipcMain.handle('lisensi:aktifkan', async (_e, kode) => {
  const r = await lic.aktifkan(kode);
  if (r.ok) {
    setTimeout(() => {
      if (!win) createWindow();
      if (licWin) licWin.close();
    }, 900);
  }
  return r;
});
ipcMain.handle('lisensi:buka', async (_e, apa) => {
  const url = apa === 'wa'
    ? 'https://wa.me/6285706760859?text=' + encodeURIComponent('Halo Mine Software, saya butuh bantuan lisensi MineGeo.')
    : 'https://darma1999.github.io/website_ds/#minegeo';
  shell.openExternal(url);
});
ipcMain.handle('lisensi:keluar', async () => app.quit());
ipcMain.handle('lisensi:info', async () => {
  const st = lic.info();
  return st ? { key: st.key, name: st.name || '', exp: st.exp || '', free: !!st.free } : null;
});

// ---------- IPC ----------
const senderWin = (e) => (e && BrowserWindow.fromWebContents(e.sender)) || win;
const toFilters = (filters) => (filters && filters.length ? filters : [{ name: 'Semua file', extensions: ['*'] }]);

// .str / .dtm Surpac bisa berupa biner (bawaan Surpac 6.9+): diterjemahkan ke teks setara; berkas lain UTF-8 / UTF-16 (ber-BOM)
const SB = require('./surpacbin');
const bacaTeks = (p) => SB.decode(fs.readFileSync(p), p);

ipcMain.handle('file:open', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), {
    title: opts.title || 'Buka file',
    filters: toFilters(opts.filters),
    properties: opts.multi ? ['openFile', 'multiSelections'] : ['openFile']
  });
  if (r.canceled) return [];
  return r.filePaths.map(p => {
    const name = path.basename(p);
    try { return { path: p, name, text: bacaTeks(p) }; } catch (e) { if (!/\.(str|dtm)$/i.test(p) || e.code) throw fileErr(e, p); return { path: p, name, text: '', err: e.message }; } // satu berkas rusak tidak menggagalkan berkas lain
  });
});

// file biner (orthophoto, GeoTIFF)
ipcMain.handle('file:openBinary', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), { title: opts.title || 'Buka file', filters: toFilters(opts.filters), properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return { path: p, name: path.basename(p), data: fs.readFileSync(p) };
});
ipcMain.handle('file:readBinary', async (_e, p) => {
  if (!fs.existsSync(p)) return null;
  const st = fs.statSync(p);
  if (st.size > 1.9 * 1024 ** 3) return { path: p, name: path.basename(p), size: st.size, tooBig: true };
  return { path: p, name: path.basename(p), data: fs.readFileSync(p) };
});
// baca sebagian file (GeoTIFF besar dibaca per tile, tidak dimuat seluruhnya ke memori)
const fdCache = new Map(); // path -> { fd, t, n: pembacaan yang sedang berjalan, dead }
const fdDrop = (p, e) => { fdCache.delete(p); e.dead = true; if (!e.n) try { fs.closeSync(e.fd); } catch { } };   // ditutup sesudah pembacaan terakhir selesai
// berkas yang akan diganti tidak ditahan terbuka (Windows menolak mengganti berkas yang sedang dibuka): fileHold(p, false) … fileHold(p, true)
const noHold = new Set(), fKey = (p) => { const r = path.resolve(String(p)); return process.platform === 'win32' ? r.toLowerCase() : r; };
function fileHold(p, on) { if (on) { noHold.delete(fKey(p)); return; } noHold.add(fKey(p)); for (const [k, e] of [...fdCache]) if (fKey(k) === fKey(p)) fdDrop(k, e); }
function fdOpen(p) {
  let e = fdCache.get(p);
  // berkas diganti di tempat (ortofoto dipotong, DSM dibangun ulang) → dibuka ulang, bukan membaca berkas lama
  if (e) { let same = false; try { const a = fs.fstatSync(e.fd), b = fs.statSync(p); same = a.ino === b.ino && a.dev === b.dev; } catch { } if (!same) { fdDrop(p, e); e = null; } }
  if (!e) { e = { fd: fs.openSync(p, 'r'), t: 0, n: 0, dead: false }; fdCache.set(p, e); }
  e.t = Date.now(); e.n++;
  return e;
}
function fdDone(p, e) { e.n--; if (e.dead) { if (!e.n) try { fs.closeSync(e.fd); } catch { } } else if (noHold.has(fKey(p))) fdDrop(p, e); }
setInterval(() => { const now = Date.now(); for (const [p, e] of [...fdCache]) if (!e.n && now - e.t > 60000) fdDrop(p, e); }, 20000).unref?.();
ipcMain.handle('file:stat', async (_e, p) => {
  try { const st = fs.statSync(p); return { size: st.size, mtime: st.mtimeMs }; } catch { return null; }
});
ipcMain.handle('file:readRange', async (_e, p, offset, length) => {
  const e = fdOpen(p), fd = e.fd;
  try {
    const size = fs.fstatSync(fd).size;
    const len = Math.max(0, Math.min(length, size - offset));
    const buf = Buffer.allocUnsafe(len);
    let got = 0;
    while (got < len) { const n = await new Promise((res, rej) => fs.read(fd, buf, got, len - got, offset + got, (err, b) => err ? rej(err) : res(b))); if (!n) break; got += n; }
    return { data: got < len ? buf.subarray(0, got) : buf, size };
  } finally { fdDone(p, e); }
});
ipcMain.handle('file:pickPath', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), { title: opts.title || 'Pilih file', filters: toFilters(opts.filters), properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return { path: p, name: path.basename(p), size: fs.statSync(p).size };
});
ipcMain.handle('file:pickPaths', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), { title: opts.title || 'Pilih file', filters: toFilters(opts.filters), properties: opts.multi === false ? ['openFile'] : ['openFile', 'multiSelections'] });
  if (r.canceled) return [];
  return r.filePaths.map(p => ({ path: p, name: path.basename(p), size: fs.statSync(p).size }));
});
// ---------- CAD: DWG / DXF dibaca dengan LibreDWG (WebAssembly, GPL-3.0); cadangan: ODA File Converter ----------
let libre = null;
function libreBase() {
  const packed = path.join(process.resourcesPath || '', 'libredwg');
  return app.isPackaged && fs.existsSync(packed) ? packed : path.join(__dirname, 'node_modules', '@mlightcad', 'libredwg-web');
}
async function getLibre() {
  if (libre) return libre;
  const base = libreBase();
  const m = await import(require('url').pathToFileURL(path.join(base, 'dist', 'libredwg-web.js')).href);
  const lib = await m.LibreDwg.create(path.join(base, 'wasm') + path.sep);
  libre = { m, lib };
  return libre;
}
// hanya data yang dipakai MineGeo (tanpa xdata / objek internal) agar ringan dikirim ke jendela
function slimDb(db) {
  const strip = (e) => { if (!e || typeof e !== 'object') return e; const { xdata, ownerDictionaryHardId, reactors, ...r } = e; return r; };
  const safe = (o) => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'bigint' ? String(v) : v));
  return safe({
    header: { INSUNITS: db.header?.INSUNITS, ACADVER: db.header?.ACADVER },
    layers: (db.tables?.LAYER?.entries || []).map(l => ({ name: l.name, colorIndex: l.colorIndex, color: l.color, off: l.off, frozen: l.frozen })),
    blocks: (db.tables?.BLOCK_RECORD?.entries || []).map(b => ({ name: b.name, handle: b.handle, basePoint: b.basePoint, entities: (b.entities || []).map(strip) })),
    entities: (db.entities || []).map(strip)
  });
}
function findOda(custom) {
  const c = [];
  if (custom) c.push(custom);
  for (const root of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], 'C:\\Program Files', 'C:\\Program Files (x86)']) {
    if (!root) continue;
    const od = path.join(root, 'ODA');
    try { for (const d of fs.readdirSync(od).sort().reverse()) if (/ODAFileConverter/i.test(d)) c.push(path.join(od, d, 'ODAFileConverter.exe')); } catch { }
  }
  return c.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}
function odaToDxf(file, exe) {
  return new Promise((resolve) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-oda-'));
    const inDir = path.join(tmp, 'in'), outDir = path.join(tmp, 'out'); fs.mkdirSync(inDir); fs.mkdirSync(outDir);
    const name = 'gambar' + path.extname(file).toLowerCase();
    fs.copyFileSync(file, path.join(inDir, name));
    const done = (r) => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } resolve(r); };
    let ch; try { ch = spawn(exe, [inDir, outDir, 'ACAD2018', 'DXF', '0', '1', '*.DWG'], { windowsHide: true }); } catch (e) { return done({ ok: false, error: String(e) }); }
    const tm = setTimeout(() => { try { ch.kill(); } catch { } }, 180000);
    ch.on('error', (e) => { clearTimeout(tm); done({ ok: false, error: String(e) }); });
    ch.on('close', () => {
      clearTimeout(tm);
      const out = path.join(outDir, 'gambar.dxf');
      if (!fs.existsSync(out)) return done({ ok: false, error: 'ODA File Converter tidak menghasilkan DXF' });
      const sz = fs.statSync(out).size;
      if (sz > 450 * 1048576) { done({ ok: false, error: `DXF hasil ODA terlalu besar (${(sz / 1048576).toFixed(0)} MB) untuk dibaca sekaligus — bagi gambar per layer / area di CAD lalu impor bertahap` }); return; }
      done({ ok: true, text: fs.readFileSync(out, 'latin1') });
    });
  });
}
ipcMain.handle('cad:oda-find', async (_e, custom) => findOda(custom));
// DXF → DWG lewat ODA File Converter (LibreDWG tidak bisa menulis DWG)
function odaDxfToDwg(dxfText, outPath, exe, ver) {
  return new Promise((resolve) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-odaw-'));
    const inDir = path.join(tmp, 'in'), outDir = path.join(tmp, 'out'); fs.mkdirSync(inDir); fs.mkdirSync(outDir);
    fs.writeFileSync(path.join(inDir, 'gambar.dxf'), dxfText, 'latin1');
    const done = (r) => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } resolve(r); };
    let ch; try { ch = spawn(exe, [inDir, outDir, ver || 'ACAD2018', 'DWG', '0', '1', '*.DXF'], { windowsHide: true }); } catch (e) { return done({ ok: false, error: String(e) }); }
    const tm = setTimeout(() => { try { ch.kill(); } catch { } }, 180000);
    ch.on('error', (e) => { clearTimeout(tm); done({ ok: false, error: String(e) }); });
    ch.on('close', () => {
      clearTimeout(tm);
      const out = fs.readdirSync(outDir).find(f => /\.dwg$/i.test(f));
      if (!out) {
        const log = fs.readdirSync(outDir).find(f => /\.err$|\.log$/i.test(f));
        return done({ ok: false, error: 'ODA File Converter tidak menghasilkan DWG' + (log ? ': ' + fs.readFileSync(path.join(outDir, log), 'utf8').slice(0, 300) : '') });
      }
      try { fs.mkdirSync(path.dirname(outPath), { recursive: true }); fs.copyFileSync(path.join(outDir, out), outPath); done({ ok: true, path: outPath }); } catch (e) { done({ ok: false, error: String(e) }); }
    });
  });
}
ipcMain.handle('cad:write-dwg', async (_e, dxfText, outPath, opts = {}) => {
  const exe = findOda(opts.odaPath);
  if (!exe) return { ok: false, noOda: true, error: 'ODA File Converter tidak ditemukan' };
  return odaDxfToDwg(dxfText, outPath, exe, opts.version);
});
// HTML → PDF (laporan volume, plot peta) memakai mesin cetak Chromium bawaan Electron
ipcMain.handle('pdf:fromHtml', async (_e, html, outPath, opts = {}) => {
  let w, tmpHtml = null;
  try {
    w = new BrowserWindow({ show: false, width: 1240, height: 1754, webPreferences: { sandbox: true, javascript: false } });
    // HTML besar (peta + citra tertanam) lewat file sementara: URL data: dibatasi ~2 MB oleh Chromium
    if (html.length > 1500000) {
      tmpHtml = path.join(os.tmpdir(), 'minegeo-pdf-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.html');
      fs.writeFileSync(tmpHtml, html, 'utf8');
      await w.loadFile(tmpHtml);
    } else await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const buf = await w.webContents.printToPDF({ pageSize: opts.pageSize || 'A4', landscape: !!opts.landscape, printBackground: true, margins: opts.margins || { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 }, preferCSSPageSize: !!opts.cssPage });
    fs.writeFileSync(outPath, buf);
    return { ok: true, path: outPath, size: buf.length };
  } catch (e) { return { ok: false, error: String(e) }; }
  finally { try { w && w.destroy(); } catch { } if (tmpHtml) { try { fs.unlinkSync(tmpHtml); } catch { } } }
});
ipcMain.handle('file:pickDir', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), { title: opts.title || 'Pilih folder', defaultPath: opts.defaultPath, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});

const cadWorkers = new Set();
ipcMain.handle('cad:cancel', async () => { const n = cadWorkers.size; for (const w of cadWorkers) { try { w._cancel = true; w.terminate(); } catch { } } return n; });
ipcMain.handle('cad:read', async (_e, p, opts = {}) => {
  const ext = path.extname(p).toLowerCase();
  let err = null;
  const send = (stage, pct) => { try { _e.sender.send('cad:progress', { stage, pct, file: path.basename(p) }); } catch { } };
  if (!opts.forceOda) {
    // baca di worker thread: proses utama & jendela tetap responsif, memori worker bisa lebih besar, ada progres
    const r = await new Promise((resolve) => {
      let w;
      try { w = new Worker(path.join(__dirname, 'cadworker.js'), { workerData: { file: p, base: libreBase(), ext }, resourceLimits: { maxOldGenerationSizeMb: 8192 } }); }
      catch (e) { resolve({ ok: false, error: String(e) }); return; }
      cadWorkers.add(w);
      const lim = Math.max(1, +opts.timeoutMin || 20) * 60000;
      const tm = setTimeout(() => { resolve({ ok: false, error: `Membaca file melebihi ${Math.round(lim / 60000)} menit — dihentikan. Coba ODA File Converter atau bagi gambar.` }); w.terminate(); }, lim);
      w.on('exit', () => { clearTimeout(tm); cadWorkers.delete(w); });
      w.on('message', (m) => { if (m.type === 'progress') send(m.stage, m.pct); else if (m.type === 'done') { resolve({ ok: true, db: m.db }); w.terminate(); } else if (m.type === 'error') { resolve({ ok: false, error: m.error }); w.terminate(); } });
      w.on('error', (e) => resolve({ ok: false, error: /memory|heap/i.test(String(e)) ? 'Memori tidak cukup untuk membaca file ini (' + String(e) + ')' : String(e) }));
      w.on('exit', (c) => { if (c !== 0) resolve(w._cancel ? { ok: false, cancelled: true, error: 'Pembacaan DWG dibatalkan' } : { ok: false, error: 'Pembaca DWG berhenti (kode ' + c + ') — kemungkinan memori habis' }); });
    });
    if (r.ok) { send('Selesai', 100); return { ok: true, via: 'libredwg', db: r.db }; }
    send('Selesai', 100);
    if (r.cancelled) return { ok: false, cancelled: true, error: r.error };
    err = r.error;
  }
  if (ext === '.dwg') {
    const exe = findOda(opts.odaPath);
    if (exe) { send('Mengonversi lewat ODA File Converter…', 30); const r = await odaToDxf(p, exe); if (r.ok) return { ok: true, via: 'oda', dxfText: r.text, note: err }; return { ok: false, error: err, oda: r.error }; }
    return { ok: false, error: err, oda: 'ODA File Converter tidak ditemukan' };
  }
  return { ok: false, error: err };
});
// cache tekstur dasar citra besar (agar membuka ulang proyek cepat)
const cacheDir = (sub) => { const d = path.join(app.getPath('userData'), sub); fs.mkdirSync(d, { recursive: true }); return d; };
const keyFile = (sub, key) => path.join(cacheDir(sub), require('crypto').createHash('sha1').update(String(key)).digest('hex') + '.bin');
ipcMain.handle('imgcache:get', async (_e, key) => { try { return fs.readFileSync(keyFile('imgcache', key)); } catch { return null; } });
ipcMain.handle('imgcache:put', async (_e, key, data) => { try { fs.writeFileSync(keyFile('imgcache', key), Buffer.from(data)); return true; } catch { return false; } });
ipcMain.handle('file:exists', async (_e, p) => fs.existsSync(p));
ipcMain.handle('file:readText', async (_e, p) => (fs.existsSync(p) ? bacaTeks(p) : null));
ipcMain.handle('file:pick', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), { title: opts.title || 'Pilih file', filters: toFilters(opts.filters), properties: ['openFile'] });
  return r.canceled ? null : r.filePaths[0];
});
// unduh tile peta online (lewat proses utama: tanpa batasan CORS)
// - batas waktu per permintaan (tile yang macet tidak lagi menahan antrean)
// - coba ulang otomatis, cache di disk (tile yang sama tidak diunduh dua kali)
const TILE_MAX_AGE = 30 * 24 * 3600 * 1000;
const inflight = new Map();
async function fetchOnce(url, timeout) {
  const ac = new AbortController();
  const tm = setTimeout(() => ac.abort(), timeout);
  try {
    const res = await net.fetch(url, { headers: { 'User-Agent': 'MineGeo/1.0 (desktop survey app)', Accept: 'image/*,*/*' }, signal: ac.signal });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: Buffer.from(await res.arrayBuffer()) };
  } finally { clearTimeout(tm); }
}
async function netGet(url, opts = {}) {
  const useCache = opts.cache !== false;
  const f = useCache ? keyFile('tilecache', url) : null;
  if (f) { try { const st = fs.statSync(f); if (Date.now() - st.mtimeMs < TILE_MAX_AGE && st.size > 0) return { ok: true, data: fs.readFileSync(f), cached: true }; } catch { } }
  let last = null;
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetchOnce(url, opts.timeout || (a ? 20000 : 12000));
      if (r.ok) { if (f) fs.writeFile(f, r.data, () => { }); return r; }
      last = r;
      if (r.status && r.status >= 400 && r.status < 500 && r.status !== 429) return r; // tidak ada tile / ditolak: jangan diulang
    } catch (e) { last = { ok: false, error: e.name === 'AbortError' ? 'timeout' : String(e) }; }
    await new Promise(res => setTimeout(res, 400 * (a + 1)));
  }
  return last;
}
ipcMain.handle('net:get', async (_e, url, opts) => {
  if (inflight.has(url)) return inflight.get(url);
  const p = netGet(url, opts).finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
});
ipcMain.handle('net:cache-info', async () => {
  let n = 0, size = 0;
  try { const d = cacheDir('tilecache'); for (const f of fs.readdirSync(d)) { n++; size += fs.statSync(path.join(d, f)).size; } } catch { }
  return { n, size };
});
ipcMain.handle('net:cache-clear', async () => {
  for (const sub of ['tilecache', 'imgcache']) { try { const d = cacheDir(sub); for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f)); } catch { } }
  return true;
});
// jalankan script Python pengguna
ipcMain.handle('app:tool-path', async (_e, name) => {
  const cands = [path.join(process.resourcesPath || '', 'tools', name), path.join(__dirname, 'tools', name)];
  return cands.find(p => { try { return fs.existsSync(p); } catch { return false; } }) || null;
});

ipcMain.handle('py:run', async (_e, o = {}) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'minegeo-'));
  const outPath = path.join(tmp, 'output' + (o.outExt || '.csv'));
  const args = (o.args || []).map(a => String(a).replace('{input}', o.input || '').replace('{output}', outPath).replace('{tmp}', tmp));
  const tryRun = (exe) => new Promise((resolve) => {
    let out = '', err = '';
    let p;
    try { p = spawn(exe, [o.script, ...args], { cwd: path.dirname(o.script), windowsHide: false }); }
    catch (e) { resolve({ spawnError: String(e) }); return; }
    const timer = setTimeout(() => { try { p.kill(); } catch { } err += '\n[dihentikan: melewati batas waktu]'; }, (o.timeout || 600) * 1000);
    p.stdout.on('data', d => { out += d.toString(); });
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('error', e => { clearTimeout(timer); resolve({ spawnError: String(e) }); });
    p.on('close', code => { clearTimeout(timer); resolve({ code, stdout: out, stderr: err }); });
  });
  const exes = o.python ? [o.python] : (process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']);
  let r = null;
  for (const exe of exes) { r = await tryRun(exe); if (!r.spawnError) { r.exe = exe; break; } }
  if (r.spawnError) return { ok: false, error: 'Python tidak ditemukan. Pasang Python atau isi lokasi python.exe di pengaturan. (' + r.spawnError + ')' };
  const output = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : null;
  return { ok: r.code === 0, code: r.code, stdout: r.stdout, stderr: r.stderr, output, outPath, exe: r.exe };
});

// buka folder file (layer / DTM) di Explorer: file disorot bila masih ada; bila file sudah dipindah, folder induknya dibuka
ipcMain.handle('file:reveal', async (_e, p) => {
  try {
    if (!p || typeof p !== 'string') return { ok: false, err: 'tanpa path' };
    if (fs.existsSync(p)) { shell.showItemInFolder(p); return { ok: true, mode: 'file', path: p }; }
    const dir = path.dirname(p);
    if (fs.existsSync(dir)) { const err = await shell.openPath(dir); return { ok: !err, mode: 'folder', path: dir, err: err || null }; }
    return { ok: false, err: 'file & folder tidak ditemukan', path: p };
  } catch (e) { return { ok: false, err: e.message }; }
});
ipcMain.handle('file:read', async (_e, p) => {
  try { return { path: p, name: path.basename(p), text: bacaTeks(p) }; } catch (e) { throw fileErr(e, p); }
});

// tulis utuh lewat berkas sementara lalu ganti nama: disk penuh / listrik padam / crash di tengah penyimpanan tidak merusak file lama.
// Folder yang tidak mengizinkan file baru / ganti nama (mis. file dibuka program lain) → tulis langsung seperti biasa.
function writeSafe(target, data, enc) {
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.mgtmp-${process.pid}`);
  let had = false; try { had = fs.statSync(target).isFile(); } catch { }
  if (!had) { fs.writeFileSync(target, data, enc); return; }
  try {
    const real = fs.realpathSync(target);
    fs.writeFileSync(tmp, data, enc);
    fs.renameSync(tmp, real);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { }
    if (e.code === 'ENOSPC') throw e;
    fs.writeFileSync(target, data, enc);
  }
}
// pesan galat berkas yang bisa dimengerti pengguna (tanpa kode sistem)
function fileErr(e, p) {
  const n = path.basename(String(p || ''));
  const tx = photogram.tx;
  const m = {
    ENOSPC: tx(`Disk penuh — "${n}" tidak tersimpan (file lama tetap utuh)`, `Disk full — "${n}" was not saved (the previous file is intact)`),
    EACCES: tx(`Tidak ada izin untuk file "${n}"`, `No permission for the file "${n}"`),
    EPERM: tx(`"${n}" hanya-baca, dilindungi, atau sedang dibuka program lain`, `"${n}" is read-only, protected, or open in another program`),
    EBUSY: tx(`"${n}" sedang dibuka program lain`, `"${n}" is open in another program`),
    EROFS: tx(`Lokasi "${n}" hanya-baca`, `The location of "${n}" is read-only`),
    ENOENT: tx(`Folder / file "${n}" tidak ditemukan`, `Folder / file "${n}" was not found`)
  }[e && e.code];
  return new Error(m || (e && e.message) || String(e));
}
ipcMain.handle('file:save', async (_e, opts = {}) => {
  let target = opts.path;
  if (!target) {
    const r = await dialog.showSaveDialog(senderWin(_e), {
      title: opts.title || 'Simpan file',
      defaultPath: opts.defaultPath || 'untitled',
      filters: toFilters(opts.filters)
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  if (opts.pickOnly) return target;
  try {
    if (opts.base64) writeSafe(target, Buffer.from(opts.base64, 'base64'));
    else writeSafe(target, opts.text ?? '', 'utf8');
  } catch (e) { throw fileErr(e, target); }
  return target;
});

// tulis file pendamping (mis. .shx, .dbf untuk shapefile) di samping file utama
ipcMain.handle('file:siblings', async (_e, base, files = []) => {
  const stem = base.replace(/\.[^.\\/]+$/, '');
  const out = [];
  for (const f of files) {
    const p = (f.full ? base : stem) + f.ext;       // full: ditambahkan di belakang nama lengkap (peta.jpg.aux.xml)
    // berkas pendamping citra: .prj milik Shapefile bernama sama tidak ditimpa / dihapus; text null = hapus yang basi (milik citra lama)
    if (f.prj && fs.existsSync(p) && ['.shp', ...(f.text === null ? ['.dxf', '.dwg'] : [])].some(x => fs.existsSync(stem + x))) continue;
    if (f.text === null) { if (/^\.(tfw|jgw|pgw|prj|aux\.xml|ovr)$/.test(f.ext)) { try { fs.rmSync(p, { force: true }); } catch { } } continue; }
    try { if (f.base64) writeSafe(p, Buffer.from(f.base64, 'base64')); else writeSafe(p, f.text ?? '', 'utf8'); } catch (e) { throw fileErr(e, p); }
    out.push(p);
  }
  return out;
});

ipcMain.handle('app:confirm', async (_e, opts = {}) => {
  const r = await dialog.showMessageBox(senderWin(_e), {
    type: opts.type || 'question',
    buttons: opts.buttons || ['Ya', 'Batal'],
    defaultId: 0,
    cancelId: (opts.buttons || ['Ya', 'Batal']).length - 1,
    title: 'MineGeo',
    message: opts.message || '',
    detail: opts.detail || ''
  });
  return r.response;
});

ipcMain.handle('app:startup-file', () => {
  const f = pendingFile;
  pendingFile = null;
  return f;
});

ipcMain.handle('app:version', () => app.getVersion());

// ---------- jendela Foto Udara (overlay desain di foto drone) ----------
let overlayWin = null;
ipcMain.handle('overlay:open', async () => {
  if (overlayWin && !overlayWin.isDestroyed()) { if (overlayWin.isMinimized()) overlayWin.restore(); overlayWin.focus(); return true; }
  overlayWin = new BrowserWindow({
    width: 1400, height: 880, minWidth: 900, minHeight: 560, title: 'MineGeo — Foto Udara', backgroundColor: '#0b1220',
    icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  overlayWin.setMenu(null);
  overlayWin.loadFile(path.join(__dirname, 'src', 'overlay.html'));
  overlayWin.on('closed', () => { overlayWin = null; if (win && !win.isDestroyed()) win.webContents.send('overlay:closed'); });
  return true;
});
ipcMain.on('overlay:ready', () => { if (win) win.webContents.send('overlay:ready'); });
ipcMain.on('overlay:data', (_e, d) => { if (overlayWin && !overlayWin.isDestroyed()) overlayWin.webContents.send('overlay:data', d); });
ipcMain.on('overlay:state', (_e, s) => { if (win) win.webContents.send('overlay:state', s); });
ipcMain.on('overlay:request-point', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); win.webContents.send('overlay:request-point'); } });
ipcMain.on('overlay:point', (_e, p) => { if (overlayWin && !overlayWin.isDestroyed()) { overlayWin.webContents.send('overlay:point', p); overlayWin.focus(); } });

ipcMain.on('app:close-ack', () => { closeAck = true; });
ipcMain.on('app:force-close', async () => {
  // pengolahan foto udara (ODM) masih berjalan? tanya: biarkan di latar belakang / hentikan / batal
  if (await survey.beforeQuit(win) === 'cancel') return;
  if (await photogram.beforeQuit(win) === 'cancel') return;
  survey.close(); photogram.closeWindow();
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy();
  forceClose = true;
  if (win) win.close();
});
