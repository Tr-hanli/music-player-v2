'use strict'
// Halo PixelBar HID 子进程 — 通过 node-hid 写 64 字节 Feature Report
// 协议逆向自 Seraph310/halo-pixelbar-mcp/PROTOCOL_NOTES.md (真机验证 2026-07-19)
//   + 参考 nxz1026/HaloLyricSync (LX Music 歌词同步插件)
// 由 electron/main.cjs 以 ELECTRON_RUN_AS_NODE 模式 spawn:
//   输入 stdin  = 行式 JSON 指令            |  输出 stdout = 行式 JSON 状态  |  调试 stderr
// 仅此进程 require('node-hid'), 主进程不依赖, 因此即便 node-hid 缺失主程序也不崩
const VID = 0x2D99
const PID = 0xA106

// 调试日志走 stderr, 绝不污染 stdout 的 JSON 状态流
const dlog = (...a) => process.stderr.write('[halo-hid] ' + a.map(String).join(' ') + '\n')

let HID = null
let device = null
let simulated = false
let lastColor = { r: 102, g: 175, b: 255 } // 默认像素屏主题色 #66AFFF

try {
  HID = require('node-hid')
} catch (e) {
  dlog('node-hid 不可用, 进入模拟模式:', e.message)
  simulated = true
}

// 构建 64 字节 HID Feature Report
// 帧: 2E AA ED <cmd> <len_hi> <len_lo> <payload...> <checksum> <pad...>
// 校验和 = 从 AA(index=1) 起所有字节之和 mod 256
function buildPacket(cmd, payload) {
  const len = payload ? payload.length : 0
  const buf = Buffer.alloc(64)
  buf[0] = 0x2e
  buf[1] = 0xaa
  buf[2] = 0xed
  buf[3] = cmd & 0xff
  buf[4] = (len >> 8) & 0xff
  buf[5] = len & 0xff
  if (payload && len) payload.copy(buf, 6)
  let sum = 0
  for (let i = 1; i <= 5 + len; i++) sum += buf[i]
  buf[6 + len] = sum & 0xff
  return buf
}

function sendPacket(cmd, payload) {
  if (simulated) {
    dlog('[SIM] cmd=0x' + (cmd & 0xff).toString(16) + ' payload=' + (payload ? payload.toString('hex') : ''))
    return true
  }
  if (!device) {
    dlog('设备未连接, 丢弃包 cmd=0x' + (cmd & 0xff).toString(16))
    return false
  }
  try {
    // Halo PixelBar 的 HID 设备描述符中 Output Report 长度即为 64 字节, 无 Report ID 字节
    // (对比 halo-pixelbar-mcp/halo_core.py 的 hidapi 调用: 直接 device.write(64-byte packet))
    // 之前错误地在前面补了 0x00, 使 buffer 变成 65 字节, Windows HID 驱动报 INVALID_PARAMETER (0x57)
    const pkt = buildPacket(cmd, payload)
    const written = device.write(pkt)
    if (typeof written === 'number' && written < 0) {
      dlog('device.write 失败: count=' + written + ' (cmd=0x' + (cmd & 0xff).toString(16) + ')')
      return false
    }
    if (typeof written === 'number' && written !== pkt.length) {
      dlog('device.write 写入长度异常: expected=' + pkt.length + ' actual=' + written)
    }
    return true
  } catch (e) {
    dlog('device.write 异常:', e.message)
    return false
  }
}

// 像素屏主题色: 0xEF + 03 R G B 00 00 FF FF FF
function setThemeColor(r, g, b) {
  lastColor = { r: r & 0xff, g: g & 0xff, b: b & 0xff }
  const p = Buffer.from([0x03, lastColor.r, lastColor.g, lastColor.b, 0x00, 0x00, 0xff, 0xff, 0xff])
  return sendPacket(0xef, p)
}
// 动态滚动文本模式: 0xEF + 01 R G B 00 02 01 01 FF (右→左滚动)
function setDynamicScroll() {
  const { r, g, b } = lastColor
  return sendPacket(0xef, Buffer.from([0x01, r, g, b, 0x00, 0x02, 0x01, 0x01, 0xff]))
}
// 静态居中: 0xEF + 01 R G B 00 02 00 01 FF
function setStaticCenter() {
  const { r, g, b } = lastColor
  return sendPacket(0xef, Buffer.from([0x01, r, g, b, 0x00, 0x02, 0x00, 0x01, 0xff]))
}
// 时钟模式: 0xEF + 01 R G B 00 01 00 00 FF
function setClock() {
  const { r, g, b } = lastColor
  return sendPacket(0xef, Buffer.from([0x01, r, g, b, 0x00, 0x01, 0x00, 0x00, 0xff]))
}
// 按 layout 选择布局: 'center' => 静态居中(scroll=0, 部分固件不上屏); 其余 => 动态滚动(scroll=1)
function applyLyricLayout(layout) {
  if (layout === 'center') return setStaticCenter()
  return setDynamicScroll()
}

// ===== 居中模式 渐入渐出 (fade) =====
// 协议层没有原生 fade 指令 (0xEF 字节只控制布局/对齐, 0xE8 文字无 alpha),
// 故在子进程侧模拟亮度过渡: 渐出 = 旧字 RGB 1→0; 渐入 = 新字 RGB 0→1。
// 每一帧都重发 [0xEF(居中, RGB=亮度) + 0xE8(文字)] 一对, 确保即使 0xEF 触发重绘,
// 文字也立即跟随, 不会黑屏/丢字。
let fadeTimer = null
let centerActive = false // 当前屏上是否处于居中文字态
let centerText = '' // 当前居中屏上文字 (用于 fade 渐出时的"旧字")

function clearFade() {
  if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null }
}

// 仅调整居中文字亮度: 只发 0xEF(居中, RGB=主题色*mul), 不再发 0xE8
// 依赖前提: "已显示的文字会随 0xEF 的 RGB 变化" —— 这是 fade 能否生效的关键
function setCenterBrightness(mul) {
  if (!device && !simulated) { clearFade(); return }
  const { r, g, b } = lastColor
  const rr = Math.max(0, Math.min(255, Math.round(r * mul)))
  const gg = Math.max(0, Math.min(255, Math.round(g * mul)))
  const bb = Math.max(0, Math.min(255, Math.round(b * mul)))
  sendPacket(0xef, Buffer.from([0x01, rr, gg, bb, 0x00, 0x02, 0x00, 0x01, 0xff]))
  dlog('[fade] brightness mul=' + mul.toFixed(2) + ' rgb=' + rr + ',' + gg + ',' + bb)
}

// 换字帧: 发 布局(当前亮度) + 文字(0xE8) 一对
function renderCenterText(text, mul) {
  if (!device && !simulated) { clearFade(); return }
  const { r, g, b } = lastColor
  const rr = Math.max(0, Math.min(255, Math.round(r * mul)))
  const gg = Math.max(0, Math.min(255, Math.round(g * mul)))
  const bb = Math.max(0, Math.min(255, Math.round(b * mul)))
  sendPacket(0xef, Buffer.from([0x01, rr, gg, bb, 0x00, 0x02, 0x00, 0x01, 0xff]))
  const src = Buffer.from(String(text == null ? '' : text), 'utf8')
  const body = src.length > 48 ? src.slice(0, 48) : src
  const payload = Buffer.alloc(2 + body.length)
  payload[0] = 0x00
  payload[1] = body.length
  body.copy(payload, 2)
  sendPacket(0xe8, payload)
}

// 居中模式 文字切换:
//   已在显示且换了新句 -> 渐出旧字(只调亮度) → 换字(暗态) → 渐入新字(只调亮度)
//   首次进入 / 同句重发   -> 以暗态显示新字 → 渐入新字 (保证文字一定上屏)
function showCenterText(text) {
  if (!text) return
  clearFade()
  dlog('[fade] start text=' + JSON.stringify(text) + ' centerActive=' + centerActive + ' old=' + JSON.stringify(centerText))
  const old = centerText
  centerText = text
  const N = 6 // 渐变步数
  const stepMs = 45 // 每步间隔(ms), 整段切换约 0.5s

  if (centerActive && old && old !== text) {
    // 已在显示且换了新句: 完整 fade (渐出 → 换字 → 渐入)
    let phase = 'out'
    let step = 0
    function tick() {
      step++
      if (phase === 'out') {
        const mul = Math.max(0, 1 - step / N) // 1 -> 0
        setCenterBrightness(mul) // 旧字渐暗, 不重发文字
        if (step >= N) {
          renderCenterText(text, 0) // 换字: 新字以暗态出现
          phase = 'in'
          step = 0
          fadeTimer = setTimeout(tick, stepMs)
          return
        }
      } else {
        const mul = Math.min(1, step / N) // 0 -> 1
        setCenterBrightness(mul) // 新字渐亮
        if (step >= N) { centerActive = true; fadeTimer = null; dlog('[fade] done'); return }
      }
      fadeTimer = setTimeout(tick, stepMs)
    }
    tick()
  } else {
    // 首次进入 / 同句重发: 直接以暗态显示新字, 再渐亮 (确保文字一定上屏)
    renderCenterText(text, 0)
    let step = 0
    function tick() {
      step++
      const mul = Math.min(1, step / N)
      setCenterBrightness(mul) // 新字渐亮
      if (step >= N) { centerActive = true; fadeTimer = null; dlog('[fade] done'); return }
      fadeTimer = setTimeout(tick, stepMs)
    }
    tick()
  }
}

// 用当前色立即重渲染当前居中文字 (用于改色/刷新, 不带 fade)
function refreshCenter() {
  if (centerActive && centerText) renderCenterText(centerText, 1)
}
// 发文字: 0xE8 + [0, utf8_len, ...bytes]  (限制 48 字节 / 16 字)
function sendText(text) {
  const src = Buffer.from(String(text == null ? '' : text), 'utf8')
  const body = src.length > 48 ? src.slice(0, 48) : src
  const payload = Buffer.alloc(2 + body.length)
  payload[0] = 0x00
  payload[1] = body.length
  body.copy(payload, 2)
  return sendPacket(0xe8, payload)
}

function connect() {
  if (simulated) {
    emitStatus('模拟模式：未连接真实设备（node-hid 不可用或当前非 Windows）')
    return
  }
  try {
    const list = HID.devices() || []
    const matched = list.filter((d) => d.vendorId === VID && d.productId === PID)
    if (!matched.length) {
      device = null
      emitStatus('未找到 Halo PixelBar（VID 2D99 / PID A106）。请检查 USB 数据线并在 Windows 下以管理员权限运行。')
      return
    }
    const d = matched.find((x) => x.interface === 4) || matched[0]
    try { if (device) device.close() } catch (e) { /* ignore */ }
    device = new HID.HID(d.path)
    emitStatus()
  } catch (e) {
    device = null
    dlog('connect 异常:', e.message)
    emitStatus('连接失败：' + e.message)
  }
}

function emitStatus(note) {
  const msg = {
    type: 'status',
    connected: !!device,
    simulated,
    note: note || (device ? '已连接 Halo PixelBar' : (simulated ? '模拟模式（未连接设备）' : '未连接设备')),
  }
  process.stdout.write(JSON.stringify(msg) + '\n')
}

// ---- 指令分发 ----
function handle(msg) {
  if (!msg || !msg.type) return
  switch (msg.type) {
    case 'connect':
    case 'detect':
      connect()
      break
    case 'disconnect':
      clearFade()
      centerActive = false
      try { if (device) device.close() } catch (e) { /* ignore */ }
      device = null
      emitStatus('已断开')
      break
    case 'color':
      setThemeColor(msg.r || 0, msg.g || 0, msg.b || 0)
      refreshCenter() // 若正在居中显示文字, 立即用新色重渲染 (不带 fade)
      emitStatus()
      break
    case 'lyric-start':
      // 进入歌词第一句: 居中模式走 fade(渐入), 滚动模式直接显示
      clearFade()
      if (msg.layout === 'center') showCenterText(msg.text)
      else { centerActive = false; applyLyricLayout('scroll'); sendText(msg.text) }
      break
    case 'lyric':
      // 后续每句: 居中模式 fade(渐出旧字→渐入新字), 滚动模式直接发文字
      clearFade()
      if (msg.layout === 'center') showCenterText(msg.text)
      else { centerActive = false; sendText(msg.text) }
      break
    case 'title':
      // 标题: 同样按 layout 走 fade(居中) 或滚动
      clearFade()
      if (msg.layout === 'center') showCenterText(msg.text)
      else { centerActive = false; applyLyricLayout('scroll'); sendText(msg.text) }
      break
    case 'clock':
      clearFade()
      centerActive = false
      setClock()
      break
    case 'test':
      // 测试文字: 用当前 layout, 便于本机实测"居中"是否能上屏 + 看 fade 效果
      clearFade()
      if (msg.layout === 'center') showCenterText(msg.text || 'Halo PixelBar')
      else { centerActive = false; applyLyricLayout('scroll'); sendText(msg.text || 'Halo PixelBar') }
      break
    default:
      dlog('未知指令:', msg.type)
  }
}

// stdin 行式 JSON
let stdinBuf = ''
process.stdin.on('data', (chunk) => {
  stdinBuf += chunk.toString('utf8')
  let idx
  while ((idx = stdinBuf.indexOf('\n')) >= 0) {
    const line = stdinBuf.slice(0, idx)
    stdinBuf = stdinBuf.slice(idx + 1)
    const t = line.trim()
    if (!t) continue
    try { handle(JSON.parse(t)) } catch (e) { dlog('指令解析失败:', t, e.message) }
  }
})

// 初始连接并回报状态
connect()

process.on('SIGTERM', () => { try { if (device) device.close() } catch (e) { /* ignore */ }; process.exit(0) })
process.on('SIGINT', () => { try { if (device) device.close() } catch (e) { /* ignore */ }; process.exit(0) })
