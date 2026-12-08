// MineGeo - inti pembaruan perangkat lunak (tanpa Electron; diuji di tests/accuracy.mjs)
//
// Isi: perbandingan versi, validasi manifest rilis, pemilihan paket sesuai arsitektur Windows, pengunduh dengan
// lanjut-unduh (HTTP Range) + jeda / batal, pengukur kecepatan & sisa waktu, hash SHA-256 / SHA-512 dan
// verifikasi tanda tangan Ed25519 manifest (opsional).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- versi ----------
function parseVersion(v) {
  const m = String(v ?? '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null;
}
// -1 bila a < b, 0 sama, 1 bila a > b (pra-rilis "1.2.0-beta" < "1.2.0")
function compareVersions(a, b) {
  const A = parseVersion(a), B = parseVersion(b);
  if (!A) throw new Error('Versi tidak valid: ' + a);
  if (!B) throw new Error('Versi tidak valid: ' + b);
  for (let i = 0; i < 3; i++) if (A.n[i] !== B.n[i]) return A.n[i] < B.n[i] ? -1 : 1;
  if (A.pre === B.pre) return 0;
  if (!A.pre) return 1;
  if (!B.pre) return -1;
  return A.pre < B.pre ? -1 : 1;
}

// ---------- manifest ----------
// {
//   "app": "MineGeo", "version": "6.4.0", "channel": "stable", "releaseDate": "…", "notes": "…",
//   "files": [ { "platform": "win32", "arch": "x64", "name": "MineGeo-Setup-6.4.0.exe", "size": 84234031,
//               "sha256": "<hex>", "sha512": "<base64>" } ]
// }
const SAFE_NAME = /^[A-Za-z0-9._-]+\.exe$/;
function validateManifest(m, appName = 'MineGeo') {
  if (!m || typeof m !== 'object') throw new Error('Manifest pembaruan tidak valid');
  if (m.app && m.app !== appName) throw new Error(`Manifest untuk aplikasi lain (${m.app})`);
  if (!parseVersion(m.version)) throw new Error('Versi pada manifest tidak valid: ' + m.version);
  if (m.channel && m.channel !== 'stable') throw new Error('Manifest bukan kanal stabil (' + m.channel + ')');
  if (!Array.isArray(m.files) || !m.files.length) throw new Error('Manifest tidak berisi paket installer');
  const files = m.files.map(f => {
    if (!f || !SAFE_NAME.test(String(f.name || ''))) throw new Error('Nama paket tidak valid: ' + (f && f.name));
    if (!(Number.isInteger(f.size) && f.size > 1024)) throw new Error('Ukuran paket tidak valid: ' + f.name);
    if (!/^[a-f0-9]{64}$/i.test(String(f.sha256 || ''))) throw new Error('SHA-256 paket tidak valid: ' + f.name);
    return { platform: f.platform || 'win32', arch: f.arch || 'x64', name: f.name, size: f.size, sha256: String(f.sha256).toLowerCase(), sha512: f.sha512 || '' };
  });
  return { app: m.app || appName, version: String(m.version).replace(/^v/i, ''), channel: m.channel || 'stable', releaseDate: m.releaseDate || '', notes: String(m.notes || ''), files };
}
// paket untuk platform/arsitektur ini; Windows ARM64 menjalankan paket x64 lewat emulasi bila tidak ada paket arm64
function pickFile(m, arch, platform = 'win32') {
  const fs_ = m.files.filter(f => f.platform === platform);
  return fs_.find(f => f.arch === arch) || (arch === 'arm64' ? fs_.find(f => f.arch === 'x64') : null) || null;
}

// ---------- kecepatan & sisa waktu ----------
class RateMeter {
  constructor(windowMs = 5000) { this.w = windowMs; this.s = []; }
  add(bytesTotal, t = Date.now()) { this.s.push([t, bytesTotal]); while (this.s.length > 2 && t - this.s[0][0] > this.w) this.s.shift(); }
  reset() { this.s = []; }
  rate() { if (this.s.length < 2) return 0; const [t0, b0] = this.s[0], [t1, b1] = this.s[this.s.length - 1]; return t1 > t0 ? (b1 - b0) * 1000 / (t1 - t0) : 0; }
}
const etaSeconds = (remaining, rate) => (rate > 0 ? Math.round(remaining / rate) : null);

// ---------- hash & tanda tangan ----------
function hashFile(p) {
  return new Promise((resolve, reject) => {
    const h256 = crypto.createHash('sha256'), h512 = crypto.createHash('sha512');
    let size = 0;
    fs.createReadStream(p).on('data', c => { h256.update(c); h512.update(c); size += c.length; })
      .on('error', reject).on('end', () => resolve({ sha256: h256.digest('hex'), sha512: h512.digest('base64'), size }));
  });
}
function verifySignature(data, sigB64, publicKeyPem) {
  try { return crypto.verify(null, Buffer.isBuffer(data) ? data : Buffer.from(data), publicKeyPem, Buffer.from(String(sigB64).trim(), 'base64')); }
  catch { return false; }
}
const stripBom = (s) => String(s).replace(/^﻿/, '');
function readJson(p) { try { return JSON.parse(stripBom(fs.readFileSync(p, 'utf8'))); } catch { return null; } }
function writeJsonAtomic(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, p);
}

// ---------- unduh dengan lanjut-unduh ----------
class AbortError extends Error { constructor(m = 'Dibatalkan') { super(m); this.name = 'AbortError'; } }
// URL dasar rilis yang dipatok: .../releases/latest/download/x dialihkan GitHub ke .../releases/download/<tag>/x;
// installer diambil dari tag yang sama agar manifest & installer pasti satu rilis.
function pinnedBase(manifestUrl, urls) {
  for (const u of urls || []) { const m = /^(https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\/[^/]+\/)/.exec(u); if (m) return m[1]; }
  return new URL('.', manifestUrl).href;
}

// request(url, headers, signal) → Promise<{ status, header(name), body (async iterable Buffer), urls: [url…] }>
async function fetchText(request, url, { signal, max = 1 << 20 } = {}) {
  const r = await request(url, { 'Cache-Control': 'no-cache' }, signal);
  const chunks = []; let n = 0;
  for await (const c of r.body) { n += c.length; if (n > max) throw new Error('Respons terlalu besar: ' + url); chunks.push(c); }
  return { status: r.status, text: Buffer.concat(chunks).toString('utf8'), urls: r.urls || [url] };
}

// o: { url, dest, size, sha256, request, signal, onProgress(transferred,total), onStart({resumedFrom, status}) }
// Berkas sementara dest + '.part' (+ '.part.json' penanda paket) disimpan saat jeda / putus sehingga bisa dilanjutkan.
async function download(o) {
  const part = o.dest + '.part', metaFile = part + '.json';
  fs.mkdirSync(path.dirname(o.dest), { recursive: true });
  const meta = readJson(metaFile);
  let start = 0;
  if (meta && meta.sha256 === o.sha256 && meta.size === o.size && fs.existsSync(part)) start = fs.statSync(part).size;
  else { try { fs.unlinkSync(part); } catch { } }
  if (start > o.size) { try { fs.unlinkSync(part); } catch { } start = 0; }
  writeJsonAtomic(metaFile, { sha256: o.sha256, size: o.size, url: o.url });
  let status = 0;
  if (start < o.size) {
    const headers = start > 0 ? { Range: `bytes=${start}-` } : {};
    const r = await o.request(o.url, headers, o.signal);
    status = r.status;
    let flags = 'w';
    if (r.status === 206) {
      const cr = String(r.header('content-range') || '');
      const m = /bytes\s+(\d+)-(\d+)\/(\d+|\*)/i.exec(cr);
      if (!m || +m[1] !== start) throw new Error('Server mengirim rentang yang salah (' + cr + ')');
      if (m[3] !== '*' && +m[3] !== o.size) throw new Error(`Ukuran paket di server (${m[3]}) tidak sama dengan manifest (${o.size})`);
      flags = 'a';
    } else if (r.status === 200) {
      const cl = +r.header('content-length');
      if (cl && cl !== o.size) throw new Error(`Ukuran paket di server (${cl}) tidak sama dengan manifest (${o.size})`);
      start = 0; // server tidak mendukung Range → mulai dari awal
    } else if (r.status === 416 && start > 0) {
      try { fs.unlinkSync(part); } catch { }
      throw new Error('Unduhan sebagian tidak valid; ulangi unduhan');
    } else throw new Error(`Server menjawab HTTP ${r.status}`);
    o.onStart && o.onStart({ resumedFrom: start, status: r.status });
    const ws = fs.createWriteStream(part, { flags });
    let got = start;
    const closeWs = () => new Promise(res => ws.end(res));
    try {
      for await (const c of r.body) {
        if (o.signal && o.signal.aborted) throw new AbortError();
        got += c.length;
        if (got > o.size) throw new Error('Data yang diterima melebihi ukuran paket');
        if (!ws.write(c)) await new Promise((res, rej) => { const ok = () => { ws.off('error', no); res(); }, no = (e) => { ws.off('drain', ok); rej(e); }; ws.once('drain', ok); ws.once('error', no); });
        o.onProgress && o.onProgress(got, o.size);
      }
    } catch (e) {
      await closeWs();
      if ((o.signal && o.signal.aborted) || e.name === 'AbortError') throw new AbortError();
      throw e;
    }
    await closeWs();
    if (o.signal && o.signal.aborted) throw new AbortError();
    if (got !== o.size) throw new Error(`Unduhan terputus (${got} dari ${o.size} byte) — bisa dilanjutkan`);
  } else o.onStart && o.onStart({ resumedFrom: start, status: 0 });
  try { fs.unlinkSync(o.dest); } catch { }
  fs.renameSync(part, o.dest);
  try { fs.unlinkSync(metaFile); } catch { }
  return { dest: o.dest, resumedFrom: start, status };
}

// request berbasis modul http/https Node (untuk uji & lingkungan non-Electron); Electron memakai net.request (proxy sistem)
function nodeRequest(url, headers = {}, signal, redirects = 0, urls = []) {
  const lib = url.startsWith('https:') ? require('https') : require('http');
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(new AbortError());
    const req = lib.get(url, { headers: { 'User-Agent': 'MineGeo-Updater', ...headers } }, (res) => {
      const all = urls.concat(url);
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (redirects > 8) return reject(new Error('Terlalu banyak pengalihan'));
        return resolve(nodeRequest(new URL(res.headers.location, url).href, headers, signal, redirects + 1, all));
      }
      resolve({ status: res.statusCode, header: (n) => res.headers[String(n).toLowerCase()], body: res, urls: all });
    });
    req.on('error', (e) => reject(signal && signal.aborted ? new AbortError() : e));
    if (signal) signal.addEventListener('abort', () => req.destroy(new AbortError()), { once: true });
  });
}

module.exports = { parseVersion, compareVersions, validateManifest, pickFile, RateMeter, etaSeconds, hashFile, verifySignature, readJson, writeJsonAtomic, stripBom, download, fetchText, pinnedBase, nodeRequest, AbortError };
