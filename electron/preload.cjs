const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  openPdf: () => ipcRenderer.invoke('dialog:openPdf'),
  savePdf: (payload) => ipcRenderer.invoke('dialog:savePdf', payload),
  loadSignatures: () => ipcRenderer.invoke('signatures:load'),
  saveSignatures: (signatures) => ipcRenderer.invoke('signatures:save', signatures),
  getSignaturesPath: () => ipcRenderer.invoke('signatures:getPath'),
  exportSignatures: (signatures) => ipcRenderer.invoke('signatures:export', signatures),
  importSignatures: () => ipcRenderer.invoke('signatures:import'),
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  onOpenExternalPdf: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('open-external-pdf', listener);
    return () => ipcRenderer.removeListener('open-external-pdf', listener);
  },
});
