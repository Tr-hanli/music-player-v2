// Electron 主进程 — HanLi Radio
// 1) 启动 server (音源服务)
// 2) 创建 BrowserWindow: 开发期加载 Vite(5173), 生产期同源加载本服务托管的 dist
const { app, BrowserWindow, shell } = require('electron')
const path = require('path')

let serverHandle = null

async function startServer() {
  // 显式 require 服务模块 (CommonJS)
  const { app: serverApp } = require('../server/index.cjs')
  return new Promise((resolve, reject) => {
    serverHandle = serverApp.listen(0, '127.0.0.1', () => {
      const addr = serverHandle.address()
      const port = typeof addr === 'object' && addr ? addr.port : 7002
      console.log('[electron] HanLi Radio 音源服务启动端口', port)
      resolve(port)
    })
    serverHandle.on('error', reject)
  })
}

async function createWindow() {
  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production'
  let serverPort = 7002
  // 仅生产(打包)模式下由主进程内嵌启动音源服务；开发期由 dev:server 独立运行于 7002
  if (!isDev) {
    try {
      serverPort = await startServer()
    } catch (e) {
      console.error('[electron] 启动音源服务失败', e)
    }
  }

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: 'HanLi Radio',
    backgroundColor: '#88B4F0',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (isDev) {
    await win.loadURL('http://127.0.0.1:5173')
  } else {
    // 同源加载本服务托管的 dist(由 server/index.cjs 静态托管), 免去 Vite 代理依赖
    await win.loadURL(`http://127.0.0.1:${serverPort}/`)
  }
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

app.on('before-quit', () => {
  try { serverHandle && serverHandle.close() } catch {}
})
