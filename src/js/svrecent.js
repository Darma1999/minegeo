// MineGeo Survey — daftar project yang pernah dikerjakan: disimpan di komputer ini (localStorage) sebagai lokasi berkas + waktu.
// Isi ringkasnya selalu dibaca dari berkasnya sendiri, jadi tidak pernah basi. Modul murni (penyimpanan disuntikkan).
export const KEY = 'mg-sv-recent', DIRS = 'mg-sv-dirs', HIDE = 'mg-sv-hide';
export const same = (a, b) => norm(a) === norm(b);
export const norm = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
export const dirOf = (p) => { const s = String(p || ''), i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')); return i > 0 ? s.slice(0, i === 2 && s[1] === ':' ? 3 : i) : ''; };
const get = (st, k) => { try { const L = JSON.parse(st.getItem(k) || '[]'); return Array.isArray(L) ? L : []; } catch { return []; } }, put = (st, k, L) => { try { st.setItem(k, JSON.stringify(L)); } catch { /* penyimpanan penuh: daftar tidak bertambah, proyek tetap aman */ } };
export const list = (st) => get(st, KEY).filter(r => r && typeof r.path === 'string' && r.path);
export function push(st, path, t = Date.now()) { if (!path) return; put(st, KEY, [{ path, t }, ...list(st).filter(r => !same(r.path, path))].slice(0, 60)); put(st, HIDE, get(st, HIDE).filter(p => p !== norm(path))); }
// 'Hapus dari daftar' tidak menyentuh berkasnya; yang ditemukan di folder disembunyikan supaya tidak muncul lagi
export function drop(st, path) { put(st, KEY, list(st).filter(r => !same(r.path, path))); put(st, HIDE, [...new Set([norm(path), ...get(st, HIDE)])].slice(0, 500)); }
export const dirs = (st) => get(st, DIRS).filter(d => typeof d === 'string' && d);
export const addDir = (st, d) => { if (d) put(st, DIRS, [d, ...dirs(st).filter(x => !same(x, d))].slice(0, 12)); };
// folder yang dicari: pilihan pengguna, folder project Survey terakhir, dan folder project peta (.mgp) terakhir
export function scanDirs(st, main = []) { const out = []; for (const d of [...dirs(st), ...list(st).map(r => dirOf(r.path)), ...main.map(r => dirOf(r && r.path))]) if (d && !/^([a-z]:)?[\\/]*$/i.test(d) && !out.some(x => same(x, d))) out.push(d); return out.slice(0, 30); }
// baris siap tampil: yang terakhir dipakai di atas; berkas yang hilang tetap tampil bila pernah dibuka
export function rows(st, found) {
  const hide = new Set(get(st, HIDE)), L = new Map(list(st).map(r => [norm(r.path), r])); return found.filter(r => r.path && !hide.has(norm(r.path))).map(r => { const k = L.get(norm(r.path)); return { ...r, known: !!k, when: Math.max(k ? k.t : 0, r.t || 0) }; }).sort((a, b) => !!a.miss - !!b.miss || b.when - a.when);
}
export const kindId = (r) => (!r.nObs && r.nLv ? 'level' : !r.nObs && r.nKal ? 'kal' : r.ls ? (r.net ? 'jar' : 'ls') : r.ctl || 'auto');
export const match = (r, q) => { const s = String(q || '').trim().toLowerCase(); return !s || `${r.name} ${r.title || ''} ${r.path}`.toLowerCase().includes(s); };
