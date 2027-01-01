// MineGeo - format angka sesuai pengaturan presisi (kelas software survey)
import { S } from './state.js';
import { toDMS } from './geom.js';
import { NUM, PLAIN } from './i18n.js';
const P = () => S.settings.prec || { coord: 3, dist: 3, area: 2, angle: 'dms' };
const num = (v, d) => (v == null || !isFinite(v)) ? '—' : Number(v).toLocaleString(NUM, { ...PLAIN, minimumFractionDigits: d, maximumFractionDigits: d });
export const fC = (v) => num(v, P().coord);           // koordinat
export const fD = (v) => num(v, P().dist);            // jarak / beda tinggi
export const fA = (v) => num(v, P().area);            // luas / volume
export const fAz = (deg) => !isFinite(deg) ? '—' : P().angle === 'dms' ? toDMS(((deg % 360) + 360) % 360) : num(((deg % 360) + 360) % 360, 4) + '°';
export const fDeg = (deg) => !isFinite(deg) ? '—' : P().angle === 'dms' ? (deg < 0 ? '-' : '') + toDMS(Math.abs(deg)) : num(deg, 3) + '°';
export const fCraw = (v) => (v == null || !isFinite(v)) ? '—' : Number(v).toFixed(P().coord);   // untuk status bar (tanpa pemisah ribuan)
