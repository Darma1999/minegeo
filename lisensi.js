// MineGeo — lisensi (proses utama Electron)
// - Aktivasi butuh internet sekali; setelah itu MineGeo bisa dipakai offline.
// - Saat online, lisensi dicek ulang diam-diam tiap 3 hari. Bila dinonaktifkan,
//   kedaluwarsa, atau dipindah ke laptop lain, MineGeo kembali meminta kode.
// - Gangguan jaringan TIDAK pernah mengunci aplikasi.
const { app, net } = require('electron');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const API = 'https://script.google.com/macros/s/AKfycbxvWq2TDIHSs9rasyh9V6lA6HcfmHAL3LY2TkC0D-w7fjzu11G8ZjDouKiorK4a4wzp/exec';
const PRODUK = 'MineGeo';
const CEK_ULANG_MS = 3 * 24 * 3600 * 1000;
const KODE_GAGAL_KERAS = ['NOT_FOUND', 'WRONG_PRODUCT', 'INACTIVE', 'EXPIRED', 'NOT_ACTIVATED'];

const fileLisensi = () => path.join(app.getPath('userData'), 'license.json');

function baca() {
  try { return JSON.parse(fs.readFileSync(fileLisensi(), 'utf8')); } catch { return null; }
}
function tulis(o) {
  try {
    if (o) fs.writeFileSync(fileLisensi(), JSON.stringify(o, null, 2));
    else fs.rmSync(fileLisensi(), { force: true });
  } catch { /* abaikan */ }
}

let _id = null;
/** ID perangkat: MachineGuid Windows (tetap walau MineGeo di-install ulang), di-hash. */
function idPerangkat() {
  if (_id) return _id;
  let bahan = '';
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      const m = out.match(/MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]+)/);
      if (m) bahan = 'guid:' + m[1].toLowerCase();
    } catch { /* lanjut ke cadangan */ }
  }
  if (!bahan) {
    const mac = Object.values(os.networkInterfaces()).flat().find(n => n && !n.internal && n.mac && n.mac !== '00:00:00:00:00:00');
    bahan = 'host:' + os.hostname() + '|' + (mac ? mac.mac : '') + '|' + os.platform();
  }
  _id = 'WIN-' + crypto.createHash('sha256').update(bahan).digest('hex').slice(0, 32);
  return _id;
}

async function panggil(action, key) {
  const q = new URLSearchParams({ action, key, deviceId: idPerangkat(), product: PRODUK, deviceName: os.hostname() });
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await net.fetch(API + '?' + q.toString(), { signal: ctl.signal, redirect: 'follow' });
    return await r.json();
  } finally { clearTimeout(t); }
}

const formatKode = (k) => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16).replace(/(.{4})(?=.)/g, '$1-');

/** Status lokal: { ok, st, pesan } — tanpa internet. */
function statusLokal() {
  const st = baca();
  if (!st || !st.key) return { ok: false, st: null, pesan: '' };
  if (st.exp && Date.now() > new Date(st.exp).getTime()) {
    tulis(null);
    return { ok: false, st: null, pesan: 'Masa berlaku lisensi sudah habis. Hubungi kami untuk memperpanjang.' };
  }
  return { ok: true, st, pesan: '' };
}

async function aktifkan(kode) {
  const key = formatKode(kode);
  if (!/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(key)) return { ok: false, error: 'Format kode: XXXX-XXXX-XXXX-XXXX (16 huruf/angka).' };
  try {
    const r = await panggil('activate', key);
    if (r && r.ok) {
      tulis({ key, product: r.product, name: r.name || '', exp: r.expiresAt || '', free: !!r.free, at: Date.now(), chk: Date.now() });
      return { ok: true, name: r.name || '' };
    }
    return { ok: false, error: (r && r.error) || 'Kode tidak dapat diaktifkan.' };
  } catch {
    return { ok: false, error: 'Gagal terhubung ke server lisensi. Periksa internet lalu coba lagi.' };
  }
}

/** Cek ulang berkala. Mengembalikan pesan bila lisensi harus dicabut, selain itu null. */
async function cekUlang() {
  const st = baca();
  if (!st || Date.now() - (st.chk || 0) < CEK_ULANG_MS) return null;
  try {
    const r = await panggil('check', st.key);
    if (r && r.ok) { st.chk = Date.now(); st.exp = r.expiresAt || ''; st.name = r.name || st.name; tulis(st); return null; }
    if (r && KODE_GAGAL_KERAS.includes(r.code)) { tulis(null); return r.error || 'Lisensi tidak berlaku lagi.'; }
  } catch { /* offline / server sibuk: tetap boleh dipakai */ }
  return null;
}

module.exports = { statusLokal, aktifkan, cekUlang, info: baca, idPerangkat, formatKode };
