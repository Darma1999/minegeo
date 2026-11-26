// Jembatan aman antara UI dan sistem file Windows
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mg', {
  openFiles: (opts) => ipcRenderer.invoke('file:open', opts),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  openBinary: (opts) => ipcRenderer.invoke('file:openBinary', opts),
  readBinary: (p) => ipcRenderer.invoke('file:readBinary', p),
  readText: (p) => ipcRenderer.invoke('file:readText', p),
  exists: (p) => ipcRenderer.invoke('file:exists', p),
  pickFile: (opts) => ipcRenderer.invoke('file:pick', opts),
  netGet: (url) => ipcRenderer.invoke('net:get', url),
  runPython: (o) => ipcRenderer.invoke('py:run', o),
  toolPath: (name) => ipcRenderer.invoke('app:tool-path', name),
  saveFile: (opts) => ipcRenderer.invoke('file:save', opts),
  writeSiblings: (base, files) => ipcRenderer.invoke('file:siblings', base, files),
  confirm: (opts) => ipcRenderer.invoke('app:confirm', opts),
  startupFile: () => ipcRenderer.invoke('app:startup-file'),
  version: () => ipcRenderer.invoke('app:version'),
  forceClose: () => ipcRenderer.send('app:force-close'),
  onCloseRequest: (fn) => ipcRenderer.on('app:close-request', () => fn()),
  onOpenProject: (fn) => ipcRenderer.on('app:open-project', (_e, p) => fn(p))
});
