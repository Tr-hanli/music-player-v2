// 播放器状态 — 队列、当前曲目、播放控制、音频事件
import { defineStore } from 'pinia'
import * as api from '@/api'
import { useLibraryStore } from './library'

// 解析 LRC 歌词 -> [{ time: 秒, text }]（支持一行多时间戳 [00:12.34][01:00.00]）
function parseLrc(lrc) {
  const lines = []
  const re = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
  for (const raw of String(lrc).split('\n')) {
    const text = raw.replace(re, '').trim()
    re.lastIndex = 0
    const times = []
    let m
    while ((m = re.exec(raw)) !== null) {
      const mm = parseInt(m[1], 10)
      const ss = parseInt(m[2], 10)
      const xx = m[3] ? parseInt(m[3].padEnd(3, '0'), 10) : 0
      times.push(mm * 60 + ss + xx / 1000)
    }
    if (text && times.length) {
      for (const t of times) lines.push({ time: t, text })
    }
  }
  lines.sort((a, b) => a.time - b.time)
  return lines
}

// 音质档位（与 server /api/url?quality= 对齐）
export const QUALITIES = [
  { id: '128k', label: '标准', desc: 'MP3 128kbps · 省流量' },
  { id: '320k', label: '高品质', desc: 'MP3 320kbps · 主流推荐' },
  { id: 'flac', label: '无损', desc: 'FLAC · CD 级音质' },
  { id: 'flac24bit', label: '24bit', desc: 'FLAC 24bit · 接近母带' },
  { id: 'hires', label: 'Hi-Res', desc: 'Hi-Resolution · 母带级' },
]
const QUALITY_KEY = 'hanliradio-quality'
const DEFAULT_QUALITY = '320k'

// 降级链 (从上到下: 高 → 低). audio.error 时自动找下一档重试
//   hires(RS01) > flac24bit > flac(F000) > 320k(M500) > 128k(M800)
const QUALITY_LADDER = ['hires', 'flac24bit', 'flac', '320k', '128k']
function nextLowerQuality(q) {
  const i = QUALITY_LADDER.indexOf(q)
  if (i < 0 || i >= QUALITY_LADDER.length - 1) return null
  return QUALITY_LADDER[i + 1]
}

// 音频 URL → 反向代理 URL
// 关键: aqqmusic.tc.qq.com / stream.qqmusic.qq.com 的 vkey 签名绑死 UA/IP + 单次消费,
//   浏览器 audio 直接 GET 会被 QQ CDN 拒绝 (code=4)。所有外部音频 URL 一律走 server
//   /api/audio/<id> (server 自己 fetch + 下载到本地 temp 缓存, 浏览器只跟同源通讯, Range/seek 全支持)。
// 例外: 已经是同源 (/开头) 或 blob: data: 不再包一层
function toProxy(url) {
  if (!url) return url
  if (/^(\/api\/|blob:|data:|https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/)/i.test(url)) {
    // 同源 / blob / data: / 已经是代理 URL 直接用
    return url
  }
  // 兜底: 万一后端漏下载, 仍包一层 /api/proxy/legacy (理论上不会触发, 因为上面 /api/url 已下载)
  return `/api/proxy/legacy?url=${encodeURIComponent(url)}`
}

function loadQuality() {
  try {
    const v = localStorage.getItem(QUALITY_KEY)
    if (QUALITIES.some((q) => q.id === v)) return v
  } catch (_) { /* SSR / privacy mode ignore */ }
  return DEFAULT_QUALITY
}

export const usePlayerStore = defineStore('player', {
  state: () => ({
    audio: typeof window !== 'undefined' ? new Audio() : null,
    queue: [],
    currentIndex: -1,
    isPlaying: false,
    progress: 0,
    duration: 0,
    volume: 0.8,
    mode: 'sequence', // sequence | loop-one | loop-all | shuffle
    source: '', // 'lx' | 'direct' | '' for the current song
    errorMsg: '',
    errorCode: '', // 'fetch' | 'audio' | 'decode' — 让 UI 能区分"取链失败" vs "音频解码失败"
    quality: loadQuality(), // 当前音质档位 id
    // 歌词
    lyric: '',
    lyricLines: [], // [{ time, text }]
    lyricLoading: false,
    lyricError: '',
    showLyric: false, // 歌词面板开关
    _bound: false,
    _audioRetried: false,        // 当前歌曲 audio.error 后是否已自动降级过
    _lastRetriedKey: '',         // 上一次降级时的 song 唯一标识 (跨歌自动重置 _audioRetried)
  }),
  getters: {
    current(state) {
      return state.currentIndex >= 0 ? state.queue[state.currentIndex] : null
    },
    hasNext(state) {
      if (state.mode === 'loop-all' || state.mode === 'loop-one') return state.queue.length > 0
      return state.currentIndex < state.queue.length - 1
    },
    hasPrev(state) {
      return state.currentIndex > 0
    },
  },
  actions: {
    _bindAudioEvents() {
      if (this._bound || !this.audio) return
      this._bound = true
      this.audio.addEventListener('timeupdate', () => {
        this.progress = this.audio.currentTime
      })
      this.audio.addEventListener('durationchange', () => {
        this.duration = this.audio.duration || 0
      })
      this.audio.addEventListener('loadedmetadata', () => {
        this.duration = this.audio.duration || 0
      })
      this.audio.addEventListener('ended', () => {
        this._onEnded()
      })
      this.audio.addEventListener('error', () => {
        // MediaError code: 1=ABORTED, 2=NETWORK, 3=DECODE, 4=SRC_NOT_SUPPORTED
        const code = this.audio.error ? this.audio.error.code : 0
        const REASON = {
          1: '请求中止',
          2: '网络错误',
          3: '解码失败',
          4: '格式不支持',
        }
        const reason = REASON[code] || `未知错误(${code})`
        const url = (this.audio.src || '').slice(0, 100)
        console.warn(`[player] audio.error code=${code} (${reason}) q=${this.quality} url=${url}`)
        // code 2(NETWORK) 经常是 QQ vkey 短期签名过期; 其他都视为格式/解码问题
        this.errorCode = code === 2 ? 'fetch' : 'audio'
        this.errorMsg = `音频加载失败 · ${reason}`
        this.isPlaying = false
        if (!this.current) return
        const song = this.current
        const songKey = `${song.platform}:${song.id}`

        // 兜底阶梯 (每首歌仅走一次, 防无限循环):
        //   ① 官方换更低音质重试 (hires/flac → 320k → 128k, MP3 兼容性最好)
        //   ② 128k 还失败 → 换 LX 公益源重播 (绕过官方 CDN 的 IP 风控)
        //   ③ LX 也失败 → 自动切下一首或留原位给明确提示
        if (this._retryStage === undefined) this._retryStage = 0
        if (this._retryKey !== songKey) {
          this._retryStage = 0
          this._retryKey = songKey
        }

        const tryLxFallback = async () => {
          console.warn(`[player] 官方 ${this.quality} 失败, 尝试 LX 公益源兜底`)
          this.errorMsg = `官方源不可播，正在尝试 LX 公益源…`
          try {
            const r = await api.getMusicUrl(song, this.quality, true)
            if (r.status === 'success' && r.url) {
              console.warn(`[player] LX 兜底命中, 换源重播: ${r.url.slice(0, 80)}`)
              this.source = 'lx'
              const proxiedUrl = toProxy(r.url)
              console.log(`[player] LX audio.src = ${proxiedUrl.slice(0, 100)}`)
              this.audio.src = proxiedUrl
              this.audio.volume = this.volume
              try { await this.audio.play() } catch (e) { /* ignore */ }
              return
            }
          } catch (e) { /* ignore */ }
          // LX 也失败 → 切下一首或留原位
          const prevIdx = this.currentIndex
          this.next()
          if (this.currentIndex === prevIdx || !this.current) {
            this.errorCode = 'audio'
            this.errorMsg = `播放失败 · ${reason} (官方与 LX 公益源均不可播，请换源或稍后重试)`
            console.warn(`[player] LX 兜底也失败, 队列末尾, 兜底失败留原位`)
          } else {
            this.errorCode = ''
            this.errorMsg = `已自动跳到下一首 (上一首不可播)`
          }
        }

        if (this._retryStage === 0) {
          const lower = nextLowerQuality(this.quality)
          if (lower) {
            this._retryStage = 1
            this.quality = lower
            try { localStorage.setItem(QUALITY_KEY, lower) } catch {}
            this.errorMsg = `已自动降级到 ${lower} 重试…`
            console.warn(`[player] 自动从 ${this.quality} 降到 ${lower} 重试`)
            setTimeout(() => this._playCurrent(), 250)
            return
          }
          // 已在最低音质 → 直接进 LX 兜底
          this._retryStage = 1
          tryLxFallback()
          return
        }

        // _retryStage>=1 仍失败 (LX 兜底已试过或当前正在 LX 兜底) → 切下一首
        const prevIdx = this.currentIndex
        this.next()
        if (this.currentIndex === prevIdx || !this.current) {
          this.errorCode = 'audio'
          this.errorMsg = `播放失败 · ${reason} (官方与 LX 公益源均不可播，请换源或稍后重试)`
          console.warn(`[player] 兜底失败, 队列末尾, 留原位`)
        } else {
          this.errorCode = ''
          this.errorMsg = `已自动跳到下一首 (上一首不可播)`
        }
      })
      this.audio.addEventListener('play', () => { this.isPlaying = true })
      this.audio.addEventListener('pause', () => { this.isPlaying = false })
      this.audio.volume = this.volume
    },
    _onEnded() {
      if (this.mode === 'loop-one') {
        this.audio.currentTime = 0
        this.audio.play()
        return
      }
      this.next()
    },
    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v))
      if (this.audio) this.audio.volume = this.volume
      try { localStorage.setItem('hanliradio-volume', String(this.volume)) } catch {}
    },
    initVolume() {
      try {
        const v = parseFloat(localStorage.getItem('hanliradio-volume') || '0.8')
        if (!Number.isNaN(v)) this.setVolume(v)
      } catch {}
    },
    cycleMode() {
      const order = ['sequence', 'loop-all', 'loop-one', 'shuffle']
      this.mode = order[(order.indexOf(this.mode) + 1) % order.length]
    },
    modeLabel() {
      return { sequence: '顺序', 'loop-all': '列表循环', 'loop-one': '单曲循环', shuffle: '随机' }[this.mode] || '顺序'
    },
    qualityLabel() {
      const q = QUALITIES.find((x) => x.id === this.quality)
      return q ? q.label : '标准'
    },
    // 切换音质: 持久化 + 如果正在播放则重新取链
    async setQuality(q) {
      if (!QUALITIES.some((x) => x.id === q)) return
      this.quality = q
      try { localStorage.setItem(QUALITY_KEY, q) } catch (_) { /* ignore */ }
      // 若有当前歌曲, 立即重新取链 + 播放
      if (this.current) {
        try { await this._playCurrent() } catch (_) { /* ignore */ }
      }
    },
    async playSong(song) {
      this._bindAudioEvents()
      let idx = this.queue.findIndex((s) => s.platform === song.platform && s.id === song.id)
      if (idx === -1) {
        this.queue.push(song)
        idx = this.queue.length - 1
      }
      this.currentIndex = idx
      const lib = useLibraryStore()
      lib.pushHistory(song)
      await this._playCurrent()
    },
    async _playCurrent() {
      const song = this.current
      if (!song || !this.audio) return
      // 跨歌自动重置降级标志: 新歌允许再次尝试自动降级
      const songKey = `${song.platform}:${song.id}`
      if (this._lastRetriedKey !== songKey) {
        this._audioRetried = false
      }
      this.errorCode = ''
      this.errorMsg = ''
      this.progress = 0
      this.duration = song.duration || 0
      const r = await api.getMusicUrl(song, this.quality)
      console.log(`[player] /api/url q=${this.quality} status=${r.status} source=${r.source || '-'} url=${r.url ? r.url.slice(0, 80) : 'EMPTY'}`)
      if (r.status !== 'success' || !r.url) {
        this.errorCode = 'fetch'
        this.errorMsg = r.msg || '取链失败'
        console.warn('[player] 取链失败:', r.msg)
        return
      }
      this.source = r.source || ''
      const proxiedUrl = toProxy(r.url)
      console.log(`[player] audio.src = ${proxiedUrl.slice(0, 100)}`)
      this.audio.src = proxiedUrl
      this.audio.volume = this.volume
      try { await this.audio.play() } catch (e) {
        console.warn('[player] play() rejected', e)
      }
      this.loadLyric(song)
    },
    async loadLyric(song) {
      this.lyric = ''
      this.lyricLines = []
      this.lyricError = ''
      this.lyricLoading = true
      try {
        const r = await api.getLyric(song)
        const text = (r && r.lyric) || ''
        console.log('[lyric] API resp:', {
          status: r && r.status,
          lyricLen: text.length,
          head: text.slice(0, 120),
          platform: song && song.platform,
          id: song && song.id,
        })
        if (!text || text === '(暂无歌词)') {
          this.lyricLines = []
        } else {
          this.lyric = text
          this.lyricLines = parseLrc(text)
          console.log('[lyric] parsed lines:', this.lyricLines.length)
        }
      } catch (e) {
        console.error('[lyric] loadLyric 失败:', e)
        this.lyricError = '歌词加载失败'
        this.lyricLines = []
      } finally {
        this.lyricLoading = false
      }
    },
    toggleLyric() {
      this.showLyric = !this.showLyric
    },
    retryLyric() {
      if (this.current) this.loadLyric(this.current)
    },
    togglePlay() {
      if (!this.audio || !this.audio.src) return
      if (this.audio.paused) this.audio.play()
      else this.audio.pause()
    },
    seek(t) {
      if (!this.audio || !this.audio.src) return
      this.audio.currentTime = Math.max(0, Math.min(this.duration || 0, t))
    },
    next() {
      if (this.queue.length === 0) return
      let nextIdx = this.currentIndex + 1
      if (this.mode === 'shuffle') {
        if (this.queue.length === 1) return this._playCurrent()
        do { nextIdx = Math.floor(Math.random() * this.queue.length) } while (nextIdx === this.currentIndex)
      } else if (nextIdx >= this.queue.length) {
        if (this.mode === 'loop-all') nextIdx = 0
        else return
      }
      this.currentIndex = nextIdx
      const lib = useLibraryStore()
      lib.pushHistory(this.current)
      return this._playCurrent()
    },
    prev() {
      if (this.audio && this.audio.currentTime > 3) {
        this.audio.currentTime = 0
        return
      }
      if (this.currentIndex > 0) this.currentIndex--
      const lib = useLibraryStore()
      if (this.current) lib.pushHistory(this.current)
      return this._playCurrent()
    },
    addToQueue(song) {
      this.queue.push(song)
    },
    // 把 song 插入到当前播放歌曲的**下一首**位置 (用于 SongMoreMenu "下一首播放")
    // - 没在播: 直接追加到队尾
    // - 在播: 插入 currentIndex+1, 后续歌曲后挪
    playNext(song) {
      if (!song) return
      // 已经在队列里 → 不重复入队, 仅移到下一位
      const existIdx = this.queue.findIndex((s) => s.platform === song.platform && s.id === song.id)
      if (existIdx === -1) {
        const insertAt = this.currentIndex >= 0 ? this.currentIndex + 1 : this.queue.length
        this.queue.splice(insertAt, 0, song)
        return
      }
      // 已存在 → 把它的位置挪到当前下一首
      if (existIdx === this.currentIndex + 1) return // 本来就在下一首, 啥也不做
      const [item] = this.queue.splice(existIdx, 1)
      // 删后下标回退保护
      if (this.currentIndex > existIdx) this.currentIndex--
      const insertAt = this.currentIndex + 1
      this.queue.splice(insertAt, 0, item)
    },
    // 用整份列表替换队列并从 startIdx 开始播放
    // 注意：current 是 queue[currentIndex]，这里必须直接赋值 startIdx
    // （原来是 startIdx - 1，会导致 startIdx=0 时 currentIndex=-1 → current=null → 播不出来）
    async setQueue(list, startIdx = 0) {
      this._bindAudioEvents()
      this.queue = [...list]
      this.currentIndex = startIdx
      await this._playCurrent()
    },
    // 跳到队列第 i 首并播放 (与 next() 不同: next 只能往后/循环, playIdx 任意跳转)
    async playIdx(i) {
      if (i < 0 || i >= this.queue.length) return
      if (i === this.currentIndex) return // 已在播, 不重置
      this.currentIndex = i
      const lib = useLibraryStore()
      if (this.current) lib.pushHistory(this.current)
      return this._playCurrent()
    },
    // 从队列删除第 i 首 (注意修 currentIndex, 否则 current 会变 null)
    removeFromQueue(i) {
      if (i < 0 || i >= this.queue.length) return
      const wasCurrent = i === this.currentIndex
      this.queue.splice(i, 1)
      if (wasCurrent) {
        if (this.queue.length === 0) {
          this.currentIndex = -1
          if (this.audio) {
            this.audio.pause()
            this.audio.src = ''
          }
          this.isPlaying = false
          return
        }
        // 删的是最后一首: currentIndex 退到队尾 (即原倒数第二首变新最后一首)
        if (this.currentIndex >= this.queue.length) this.currentIndex = this.queue.length - 1
        return this._playCurrent()
      } else if (i < this.currentIndex) {
        // 当前之前的被删, currentIndex 前移
        this.currentIndex--
      }
    },
    // 清空队列 (一次到位, 不触发 _playCurrent; 清空后等用户主动点歌才恢复播放)
    clearQueue() {
      this.queue = []
      this.currentIndex = -1
      if (this.audio) {
        this.audio.pause()
        this.audio.src = ''
      }
      this.isPlaying = false
      this.progress = 0
      this.duration = 0
      this.lyric = ''
      this.lyricLines = []
    },
  },
})