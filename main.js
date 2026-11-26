// MineGeo - proses utama Electron
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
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
const toFilters = (filters) => (filters && filters.length ? filters : [{ name: 'Semua file', extensions: ['*'] }]);

ipcMain.handle('file:open', async (_e, opts = {}) => {
  const r = await dialog.showOpenDialog(win, {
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

ipcMain.handle('file:read', async (_e, p) => {
  return { path: p, name: path.basename(p), text: fs.readFileSync(p, 'utf8') };
});

ipcMain.handle('file:save', async (_e, opts = {}) => {
  let target = opts.path;
  if (!target) {
    const r = await dialog.showSaveDialog(win, {
      title: opts.title || 'Simpan file',
      defaultPath: opts.defaultPath || 'untitled',
      filters: toFilters(opts.filters)
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  if (opts.base64) fs.writeFileSync(target, Buffer.from(opts.base64, 'base64'));
  else fs.writeFileSync(target, opts.text ?? '', 'utf8');
  return target;
});

ipcMain.handle('app:confirm', async (_e, opts = {}) => {
  const r = await dialog.showMessageBox(win, {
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

ipcMain.on('app:force-close', () => {
  forceClose = true;
  if (win) win.close();
});
