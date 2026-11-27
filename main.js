// MineGeo - proses utama Electron
const { app, BrowserWindow, ipcMain, dialog, shell, net } = require('electron');
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');

let win = null;
let forceClose = false;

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
    win.webContents.send('app:close-request');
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
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (f) win.webContents.send('app:open-project', f);
    }
  });
  app.whenReady().then(createWindow);
}

app.on('window-all-closed', () => app.quit());

// ---------- IPC ----------
const senderWin = (e) => (e && BrowserWindow.fromWebContents(e.sender)) || win;
const toFilters = (filters) => (filters && filters.length ? filters : [{ name: 'Semua file', extensions: ['*'] }]);

ipcMain.handle('file:open', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), {
    title: opts.title || 'Buka file',
    filters: toFilters(opts.filters),
    properties: opts.multi ? ['openFile', 'multiSelections'] : ['openFile']
  });
  if (r.canceled) return [];
  return r.filePaths.map(p => ({
    path: p,
    name: path.basename(p),
    text: fs.readFileSync(p, 'utf8')
  }));
});

// file biner (orthophoto, GeoTIFF)
ipcMain.handle('file:openBinary', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), { title: opts.title || 'Buka file', filters: toFilters(opts.filters), properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return { path: p, name: path.basename(p), data: fs.readFileSync(p) };
});
ipcMain.handle('file:readBinary', async (_e, p) => (fs.existsSync(p) ? { path: p, name: path.basename(p), data: fs.readFileSync(p) } : null));
ipcMain.handle('file:exists', async (_e, p) => fs.existsSync(p));
ipcMain.handle('file:readText', async (_e, p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null));
ipcMain.handle('file:pick', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(senderWin(_e), { title: opts.title || 'Pilih file', filters: toFilters(opts.filters), properties: ['openFile'] });
  return r.canceled ? null : r.filePaths[0];
});
// unduh tile peta online (lewat proses utama: tanpa batasan CORS)
ipcMain.handle('net:get', async (_e, url) => {
  try {
    const res = await net.fetch(url, { headers: { 'User-Agent': 'MineGeo/1.0 (desktop survey app)' } });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: Buffer.from(await res.arrayBuffer()) };
  } catch (e) { return { ok: false, error: String(e) }; }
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

ipcMain.handle('file:read', async (_e, p) => {
  return { path: p, name: path.basename(p), text: fs.readFileSync(p, 'utf8') };
});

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
  if (opts.base64) fs.writeFileSync(target, Buffer.from(opts.base64, 'base64'));
  else fs.writeFileSync(target, opts.text ?? '', 'utf8');
  return target;
});

// tulis file pendamping (mis. .shx, .dbf untuk shapefile) di samping file utama
ipcMain.handle('file:siblings', async (_e, base, files = []) => {
  const stem = base.replace(/\.[^.\\/]+$/, '');
  const out = [];
  for (const f of files) {
    const p = stem + f.ext;
    if (f.base64) fs.writeFileSync(p, Buffer.from(f.base64, 'base64')); else fs.writeFileSync(p, f.text ?? '', 'utf8');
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

ipcMain.on('app:force-close', () => {
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy();
  forceClose = true;
  if (win) win.close();
});
