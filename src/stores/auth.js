// 登录状态 — VIP 账号（Cookie）登录态与登录弹窗控制
import { defineStore } from 'pinia'
import * as api from '@/api'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    hasTx: false, // 已登录 QQ音乐 VIP
    hasWy: false, // 已登录 网易云 VIP
    txQualities: [],
    wyQualities: [],
    showLogin: false, // 登录弹窗显隐
    loaded: false,
    txProfile: null, // QQ音乐用户资料 { nick, avatar, uin }
    wyProfile: null, // 网易云用户资料 { nick, avatar, uid, vipType }
  }),
  getters: {
    isVip(state) {
      return state.hasTx || state.hasWy
    },
    // 顶部/播放条显示的短徽标
    vipBadge(state) {
      if (state.hasTx && state.hasWy) return 'VIP'
      if (state.hasTx) return 'QQ VIP'
      if (state.hasWy) return '云 VIP'
      return ''
    },
    statusText(state) {
      const parts = []
      if (state.hasTx) parts.push('QQ音乐 VIP')
      if (state.hasWy) parts.push('网易云 VIP')
      return parts.length ? parts.join(' · ') + ' 已登录' : '未登录'
    },
    // 某平台是否已具备 VIP（用于判断付费歌能否听全曲）
    hasVipFor(state) {
      return (platform) => {
        if (platform === 'tencent') return state.hasTx
        if (platform === 'netease') return state.hasWy
        return state.hasTx || state.hasWy
      }
    },
  },
  actions: {
    async load() {
      try {
        const r = await api.getCookieStatus()
        if (r.status === 'success') {
          this.hasTx = !!r.hasTx
          this.hasWy = !!r.hasWy
          this.txQualities = r.txQualities || []
          this.wyQualities = r.wyQualities || []
        }
      } catch (e) {
        /* 服务未起时不阻塞 */
      }
      // 拉两个平台的资料（互不影响，登录哪个就拉哪个）
      await this.loadProfile('tencent')
      await this.loadProfile('netease')
      this.loaded = true
    },
    // 拉取平台用户资料（头像/昵称）。失败静默，不阻塞启动。
    async loadProfile(platform = 'tencent') {
      const hasLogged = platform === 'tencent' ? this.hasTx : this.hasWy
      if (!hasLogged) {
        if (platform === 'tencent') this.txProfile = null
        else this.wyProfile = null
        return
      }
      try {
        const r = await api.getUserProfile(platform)
        if (r.status === 'success' && !r.needLogin) {
          const data = {
            nick: r.nick || '',
            avatar: r.avatar || '',
          }
          if (platform === 'tencent') {
            data.uin = r.uin || ''
            this.txProfile = data
          } else {
            data.uid = r.uid || 0
            data.vipType = r.vipType || 0
            this.wyProfile = data
          }
        } else {
          if (platform === 'tencent') this.txProfile = null
          else this.wyProfile = null
        }
      } catch (e) {
        if (platform === 'tencent') this.txProfile = null
        else this.wyProfile = null
      }
    },
    async save(payload) {
      const r = await api.saveCookie(payload)
      if (r.status === 'success') {
        this.hasTx = !!r.hasTx
        this.hasWy = !!r.hasWy
        this.txQualities = r.txQualities || []
        this.wyQualities = r.wyQualities || []
        await this.loadProfile('tencent')
        await this.loadProfile('netease')
        return true
      }
      return false
    },
    async logout() {
      const r = await api.logoutCookie()
      if (r.status === 'success') {
        this.hasTx = !!r.hasTx
        this.hasWy = !!r.hasWy
        this.txQualities = r.txQualities || []
        this.wyQualities = r.wyQualities || []
        this.txProfile = null
        this.wyProfile = null
      }
      return true
    },
    openLogin() {
      this.showLogin = true
    },
    closeLogin() {
      this.showLogin = false
    },
  },
})
