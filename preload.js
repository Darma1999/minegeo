// Jembatan aman antara UI dan sistem file Windows
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('mg', {
  openFiles: (opts) => ipcRenderer.invoke('file:open', opts),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  revealFile: (p) => ipcRenderer.invoke('file:reveal', p),
  openBinary: (opts) => ipcRenderer.invoke('file:openBinary', opts),
  readBinary: (p) => ipcRenderer.invoke('file:readBinary', p),
  readText: (p) => ipcRenderer.invoke('file:readText', p),
  exists: (p) => ipcRenderer.invoke('file:exists', p),
  pickFile: (opts) => ipcRenderer.invoke('file:pick', opts),
  netGet: (url, opts) => ipcRenderer.invoke('net:get', url, opts),
  netCacheInfo: () => ipcRenderer.invoke('net:cache-info'),
  netCacheClear: () => ipcRenderer.invoke('net:cache-clear'),
  statFile: (p) => ipcRenderer.invoke('file:stat', p),
  readRange: (p, offset, length) => ipcRenderer.invoke('file:readRange', p, offset, length),
  pickPath: (opts) => ipcRenderer.invoke('file:pickPath', opts),
  pickPaths: (opts) => ipcRenderer.invoke('file:pickPaths', opts),
  cadRead: (p, opts) => ipcRenderer.invoke('cad:read', p, opts),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return null; } },
  odaFind: (custom) => ipcRenderer.invoke('cad:oda-find', custom),
  cadCancel: () => ipcRenderer.invoke('cad:cancel'),
  onCadProgress: (fn) => ipcRenderer.on('cad:progress', (_e, d) => fn(d)),
  cadWriteDwg: (dxfText, outPath, opts) => ipcRenderer.invoke('cad:write-dwg', dxfText, outPath, opts),
  pickDir: (opts) => ipcRenderer.invoke('file:pickDir', opts),
  htmlToPdf: (html, outPath, opts) => ipcRenderer.invoke('pdf:fromHtml', html, outPath, opts),
  imgCacheGet: (key) => ipcRenderer.invoke('imgcache:get', key),
  imgCachePut: (key, data) => ipcRenderer.invoke('imgcache:put', key, data),
  runPython: (o) => ipcRenderer.invoke('py:run', o),
  toolPath: (name) => ipcRenderer.invoke('app:tool-path', name),
  saveFile: (opts) => ipcRenderer.invoke('file:save', opts),
  writeSiblings: (base, files) => ipcRenderer.invoke('file:siblings', base, files),
  confirm: (opts) => ipcRenderer.invoke('app:confirm', opts),
  startupFile: () => ipcRenderer.invoke('app:startup-file'),
  version: () => ipcRenderer.invoke('app:version'),
  forceClose: () => ipcRenderer.send('app:force-close'),
  onCloseRequest: (fn) => ipcRenderer.on('app:close-request', () => fn()),
  onOpenProject: (fn) => ipcRenderer.on('app:open-project', (_e, p) => fn(p)),
  // Software Update Center
  update: {
    get: () => ipcRenderer.invoke('upd:get'),
    check: () => ipcRenderer.invoke('upd:check'),
    download: () => ipcRenderer.invoke('upd:download'),
    pause: () => ipcRenderer.invoke('upd:pause'),
    cancel: () => ipcRenderer.invoke('upd:cancel'),
    install: () => ipcRenderer.invoke('upd:install'),
    manual: () => ipcRenderer.invoke('upd:manual'),
    openLog: () => ipcRenderer.invoke('upd:openLog'),
    later: () => ipcRenderer.invoke('upd:later'),
    set: (o) => ipcRenderer.invoke('upd:set', o),
    ack: () => ipcRenderer.invoke('upd:ack'),
    onStatus: (fn) => { const h = (_e, s) => fn(s); ipcRenderer.on('upd:status', h); return () => ipcRenderer.removeListener('upd:status', h); }
  },
  // jendela Foto Udara
  overlay: {
    open: () => ipcRenderer.invoke('overlay:open'),
    // dipakai jendela desain
    send: (d) => ipcRenderer.send('overlay:data', d),
    onReady: (fn) => ipcRenderer.on('overlay:ready', () => fn()),
    onState: (fn) => ipcRenderer.on('overlay:state', (_e, s) => fn(s)),
    onClosed: (fn) => ipcRenderer.on('overlay:closed', () => fn()),
    onRequestPoint: (fn) => ipcRenderer.on('overlay:request-point', () => fn()),
    sendPoint: (p) => ipcRenderer.send('overlay:point', p),
    // dipakai jendela foto
    ready: () => ipcRenderer.send('overlay:ready'),
    onData: (fn) => ipcRenderer.on('overlay:data', (_e, d) => fn(d)),
    sendState: (s) => ipcRenderer.send('overlay:state', s),
    requestPoint: () => ipcRenderer.send('overlay:request-point'),
    onPoint: (fn) => ipcRenderer.on('overlay:point', (_e, p) => fn(p))
  }
});
