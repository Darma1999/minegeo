// Server feed pembaruan lokal untuk uji E2E: melayani folder, mendukung HTTP Range (206), dibatasi kecepatannya
// agar jeda / lanjut-unduh teruji. Pemakaian: node feed-server.cjs <folder> <port> [byte/detik]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const dir = path.resolve(process.argv[2] || '.'), port = +(process.argv[3] || 8765), rate = +(process.argv[4] || 30 * 1048576);
http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
  const f = path.join(dir, path.basename(name));
  let st; try { st = fs.statSync(f); } catch { res.writeHead(404); return res.end('not found'); }
  let start = 0, end = st.size - 1, code = 200;
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (m) { start = +m[1]; if (m[2]) end = +m[2]; if (start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); } code = 206; }
  const h = { 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream' };
  if (code === 206) h['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  console.log(`${new Date().toISOString()} ${req.method} ${name} ${req.headers.range || ''} -> ${code}`);
  res.writeHead(code, h);
  const rs = fs.createReadStream(f, { start, end, highWaterMark: 256 * 1024 });
  const t0 = Date.now(); let sent = 0;
  rs.on('data', (c) => { sent += c.length; res.write(c); const ahead = sent / rate * 1000 - (Date.now() - t0); if (ahead > 0) { rs.pause(); setTimeout(() => rs.resume(), ahead); } });
  rs.on('end', () => res.end()); rs.on('error', () => res.destroy());
  req.on('close', () => rs.destroy());
}).listen(port, '127.0.0.1', () => console.log(`feed ${dir} di http://127.0.0.1:${port}/ (${(rate / 1048576).toFixed(0)} MB/dtk)`));
