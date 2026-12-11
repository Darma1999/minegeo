// MineGeo - Software Update Center (jendela Pengaturan → Pembaruan Perangkat Lunak)
// Logika pembaruan ada di proses utama (updater/updater.js); modul ini hanya menampilkan status & tombol.
import { message, toast, esc } from './ui.js';
import { numLoc } from './i18n.js';

const api = (typeof window !== 'undefined' && window.mg) || null;
const U = api && api.update;
let last = null, dlgBody = null, confirmSave = null;

const LABEL = {
  idle: ['Belum diperiksa', 'Idle'], checking: ['Memeriksa pembaruan…', 'Checking'], 'up-to-date': ['MineGeo sudah versi terbaru', 'Up to date'],
  available: ['Pembaruan tersedia', 'Update available'], downloading: ['Mengunduh pembaruan…', 'Downloading'], paused: ['Unduhan dijeda', 'Download paused'],
  verifying: ['Memverifikasi paket…', 'Verifying package'], ready: ['Siap dipasang', 'Ready to install'], installing: ['Memasang pembaruan…', 'Installing'],
  restarting: ['Memulai ulang MineGeo…', 'Restarting MineGeo'], success: ['Pembaruan berhasil', 'Update successful'], failed: ['Pembaruan gagal', 'Update failed']
};
const ICON = { checking: '⟳', 'up-to-date': '✔', available: '⬆', downloading: '⬇', paused: '⏸', verifying: '🛡', ready: '✔', installing: '⚙', restarting: '↻', success: '✔', failed: '✖', idle: '•' };
const PHASE = { check: 'saat memeriksa', download: 'saat mengunduh', verify: 'saat verifikasi', install: 'saat memasang' };

const nf = (v, d = 1) => Number(v).toLocaleString(numLoc(), { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtBytes = (b) => b == null ? '-' : b >= 1073741824 ? nf(b / 1073741824, 2) + ' GB' : b >= 1048576 ? nf(b / 1048576, 1) + ' MB' : b >= 1024 ? nf(b / 1024, 0) + ' KB' : b + ' B';
export const fmtSpeed = (b) => !b ? '-' : fmtBytes(b) + '/dtk';
export const fmtEta = (s) => s == null || !isFinite(s) ? '-' : s >= 3600 ? `${Math.floor(s / 3600)} j ${Math.floor(s % 3600 / 60)} m` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fmtDate = (iso) => { if (!iso) return 'belum pernah'; const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString(numLoc(), { dateStyle: 'medium', timeStyle: 'short' }); };
// catatan rilis: markdown sederhana (judul, butir, tebal)
export function notesHtml(md) {
  if (!md || !md.trim()) return '<p class="muted">Tidak ada catatan rilis.</p>';
  const out = []; let ul = false;
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
  for (const raw of md.split(/\r?\n/)) {
    const l = raw.trim();
    const li = /^[-*•]\s+(.*)$/.exec(l);
    if (li) { if (!ul) { out.push('<ul>'); ul = true; } out.push('<li>' + inline(li[1]) + '</li>'); continue; }
    if (ul) { out.push('</ul>'); ul = false; }
    const h = /^#{1,4}\s+(.*)$/.exec(l);
    if (h) out.push('<h4>' + inline(h[1]) + '</h4>'); else if (l) out.push('<p>' + inline(l) + '</p>');
  }
  if (ul) out.push('</ul>');
  return out.join('');
}

function render(s) {
  if (!dlgBody) return;
  if (!s) { dlgBody.innerHTML = '<p class="muted">Memuat status pembaruan…</p>'; return; }
  const [lb, en] = LABEL[s.state] || [s.state, s.state];
  const L = s.latest, p = s.progress;
  const showBar = ['downloading', 'paused', 'verifying'].includes(s.state) && p;
  const btn = (act, label, primary) => `<button class="btn ${primary ? 'primary' : ''}" data-ua="${act}">${label}</button>`;
  let btns = '';
  switch (s.state) {
    case 'available': btns = btn('download', 'Unduh Sekarang', 1) + btn('later', 'Unduh Nanti') + btn('check', 'Periksa Ulang'); break;
    case 'downloading': btns = btn('pause', 'Jeda') + btn('cancel', 'Batal'); break;
    case 'paused': btns = btn('download', 'Lanjutkan', 1) + btn('cancel', 'Batal'); break;
    case 'ready': btns = s.canInstall ? btn('install', 'Pasang &amp; Mulai Ulang', 1) + btn('close', 'Nanti') + btn('cancel', 'Hapus Paket') : btn('cancel', 'Hapus Paket'); break;
    case 'failed':
      btns = s.errorPhase === 'download' ? btn('download', 'Coba Lagi', 1) + btn('cancel', 'Batal') : s.errorPhase === 'verify' ? btn('download', 'Unduh Ulang', 1) + btn('check', 'Periksa Pembaruan')
        : s.errorPhase === 'install' && L ? (s.hasPackage ? btn('install', 'Coba Lagi', 1) : btn('download', 'Coba Lagi', 1)) + btn('manual', s.hasPackage ? 'Pasang Manual (installer biasa)' : 'Unduh Manual') + btn('log', 'Buka Log') : btn('check', 'Coba Lagi', 1); break;
    case 'checking': case 'verifying': case 'installing': case 'restarting': btns = ''; break;
    default: btns = btn('check', 'Periksa Pembaruan', 1);
  }
  const v = s.verify;
  dlgBody.innerHTML = `
  <div class="updc">
    <div class="updc-head">
      <div class="updc-logo"></div>
      <div><h3>MineGeo</h3><div class="muted small">Software Update Center</div></div>
    </div>
    <table class="rep updc-ver">
      <tr><td>Versi terpasang</td><td><b>${esc(s.current)}</b></td></tr>
      <tr><td>Versi terbaru</td><td>${L ? `<b>${esc(L.version)}</b>${L.releaseDate ? ` <span class="muted small">(${esc(fmtDate(L.releaseDate))})</span>` : ''}` : s.state === 'up-to-date' ? esc(s.current) : '—'}</td></tr>
      <tr><td>Status</td><td><span class="updc-st st-${esc(s.state)}" title="${esc(en)}">${ICON[s.state] || ''} ${esc(lb)}</span></td></tr>
      <tr><td>Terakhir diperiksa</td><td>${esc(fmtDate(s.lastCheck))}</td></tr>
      ${L ? `<tr><td>Paket</td><td>${esc(L.name)} • ${fmtBytes(L.size)} • Windows ${esc(s.arch)}</td></tr>` : ''}
    </table>
    ${s.state === 'failed' ? `<div class="updc-err">✖ Gagal ${esc(PHASE[s.errorPhase] || '')}: ${esc(s.error)}</div>` : ''}
    ${s.state === 'failed' && s.errorPhase === 'install' ? `<div class="muted small updc-manual">Cara lain: <b>${s.hasPackage ? 'Pasang Manual' : 'Unduh Manual'}</b> ${s.hasPackage ? 'menjalankan installer yang sudah diunduh &amp; terverifikasi seperti biasa (wizard), MineGeo ditutup dulu' : `membuka halaman unduhan (${esc(s.releasesPage || '')})`}. Pasang di folder yang sama — proyek, pengaturan &amp; lisensi tetap aman.</div>` : ''}
    ${showBar ? `<div class="updc-bar"><i style="width:${Math.max(0, Math.min(100, p.percent || 0)).toFixed(1)}%"></i></div>
      <div class="updc-prog"><b>${nf(p.percent || 0, 1)} %</b> • ${fmtBytes(p.transferred)} dari ${fmtBytes(p.total)}${s.state === 'downloading' ? ` • ${fmtSpeed(p.speed)} • sisa ${fmtEta(p.eta)}` : ''}</div>` : ''}
    ${s.state === 'downloading' ? '<div class="muted small">Unduhan tetap berjalan di latar belakang bila jendela ini ditutup — Anda bisa terus bekerja.</div>' : ''}
    ${s.state === 'ready' && v ? `<div class="updc-ok">🛡 Paket terverifikasi • SHA-256 <code title="${esc(v.sha256)}">${esc(v.sha256.slice(0, 16))}…</code> cocok<br><span class="small">Tanda tangan installer: ${esc(v.signature)} • Tanda tangan manifest: ${esc(v.manifestSig)}</span></div>` : ''}
    ${s.state === 'ready' && !s.canInstall ? '<div class="muted small">Pemasangan otomatis hanya untuk MineGeo hasil instalasi di Windows.</div>' : ''}
    ${s.state === 'ready' && s.canInstall ? '<div class="muted small">Saat dipasang: pekerjaan yang belum disimpan ditawarkan untuk disimpan, MineGeo ditutup, versi baru dipasang di folder yang sama (pengaturan, data &amp; shortcut tetap), lalu MineGeo dibuka kembali otomatis. Bila gagal, versi lama dipulihkan.</div>' : ''}
    <div class="updc-btns">${btns}</div>
    ${L ? `<div class="updc-notes"><div class="muted small">Catatan rilis ${esc(L.version)}</div>${notesHtml(L.notes)}</div>` : ''}
    <label class="frow check"><input type="checkbox" data-ua="auto" ${s.autoCheck ? 'checked' : ''}> Periksa pembaruan otomatis saat MineGeo dibuka</label>
    <details class="updc-more"><summary>Detail teknis</summary>
      <table class="rep">
        <tr><td>Sumber</td><td>${esc(s.source)}</td></tr>
        <tr><td>Folder program</td><td>${esc(s.folders.app)}</td></tr>
        <tr><td>Folder data pengguna</td><td>${esc(s.folders.userData)} <span class="muted small">(tidak diubah installer; dicadangkan sebelum memasang)</span></td></tr>
        <tr><td>Folder updater</td><td>${esc(s.folders.updater)} <span class="muted small">(unduhan, cadangan rollback, log)</span></td></tr>
      </table>
    </details>
  </div>`;
}

async function act(a, el) {
  if (!U) return;
  try {
    if (a === 'check') render(await U.check());
    else if (a === 'download') render(await U.download());
    else if (a === 'pause') render(await U.pause());
    else if (a === 'cancel') render(await U.cancel());
    else if (a === 'later') { await U.later(); toast('Pembaruan akan diingatkan lagi besok. Unduh kapan saja dari Pengaturan → Pembaruan Perangkat Lunak.'); closeDlg(); }
    else if (a === 'auto') render(await U.set({ autoCheck: el.checked }));
    else if (a === 'close') closeDlg();
    else if (a === 'install') await installFlow();
    else if (a === 'manual') await manualFlow();
    else if (a === 'log') await U.openLog();
  } catch (e) { toast(String(e.message || e), 'error'); }
}
async function installFlow() {
  const s = last; if (!s || !s.latest) return;
  const ok = await message('Pasang pembaruan MineGeo', `<p>MineGeo <b>${esc(s.current)}</b> akan diperbarui ke <b>${esc(s.latest.version)}</b>.</p>
    <ul><li>Pekerjaan yang belum disimpan akan ditawarkan untuk disimpan lebih dulu.</li>
    <li>MineGeo ditutup, versi baru dipasang di folder yang sama, lalu MineGeo dibuka kembali otomatis.</li>
    <li>Proyek, layer, DTM, pengaturan &amp; lisensi tidak diubah; pengaturan dicadangkan dulu.</li>
    <li>Bila Windows meminta izin administrator (UAC), pilih <b>Yes</b>. Bila pemasangan gagal, versi lama dipulihkan.</li></ul>`,
    { buttons: [{ label: 'Batal', value: null }, { label: 'Simpan & Pasang Sekarang', primary: true, value: true }] });
  if (!ok) return;
  if (confirmSave && !(await confirmSave())) { toast('Pemasangan dibatalkan — pekerjaan belum disimpan'); return; }
  const r = await U.install();
  if (!r || !r.ok) toast('Pemasangan tidak dapat dimulai: ' + ((r && r.error) || 'kesalahan tidak dikenal'), 'error');
}
async function manualFlow() {
  const s = last; if (!s) return;
  if (s.hasPackage) {
    const ok = await message('Pasang manual', `<p>Installer MineGeo <b>${esc(s.latest ? s.latest.version : '')}</b> yang sudah diunduh &amp; terverifikasi akan dijalankan seperti biasa, lalu MineGeo ditutup.</p>
      <ul><li>Ikuti wizard installer; pilih folder instalasi yang sama (bawaan).</li><li>Proyek, pengaturan &amp; lisensi tidak diubah.</li><li>Bila Windows meminta izin administrator (UAC), pilih <b>Yes</b>.</li></ul>`,
      { buttons: [{ label: 'Batal', value: null }, { label: 'Simpan & Jalankan Installer', primary: true, value: true }] });
    if (!ok) return;
    if (confirmSave && !(await confirmSave())) { toast('Dibatalkan — pekerjaan belum disimpan'); return; }
  }
  const r = await U.manual();
  if (!r || !r.ok) toast('Pasang manual gagal: ' + ((r && r.error) || 'kesalahan tidak dikenal'), 'error');
  else if (r.mode === 'browser') toast('Halaman unduhan dibuka di browser — unduh MineGeo-Setup lalu jalankan.');
}
function closeDlg() { const m = dlgBody && dlgBody.closest('.modal-back'); if (m) m.querySelector('.x')?.click(); }

export async function openUpdateCenter() {
  if (dlgBody && document.body.contains(dlgBody)) { dlgBody.closest('.modal-back').style.zIndex = '9999'; return; }
  const body = document.createElement('div');
  dlgBody = body;
  if (!U) { body.innerHTML = '<p>Software Update Center hanya tersedia di aplikasi desktop MineGeo (Windows).</p>'; }
  else {
    render(last);
    body.addEventListener('click', (e) => { const b = e.target.closest('button[data-ua]'); if (b) act(b.dataset.ua, b); });
    body.addEventListener('change', (e) => { const c = e.target.closest('input[data-ua]'); if (c) act(c.dataset.ua, c); });
    U.get().then(s => { last = s; render(s); if (s.state === 'idle' || (s.state === 'up-to-date' && Date.now() - Date.parse(s.lastCheck || 0) > 600000)) act('check'); });
  }
  await message('Pembaruan Perangkat Lunak', '', { body, wide: true, buttons: [{ label: 'Tutup', primary: true, value: true }] });
  dlgBody = null;
}

let shownKey = null;
function showResult(r) {
  const key = r.at + '|' + r.to + '|' + r.status;
  if (shownKey === key) return; shownKey = key;
  const ok = r.status === 'success';
  message(ok ? 'Pembaruan berhasil' : 'Pembaruan gagal', ok
    ? `<p>✔ MineGeo berhasil diperbarui dari <b>${esc(r.from)}</b> ke <b>${esc(r.to)}</b>.</p><p class="muted small">Proyek, pengaturan dan lisensi tetap. Cadangan pengaturan sebelum pembaruan disimpan di folder updater.</p>`
    : `<p>✖ Pembaruan ke <b>${esc(r.to)}</b> tidak berhasil.</p><p>${esc(r.message)}</p><p class="muted small">MineGeo yang berjalan sekarang: versi ${esc(r.runningVersion)}. Data dan pengaturan Anda tidak diubah. Coba lagi dari Pengaturan → Pembaruan Perangkat Lunak.</p>`);
  U.ack().then(s => { last = s; render(s); });
}

// dipanggil sekali saat aplikasi mulai
export function initUpdates(opts = {}) {
  confirmSave = opts.confirmSave || null;
  if (!U) return;
  U.onStatus((s) => {
    last = s; render(s);
    if (s.notice && !(dlgBody && document.body.contains(dlgBody))) {
      if (s.notice.kind === 'available') toast(`MineGeo ${s.notice.version} tersedia — buka Pengaturan → Pembaruan Perangkat Lunak`);
      if (s.notice.kind === 'ready') toast(`Pembaruan MineGeo ${s.notice.version} sudah diunduh & terverifikasi — siap dipasang (Pengaturan → Pembaruan Perangkat Lunak)`);
    }
    if (s.lastResult) showResult(s.lastResult);
  });
  U.get().then(s => { last = s; if (s.lastResult) showResult(s.lastResult); }).catch(() => { });
}
