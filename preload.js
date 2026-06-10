const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Window controls
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),

  // Folder
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  openFolder: (path) => ipcRenderer.send('open-folder', path),
  getDefaultDownloadPath: () => ipcRenderer.invoke('get-default-download-path'),

  // Video info
  fetchVideoInfo: (url) => ipcRenderer.invoke('fetch-video-info', url),

  // Download
  startDownload: (data) => ipcRenderer.send('start-download', data),
  cancelDownload: () => ipcRenderer.send('cancel-download'),

  // Listeners
  onProgress: (callback) => {
    ipcRenderer.on('download-progress', (_, data) => callback(data));
  },
  onStatus: (callback) => {
    ipcRenderer.on('download-status', (_, status) => callback(status));
  },
  onComplete: (callback) => {
    ipcRenderer.on('download-complete', (_, path) => callback(path));
  },
  onError: (callback) => {
    ipcRenderer.on('download-error', (_, msg) => callback(msg));
  },

  removeAllListeners: () => {
    ipcRenderer.removeAllListeners('download-progress');
    ipcRenderer.removeAllListeners('download-status');
    ipcRenderer.removeAllListeners('download-complete');
    ipcRenderer.removeAllListeners('download-error');
  },
});
