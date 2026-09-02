// UI 路由状态 —— 轻量自建路由 (项目无 vue-router)
// 用于切换歌单详情 / 歌手详情等需要「点 X → 进入详情页」的场景
//
// v19 升级：详情页支持"返回上一级"
//   - 新增 route + viewStack：详情页进入时压栈 (route + 3 个 meta), 返回时弹栈
//   - openXxx(meta) 自动压栈并切换 route 到对应详情页
//   - closeXxx / goBack() 弹栈恢复上一级 route + meta
//   - navigate(target) 是顶层入口 (顶 nav / 设置 / 搜索), 会清栈
//   - 顶层 → 详情 → 详情 多级嵌套时, 返回能逐级回退到最初来源

import { defineStore } from 'pinia'

// 整体窗口透明度：滑块表示"透明度%" (0=完全不透明, 100=最通透)。
// 真实效果由 Electron 主进程 BrowserWindow.setOpacity() 整窗统一半透明实现，
// 渲染进程这边只存值 + 经 preload 桥下发。浏览器(Vite dev)下桥不存在 → 静默 no-op。
const WINDOW_OPACITY_KEY = 'hanliradio-window-opacity'
const WINDOW_OPACITY_DEFAULT = 0 // 默认完全不透明
function loadWindowOpacity() {
  try {
    const v = localStorage.getItem(WINDOW_OPACITY_KEY)
    const n = Number(v)
    if (!Number.isNaN(n) && n >= 0 && n <= 100) return n
  } catch (_) { /* ignore */ }
  return WINDOW_OPACITY_DEFAULT
}

export const useUiStore = defineStore('ui', {
  state: () => ({
    route: 'discover',     // 当前顶层路由 key (与 App.vue 原 route 同义)
    viewStack: [],         // 历史栈, 每项 { route, playlistMeta, artistMeta, albumMeta }
    playlistMeta: null,    // { id, name, cover, songCount, hostUin, platform } | null
    artistMeta: null,      // { id, name, platform } | null —— 搜索结果点歌手名进入歌手详情
    albumMeta: null,       // { id, name, cover, artists, platform } | null —— 歌手详情点专辑进入专辑详情
    toast: '',             // 全局轻量提示 (3s 自动消)
    mvOverlay: null,       // MV 全屏播放覆盖层 { url, name, artists } | null (SongMoreMenu "播放MV" 用)
    windowOpacity: loadWindowOpacity(), // 整体窗口透明度 0..100 (界面外观 → 整窗半透明)
  }),

  actions: {
    // ==================== 顶层导航 ====================
    // 顶 nav / 设置 / 搜索 等顶层入口调用, 会清空栈并直接到目标
    //   - searchKeyword 不归 ui store 管 (那是 SearchView 的 prop), 由 App.vue 单独维护
    navigate(target) {
      if (!target) return
      this.viewStack = []
      this.route = target
    },

    // ==================== 内部: 压栈快照 ====================
    _snapshot() {
      return {
        route: this.route,
        playlistMeta: this.playlistMeta,
        artistMeta: this.artistMeta,
        albumMeta: this.albumMeta,
      }
    },

    // ==================== 详情页入栈 ====================
    // 进入详情页: 把当前 (route + 3 个 meta) 快照入栈, 然后设置对应 meta 并切 route
    //   - 这样 goBack() 能恢复进入详情之前的"完整"上下文
    openPlaylist(meta) {
      this.viewStack.push(this._snapshot())
      this.playlistMeta = meta || null
      this.route = 'songlist'
    },
    openArtist(meta) {
      this.viewStack.push(this._snapshot())
      this.artistMeta = meta || null
      this.route = 'artist-detail'
    },
    openAlbum(meta) {
      this.viewStack.push(this._snapshot())
      this.albumMeta = meta || null
      this.route = 'album-detail'
    },
    // ==================== 设置页入栈 ====================
    // 设置也是"次级页面"语义: 从首页 / 任意 tab 齿轮进, 都应该能返回原页面,
    // 而非清栈回到首页. 与 openPlaylist/openArtist/openAlbum 完全对称.
    openSettings() {
      this.viewStack.push(this._snapshot())
      this.route = 'settings'
    },

    // ==================== 返回上一级 ====================
    // 弹栈: 恢复进入详情前的 route + meta
    //   - 栈空时, 默认回 discover (首页) 并清空所有 meta (保险兜底)
    //   - 返回 true 表示成功弹出, false 表示栈空已兜底
    goBack() {
      if (!this.viewStack.length) {
        this.route = 'discover'
        this.playlistMeta = null
        this.artistMeta = null
        this.albumMeta = null
        return false
      }
      const prev = this.viewStack.pop()
      this.route = prev.route || 'discover'
      this.playlistMeta = prev.playlistMeta || null
      this.artistMeta = prev.artistMeta || null
      this.albumMeta = prev.albumMeta || null
      return true
    },

    // ==================== 兼容旧 API ====================
    // 历史代码里 closePlaylist/closeArtist/closeAlbum 是返回动作, 现在内部走 goBack()
    //   - 外部调用点 (3 个详情页的返回按钮) 不需要改名
    //   - 行为: 弹栈恢复上一级, 而不是"直接回首页"
    closePlaylist() {
      this.goBack()
    },
    closeArtist() {
      this.goBack()
    },
    closeAlbum() {
      this.goBack()
    },

    // ==================== 全局轻量 toast ====================
    // showToast(msg, ms=2400): 提示文本, 默认 2.4s 自动消
    // 注意: action 名避开 state 的 toast (存当前消息), 否则 pinia 同名冲突 ui.toast 会是字符串不是函数
    showToast(msg, ms = 2400) {
      this.toast = String(msg || '')
      if (this._toastTimer) clearTimeout(this._toastTimer)
      this._toastTimer = setTimeout(() => {
        this.toast = ''
        this._toastTimer = null
      }, ms)
    },

    // ==================== MV 全屏覆盖层 ====================
    // playMv({url, name, artists}): 弹出全屏 video 覆盖层; closeMv() 关闭并暂停
    //   - url 来自 api.getMv() 拿到的 mv_url
    //   - 没 url 时直接 toast 提示
    playMv(meta) {
      const url = meta && meta.url
      if (!url) {
        this.showToast(meta && meta.msg ? meta.msg : '该歌曲暂无 MV')
        return
      }
      this.mvOverlay = { url, name: meta.name || '', artists: meta.artists || '' }
    },
    closeMv() {
      this.mvOverlay = null
    },

    // ==================== 整体窗口透明度 ====================
    // setWindowOpacity(v): 0..100 (透明度%), localStorage 持久化并经 preload 桥下发到主进程 setOpacity
    // applyWindowOpacity(): 折算成 0.15~1.0 的窗口不透明度 (0%→1.0 不透明, 100%→0.15 最通透) 下发
    setWindowOpacity(v) {
      const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)))
      this.windowOpacity = n
      try { localStorage.setItem(WINDOW_OPACITY_KEY, String(n)) } catch (_) { /* ignore */ }
      this.applyWindowOpacity()
    },
    applyWindowOpacity() {
      const op = Math.max(0.15, 1.0 - (this.windowOpacity / 100) * 0.85)
      console.log('[opacity] 下发窗口不透明度', op.toFixed(3), '(滑块', this.windowOpacity + '%)')
      try {
        const bridge = window.hanliradio && window.hanliradio.win
        if (bridge && typeof bridge.setOpacity === 'function') bridge.setOpacity(op)
        else console.log('[opacity] 无 Electron 桥 (浏览器环境), 跳过')
      } catch (_) { /* 浏览器环境无桥, 静默忽略 */ }
    },
  },
})