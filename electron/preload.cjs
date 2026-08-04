const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jarvisElectron', {
  getApiToken: () => ipcRenderer.invoke('jarvis', { action: 'get-api-token' }),
  invoke: (payload) => ipcRenderer.invoke('jarvis', payload),
  openNews: (url) => ipcRenderer.invoke('jarvis', { action: 'open-news', data: { url } }),
  openSoulFile: () => ipcRenderer.invoke('jarvis', { action: 'open-soul-file' }),
  send: (payload) => ipcRenderer.send('jarvis', payload),
  onAction: (callback) => ipcRenderer.on('jarvis-action', (event, data) => callback(data)),
  removeActionListener: () => ipcRenderer.removeAllListeners('jarvis-action'),
  onMessage: (callback) => ipcRenderer.on('jarvis-message', (event, data) => callback(data)),
  removeMessageListener: () => ipcRenderer.removeAllListeners('jarvis-message'),
});
