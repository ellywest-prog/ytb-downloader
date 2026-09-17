const { contextBridge } = require('electron');
const callbacks = {};
const requests = [];
contextBridge.exposeInMainWorld('api', {
  minimize() {}, maximize() {}, close() {}, openFolder() {},
  getDefaultDownloadPath: async () => 'C:\\Users\\Test\\Downloads',
  chooseFolder: async () => 'C:\\Music',
  getEngineInfo: async () => ({ version: '2026.08.19', runtime: 'Node v24.15.0' }),
  updateEngine: async () => ({ version: '2026.08.19' }),
  fetchVideoInfo: async () => ({
    title: 'Akustik oturum · Canlı performans', uploader: 'Studio Sessions', duration: 245,
    thumbnail: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="440" height="248"><rect width="440" height="248" fill="#242432"/><text x="220" y="135" text-anchor="middle" font-size="50" fill="#ff9696">♫</text></svg>'),
    view_count: 125000, upload_date: '20260901', sourceAudio: { codec: 'opus', bitrate: 158, sampleRate: 48000, channels: 2 },
  }),
  startDownload: (data) => { requests.push(data); },
  cancelDownload: () => {},
  onProgress: (fn) => { callbacks.progress = fn; },
  onStatus: (fn) => { callbacks.status = fn; },
  onComplete: (fn) => { callbacks.complete = fn; },
  onError: (fn) => { callbacks.error = fn; },
  onCancelled: (fn) => { callbacks.cancelled = fn; },
  testEmit: (name, data) => callbacks[name](data),
  testRequests: () => requests,
});
