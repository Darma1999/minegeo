// Jembatan aman antara UI dan sistem file Windows
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mg', {
  openFiles: (opts) => ipcRenderer.invoke('file:open', opts),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  saveFile: (opts) => ipcRenderer.invoke('file:save', opts),
  confirm: (opts) => ipcRenderer.invoke('app:confirm', opts),
  startupFile: () => ipcRenderer.invoke('app:startup-file'),
  version: () => ipcRenderer.invoke('app:version'),
  forceClose: () => ipcRenderer.send('app:force-close'),
  onCloseRequest: (fn) => ipcRenderer.on('app:close-request', () => fn()),
  onOpenProject: (fn) => ipcRenderer.on('app:open-project', (_e, p) => fn(p))
});
