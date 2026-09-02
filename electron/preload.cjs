// preload — 安全暴露 IPC 给渲染进程
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('hanliradio', {
  getServerUrl: () => window.__HANLI_SERVER__ || 'http://127.0.0.1:7002',
  platform: process.platform,
  // QQ 一键登录: 主进程开 BrowserWindow 弹 y.qq.com, 登录后自动抓 cookie 写 conf.json
  // 返回 Promise<{status, cookie, uin}>
  qqAutoLogin: () => ipcRenderer.invoke('qq:auto-login:start'),
  // 监听主进程推送的一键登录进度
  onQQAutoLoginProgress: (cb) => {
    const listener = (_e, data) => cb(data)
    ipcRenderer.on('qq:auto-login:progress', listener)
    return () => ipcRenderer.removeListener('qq:auto-login:progress', listener)
  },

  // v22: 沉浸玻璃窗控按钮 -□× 由 webview 接管
  // 渲染进程只能通过这几个桥调, 不能直接碰 BrowserWindow (安全)
  win: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    maximizeToggle: () => ipcRenderer.invoke('win:maximize-toggle'),
    close: () => ipcRenderer.invoke('win:close'),
    isMaximized: () => ipcRenderer.invoke('win:is-maximized'),
    // 整体窗口透明度: 0.0(全透) ~ 1.0(完全不透明), 由渲染进程实时下发
    setOpacity: (op) => ipcRenderer.invoke('win:set-opacity', op),
    // 主进程推送的窗控状态变化 (maximize ↔ unmaximize)
    // 返回取消监听函数, 组件 onUnmounted 调用避免重复订阅
    onMaximizeChange: (cb) => {
      const listener = (_e, isMax) => cb(Boolean(isMax))
      ipcRenderer.on('win:maximize-changed', listener)
      return () => ipcRenderer.removeListener('win:maximize-changed', listener)
    },
  },

  // 花再 Halo PixelBar HID 同步 (USB HID 直驱点阵屏)
  // 指令经主进程转发到 halo-hid-server.cjs 子进程 (node-hid 写 HID)
  halo: {
    send: (msg) => ipcRenderer.invoke('halo:cmd', msg),
    onStatus: (cb) => {
      const listener = (_e, data) => cb(data)
      ipcRenderer.on('halo:status', listener)
      return () => ipcRenderer.removeListener('halo:status', listener)
    },
  },
})
