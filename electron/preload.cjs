// preload — 安全暴露 IPC 给渲染进程
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('hanliradio', {
  getServerUrl: () => window.__HANLI_SERVER__ || 'http://127.0.0.1:7001',
  platform: process.platform,
})