import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usePlayerStore } from './player'

// 像素屏文字颜色预设 (RGB)
export const HALO_COLORS = [
  { name: '蓝', r: 102, g: 175, b: 255 },
  { name: '白', r: 255, g: 255, b: 255 },
  { name: '红', r: 255, g: 80, b: 80 },
  { name: '绿', r: 80, g: 230, b: 120 },
  { name: '黄', r: 255, g: 210, b: 80 },
  { name: '青', r: 80, g: 220, b: 230 },
  { name: '品红', r: 230, g: 100, b: 230 },
]

// 花再 Halo PixelBar 联动 store
//   - 通过 window.hanliradio.halo 把指令交给主进程子进程 (node-hid 写 HID)
//   - 50ms 扫描播放状态, 歌词行变化即上屏; 切歌展标题 3s; 暂停/无歌词切时钟待机
export const useHaloStore = defineStore('halo', () => {
  const enabled = ref(false)
  const connected = ref(false)
  const simulated = ref(false)
  const note = ref('')
  const color = ref({ ...HALO_COLORS[0] })
  const lyricLayout = ref('scroll') // 'scroll' 动态滚动 | 'center' 静态居中

  let lastLine = ''
  let lastSongId = ''
  let lastSent = '' // 去重: 避免 50ms 内重复写 HID
  let titleTimer = null
  let scanner = null
  let state = 'clock' // 当前屏显模式: 'clock' | 'title' | 'lyric'
  let relayout = false // 切换布局后, 下一帧强制重发 lyric-start 以应用新布局

  function haloApi() {
    return window.hanliradio && window.hanliradio.halo
  }

  // 统一出口: 仅在内容/模式变化时真正下发, 减少 HID 写入频率
  function push(kind, payload) {
    const key = kind + ':' + (payload || '')
    if (key === lastSent) return
    lastSent = key
    const api = haloApi()
    if (!api) return
    if (kind === 'lyric') api.send({ type: 'lyric', text: payload })
    else if (kind === 'lyric-start') api.send({ type: 'lyric-start', text: payload, layout: lyricLayout.value })
    else if (kind === 'title') api.send({ type: 'title', text: payload, layout: lyricLayout.value })
    else if (kind === 'clock') api.send({ type: 'clock' })
  }

  function applyColor() {
    haloApi()?.send({ type: 'color', ...color.value })
  }

  function sendTest(text) {
    haloApi()?.send({ type: 'test', text: text || 'Halo PixelBar', layout: lyricLayout.value })
  }

  function onStatus(s) {
    connected.value = !!s.connected
    simulated.value = !!s.simulated
    note.value =
      s.note ||
      (s.connected
        ? '已连接 Halo PixelBar'
        : s.simulated
        ? '模拟模式（未连接设备，仅日志）'
        : '未连接设备')
  }

  // 50ms 扫描: 当前歌词行 / 切歌标题 / 时钟待机
  // 关键优化: 从 非-lyric 状态切到歌词的第一句才设一次滚动模式 (lyric-start),
  //          之后每句只发文字 (lyric), 不让设备每句重置滚动动画 => 上屏丝滑
  function scan() {
    if (!enabled.value) return
    const player = usePlayerStore()
    const cur = player.current
    const playing = !!(player.audio && !player.audio.paused)
    const lines = player.lyricLines || []
    const hasSong = !!(cur && (cur.id || cur.name))

    // 无歌 / 暂停 / 无歌词 → 时钟待机 (仅在状态变化时下发一次)
    if (!hasSong || !playing || !lines.length) {
      if (state !== 'clock') {
        state = 'clock'
        lastLine = ''
        push('clock')
      }
      lastSongId = hasSong ? (cur.id || cur.name) : ''
      return
    }

    const songId = cur.id || cur.name
    if (songId !== lastSongId) {
      // 切歌: 显示「歌名 - 歌手」3 秒, 再回到歌词扫描
      lastSongId = songId
      state = 'title'
      lastLine = ''
      push('title', `${cur.name || ''}${cur.artists ? ' - ' + cur.artists : ''}`.trim())
      if (titleTimer) clearTimeout(titleTimer)
      titleTimer = setTimeout(() => {
        titleTimer = null
        lastLine = ''
      }, 3000)
      return
    }
    if (titleTimer) return // 切歌头 3s 内保持标题, 不覆盖

    // 定位当前歌词行
    const t = player.progress || 0
    let idx = -1
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= t) idx = i
      else break
    }
    const text = idx >= 0 ? lines[idx].text || '' : ''
    if (!text) return
    // 第一句歌词 (或刚切换布局): 设一次布局 + 文字; 之后只发文字, 状态连续
    if (state !== 'lyric' || relayout) {
      state = 'lyric'
      relayout = false
      lastLine = text
      push('lyric-start', text)
    } else if (text !== lastLine) {
      lastLine = text
      push('lyric', text)
    }
  }

  function startScanner() {
    if (scanner) return
    scanner = setInterval(scan, 50)
  }
  function stopScanner() {
    if (scanner) {
      clearInterval(scanner)
      scanner = null
    }
  }

  function init() {
    if (!haloApi()) return
    try { enabled.value = localStorage.getItem('halo:enabled') === '1' } catch (e) { /* ignore */ }
    try {
      const c = JSON.parse(localStorage.getItem('halo:color') || 'null')
      if (c && typeof c.r === 'number') color.value = c
    } catch (e) { /* ignore */ }
    try {
      const l = localStorage.getItem('halo:layout')
      if (l === 'center' || l === 'scroll') lyricLayout.value = l
    } catch (e) { /* ignore */ }
    haloApi().onStatus(onStatus)
    haloApi().send({ type: 'connect' }) // 主动触发子进程回传最新连接状态
    if (enabled.value) {
      applyColor()
      startScanner()
    }
  }

  function setEnabled(v) {
    enabled.value = v
    try { localStorage.setItem('halo:enabled', v ? '1' : '0') } catch (e) { /* ignore */ }
    if (v) {
      applyColor()
      startScanner()
    } else {
      stopScanner()
      state = 'clock'
      push('clock')
    }
  }

  function setColor(c) {
    color.value = { ...c }
    try { localStorage.setItem('halo:color', JSON.stringify(c)) } catch (e) { /* ignore */ }
    applyColor()
  }

  // 切换显示方式: 'scroll' 动态滚动(固件必显示) | 'center' 静态居中(部分固件不支持)
  function setLyricLayout(layout) {
    if (layout !== 'scroll' && layout !== 'center') return
    lyricLayout.value = layout
    try { localStorage.setItem('halo:layout', layout) } catch (e) { /* ignore */ }
    // 若正在显示歌词, 下一帧强制用新布局重发 (立即生效, 无需切歌)
    if (state === 'lyric') relayout = true
  }

  return {
    enabled,
    connected,
    simulated,
    note,
    color,
    lyricLayout,
    init,
    setEnabled,
    setColor,
    setLyricLayout,
    sendTest,
    HALO_COLORS,
  }
})
