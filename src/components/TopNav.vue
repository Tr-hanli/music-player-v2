<template>
  <header class="top-nav drag-region">
    <div class="top-nav__left drag-region">
      <button class="icon-btn no-drag" @click="emit('open-settings')" aria-label="设置" title="设置">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.36.15.69.4.94.71.25.32.43.68.51 1.06" />
        </svg>
      </button>
      <div class="brand drag-region">
        <span class="brand-mark no-drag">H</span>
        <span class="brand-text">HanLi Radio</span>
      </div>
    </div>
    <nav class="top-nav__tabs drag-region">
      <button
        v-for="t in tabs"
        :key="t.id"
        :class="['tab', 'no-drag', { 'is-active': active === t.id }]"
        @click="emit('change', t.id)"
      >{{ t.label }}</button>
    </nav>
    <div class="top-nav__right drag-region">
      <div class="search-box no-drag">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>
        <input
          v-model="kw"
          placeholder="搜索歌曲、歌手、专辑"
          @keyup.enter="onSearch"
        />
      </div>
      <button class="login-btn no-drag" :class="{ 'is-vip': auth.isVip }" @click="emit('open-login')">
        <svg v-if="!auth.isVip" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 2l2.5 5 5.5.8-4 3.9.9 5.5L12 20.5 7.1 22.2l.9-5.5-4-3.9 5.5-.8z"/></svg>
        <span>{{ auth.isVip ? auth.vipBadge : '登录' }}</span>
      </button>
      <!-- v22: 沉浸玻璃窗控按钮 (- □ ×) — 仅 Win/Linux 显示 (mac 有原生 traffic light) -->
      <div v-if="isElectron && !isMac" class="win-ctrls no-drag">
        <button
          class="win-btn win-btn--min"
          @click="onMinimize"
          aria-label="最小化"
          title="最小化"
        >
          <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <line x1="2" y1="6" x2="10" y2="6" />
          </svg>
        </button>
        <button
          class="win-btn win-btn--max"
          @click="onMaxToggle"
          :aria-label="isMaximized ? '还原' : '最大化'"
          :title="isMaximized ? '还原' : '最大化'"
        >
          <!-- maximize: 正方框; restore: 两个错位方框 -->
          <svg v-if="!isMaximized" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4">
            <rect x="2" y="2" width="8" height="8" rx="1" />
          </svg>
          <svg v-else viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">
            <rect x="3.5" y="3.5" width="6" height="6" rx="0.5" />
            <line x1="5" y1="3.5" x2="5" y2="1.5" />
            <line x1="5" y1="1.5" x2="9" y2="1.5" />
            <line x1="9" y1="1.5" x2="9" y2="3.5" />
          </svg>
        </button>
        <button
          class="win-btn win-btn--close"
          @click="onClose"
          aria-label="关闭"
          title="关闭"
        >
          <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <line x1="2.5" y1="2.5" x2="9.5" y2="9.5" />
            <line x1="9.5" y1="2.5" x2="2.5" y2="9.5" />
          </svg>
        </button>
      </div>
    </div>
  </header>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'

defineProps({
  active: { type: String, default: 'discover' },
})
const emit = defineEmits(['change', 'search', 'open-login', 'open-settings'])
const auth = useAuthStore()

const tabs = [
  { id: 'home', label: '首页' },
  { id: 'discover', label: '发现' },
  { id: 'playlist', label: '歌单' },
  { id: 'artist', label: '歌手' },
  { id: 'member', label: '会员' },
]
const kw = ref('')
function onSearch() {
  const v = kw.value.trim()
  if (!v) return
  emit('search', v)
}

// === v22: 沉浸玻璃窗控按钮 (主进程 frame:false, webview TopNav 接管) ===
// 主人在 Electron 包内才生效, 浏览器开发期 isElectron=false 自动隐藏
const isElectron = ref(false)
const isMac = ref(false)
const isMaximized = ref(false)
let unsubMaxChange = null

onMounted(() => {
  const api = typeof window !== 'undefined' ? window.hanliradio : null
  if (!api || !api.win) return
  isElectron.value = true
  isMac.value = api.platform === 'darwin'
  // 拉一次初始状态
  api.win.isMaximized().then((r) => {
    if (r && typeof r.isMaximized === 'boolean') isMaximized.value = r.isMaximized
  })
  // 订阅主进程推送 (用户拖动到屏幕顶部 ↔ 拖动回窗口)
  unsubMaxChange = api.win.onMaximizeChange((v) => {
    isMaximized.value = v
  })
})
onUnmounted(() => {
  if (typeof unsubMaxChange === 'function') unsubMaxChange()
})

async function onMinimize() {
  const api = window.hanliradio
  if (!api?.win) return
  await api.win.minimize()
}
async function onMaxToggle() {
  const api = window.hanliradio
  if (!api?.win) return
  await api.win.maximizeToggle()
  // 主进程 fire maximize/unmaximize → push 给 webview → isMaximized 同步
  // 兜底: 200ms 后查一次 (某些窗口管理工具可能不 fire)
  setTimeout(() => {
    api.win.isMaximized().then((r) => {
      if (r && typeof r.isMaximized === 'boolean') isMaximized.value = r.isMaximized
    })
  }, 200)
}
async function onClose() {
  const api = window.hanliradio
  if (!api?.win) return
  await api.win.close()
}
</script>

<style lang="scss" scoped>
// ==================== v22: drag 区/按钮区分离 ====================
// 用全局 class (无 scoped 限定), 让 -webkit-app-region 在子组件继承时仍生效
.top-nav {
  height: 64px;
  display: flex;
  align-items: center;
  gap: var(--space-5);
  padding: 0 var(--space-6);
  background: rgba(255, 255, 255, 0.10);
  backdrop-filter: blur(16px) saturate(1.2);
  -webkit-backdrop-filter: blur(16px) saturate(1.2);
  border-bottom: 0.5px solid var(--glass-border);
  position: relative;
  z-index: 10;
}
.top-nav__left {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex: 0 0 auto;
}
.icon-btn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-1);
  transition: background 0.2s ease;
  &:hover {
    background: rgba(255, 255, 255, 0.15);
  }
}
.brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 16px;
  font-weight: 500;
}
.brand-mark {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: linear-gradient(135deg, var(--brand), #B89AE5);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 500;
  font-size: 14px;
  box-shadow: 0 4px 12px rgba(79, 142, 247, 0.35);
}
.top-nav__tabs {
  flex: 1;
  display: flex;
  justify-content: center;
  gap: var(--space-6);
}
.tab {
  position: relative;
  padding: 6px 4px;
  color: var(--text-2);
  font-size: 14px;
  font-weight: 500;
  transition: color 0.2s ease;
  &::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 0;
    width: 0;
    height: 2px;
    border-radius: 2px;
    background: var(--brand);
    transition: all 0.25s ease;
    transform: translateX(-50%);
  }
  &:hover {
    color: var(--text-1);
  }
  &.is-active {
    color: var(--text-1);
    &::after {
      width: 24px;
    }
  }
}
.top-nav__right {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex: 0 0 auto;
  justify-content: flex-end;
}
.search-box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0 var(--space-3);
  height: 36px;
  width: 240px;
  background: rgba(255, 255, 255, 0.18);
  border: 0.5px solid var(--glass-border);
  border-radius: 999px;
  color: var(--text-2);
  svg { opacity: 0.7; }
  input {
    flex: 1;
    background: transparent;
    border: none;
    outline: none;
    font-size: 13px;
    color: var(--text-1);
    &::placeholder {
      color: var(--text-3);
    }
  }
}
.login-btn {
  min-width: 64px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
  background: rgba(255, 255, 255, 0.16);
  border: 0.5px solid var(--glass-border);
  transition: all 0.2s ease;
  flex-shrink: 0;
  &:hover {
    background: rgba(255, 255, 255, 0.24);
  }
  &.is-vip {
    background: linear-gradient(135deg, #4F8EF7, #B89AE5);
    color: #fff;
    border-color: transparent;
    box-shadow: 0 4px 14px rgba(79, 142, 247, 0.4);
  }
}

// ==================== v22: 沉浸玻璃窗控按钮 (-□×) ====================
.win-ctrls {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: 6px;
  padding-left: 10px;
  border-left: 0.5px solid rgba(255, 255, 255, 0.18);
  height: 32px;
}
.win-btn {
  width: 30px;
  height: 28px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-1);
  background: rgba(255, 255, 255, 0.08);
  border: 0.5px solid rgba(255, 255, 255, 0.14);
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, transform 0.12s ease;
  &:hover {
    background: rgba(255, 255, 255, 0.22);
    transform: translateY(-0.5px);
  }
  &:active {
    transform: translateY(0);
    background: rgba(255, 255, 255, 0.14);
  }
  // 关闭按钮: hover 时变红 (Windows 标准托盘/UBUNTU 都这习惯)
  &.win-btn--close:hover {
    background: rgba(232, 65, 65, 0.92);
    border-color: rgba(232, 65, 65, 0.98);
    color: #fff;
  }
  &.win-btn--close:active {
    background: rgba(196, 45, 45, 0.96);
  }
}
</style>
