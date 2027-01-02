// MineGeo — jendela Survey (poligon, resection, waterpass): proses renderer terpisah dari jendela utama.
// Data survey hidup di berkasnya sendiri (.mgs) dan salinan otomatis di userData; peta utama hanya tersentuh saat
// pengguna menekan "Kirim ke peta" (diterima src/js/svimport.js sebagai layer baru).
const { BrowserWindow, dialog, ipcMain, shell, app } = require('electron');
const fs = require('fs');
const path = require('path');
const SF = require('./svfiles.js');
const APPDIR = path.join(__dirname, '..');
let win = null, getMain = () => null, tx = (a) => a, inited = false, forced = false, req = 0;
const waits = new Map();
const autoFile = () => path.join(app.getPath('userData'), 'survey', 'otomatis.json');
const writeSafe = (p, d) => { fs.mkdirSync(path.dirname(p), { recursive: true }); const t = p + '.tmp' + process.pid; fs.writeFileSync(t, d); try { fs.renameSync(t, p); } catch (e) { try { fs.copyFileSync(t, p); } finally { try { fs.unlinkSync(t); } catch { } } } };

function open() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); return true; }
  forced = false;
  win = new BrowserWindow({
    width: 1380, height: 880, minWidth: 980, minHeight: 600, title: 'MineGeo — Survey', backgroundColor: '#0b1220', icon: path.join(APPDIR, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(APPDIR, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  const w = win; w.setMenu(null); w.loadFile(path.join(APPDIR, 'src', 'survey.html'));
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.key === 'F12') w.webContents.toggleDevTools(); });
  w.webContents.on('render-process-gone', async (_e, d) => {
    if (d.reason === 'clean-exit' || w.isDestroyed()) return;
    const r = await dialog.showMessageBox(w, { type: 'warning', title: 'MineGeo Survey', noLink: true, defaultId: 0, cancelId: 1, buttons: [tx('Buka ulang jendela', 'Reopen window'), tx('Tutup jendela', 'Close window')], message: tx('Jendela Survey berhenti tak terduga.', 'The Survey window stopped unexpectedly.'), detail: tx('Data survey terakhir tersimpan otomatis. Jendela utama MineGeo tidak terpengaruh.', 'The latest survey data was saved automatically. The MineGeo main window is not affected.') });
    if (w.isDestroyed()) return; if (r.response === 0) w.webContents.reload(); else { forced = true; w.destroy(); }
  });
  w.on('close', (e) => { if (forced || w.webContents.isCrashed()) return; e.preventDefault(); w.webContents.send('sv:close-request'); });
  w.on('closed', () => { if (win === w) win = null; });
  return true;
}
// dipanggil sebelum MineGeo ditutup: 'ok' = lanjut, 'cancel' = batal
async function beforeQuit(parent) {
  if (!win || win.isDestroyed() || win.webContents.isCrashed()) return 'ok';
  let dirty = false; try { dirty = await Promise.race([win.webContents.executeJavaScript('window.__svDirty ? window.__svDirty() : false'), new Promise(r => setTimeout(() => r(false), 1500))]); } catch { }
  if (!dirty) return 'ok';
  const r = await dialog.showMessageBox(parent && !parent.isDestroyed() ? parent : win, { type: 'question', title: 'MineGeo', noLink: true, defaultId: 0, cancelId: 1, buttons: [tx('Tutup (tersimpan otomatis)', 'Close (auto-saved)'), tx('Batal', 'Cancel')], message: tx('Proyek Survey belum disimpan ke berkas.', 'The Survey project has not been saved to a file.'), detail: tx('Data survey tetap ada di salinan otomatis dan ditawarkan lagi saat jendela Survey dibuka.', 'The survey data stays in the automatic copy and is offered again when the Survey window is opened.') });
  return r.response === 0 ? 'ok' : 'cancel';
}
function close() { forced = true; if (win && !win.isDestroyed()) win.destroy(); win = null; }

function init(o = {}) {
  if (inited) return; inited = true; getMain = o.getMain || getMain; tx = o.tx || tx;
  const own = (e) => { if (!win || win.isDestroyed() || e.sender !== win.webContents) throw new Error('Perintah ini hanya untuk jendela Survey'); };
  ipcMain.handle('sv:open', async () => open());
  ipcMain.handle('sv:close', async (e) => { own(e); forced = true; win.close(); return true; });
  ipcMain.handle('sv:pick', async (e, q = {}) => {
    own(e); const r = await dialog.showOpenDialog(win, { title: q.title, properties: q.multi ? ['openFile', 'multiSelections'] : ['openFile'], filters: q.filters || [{ name: '*', extensions: ['*'] }] }); if (r.canceled) return [];
    return r.filePaths.map(p => { const st = fs.statSync(p); if (st.size > 200e6) throw new Error(tx(`"${path.basename(p)}" terlalu besar (batas 200 MB)`, `"${path.basename(p)}" is too large (limit 200 MB)`)); return { path: p, name: path.basename(p), data: fs.readFileSync(p) }; });
  });
  // daftar project: yang pernah dibuka + yang ada di folder project dan folder umum pengguna (hanya dibaca)
  ipcMain.handle('sv:projects', async (e, q = {}) => {
    own(e); const home = process.env.MINEGEO_SV_NOHOME ? [] : ['documents', 'desktop', 'downloads'].map(k => { try { return app.getPath(k); } catch { return null; } });
    return SF.projects({ paths: Array.isArray(q.paths) ? q.paths : [], dirs: [...(Array.isArray(q.dirs) ? q.dirs : []), ...home.filter(Boolean)] });
  });
  ipcMain.handle('sv:pick-dir', async (e, q = {}) => { own(e); const r = await dialog.showOpenDialog(win, { title: q.title, properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
  ipcMain.handle('sv:read', async (e, p) => { own(e); return { path: p, name: path.basename(p), data: fs.readFileSync(p) }; });
  ipcMain.handle('sv:auto-save', async (e, t) => { own(e); writeSafe(autoFile(), String(t)); return true; });
  ipcMain.handle('sv:auto-load', async (e) => { own(e); try { return fs.readFileSync(autoFile(), 'utf8'); } catch { return null; } });
  ipcMain.handle('sv:auto-clear', async (e) => { own(e); try { fs.unlinkSync(autoFile()); } catch { } return true; });
  ipcMain.handle('sv:to-map', async (e, d) => {
    own(e); const m = getMain(); if (!m || m.isDestroyed() || m.webContents.isCrashed()) throw new Error(tx('Jendela utama MineGeo tidak tersedia', 'The MineGeo main window is not available')); const id = ++req;
    return new Promise((res) => { const t = setTimeout(() => { waits.delete(id); res({ ok: false, later: true, text: '' }); }, 8000); waits.set(id, (r) => { clearTimeout(t); waits.delete(id); res(r); }); m.webContents.send('sv:import', { ...d, reqId: id }); });
  });
  ipcMain.on('sv:import-done', (_e, r) => { const f = waits.get(r && r.reqId); if (f) f(r); else if (win && !win.isDestroyed()) win.webContents.send('sv:notice', r); });
  ipcMain.handle('sv:from-map', async (e) => {
    own(e); const m = getMain(); if (!m || m.isDestroyed() || m.webContents.isCrashed()) throw new Error(tx('Jendela utama MineGeo tidak tersedia', 'The MineGeo main window is not available')); const id = ++req;
    return new Promise((res) => { const t = setTimeout(() => { waits.delete(id); res(null); }, 8000); waits.set(id, (r) => { clearTimeout(t); waits.delete(id); res(r); }); m.webContents.send('sv:ask-points', { reqId: id }); });
  });
  ipcMain.handle('sv:reveal', async (e, p) => { own(e); shell.showItemInFolder(p); return true; });
}
module.exports = { init, open, close, beforeQuit };
