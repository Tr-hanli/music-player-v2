// 播放器状态 — 队列、当前曲目、播放控制、音频事件
import { defineStore } from 'pinia'
import * as api from '@/api'
import { useLibraryStore } from './library'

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
    _bound: false,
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
        this.errorMsg = '音频加载失败'
        this.isPlaying = false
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
      this.errorMsg = ''
      this.progress = 0
      this.duration = song.duration || 0
      const r = await api.getMusicUrl(song)
      if (r.status !== 'success' || !r.url) {
        this.errorMsg = r.msg || '取链失败'
        console.warn('[player] 取链失败:', r.msg)
        return
      }
      this.source = r.source || ''
      this.audio.src = r.url
      this.audio.volume = this.volume
      try { await this.audio.play() } catch (e) {
        console.warn('[player] play() rejected', e)
      }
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
    setQueue(list, startIdx = 0) {
      this.queue = [...list]
      this.currentIndex = startIdx - 1
      this._playCurrent()
    },
  },
})