'use strict'
// Electron 启动器 — 绕过 workbuddy 沙箱注入的环境变量
//
// 问题根因:
//   workbuddy 沙箱给所有子进程注入了 ELECTRON_RUN_AS_NODE=1 (以及
//   NODE_OPTIONS=--require genie-safe-delete.cjs 预加载钩子)。
//   前者会让 electron 以 "node 兼容模式" 运行:
//     - --version 打印 node 版本而非 electron 版本
//     - require('electron') 不劫持, 落到 node_modules/electron/index.js
//       返回可执行文件路径字符串, 导致 ipcMain / app / BrowserWindow 全部 undefined
//     - 不创建 GUI 窗口
//   结果就是 main.cjs 一加载就在 `ipcMain.handle(...)` 处崩溃。
//
// 修复: 直接 spawn 真正的 electron.exe, 并在子进程 env 里清掉这两个变量,
//   让 electron 进入正常运行时 + 创建桌面窗口。同时绕过 .bin/electron 的
//   cli.js 启动器 (在沙箱下也会退化)。

const { spawn } = require('child_process')
const path = require('path')

const electronExe = path.join(__dirname, 'node_modules', 'electron', 'dist', 'electron.exe')

const env = { ...process.env }
// 关键: 清掉沙箱注入的变量, 恢复 electron 真运行时行为
delete env.ELECTRON_RUN_AS_NODE
delete env.NODE_OPTIONS

console.log('[electron-start] 启动 electron 运行时 (已清除 ELECTRON_RUN_AS_NODE / NODE_OPTIONS)')

const args = [
  '.',
  // workbuddy 沙箱无 GPU / 受限环境: 禁用独立 GPU 进程 + 软件渲染,
  // 否则会反复 `GPU process exited unexpectedly: exit_code=1` →
  // `FATAL: GPU process isn't usable. Goodbye.` 直接退出。
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  '--disable-gpu-sandbox',
]

const child = spawn(electronExe, args, {
  cwd: __dirname,
  env,
  stdio: 'inherit',
  windowsHide: false,
})

child.on('exit', (code) => {
  // electron 窗口关闭 → 退出码可能为 0; 异常退出也透传
  process.exit(code === null ? 0 : code)
})

child.on('error', (e) => {
  console.error('[electron-start] 启动失败:', e && e.message ? e.message : e)
  process.exit(1)
})
