// MineGeo - status file per layer (seperti Surpac: setiap layer = satu file string)
import { S } from './state.js';

// sidik jari isi layer (presisi mm) untuk mendeteksi layer yang berubah sejak terakhir disimpan
export function layerSig(ly) {
  let h1 = 0x811c9dc5 | 0, h2 = 0x01000193 | 0;
  const mix = (v) => { const x = Math.round(v * 1000); h1 = Math.imul(h1 ^ (x | 0), 16777619); h2 = Math.imul(h2 ^ ((x / 4294967296) | 0) ^ (x >>> 7), 2246822519); };
  // titik mandiri: tanda tangan tidak bergantung pada pengelompokan / urutan (memisah titik saat dipilih ≠ perubahan)
  let pa = 0, pb = 0, pn = 0;
  const lines = ly.items.filter(it => it.type !== 'points');
  mix(lines.length);
  for (const it of ly.items) {
    if (it.type === 'points') {
      for (const p of it.pts) {
        let a = Math.imul(it.sn | 0, 2654435761) ^ Math.round(p[0] * 1000) ^ Math.imul(Math.round(p[1] * 1000), 40503) ^ Math.imul(Math.round((+p[2] || 0) * 1000), 69069);
        if (p[3]) for (let i = 0; i < p[3].length; i++) a = Math.imul(a ^ p[3].charCodeAt(i), 16777619);
        a = Math.imul(a ^ (a >>> 15), 2246822519); a ^= a >>> 13;
        pa = (pa + (a >>> 0)) % 4294967296; pb = (pb + Math.imul(a, 3266489917) >>> 0) % 4294967296; pn++;
      }
      continue;
    }
    mix(it.sn); mix(it.closed ? 1 : 0); mix(3); mix(it.pts.length);
    for (const p of it.pts) { mix(p[0]); mix(p[1]); mix(+p[2] || 0); if (p[3]) for (let i = 0; i < p[3].length; i++) mix(p[3].charCodeAt(i)); }
  }
  mix(pn); mix(pa / 1000); mix(pb / 1000);
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}
export function markClean(ly) { ly.savedSig = layerSig(ly); }
export function isDirty(ly) {
  if (ly.savedSig === undefined || ly.savedSig === null) return ly.items.length > 0;
  return ly.savedSig !== layerSig(ly);
}
export function dirtyLayers() { return S.project.layers.filter(isDirty); }
export const FORMATS = {
  str: { label: 'String Surpac (.str)', ext: 'str' },
  dxf: { label: 'AutoCAD DXF (.dxf)', ext: 'dxf' },
  shp: { label: 'ESRI Shapefile 3D (.shp + .shx + .dbf)', ext: 'shp' },
  csv: { label: 'CSV titik (.csv)', ext: 'csv' },
  geojson: { label: 'GeoJSON (.geojson)', ext: 'geojson' }
};
