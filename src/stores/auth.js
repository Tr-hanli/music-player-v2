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
      this.loaded = true
    },
    async save(payload) {
      const r = await api.saveCookie(payload)
      if (r.status === 'success') {
        this.hasTx = !!r.hasTx
        this.hasWy = !!r.hasWy
        this.txQualities = r.txQualities || []
        this.wyQualities = r.wyQualities || []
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
