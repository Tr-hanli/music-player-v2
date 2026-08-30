<template>
  <header class="top-nav">
    <div class="top-nav__left">
      <button class="icon-btn" @click="emit('back')" aria-label="返回">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
      </button>
      <div class="brand">
        <span class="brand-mark">H</span>
        <span class="brand-text">HanLi Radio</span>
      </div>
    </div>
    <nav class="top-nav__tabs">
      <button
        v-for="t in tabs"
        :key="t.id"
        :class="['tab', { 'is-active': active === t.id }]"
        @click="emit('change', t.id)"
      >{{ t.label }}</button>
    </nav>
    <div class="top-nav__right">
      <div class="search-box">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>
        <input
          v-model="kw"
          placeholder="搜索歌曲、歌手、专辑"
          @keyup.enter="onSearch"
        />
      </div>
      <button class="login-btn" :class="{ 'is-vip': auth.isVip }" @click="emit('open-login')">
        <svg v-if="!auth.isVip" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12 2l2.5 5 5.5.8-4 3.9.9 5.5L12 20.5 7.1 22.2l.9-5.5-4-3.9 5.5-.8z"/></svg>
        <span>{{ auth.isVip ? auth.vipBadge : '登录' }}</span>
      </button>
      <button class="icon-btn" @click="emit('cycle-theme')" aria-label="主题">
        <svg v-if="theme === 'aurora'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
      </button>
    </div>
  </header>
</template>

<script setup>
import { ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
defineProps({
  active: { type: String, default: 'discover' },
  theme: { type: String, default: 'aurora' },
})
const emit = defineEmits(['change', 'back', 'search', 'cycle-theme', 'open-login'])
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
</script>

<style lang="scss" scoped>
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
  min-width: 200px;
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
  min-width: 200px;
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
</style>