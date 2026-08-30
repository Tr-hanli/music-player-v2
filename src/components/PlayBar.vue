<template>
  <footer class="play-bar">
    <div class="play-bar__progress">
      <span class="time">{{ formatTime(player.progress) }}</span>
      <div class="bar" ref="barEl" @click="seek">
        <div class="bar__fill" :style="{ width: pct + '%' }"></div>
        <div class="bar__thumb" :style="{ left: pct + '%' }"></div>
      </div>
      <span class="time">{{ formatTime(player.duration) }}</span>
    </div>
    <div class="play-bar__body">
      <div class="play-bar__song">
        <div class="cover" :style="coverStyle">
          <svg v-if="!player.current?.cover" class="cover__ph" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
        <div class="meta">
          <div class="name">{{ player.current?.name || '未选择歌曲' }}</div>
          <div class="sub">
            <span>{{ player.current?.artists || '搜索一首歌开始聆听' }}</span>
            <span v-if="player.source" class="src-tag">{{ player.source === 'lx' ? 'LX' : '直连' }}</span>
            <span v-if="player.errorMsg" class="err-tag" :title="player.errorMsg">取链失败</span>
            <button v-if="previewHint" class="preview-tag" @click="auth.openLogin()" title="登录 VIP 解锁完整音源">
              试听 60s · 登录解锁全曲
            </button>
          </div>
        </div>
        <button class="icon-btn" @click="fav" :title="lib.isFavor(player.current || {}) ? '已收藏' : '收藏'">
          <svg viewBox="0 0 24 24" width="16" height="16" :fill="lib.isFavor(player.current || {}) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
        </button>
      </div>
      <div class="play-bar__controls">
        <button class="ctrl" @click="player.prev()" :disabled="!player.hasPrev">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>
        </button>
        <button class="ctrl ctrl--main" @click="player.togglePlay()" :disabled="!player.current">
          <svg v-if="!player.isPlaying" viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          <svg v-else viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>
        </button>
        <button class="ctrl" @click="player.next()" :disabled="!player.hasNext">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>
        </button>
        <button class="ctrl mode-btn" @click="player.cycleMode()" :title="player.modeLabel()">
          <svg v-if="player.mode === 'sequence'" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h13M16 8l4 4-4 4"/></svg>
          <svg v-else-if="player.mode === 'loop-all'" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h13M16 8l4 4-4 4M17 2v5l-2-2M17 22v-5l-2 2"/></svg>
          <svg v-else-if="player.mode === 'loop-one'" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h13M16 8l4 4-4 4M21 6V4M21 20v-2"/></svg>
          <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>
          <span class="mode-text">{{ player.modeLabel() }}</span>
        </button>
      </div>
      <div class="play-bar__extras">
        <button class="icon-btn" :title="'播放队列'" @click="emit('toggle-queue')">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h13M3 12h13M3 18h13M21 6v12M18 9l3-3 3 3"/></svg>
        </button>
        <div class="vol">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4zM15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
          <input type="range" min="0" max="100" :value="Math.round(player.volume*100)" @input="setVol" />
        </div>
      </div>
    </div>
  </footer>
</template>

<script setup>
import { computed, ref } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { useLibraryStore } from '@/stores/library'
import { useAuthStore } from '@/stores/auth'

const player = usePlayerStore()
const lib = useLibraryStore()
const auth = useAuthStore()
const emit = defineEmits(['toggle-queue'])

const barEl = ref(null)

// 付费歌且当前平台未登录 VIP => 提示试听片段
const previewHint = computed(() => {
  const s = player.current
  return !!(s && s.needPay && !auth.hasVipFor(s.platform))
})

const pct = computed(() => {
  if (!player.duration) return 0
  return Math.min(100, (player.progress / player.duration) * 100)
})

const coverStyle = computed(() => {
  const c = player.current?.cover
  return c ? { backgroundImage: `url(${c})` } : {}
})

function formatTime(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function seek(e) {
  const el = barEl.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const ratio = (e.clientX - r.left) / r.width
  player.seek(ratio * (player.duration || 0))
}

function setVol(e) {
  player.setVolume(Number(e.target.value) / 100)
}

function fav() {
  if (player.current) lib.toggleFavor(player.current)
}
</script>

<style lang="scss" scoped>
.play-bar {
  position: fixed;
  left: 24px;
  right: 24px;
  bottom: 24px;
  background: rgba(255, 255, 255, 0.20);
  backdrop-filter: blur(20px) saturate(1.3);
  -webkit-backdrop-filter: blur(20px) saturate(1.3);
  border: 0.5px solid var(--glass-border);
  border-radius: 16px;
  padding: 12px 18px 14px;
  z-index: 50;
  color: var(--text-1);
}
.play-bar__progress {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-size: 11px;
  color: var(--text-2);
  margin-bottom: 8px;
  .time { font-variant-numeric: tabular-nums; min-width: 36px; text-align: center; }
}
.bar {
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: var(--progress-track);
  position: relative;
  cursor: pointer;
  &:hover .bar__thumb { opacity: 1; }
}
.bar__fill {
  height: 100%;
  background: var(--progress-fill);
  border-radius: 999px;
  transition: width 0.2s linear;
}
.bar__thumb {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #fff;
  transform: translate(-50%, -50%);
  opacity: 0;
  transition: opacity 0.2s ease;
}
.play-bar__body {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: var(--space-4);
}
.play-bar__song {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}
.cover {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background-color: rgba(255, 255, 255, 0.2);
  background-size: cover;
  background-position: center;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: rgba(255,255,255,0.7);
}
.meta {
  min-width: 0;
  flex: 1;
}
.name {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sub {
  font-size: 11px;
  color: var(--text-2);
  display: flex;
  align-items: center;
  gap: 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.src-tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(79, 142, 247, 0.35);
  font-size: 10px;
  color: #fff;
}
.err-tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(226, 75, 75, 0.4);
  font-size: 10px;
  color: #fff;
}
.preview-tag {
  padding: 1px 7px;
  border-radius: 4px;
  background: rgba(255, 178, 89, 0.32);
  color: #ffdca8;
  font-size: 10px;
  cursor: pointer;
  transition: background 0.2s ease;
  &:hover {
    background: rgba(255, 178, 89, 0.5);
  }
}
.icon-btn {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-2);
  transition: all 0.2s ease;
  &:hover {
    color: var(--text-1);
    background: rgba(255, 255, 255, 0.15);
  }
}
.play-bar__controls {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ctrl {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-1);
  transition: background 0.2s ease;
  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.15);
  }
  &:disabled { opacity: 0.35; cursor: not-allowed; }
}
.ctrl--main {
  width: 44px;
  height: 44px;
  background: var(--brand);
  color: #fff;
  box-shadow: 0 6px 18px rgba(79, 142, 247, 0.45);
  &:hover:not(:disabled) {
    background: var(--brand-hover);
  }
}
.mode-btn {
  width: auto;
  height: 28px;
  border-radius: 999px;
  padding: 0 10px;
  font-size: 11px;
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-2);
}
.mode-text { font-size: 11px; }
.play-bar__extras {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  justify-content: flex-end;
}
.vol {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text-2);
  input[type=range] {
    width: 80px;
    accent-color: var(--brand);
  }
}
</style>