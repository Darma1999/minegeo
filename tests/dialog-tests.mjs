// Folder terakhir dialog Buka / Simpan (dialogfolder.js) + berkas inti yang diperiksa installer & updater.
import { createRequire } from 'module'; import fs from 'fs'; import os from 'os'; import path from 'path';
const require = createRequire(import.meta.url), D = require('../dialogfolder.js');

export default async function ({ sec, checkTrue }) {
  sec('96. Folder terakhir dialog dan berkas inti Electron');
  const B = path.join(os.tmpdir(), 'mg dlg'), j = (...a) => path.join(B, ...a);
  checkTrue('Tanpa defaultPath → folder terakhir; hanya nama → folder terakhir + nama', D.withFolder({}, B).defaultPath === B && D.withFolder({ defaultPath: 'peta.tif' }, B).defaultPath === j('peta.tif'));
  checkTrue('defaultPath berisi folder dipakai apa adanya (juga gaya Windows)', D.withFolder({ defaultPath: 'D:\\Tambang\\a.mgp' }, B).defaultPath === 'D:\\Tambang\\a.mgp' && D.withFolder({ defaultPath: '/data/a.mgp' }, B).defaultPath === '/data/a.mgp');
  checkTrue('Folder hasil: dari berkas, banyak berkas, folder, batal', D.folderOf({ filePath: j('x', 'a.tif') }) === j('x') && D.folderOf({ filePaths: [j('y', 'a'), j('y', 'b')] }, { properties: ['openFile'] }) === j('y') && D.folderOf({ filePaths: [j('z')] }, { properties: ['openDirectory'] }) === j('z') && D.folderOf({ canceled: true, filePaths: [] }) === null && D.folderOf({ canceled: true, filePath: '' }) === null);
  // dialog & app tiruan: dua sesi, folder dihapus
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-dlg-')), doc = path.join(ud, 'Documents'), pr = path.join(ud, 'proyek'); fs.mkdirSync(doc); fs.mkdirSync(pr);
  const app = { getPath: (k) => (k === 'documents' ? doc : ud) }, sesi = () => { const log = [], d = { balas: null, showOpenDialog: async (...a) => { log.push(a); return d.balas; }, showSaveDialog: async (...a) => { log.push(a); return d.balas; } }; D.install(d, app); return { d, log }; };
  const a = sesi(); a.d.balas = { canceled: false, filePaths: [path.join(pr, 'a.str')] }; await a.d.showOpenDialog('jendela', { title: 'x', properties: ['openFile'] }); a.d.balas = { canceled: true }; await a.d.showSaveDialog('jendela', { defaultPath: 'hasil.tif' });
  checkTrue('Pertama kali: Documents; sesudahnya folder yang dipakai; jendela induk tetap diteruskan', a.log[0][0] === 'jendela' && a.log[0][1].defaultPath === doc && a.log[0][1].title === 'x' && a.log[1][1].defaultPath === path.join(pr, 'hasil.tif'));
  await new Promise(r => setTimeout(r, 80)); const b = sesi(); b.d.balas = { canceled: true, filePaths: [] }; await b.d.showOpenDialog({}); fs.rmSync(pr, { recursive: true }); await b.d.showOpenDialog({});
  checkTrue('Diingat setelah MineGeo ditutup; folder yang sudah tidak ada → Documents', b.log[0][0].defaultPath === pr && b.log[1][0].defaultPath === doc); fs.rmSync(ud, { recursive: true });
  const P = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')), nsh = fs.readFileSync(new URL('../build/installer.nsh', import.meta.url), 'utf8');
  checkTrue('dialogfolder.js ikut dipaketkan', P.build.files.includes('dialogfolder.js'));
  checkTrue('Installer tidak memeriksa berkas yang tidak ada lagi di Electron ≥ 44', !/mgCheck "lib(EGL|GLESv2)\.dll"/.test(nsh) && /mgCheck "ffmpeg\.dll"/.test(nsh) && /^\d/.test(P.devDependencies.electron));
}
