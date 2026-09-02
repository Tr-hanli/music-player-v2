<template>
  <footer class="play-bar">
    <div class="play-bar__progress">
      <span class="time">{{ formatTime(player.progress) }}</span>
      <div class="bar" ref="barEl" @click="seek" @pointerdown="onBarPointerDown" @pointerup="onBarPointerUp">
        <div class="bar__fill" :style="{ width: pct + '%' }"></div>
        <div class="bar__thumb" :style="{ left: pct + '%' }"></div>
        <canvas ref="particleCanvas" class="bar__particles" aria-hidden="true"></canvas>
      </div>
      <span class="time">{{ formatTime(player.duration) }}</span>
    </div>
    <div class="play-bar__body">
      <div class="play-bar__song" @click="openLyric" :class="{ 'is-clickable': !!player.current }" :title="player.current ? '点击查看歌词' : ''">
        <div class="cover" :style="coverStyle">
          <svg v-if="!player.current?.cover" class="cover__ph" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
        <div class="meta">
          <div class="name">{{ player.current?.name || '未选择歌曲' }}</div>
          <div class="sub">
            <span>{{ player.current?.artists || '搜索一首歌开始聆听' }}</span>
            <span v-if="player.source" class="src-tag">{{ SRC_LABEL[player.source] || '官方' }}</span>
            <span v-if="player.errorMsg" class="err-tag" :title="player.errorMsg">{{ ERR_LABEL[player.errorCode] || '播放失败' }}</span>
            <button v-if="previewHint" class="preview-tag" @click.stop="safeOpenLogin" title="登录 VIP 解锁完整音源">
              试听 60s · 登录解锁全曲
            </button>
          </div>
        </div>
        <!-- 音质选择器: 放在 meta 与 ♥ 之间 -->
        <button
          ref="qualityBtnEl"
          class="quality-btn"
          :class="{ 'is-open': qualityOpen }"
          @click.stop="toggleQualityMenu"
          :title="`音质：${player.qualityLabel()}（点击切换）`"
        >
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
          <span class="quality-btn__label">{{ player.qualityLabel() }}</span>
          <svg class="quality-btn__caret" viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <button class="icon-btn" @click.stop="fav" :title="lib.isFavor(player.current || {}) ? '已收藏' : '收藏'">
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
        <!-- 歌曲"..."菜单 (对当前歌曲的播放/下一首播放/相似单曲/MV 4 个动作) -->
        <button
          v-if="player.current"
          ref="moreBtnEl"
          class="icon-btn"
          :title="'更多操作'"
          aria-label="更多"
          @click.stop="toggleMoreMenu"
          :class="{ 'is-on': moreOpen }"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
        </button>
        <div class="vol">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4zM15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
          <input type="range" min="0" max="100" :value="Math.round(player.volume*100)" @input="setVol" />
        </div>
      </div>
    </div>
  </footer>

  <!-- 歌曲更多菜单 (Teleport 到 body) -->
  <SongMoreMenu
    v-if="moreOpen && player.current"
    :anchor="moreBtnEl"
    :song="player.current"
    @close="moreOpen = false"
  />

  <!-- MV 全屏播放覆盖层 (SongMoreMenu "播放MV" 触发) -->
  <Teleport to="body">
    <transition name="mv-fade">
      <div v-if="ui.mvOverlay" class="mv-overlay" @click.self="ui.closeMv()">
        <div class="mv-overlay__bar">
          <div class="mv-overlay__title">
            <div class="mv-overlay__name">{{ ui.mvOverlay.name }}</div>
            <div class="mv-overlay__sub">{{ ui.mvOverlay.artists }}</div>
          </div>
          <button class="mv-overlay__close" @click="ui.closeMv()" aria-label="关闭 MV">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <video
          class="mv-overlay__video"
          :src="ui.mvOverlay.url"
          autoplay
          controls
          playsinline
        />
      </div>
    </transition>
  </Teleport>

  <!-- 音质下拉菜单 — Teleport 到 body 避免被 play-bar 玻璃面板挡住 -->
  <Teleport to="body">
    <transition name="quality-fade">
      <div
        v-if="qualityOpen"
        ref="qualityMenuEl"
        class="quality-menu"
        :style="qualityMenuStyle"
        @click.stop
      >
        <div class="quality-menu__head">
          <span class="quality-menu__title">音质</span>
          <span class="quality-menu__hint">当前为 {{ player.qualityLabel() }}</span>
        </div>
        <button
          v-for="q in qualities"
          :key="q.id"
          :class="['quality-menu__item', { 'is-active': player.quality === q.id }]"
          @click="pickQuality(q.id)"
        >
          <div class="quality-menu__item-main">
            <span class="quality-menu__item-label">{{ q.label }}</span>
            <span class="quality-menu__item-desc">{{ q.desc }}</span>
          </div>
          <svg
            v-if="player.quality === q.id"
            class="quality-menu__check"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          ><polyline points="20 6 9 17 4 12"/></svg>
        </button>
        <p class="quality-menu__foot">画质越高取链越慢，付费歌需 VIP 才能拿到完整音质。</p>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { QUALITIES, usePlayerStore } from '@/stores/player'
import { useLibraryStore } from '@/stores/library'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import SongMoreMenu from '@/components/SongMoreMenu.vue'

const player = usePlayerStore()
const lib = useLibraryStore()
const auth = useAuthStore()
const ui = useUiStore()
const emit = defineEmits(['toggle-queue'])

// 取链来源标签 (官方直连显示具体平台, LX 兜底显示聚合)
const SRC_LABEL = {
  netease: '网易云·官方',
  tencent: 'QQ·官方',
  kugou: '酷狗·官方',
  kuwo: '酷我·官方',
  migu: '咪咕·官方',
  lx: 'LX聚合',
}

// 错误标签 (按 errorCode 区分取链失败 vs 播放失败)
const ERR_LABEL = {
  fetch: '取链失败',
  audio: '播放失败',
}

const barEl = ref(null)
const qualityBtnEl = ref(null)
const qualityMenuEl = ref(null)
const qualityOpen = ref(false)
const qualities = QUALITIES
// 菜单定位: 贴在按钮下方, 向上对齐
const qualityMenuStyle = ref({ left: '0px', bottom: '0px' })

// 歌曲更多菜单 ("...") 状态
const moreBtnEl = ref(null)
const moreOpen = ref(false)
function toggleMoreMenu() {
  moreOpen.value = !moreOpen.value
}

// 付费歌且当前平台未登录 VIP => 提示试听片段
// 注意: 用可选链防御 auth store 在 HMR / build 异常状态下被解构或未注入的情况
const previewHint = computed(() => {
  const s = player.current
  if (!s || !s.needPay) return false
  const fn = typeof auth?.hasVipFor === 'function' ? auth.hasVipFor : null
  if (!fn) return false
  return !fn(s.platform)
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

// ===== 进度条粒子消散效果 =====
// 设计: 播放中进度条【已播放区域】持续生成向上飘的光点 (主特效, 像能量在蓝色进度条里流动);
//       点击/松手 + 切歌时额外撒一波 (反馈)。颜色按品牌渐变 (#fff + 半透明品牌蓝)
const particleCanvas = ref(null)
let particles = []
let rafId = null
let lastSongId = null
// 配色: 主题蓝 (rgba) + 白色, 每次随机选
function rand(min, max) { return min + Math.random() * (max - min) }
function pickColor() {
  const palette = [
    'rgba(255, 255, 255, 0.95)',
    'rgba(255, 255, 255, 0.85)',
    'rgba(147, 182, 250, 0.95)',  // 浅蓝
    'rgba(79, 142, 247, 0.95)',   // 品牌蓝
    'rgba(180, 215, 255, 0.9)',
  ]
  return palette[(Math.random() * palette.length) | 0]
}
function spawnParticle(x, y) {
  particles.push({
    x, y,
    vx: rand(-1.4, 1.4),          // 横向随机漂移
    vy: rand(-2.6, -0.4),         // 初速度向上 (消散感)
    gravity: rand(0.06, 0.10),    // 重力, 让粒子最终回落
    life: 1,
    decay: rand(0.012, 0.022),    // 寿命衰减
    size: rand(1.2, 3.0),
    color: pickColor(),
  })
}
function spawnBurst(x, y, count) {
  for (let i = 0; i < count; i++) spawnParticle(x + rand(-3, 3), y + rand(-1.5, 1.5))
}
function tick() {
  const canvas = particleCanvas.value
  if (!canvas) { rafId = null; return }
  const ctx = canvas.getContext('2d')
  const dpr = window.devicePixelRatio || 1
  const W = canvas.width / dpr
  const H = canvas.height / dpr
  ctx.clearRect(0, 0, W, H)

  // 播放中: 在【已播放区域】持续生成向上飘的光点 (主特效, 像能量在蓝色进度条里流动)
  if (player.isPlaying && barEl.value) {
    const rect = barEl.value.getBoundingClientRect()
    const playW = rect.width * (pct.value / 100) // 已播放宽度(逻辑像素)
    if (playW > 4) {
      if (Math.random() < 0.45) spawnInFill(playW, H)
      if (Math.random() < 0.22) spawnInFill(playW, H)
    }
  }

  // 物理更新 + 绘制
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.x += p.vx
    p.y += p.vy
    p.vy += p.gravity
    p.life -= p.decay
    if (p.life <= 0) { particles.splice(i, 1); continue }
    ctx.globalAlpha = Math.max(0, p.life)
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.size * Math.max(0.3, p.life), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // 播放中持续跑; 暂停后等粒子衰减完再停帧省电
  if (player.isPlaying || particles.length > 0) {
    rafId = requestAnimationFrame(tick)
  } else {
    rafId = null
  }
}
// 在已播放区域内生成一个缓缓向上飘的粒子 (能量流观感)
function spawnInFill(playW, H) {
  particles.push({
    x: rand(0, playW),                  // 限定在已播放宽度内
    y: rand(H * 0.15, H * 0.9),
    vx: rand(0.1, 0.5),                 // 轻微右移 (跟随进度流向)
    vy: rand(-0.7, -0.15),              // 向上飘
    gravity: rand(0.006, 0.022),        // 很弱重力, 让飘动更久更柔
    life: 1,
    decay: rand(0.012, 0.026),
    size: rand(0.8, 2.0),
    color: pickColor(),
  })
}
function ensureLoop() {
  if (rafId === null) rafId = requestAnimationFrame(tick)
}
function resizeParticleCanvas() {
  const canvas = particleCanvas.value
  if (!canvas) return
  const dpr = window.devicePixelRatio || 1
  const rect = canvas.getBoundingClientRect()
  canvas.width = Math.max(1, Math.round(rect.width * dpr))
  canvas.height = Math.max(1, Math.round(rect.height * dpr))
  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.scale(dpr, dpr)
}
function onBarPointerDown(e) {
  if (!barEl.value) return
  const rect = barEl.value.getBoundingClientRect()
  const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
  spawnBurst(x, rect.height / 2 + 2, 14)
  ensureLoop()
}
function onBarPointerUp(e) {
  if (!barEl.value) return
  const rect = barEl.value.getBoundingClientRect()
  const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
  spawnBurst(x, rect.height / 2 + 2, 8)
  ensureLoop()
}
// 切歌时: 沿整个进度条撒一波, 表示"上一首已消散"
watch(() => player.current?.id, (newId) => {
  if (newId === undefined) return
  if (lastSongId !== null && lastSongId !== newId) {
    nextTick(() => {
      if (!barEl.value) return
      const rect = barEl.value.getBoundingClientRect()
      const w = rect.width
      for (let i = 0; i < 28; i++) spawnParticle(rand(0, w), rect.height / 2 + 2)
      ensureLoop()
    })
  }
  lastSongId = newId
})
// 播放开始: 立即启动粒子循环 (持续特效); 暂停后循环自然衰减停帧
watch(() => player.isPlaying, (v) => {
  if (v) ensureLoop()
})
onMounted(() => {
  nextTick(() => {
    resizeParticleCanvas()
    window.addEventListener('resize', resizeParticleCanvas)
    // 若打开时已处于播放态, 也启动特效
    if (player.isPlaying) ensureLoop()
  })
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', resizeParticleCanvas)
  if (rafId) { cancelAnimationFrame(rafId); rafId = null }
  particles = []
})

function setVol(e) {
  player.setVolume(Number(e.target.value) / 100)
}

function fav() {
  if (player.current) lib.toggleFavor(player.current)
}

function safeOpenLogin() {
  // 防御性: auth store 在 HMR / chunk 异常状态下可能未注入, 直接调 .openLogin() 会抛 "Cannot read properties of undefined"
  const fn = typeof auth?.openLogin === 'function' ? auth.openLogin : null
  if (fn) fn()
}

function openLyric() {
  // 没选歌时不打开
  if (!player.current) return
  player.toggleLyric()
}

// === 音质选择器 ===
function updateMenuPos() {
  const btn = qualityBtnEl.value
  if (!btn) return
  const r = btn.getBoundingClientRect()
  // 定位: 按钮底部上方一点, 左对齐; 如果右侧空间不足则右对齐
  const MENU_W = 232
  let left = r.left
  if (left + MENU_W > window.innerWidth - 12) {
    left = Math.max(12, window.innerWidth - MENU_W - 12)
  }
  qualityMenuStyle.value = {
    left: `${left}px`,
    bottom: `${window.innerHeight - r.top + 8}px`,
  }
}
function toggleQualityMenu() {
  qualityOpen.value = !qualityOpen.value
  if (qualityOpen.value) {
    // 等下一帧 DOM 出来再算位置
    requestAnimationFrame(updateMenuPos)
  }
}
function pickQuality(id) {
  player.setQuality(id)
  qualityOpen.value = false
}
// 点击外部关闭
function onDocClick(e) {
  if (!qualityOpen.value) return
  const btn = qualityBtnEl.value
  const menu = qualityMenuEl.value
  if (btn && btn.contains(e.target)) return
  if (menu && menu.contains(e.target)) return
  qualityOpen.value = false
}
// ESC 关闭
function onKey(e) {
  if (e.key === 'Escape' && qualityOpen.value) qualityOpen.value = false
}
watch(qualityOpen, (v) => {
  if (v) {
    document.addEventListener('click', onDocClick)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', updateMenuPos)
  } else {
    document.removeEventListener('click', onDocClick)
    document.removeEventListener('keydown', onKey)
    window.removeEventListener('resize', updateMenuPos)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', updateMenuPos)
})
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
/* 粒子消散 canvas: 覆盖整个进度条, 不接收事件 (避免挡住点击) */
.bar__particles {
  position: absolute;
  top: -10px;
  left: 0;
  width: 100%;
  height: 24px;
  pointer-events: none;
  z-index: 3;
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
  border-radius: 10px;
  padding: 4px;
  margin: -4px;
  transition: background 0.2s ease;

  &.is-clickable {
    cursor: pointer;
    &:hover {
      background: rgba(255, 255, 255, 0.10);
      .cover {
        transform: scale(1.06);
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
      }
    }
    &:active {
      background: rgba(255, 255, 255, 0.16);
    }
  }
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
  transition: transform 0.2s ease, box-shadow 0.2s ease;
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
  &.is-on {
    color: var(--brand-hover);
    background: rgba(255, 255, 255, 0.18);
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

/* ===== 音质选择器 ===== */
.quality-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px 4px 8px;
  margin-left: 4px;
  font-size: 11px;
  font-weight: 500;
  color: var(--text-1);
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 999px;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
  &:hover {
    background: rgba(255, 255, 255, 0.24);
    border-color: rgba(255, 255, 255, 0.4);
  }
  &.is-open {
    background: rgba(255, 255, 255, 0.30);
    border-color: var(--brand);
  }
}
.quality-btn__caret {
  opacity: 0.7;
  transition: transform 0.2s ease;
  .quality-btn.is-open & { transform: rotate(180deg); }
}

/* 音质下拉菜单 (Teleport 到 body, 固定定位) */
.quality-menu {
  position: fixed;
  z-index: 999;
  width: 232px;
  padding: 8px;
  background: rgba(28, 30, 42, 0.92);
  backdrop-filter: blur(20px) saturate(1.4);
  -webkit-backdrop-filter: blur(20px) saturate(1.4);
  border: 0.5px solid rgba(255, 255, 255, 0.18);
  border-radius: 14px;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.4);
  color: #fff;
}
.quality-menu__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 6px 10px 10px;
  border-bottom: 0.5px solid rgba(255, 255, 255, 0.10);
}
.quality-menu__title {
  font-size: 13px;
  font-weight: 600;
}
.quality-menu__hint {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.55);
}
.quality-menu__item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 10px;
  margin-top: 2px;
  border-radius: 9px;
  background: transparent;
  border: none;
  color: #fff;
  text-align: left;
  cursor: pointer;
  transition: background 0.18s ease;
  &:hover { background: rgba(255, 255, 255, 0.10); }
  &.is-active {
    background: rgba(79, 142, 247, 0.22);
    .quality-menu__item-label { color: #93B6FA; }
  }
}
.quality-menu__item-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.quality-menu__item-label {
  font-size: 13px;
  font-weight: 500;
}
.quality-menu__item-desc {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.55);
}
.quality-menu__check { color: #93B6FA; flex-shrink: 0; }
.quality-menu__foot {
  margin-top: 6px;
  padding: 6px 10px 2px;
  font-size: 10px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.45);
  border-top: 0.5px solid rgba(255, 255, 255, 0.10);
}
.quality-fade-enter-active, .quality-fade-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}
.quality-fade-enter-from {
  opacity: 0;
  transform: translateY(6px);
}
.quality-fade-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

/* ===== MV 全屏播放覆盖层 (Teleport 到 body) ===== */
.mv-overlay {
  position: fixed;
  inset: 0;
  z-index: 1100;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.mv-overlay__bar {
  position: absolute;
  top: 24px;
  left: 24px;
  right: 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: #fff;
}
.mv-overlay__title {
  min-width: 0;
  flex: 1;
}
.mv-overlay__name {
  font-size: 16px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mv-overlay__sub {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.65);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mv-overlay__close {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.15);
  border: none;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.2s ease;
  &:hover { background: rgba(255, 255, 255, 0.30); }
}
.mv-overlay__video {
  max-width: 90vw;
  max-height: 80vh;
  border-radius: 12px;
  background: #000;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
}
.mv-fade-enter-active, .mv-fade-leave-active {
  transition: opacity 0.2s ease;
}
.mv-fade-enter-from, .mv-fade-leave-to {
  opacity: 0;
}
</style>