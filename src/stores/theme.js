// 主题 / 界面外观 store —— 切换 UI 风格 + localStorage 持久化
// 主题 token 在 src/styles/global.scss 用 :root + html[data-theme='xxx'] 定义
// 这里只管"当前选中哪个主题", 真正样式变量由 CSS 兜底, 切换不需要 reload

import { defineStore } from 'pinia'

const KEY = 'hanliradio-theme'
export const THEMES = [
  {
    id: 'aurora',
    label: '极光蓝紫',
    sub: '蓝紫粉柔光（默认）',
    gradient: 'linear-gradient(135deg, #88B4F0, #B89AE5 50%, #F2A6CB)',
  },
  {
    id: 'sunrise',
    label: '日出暖橙',
    sub: '橙黄温暖轻快',
    gradient: 'linear-gradient(135deg, #FFB199, #FF8E72 50%, #FFC857)',
  },
  {
    id: 'ink',
    label: '水墨烟灰',
    sub: '黑白灰冷峻静谧',
    gradient: 'linear-gradient(135deg, #2D3142, #4F5D75 50%, #BFC0C0)',
  },
  {
    id: 'forest',
    label: '森林森意',
    sub: '绿意清新文艺',
    gradient: 'linear-gradient(135deg, #86E3CE, #56AB91 50%, #D0E6A5)',
  },
]

function loadInitial() {
  try {
    const v = localStorage.getItem(KEY)
    if (THEMES.some((t) => t.id === v)) return v
  } catch (_) { /* SSR / privacy mode ignore */ }
  return 'aurora'
}

export const useThemeStore = defineStore('theme', {
  state: () => ({
    current: loadInitial(),
  }),
  actions: {
    set(id) {
      if (!THEMES.some((t) => t.id === id)) return
      this.current = id
      try { localStorage.setItem(KEY, id) } catch (_) { /* ignore */ }
      this.applyToDom()
    },
    applyToDom() {
      try {
        document.documentElement.dataset.theme = this.current
      } catch (_) { /* SSR / no document */ }
    },
  },
})
