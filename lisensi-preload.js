// Preload jendela aktivasi lisensi MineGeo
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lisensi', {
  awal: () => ipcRenderer.invoke('lisensi:awal'),
  aktifkan: (kode) => ipcRenderer.invoke('lisensi:aktifkan', kode),
  buka: (url) => ipcRenderer.invoke('lisensi:buka', url),
  keluar: () => ipcRenderer.invoke('lisensi:keluar')
});
