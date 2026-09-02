// Electron 主进程 — HanLi Radio
// 1) 生产模式启动 server (音源服务)
// 2) 创建 BrowserWindow: frame:false 由 webview TopNav 接管标题栏 + 沉浸玻璃 -□×
//    开发期加载 Vite(5173), 生产期同源加载本服务托管的 dist
// 3) QQ 一键登录: 独立 BrowserWindow 弹 y.qq.com, 监听 y.qq.com cookie 出现 qqmusic_key 时
//    自动抓所有 y.qq.com 域 cookie 并 POST 给 /api/cookie, 然后关闭窗口
//
// v16: 移除 dev 模式 fallback server (dev:server 已在 7002 跑着, 主进程再 listen 0 会冲突且容易卡),
//      加全链路 console.log 便于排查 "不弹窗", 加 unhandledRejection/errorHandler 兜底打印
// v22: frame:false + titleBarStyle:'hidden' + 沉浸玻璃窗口控制按钮 (TopNav 接管)
//      新增 IPC: win:minimize / win:maximize-toggle / win:close / win:is-maximized
//      主进程监听 maximize/unmaximize, 主动 push 给 webview, 让按钮图标实时同步
const { app, BrowserWindow, shell, ipcMain } = require('electron')
const path = require('path')
const http = require('http')
const { spawn } = require('child_process')

console.log('[electron] main.cjs 已加载, pid=' + process.pid + ' argv=' + JSON.stringify(process.argv.slice(1)))

// 全局兜底: 任何未捕获错误都打日志, 否则 SmartScreen 拒了 / 加载失败都看不到原因
process.on('uncaughtException', (e) => console.error('[electron] uncaughtException:', e && e.stack ? e.stack : e))
process.on('unhandledRejection', (e) => console.error('[electron] unhandledRejection:', e && e.stack ? e.stack : e))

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

// ===== QQ 一键登录: 自动 y.qq.com 登录并抓 cookie =====
function postCookieToServer(serverBaseUrl, tx_cookie) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify({ tx_cookie })
    const url = new URL('/api/cookie', serverBaseUrl)
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
      },
      (res) => {
        let body = ''
        res.on('data', (c) => (body += c))
        res.on('end', () => {
          try {
            resolve(JSON.parse(body))
          } catch (e) {
            reject(new Error('server 返回非 JSON: ' + body.slice(0, 100)))
          }
        })
      }
    )
    req.on('error', reject)
    req.write(data)
    req.end()
  })
}

function notifyProgress(win, payload) {
  try { win.webContents.send('qq:auto-login:progress', payload) } catch {}
}

async function startQQAutoLogin(serverBaseUrl, parentWin) {
  // 拿 y.qq.com 域所有 cookie
  // 一旦出现 qqmusic_key 视为登录成功
  const w = new BrowserWindow({
    width: 980,
    height: 760,
    title: 'QQ音乐 一键登录 — HanLi Radio',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      partition: 'persist:qq-auto-login', // 独立 storage, 不污染用户主窗口
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    },
  })

  let done = false
  let pollCount = 0
  const finish = async (payload) => {
    if (done) return
    done = true
    try { if (!w.isDestroyed()) w.close() } catch {}
    notifyProgress(parentWin || w, payload)
    if (parentWin) parentWin.focus()
    return payload
  }

  // 把 y.qq.com / .qq.com 下任意 http 接口都覆盖到(url 形式按 host 后缀匹配, 比 domain: 更稳)
  const collectRelevantCookies = async () => {
    const all = await w.webContents.session.cookies.get({ url: 'https://y.qq.com' })
    const more1 = await w.webContents.session.cookies.get({ url: 'https://.y.qq.com' }).catch(() => [])
    const more2 = await w.webContents.session.cookies.get({ url: 'https://qq.com' }).catch(() => [])
    const more3 = await w.webContents.session.cookies.get({ url: 'https://music.qq.com' }).catch(() => [])
    const more4 = await w.webContents.session.cookies.get({ url: 'https://c.y.qq.com' }).catch(() => [])
    const merged = [...all, ...more1, ...more2, ...more3, ...more4]
    // 按 name 去重, 保留更长 value
    const map = new Map()
    for (const c of merged) {
      if (!c.value) continue
      const prev = map.get(c.name)
      if (!prev || (c.value && c.value.length > prev.value.length)) map.set(c.name, c)
    }
    return Array.from(map.values())
  }

  // 核心抽 cookie 函数: 一旦发现 qqmusic_key 落地(也就是已登录态)就抓全量 y.qq.com cookie 发回 server
  const tryCapture = async () => {
    if (done) return false
    pollCount++
    try {
      const cookies = await collectRelevantCookies()
      // 任一关键 key 出现即视为已登录
      const HIT_KEYS = ['qqmusic_key', 'qm_keyst', 'qqmusic_uin', 'psrf_qqaccess_token', 'qqmusic_fromtag', 'p_skey', 'p_uin', 'pt4_token']
      const hit = HIT_KEYS.find((k) => cookies.some((c) => c.name === k && c.value))
      if (!hit) {
        // 每 5 次给一次 "还在等" 的反馈 (否则用户以为卡住)
        if (pollCount === 1 || pollCount % 5 === 0) {
          notifyProgress(parentWin || w, { status: 'waiting', poll: pollCount, msg: `轮询 #${pollCount} 次, 尚未检测到已登录 cookie, 你在窗口里点"登录"了吗?` })
        }
        return false
      }
      const cookieStr = cookies
        .filter((c) => !c.session)
        .map((c) => `${c.name}=${c.value}`)
        .join('; ')
      // 顺手把字段清单、命中 key 发到 renderer (让用户看到我们抓了什么)
      const keyList = cookies.map((c) => c.name).filter((v, i, a) => a.indexOf(v) === i)
      console.log(`[qq-auto] hit key=${hit}, fields=[${keyList.join(',')}], len=${cookieStr.length}`)
      let resp
      try {
        resp = await postCookieToServer(serverBaseUrl, cookieStr)
      } catch (e) {
        return finish({ status: 'error', stage: 'post', msg: e.message }).then(() => true)
      }
      if (resp.status === 'success') {
        const uin = (cookieStr.match(/\buin=(\d+)/) || [])[1] || ''
        notifyProgress(parentWin || w, { status: 'saving', keys: keyList, hit, msg: `捕获 ${cookies.length} 个字段, 已发 server, 等待持久化...` })
        return finish({ status: 'success', cookie: cookieStr, uin, persisted: resp.persisted }).then(() => true)
      }
      return finish({ status: 'error', stage: 'server', msg: resp.msg || '保存失败' }).then(() => true)
    } catch (e) {
      console.log('[qq-auto] collect error:', e && e.message)
      return false
    }
  }

  // 监听首次加载、导航、SPA 路由跳转(事件不一定都触发, 但多挂一份不亏)
  w.webContents.on('did-finish-load', () => { tryCapture() })
  w.webContents.on('did-navigate', () => { tryCapture() })
  w.webContents.on('did-navigate-in-page', () => { tryCapture() })

  // 兜底: 每 1.5 秒轮询一次 cookie 池 —— 关键
  // y.qq.com 是 SPA, 登录走 OAuth 弹窗 iframe, 不会触发 did-navigate,
  // 但 Set-Cookie 落地后 session.cookies.get 一定能查到 qqmusic_key
  const poll = setInterval(() => { tryCapture() }, 1500)

  // 用户手动关窗 = 取消 (顺手清轮询)
  w.on('closed', () => {
    clearInterval(poll)
    if (!done) finish({ status: 'cancelled', stage: 'window-closed' })
  })

  notifyProgress(parentWin || w, { status: 'started', msg: '已弹出 QQ音乐 登录窗口, 登完会自动关闭 (每 1.5s 轮询)' })

  // 加载 y.qq.com 首页 (顶栏"登录"按钮永在). 注: portal/qqLogin.html 已被下掉(404),
  // portal/qq_login_jump.html 同样 404. home 页最稳, OAuth 流程全自动 → qqmusic_key 落地.
  await w.loadURL('https://y.qq.com/')
}

let mainWindow = null
async function createWindow() {
  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production'
  console.log('[electron] createWindow called, isDev=', isDev, 'app.isPackaged=', app.isPackaged)
  let serverPort = 7002
  // 仅生产(打包)模式下由主进程内嵌启动音源服务；开发期由 dev:server 独立运行于 7002, 主进程不再 listen
  if (!isDev) {
    try {
      serverPort = await startServer()
    } catch (e) {
      console.error('[electron] 启动音源服务失败', e)
    }
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: 'HanLi Radio',
    // v22: 去掉原生标题栏, TopNav 自己接管窗控按钮 (-□×)
    // frame:false 会让 Windows 失去窗口阴影, 但用 transparent + 自定义背景弥补
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#88B4F0', // 渐变背景兜底色, 防 ready-to-show 之前白闪
    autoHideMenuBar: true,
    show: false, // 先不显示, 等 did-finish-load / ready-to-show 后再显式 show, 避免白闪
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  console.log('[electron] BrowserWindow 已 new 出来, id=', mainWindow.id)

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // v22: 窗控状态变化 → 推送给 webview 让 -□× 按钮图标实时切换 (maximize ↔ restore)
  // resize 也主动推送一次, 兜底系统级 maximize 变化没 fire 事件
  mainWindow.on('maximize', sendMaxState)
  mainWindow.on('unmaximize', sendMaxState)
  mainWindow.on('resize', () => {
    // 节流: 短时间多次 resize 只 fire 一次
    if (!mainWindow.__resizeTick) {
      mainWindow.__resizeTick = setTimeout(() => {
        mainWindow.__resizeTick = null
        sendMaxState()
      }, 120)
    }
  })

  // ready-to-show 比 did-finish-load 早一点, 显示出来更顺滑; 同时兜底强制 show 一次 (防 SmartScreen/某些环境把窗口吃掉)
  mainWindow.once('ready-to-show', () => {
    console.log('[electron] ready-to-show, 调 mainWindow.show()')
    try { mainWindow.show() } catch {}
  })

  if (isDev) {
    console.log('[electron] loadURL http://127.0.0.1:5173')
    await mainWindow.loadURL('http://127.0.0.1:5173')
  } else {
    const u = `http://127.0.0.1:${serverPort}/`
    console.log('[electron] loadURL', u)
    // 同源加载本服务托管的 dist(由 server/index.cjs 静态托管), 免去 Vite 代理依赖
    await mainWindow.loadURL(u)
  }
  console.log('[electron] loadURL 完成')
  // 兜底: 某些环境 ready-to-show 不触发, 3.5s 后强制 show
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      console.log('[electron] 兜底 setTimeout 强制 show')
      try { mainWindow.show() } catch {}
    }
  }, 3500)

  // 把渲染进程的 console.log/warn/error 转发到主进程终端
  //   目的: [player] / [lyric] 等调试日志不用开 devtools 也能在主窗口看到
  //   只转发带 [player] / [lyric] / [ipc] / [qq] 标签的关键日志, 避免噪声
  mainWindow.webContents.on('console-message', (event, level, message, line, source) => {
    try {
      if (typeof message !== 'string') return
      // 只转发关键标签, 减少噪声 (vite/vue 自身日志不转)
      const m = /^\[(player|lyric|ipc|qq|wy|task|search|rec|art)\b/.exec(message)
      if (!m) return
      // Electron console-message level: 0=Verbose/1=Info/2=Warning/3=Error
      const prefix = { 0: 'LOG', 1: 'LOG', 2: 'WARN', 3: 'ERR' }[level] || 'LOG'
      console.log(`[renderer][${prefix}] ${message}`)
    } catch {}
  })
}

// IPC: QQ 一键登录
ipcMain.handle('qq:auto-login:start', async () => {
  try {
    await startQQAutoLogin('http://127.0.0.1:7002', mainWindow)
    return { status: 'started' }
  } catch (e) {
    return { status: 'error', msg: e.message }
  }
})

// v22: 窗口控制 IPC (webview 沉浸玻璃 -□×)
// 设计原则: minimize/close 立即执行, maximize 切换状态 (max ↔ unmaximize)
// renderer 通过 webContents.send 接收 'win:maximize-changed' 同步按钮图标
function sendMaxState() {
  try { mainWindow.webContents.send('win:maximize-changed', mainWindow.isMaximized()) } catch {}
}
ipcMain.handle('win:minimize', async () => {
  try { mainWindow.minimize() } catch (e) { console.log('[electron] minimize failed:', e.message) }
  return { ok: true }
})
ipcMain.handle('win:maximize-toggle', async () => {
  try {
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  } catch (e) { console.log('[electron] maximize-toggle failed:', e.message) }
  // 主进程监听器会再 fire, 这里等下一帧 sendMaxState 兜底同步
  setImmediate(sendMaxState)
  return { ok: true }
})
ipcMain.handle('win:close', async () => {
  try { mainWindow.close() } catch (e) { console.log('[electron] close failed:', e.message) }
  return { ok: true }
})
ipcMain.handle('win:is-maximized', async () => {
  return { isMaximized: mainWindow.isMaximized() }
})
// 整体窗口透明度: 渲染进程实时下发 opacity (0.0~1.0), 整窗统一半透明
ipcMain.handle('win:set-opacity', async (_e, op) => {
  try {
    const v = Math.max(0.1, Math.min(1, Number(op) || 1))
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setOpacity(v)
    const actual = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getOpacity() : null
    console.log('[electron] win:set-opacity 收到', op, '→ 实际', actual)
    return { ok: true, opacity: actual ?? v }
  } catch (e) {
    console.log('[electron] set-opacity failed:', e && e.message)
    return { ok: false, msg: e && e.message }
  }
})

// ===== 花再 Halo PixelBar HID 同步 (独立子进程) =====
// Electron-as-Node (process.execPath + ELECTRON_RUN_AS_NODE=1) 的 Node ABI 与
// `npm install` 装出来的系统 node ABI 不一致, node-hid 预编译二进制对不上就崩。
// 所以优先 spawn 系统 `node` (PATH 里那个, 与 npm install ABI 完全一致),
// 失败再回退 ELECTRON_RUN_AS_NODE (此时需要 electron-rebuild 重建 node-hid)。
// renderer 经 ipcMain.handle('halo:cmd') 把指令转发到子进程 stdin; 子进程 stdout 回传状态。
let haloChild = null
let haloStdoutBuf = ''
function spawnHaloChild(cmd, args, env) {
  const child = spawn(cmd, args, { env, stdio: ['pipe', 'pipe', 'inherit'] })
  child.stdout.on('data', (chunk) => {
    haloStdoutBuf += chunk.toString('utf8')
    let idx
    while ((idx = haloStdoutBuf.indexOf('\n')) >= 0) {
      const line = haloStdoutBuf.slice(0, idx)
      haloStdoutBuf = haloStdoutBuf.slice(idx + 1)
      const t = line.trim()
      if (!t) continue
      try {
        const msg = JSON.parse(t)
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('halo:status', msg)
        }
      } catch (e) { /* 非 JSON 行忽略 */ }
    }
  })
  child.on('exit', (code) => {
    console.log('[electron] halo-hid-server (' + cmd + ') 退出 code=' + code)
    if (haloChild === child) haloChild = null
  })
  child.on('error', (e) => console.error('[electron] halo-hid-server (' + cmd + ') error:', e.message))
  return child
}
function startHalo() {
  const script = path.join(__dirname, 'halo-hid-server.cjs')
  // 主选: 系统 node (PATH 上), 与 npm install ABI 一致, node-hid 预编译直接可用
  try {
    haloChild = spawnHaloChild('node', [script], process.env)
    console.log('[electron] halo-hid-server 子进程已启动 (cmd=node) pid=' + haloChild.pid)
  } catch (e) {
    console.error('[electron] spawn node 失败, 回退 ELECTRON_RUN_AS_NODE:', e.message)
    haloChild = null
  }
  if (!haloChild) {
    haloChild = spawnHaloChild(
      process.execPath,
      [script],
      { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    )
    console.log('[electron] halo-hid-server 子进程已启动 (cmd=electron-as-node) pid=' + haloChild.pid)
  }
}

ipcMain.handle('halo:cmd', async (_e, msg) => {
  if (!haloChild) return { ok: false, msg: 'halo 子进程未启动' }
  try {
    haloChild.stdin.write(JSON.stringify(msg) + '\n')
    return { ok: true }
  } catch (e) {
    return { ok: false, msg: e.message }
  }
})

app.whenReady().then(() => {
  console.log('[electron] app.whenReady fired, version=' + process.versions.electron)
  startHalo()
  return createWindow()
}).catch((e) => {
  console.error('[electron] createWindow 失败:', e && e.stack ? e.stack : e)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

app.on('before-quit', () => {
  try { serverHandle && serverHandle.close() } catch {}
})
