// MineGeo - status file per layer (seperti Surpac: setiap layer = satu file string)
import { S } from './state.js';

// sidik jari isi layer (presisi mm) untuk mendeteksi layer yang berubah sejak terakhir disimpan
export function layerSig(ly) {
  let h1 = 0x811c9dc5 | 0, h2 = 0x01000193 | 0;
  const mix = (v) => { const x = Math.round(v * 1000); h1 = Math.imul(h1 ^ (x | 0), 16777619); h2 = Math.imul(h2 ^ ((x / 4294967296) | 0) ^ (x >>> 7), 2246822519); };
  mix(ly.items.length);
  for (const it of ly.items) {
    mix(it.sn); mix(it.closed ? 1 : 0); mix(it.type === 'points' ? 2 : 3); mix(it.pts.length);
    for (const p of it.pts) { mix(p[0]); mix(p[1]); mix(+p[2] || 0); if (p[3]) for (let i = 0; i < p[3].length; i++) mix(p[3].charCodeAt(i)); }
  }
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
