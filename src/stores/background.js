// 自定义背景 store —— 支持上传图片 / 视频作为专属背景
// 用 IndexedDB 持久化 Blob (localStorage 装不下大文件), 刷新后自动还原
// 真正的渲染由 App.vue 根据 state.type / state.url 完成, 这里只管数据与持久化

import { defineStore } from 'pinia'

const DB_NAME = 'hanliradio'
const STORE = 'bg'
const KEY = 'current'

// ---- 极简 IndexedDB 封装 ----
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
function idbGet(key) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly')
        const r = tx.objectStore(STORE).get(key)
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
  )
}
function idbSet(key, val) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put(val, key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
  )
}
function idbDel(key) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).delete(key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
  )
}

// 仅接受主人指定的格式
const IMAGE_TYPES = ['image/jpeg', 'image/png'] // 覆盖 .jpg .jpeg .png
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/ogg']
const MAX_SIZE = 100 * 1024 * 1024 // 100MB 软上限

export const useBackgroundStore = defineStore('background', {
  state: () => ({
    type: 'none', // 'none' | 'image' | 'video'
    url: '', // object URL (内存)
    name: '',
    loading: false,
    error: '',
  }),
  getters: {
    hasCustom: (s) => s.type !== 'none' && !!s.url,
  },
  actions: {
    // 应用启动: 从 IDB 还原上次上传的背景
    async init() {
      try {
        const rec = await idbGet(KEY)
        if (rec && rec.blob && rec.type) {
          if (this.url) URL.revokeObjectURL(this.url)
          this.url = URL.createObjectURL(rec.blob)
          this.type = rec.type
          this.name = rec.name || ''
        }
      } catch (_) {
        /* IDB 不可用时静默忽略, 退回主题渐变 */
      }
    },
    _validate(type, file) {
      const isImg = IMAGE_TYPES.includes(file.type)
      const isVid = VIDEO_TYPES.includes(file.type)
      if (type === 'image' && !isImg)
        return '仅支持 JPG / JPEG / PNG 图片'
      if (type === 'video' && !isVid)
        return '仅支持 MP4 / WebM / OGG 视频'
      if (file.size > MAX_SIZE) return '文件过大，请控制在 100MB 以内'
      return ''
    },
    async setFile(type, file) {
      this.error = ''
      const err = this._validate(type, file)
      if (err) {
        this.error = err
        return false
      }
      this.loading = true
      try {
        if (this.url) URL.revokeObjectURL(this.url)
        const url = URL.createObjectURL(file)
        this.url = url
        this.type = type
        this.name = file.name
        await idbSet(KEY, { type, name: file.name, blob: file })
        return true
      } catch (e) {
        this.error = '保存失败：' + (e?.message || e)
        return false
      } finally {
        this.loading = false
      }
    },
    async clear() {
      try {
        if (this.url) URL.revokeObjectURL(this.url)
        this.url = ''
        this.type = 'none'
        this.name = ''
        await idbDel(KEY)
      } catch (_) {
        /* ignore */
      }
    },
  },
})
