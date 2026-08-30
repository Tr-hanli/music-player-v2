// 本地资料库 — 我喜欢 / 自建歌单 / 播放历史 (持久化到 localStorage)
import { defineStore } from 'pinia'

const KEY = 'hanliradio-library-v1'
const defaultData = {
  favorites: [],
  playlists: [{ id: 'default', name: '我的歌单', songs: [] }],
  history: [],
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return structuredClone(defaultData)
    return { ...structuredClone(defaultData), ...JSON.parse(raw) }
  } catch (e) {
    return structuredClone(defaultData)
  }
}

export const useLibraryStore = defineStore('library', {
  state: () => load(),
  getters: {
    isFavor: (state) => (song) =>
      state.favorites.some((s) => s.platform === song.platform && s.id === song.id),
  },
  actions: {
    _save() {
      const { favorites, playlists, history } = this
      try {
        localStorage.setItem(KEY, JSON.stringify({ favorites, playlists, history }))
      } catch (e) { /* quota */ }
    },
    toggleFavor(song) {
      const i = this.favorites.findIndex((s) => s.platform === song.platform && s.id === song.id)
      if (i === -1) this.favorites.push({ ...song, addedAt: Date.now() })
      else this.favorites.splice(i, 1)
      this._save()
    },
    pushHistory(song) {
      this.history = [
        song,
        ...this.history.filter((s) => !(s.platform === song.platform && s.id === song.id)),
      ].slice(0, 100)
      this._save()
    },
    addToPlaylist(pid, song) {
      const p = this.playlists.find((x) => x.id === pid)
      if (!p) return
      if (p.songs.some((s) => s.platform === song.platform && s.id === song.id)) return
      p.songs.push(song)
      this._save()
    },
    createPlaylist(name) {
      const id = 'pl-' + Date.now()
      this.playlists.push({ id, name, songs: [] })
      this._save()
      return id
    },
    removePlaylist(id) {
      this.playlists = this.playlists.filter((p) => p.id !== id)
      this._save()
    },
  },
})