// MineGeo Survey — tampilan daftar project: dipakai di layar awal, tombol Buka, dan saat memilih sesi untuk digabung.
import * as R from './svrecent.js';
import { message, esc, toast } from './ui.js';
import { t as tr, trS, dateLoc } from './i18n.js';

const mainRecent = () => { try { const L = JSON.parse(localStorage.getItem('mg-recent') || '[]'); return Array.isArray(L) ? L : []; } catch { return []; } };
export const load = async (sv) => (sv?.projects ? R.rows(localStorage, await sv.projects({ paths: R.list(localStorage).map(r => r.path), dirs: R.scanDirs(localStorage, mainRecent()) })) : []);
const when = (t) => (t ? new Date(t).toLocaleString(dateLoc(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
// K = { ico(kind), name(kind) } dari survey.js; multi = bisa dicentang beberapa
function rowHTML(r, K, { multi, on, open }) {
  const k = R.kindId(r), s = r.miss ? [tr('Berkas tidak ditemukan. Mungkin dipindah, diganti nama, atau dihapus.')] : r.bad ? [tr('Berkas tidak bisa dibaca')] : [tr(r.ses ? 'Gabungan {n} sesi' : K.name(k), { n: r.ses }), r.nSet ? tr('{n} berdiri alat', { n: r.nSet }) : '', r.nObs ? tr('{n} bidikan', { n: r.nObs }) : '', r.nLv ? tr('{n} slag', { n: r.nLv }) : '', r.nBm ? tr('{n} titik diketahui', { n: r.nBm }) : ''].filter(Boolean), no = r.miss || r.bad;
  return `<div class="pj${no ? ' miss' : ''}${on ? ' on' : ''}" data-p="${esc(r.path)}" title="${esc(r.path)}" data-noi18n>${multi ? `<input type="checkbox" ${on ? 'checked' : ''} ${no ? 'disabled' : ''} aria-label="${esc(r.name)}">` : ''}<button class="pj-m" ${no ? 'disabled' : ''}>${K.ico(k)}<span><b>${esc(r.name)}</b>${open && R.same(open, r.path) ? ` <em>${esc(tr('sedang terbuka'))}</em>` : ''}<small>${esc(s.join(' · '))}</small><small class="pj-d">${esc(R.dirOf(r.path))}</small></span><time>${esc(when(r.t))}</time></button><button class="btn pj-x" data-rm="1" title="${esc(tr('Hapus dari daftar. Berkasnya tidak dihapus.'))}" aria-label="${esc(tr('Hapus dari daftar. Berkasnya tidak dihapus.'))}">✕</button></div>`;
}
// kotak daftar yang mengurus dirinya sendiri: cari, hapus dari daftar, cari di folder lain
export function projBox(sv, K, { multi = false, open = '', pre = null, onOpen = () => { }, onLoad = () => { } } = {}) {
  const e = document.createElement('div'); e.className = 'sv-pj'; let L = pre, q = ''; const sel = new Set();
  e.innerHTML = `<div class="pj-h"><input type="search" placeholder="${esc(tr('Cari nama project atau folder'))}" aria-label="${esc(tr('Cari nama project atau folder'))}"><button class="btn" data-pf="1" title="${esc(tr('Cari project Survey di dalam satu folder beserta isinya, lalu tambahkan ke daftar ini'))}">${esc(tr('Cari di folder…'))}</button></div><div class="pj-l"></div>`; const box = e.querySelector('.pj-l'), inp = e.querySelector('input');
  const draw = () => { const V = (L || []).filter(r => R.match(r, q)); inp.hidden = !L || L.length < 6; box.innerHTML = L == null ? `<p class="nt">${esc(tr('Mencari project…'))}</p>` : V.length ? V.map(r => rowHTML(r, K, { multi, open, on: sel.has(r.path) })).join('') : `<p class="nt">${esc(L.length ? tr('Tidak ada project yang cocok dengan pencarian.') : tr('Belum ada project yang ditemukan. Project yang disimpan atau dibuka akan muncul di sini.'))}</p>`; };
  const fill = async () => { try { L = await load(sv); } catch (x) { L = []; toast(trS(x.message), 'error'); } draw(); onLoad(L); return L; };
  inp.addEventListener('input', () => { q = inp.value; draw(); });
  e.addEventListener('click', async (x) => {
    if (x.target.closest('[data-pf]')) { const n = (L || []).length, d = await sv.pickDir({ title: tr('Folder yang berisi project Survey') }); if (!d) return; R.addDir(localStorage, d); L = null; draw(); await fill(); toast(L.length > n ? tr('{n} project baru ditemukan', { n: L.length - n }) : tr('Tidak ada project baru di folder itu'), L.length > n ? 'ok' : 'info'); return; }
    const r = x.target.closest('[data-p]'), p = r && r.dataset.p; if (!p) return; if (x.target.closest('[data-rm]')) { R.drop(localStorage, p); sel.delete(p); L = L.filter(z => z.path !== p); draw(); onLoad(L); return; }
    if (r.classList.contains('miss')) return; if (multi) { if (sel.has(p)) sel.delete(p); else sel.add(p); draw(); } else if (x.target.closest('.pj-m')) onOpen(p);
  });
  draw(); if (!pre) fill(); return { el: e, fill, sel: () => [...sel] };
}
// dialog pilih project → [path…], 'file' = pilih lewat jendela berkas, null = batal
export async function projDialog(sv, K, { multi = false, open = '', title = '' } = {}) {
  if (!sv?.projects) return 'file'; const pre = await Promise.race([load(sv).catch(() => []), new Promise(r => setTimeout(() => r(null), 700))]); if (pre && !pre.length) return 'file'; let close = null, got = null; const b = projBox(sv, K, { multi, open, pre, onOpen: (p) => { got = [p]; close(); } }); close = () => b.el.closest('.modal')?.querySelector('.x')?.click();
  const r = await message(title, '', { body: b.el, wide: true, buttons: [{ label: tr('Batal'), value: '', cancel: true }, { label: tr('Pilih berkas lain…'), value: 'file', ...(multi ? {} : { primary: true }) }, ...(multi ? [{ label: tr('Tambahkan yang dicentang'), primary: true, onClick: () => { got = b.sel(); if (got.length) return 'ok'; toast(tr('Centang dulu project yang mau ditambahkan'), 'warn'); return undefined; } }] : [])] });
  return got && got.length && r !== 'file' ? got : r === 'file' ? 'file' : null;
}
