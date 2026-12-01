// MineGeo - pembaca DWG/DXF di worker thread (UI & proses utama tidak membeku pada file besar)
// Tidak lagi mengubah seluruh database menjadi satu string JSON (penyebab gagal "Invalid string length" / kehabisan
// memori pada DWG ~100 MB): entitas dibersihkan satu per satu (BigInt → string, xdata dibuang).
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const post = (m) => parentPort.postMessage(m);
const prog = (stage, pct) => post({ type: 'progress', stage, pct });
function clean(v, depth = 0) {
  if (typeof v === 'bigint') return String(v);
  if (v === null || typeof v !== 'object') return v;
  if (depth > 12) return null;
  if (Array.isArray(v)) { const a = new Array(v.length); for (let i = 0; i < v.length; i++) a[i] = clean(v[i], depth + 1); return a; }
  if (ArrayBuffer.isView(v)) return Array.from(v);
  const o = {};
  for (const k in v) { if (k === 'xdata' || k === 'ownerDictionaryHardId' || k === 'reactors' || k === 'extensionDictionary') continue; const x = v[k]; if (typeof x === 'function') continue; o[k] = clean(x, depth + 1); }
  return o;
}
(async () => {
  const { file, base, ext } = workerData;
  try {
    prog('Memuat pembaca DWG (LibreDWG)…', 2);
    const m = await import(pathToFileURL(path.join(base, 'dist', 'libredwg-web.js')).href);
    const lib = await m.LibreDwg.create(path.join(base, 'wasm') + path.sep);
    const size = fs.statSync(file).size;
    prog(`Membaca file (${(size / 1048576).toFixed(1)} MB)…`, 8);
    const buf = fs.readFileSync(file);
    const input = ext === '.dxf' ? buf.toString('latin1') : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    prog('Mengurai struktur DWG…', 20);
    const d = lib.dwg_read_data(input, ext === '.dxf' ? m.Dwg_File_Type.DXF : m.Dwg_File_Type.DWG);
    if (!d) throw new Error('LibreDWG tidak dapat membaca file ini');
    prog('Mengubah objek…', 45);
    let db; try { db = lib.convert(d); } finally { try { lib.dwg_free(d); } catch { } }
    const ents = db.entities || [];
    const out = { header: { INSUNITS: clean(db.header?.INSUNITS), ACADVER: clean(db.header?.ACADVER) }, layers: [], blocks: [], entities: new Array(ents.length) };
    out.layers = (db.tables?.LAYER?.entries || []).map(l => ({ name: l.name, colorIndex: clean(l.colorIndex), color: clean(l.color), off: !!l.off, frozen: !!l.frozen }));
    const blocks = db.tables?.BLOCK_RECORD?.entries || [];
    out.blocks = blocks.map(b => ({ name: b.name, handle: clean(b.handle), basePoint: clean(b.basePoint), entities: (b.entities || []).map(e => clean(e)) }));
    const step = Math.max(1, Math.floor(ents.length / 20));
    for (let i = 0; i < ents.length; i++) { out.entities[i] = clean(ents[i]); ents[i] = null; if (i % step === 0) prog(`Menyiapkan objek ${i.toLocaleString('id-ID')} / ${ents.length.toLocaleString('id-ID')}…`, 50 + Math.round(45 * i / ents.length)); }
    if (!out.entities.length && ext === '.dwg') throw new Error('Tidak ada objek terbaca');
    prog('Mengirim ke jendela…', 97);
    post({ type: 'done', db: out });
  } catch (e) {
    post({ type: 'error', error: String(e && e.message || e) });
  }
})();
