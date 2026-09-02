<template>
  <transition name="lyric-full">
    <div
      v-if="player.showLyric && player.current"
      class="lyric-full"
      :style="glassVars"
      role="dialog"
      aria-modal="true"
      @click.self="player.toggleLyric()"
      @mousemove="onLyricMouseMove"
      @mouseleave="onLyricMouseLeave"
    >
      <!-- 顶部极简操作条: 左 返回 + 状态 / 中 字幕页独立毛玻璃滑块 / 右 刷新 关闭
           5 秒无操作自动上移隐藏, 鼠标移到顶部 80px 区域自动浮现 -->
      <header
        class="lyric-full__head"
        :class="{ 'is-hidden': !headerVisible }"
      >
        <button class="head-btn" @click="player.toggleLyric()" title="关闭歌词" aria-label="关闭歌词">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
          <span>返回</span>
        </button>
        <span class="status" :class="statusClass">{{ statusText }}</span>

        <!-- 字幕页独立毛玻璃滑块 (只控这一页, 与窗口级透明度解耦) -->
        <label class="glass-control" :title="`字幕背景毛玻璃 ${lyricGlass}% (只对这个页面生效)`">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 7h18M3 12h18M3 17h18"/>
          </svg>
          <span class="glass-label">字幕背景</span>
          <input
            class="glass-slider"
            type="range"
            min="0"
            max="100"
            step="1"
            :value="lyricGlass"
            @input="onGlass($event)"
            aria-label="字幕页面毛玻璃深度"
          />
          <span class="glass-val">{{ lyricGlass }}%</span>
        </label>

        <button class="head-btn head-btn--icon" @click="player.retryLyric()" title="重新加载歌词" aria-label="重新加载歌词">↻</button>
        <button class="head-btn head-btn--icon head-btn--close" @click="player.toggleLyric()" title="关闭歌词" aria-label="关闭歌词">✕</button>
      </header>

      <!-- 主体左右分栏: 左 meta (封面 + 标题 + 艺人) / 右 scroll (滚动歌词) -->
      <div class="lyric-full__body">
        <!-- 歌曲信息: 居中, 大封面 + 标题 + 艺人 chips (背景层透出, 无卡片) -->
        <div class="lyric-full__meta">
          <div class="cover" :style="coverStyle">
            <svg v-if="!player.current?.cover" viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
          </div>
          <div class="title">
            <div class="name">{{ player.current.name }}</div>
            <ArtistChips
              class="artists"
              :artists="player.current.singers && player.current.singers.length ? player.current.singers : player.current.artists"
              :platform="player.current.platform || 'netease'"
              @artist="onArtist"
            />
            <div class="hint-text">点击歌词跳转 · Esc 关闭</div>
          </div>
        </div>

        <!-- 歌词主区: 直接落到背景上, 无边框/无独立容器 -->
        <div class="lyric-full__scroll" ref="scrollEl">
          <div v-if="player.lyricLoading" class="hint">歌词加载中…</div>
          <div v-else-if="player.lyricError" class="hint hint--err">{{ player.lyricError }}</div>
          <div v-else-if="!player.lyricLines.length && player.lyric" class="lyric-raw">
            <div class="hint hint--warn">解析失败，显示原文：</div>
            <pre>{{ player.lyric }}</pre>
          </div>
          <div v-else-if="!player.lyricLines.length" class="hint">这首歌暂无歌词</div>
          <ul v-else class="lines">
            <li
              v-for="(line, i) in player.lyricLines"
              :key="i"
              class="line"
              :class="{
                active: i === activeIndex,
                past: i < activeIndex,
                future: i > activeIndex
              }"
              @click="player.seek(line.time)"
            >{{ line.text }}</li>
          </ul>
        </div>
      </div>

      <!-- 底部音乐进度条 + 粒子特效 (5s 无操作自动下移隐藏, 鼠标进入屏幕底部 120px 自动浮现) -->
      <footer
        class="lyric-full__progress"
        :class="{ 'is-hidden': !progressVisible }"
        @click.stop
      >
        <span class="time time--cur">{{ formatTime(player.progress) }}</span>
        <div class="progress" ref="progressEl">
          <div class="progress__rail"></div>
          <div class="progress__fill" :style="{ width: progressPct + '%' }">
            <div class="progress__particles" aria-hidden="true">
              <span
                v-for="i in PARTICLE_COUNT"
                :key="i"
                class="particle"
                :style="particleStyle(i - 1)"
              ></span>
            </div>
            <div class="progress__thumb"></div>
          </div>
          <input
            class="progress__input"
            type="range"
            min="0"
            :max="player.duration || 0"
            step="0.1"
            :value="player.progress"
            @input="onProgressSeek($event)"
            @mousedown="onProgressInteract"
            @touchstart="onProgressInteract"
            aria-label="音乐进度"
          />
        </div>
        <span class="time time--total">{{ formatTime(player.duration) }}</span>
      </footer>
    </div>
  </transition>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import ArtistChips from '@/components/ArtistChips.vue'
import * as api from '@/api'

// 字幕页独立的毛玻璃深度 (0..100, 默认 40 = 轻毛玻璃 + 半透)
//   - 独立于窗口级透明度 (ui.windowOpacity), 只作用于此面板
//   - 持久化 key: hanliradio-lyric-glass
const LYRIC_GLASS_KEY = 'hanliradio-lyric-glass'
const LYRIC_GLASS_DEFAULT = 40
const lyricGlass = ref(LYRIC_GLASS_DEFAULT)

// CSS 变量驱动毛玻璃: alpha 0..0.72 + blur 6..34 px
//   - 滑块越大 = alpha 越高 + blur 越大 = 越浓的毛玻璃 (背景越模糊越不透)
//   - 滑块为 0 = 几乎完全透出 (alpha 趋 0 + blur 极小)
const glassVars = computed(() => {
  const g = lyricGlass.value / 100
  const alpha = (g * 0.72).toFixed(3)
  const blur = Math.round(6 + g * 28)
  return {
    '--lyric-bg-alpha': String(alpha),
    '--lyric-bg-blur': blur + 'px',
  }
})

function onGlass(e) {
  const v = Math.max(0, Math.min(100, Number(e.target.value) || 0))
  lyricGlass.value = v
  try { localStorage.setItem(LYRIC_GLASS_KEY, String(v)) } catch {}
}

function loadLyricGlass() {
  try {
    const raw = localStorage.getItem(LYRIC_GLASS_KEY)
    if (raw != null) {
      const n = Math.max(0, Math.min(100, Number(raw)))
      if (!Number.isNaN(n)) lyricGlass.value = n
    }
  } catch {}
}

// ─── 底部进度条自动隐藏 / 鼠标进入屏幕底部区域自动浮现 ──────────────────────
const PROGRESS_HIDE_DELAY = 5000       // 5 秒无操作自动隐藏
const PROGRESS_HOVER_TRIGGER_OFFSET = 120 // 距底多少 px 内触发重显
const progressVisible = ref(true)
let progressTimer = null
const progressEl = ref(null)

function showProgress() {
  progressVisible.value = true
  scheduleProgressHide()
}
function scheduleProgressHide() {
  clearTimeout(progressTimer)
  progressTimer = setTimeout(() => {
    progressVisible.value = false
    progressTimer = null
  }, PROGRESS_HIDE_DELAY)
}

// 拖动/点击进度条时, 主动延长显示时间, 用户松手后再重新计时
function onProgressInteract() {
  showProgress()
}

// ─── 顶部操作条自动隐藏 / 鼠标进入顶部区域自动浮现 ──────────────────────
const HEADER_HIDE_DELAY = 2500       // 2.5 秒无操作自动隐藏
const HEADER_HOVER_TRIGGER_Y = 80    // 顶部多少 px 内触发重显
const headerVisible = ref(true)
let headerTimer = null

function showHeader() {
  headerVisible.value = true
  scheduleHeaderHide()
}
function scheduleHeaderHide() {
  clearTimeout(headerTimer)
  headerTimer = setTimeout(() => {
    headerVisible.value = false
    headerTimer = null
  }, HEADER_HIDE_DELAY)
}
// 全屏 mousemove: 显示中 → 重置 5s 倒计时; 隐藏中 → 仅顶部 80px / 底部 120px 触发重显
function onLyricMouseMove(e) {
  if (!headerVisible.value) {
    if (e && e.clientY != null && e.clientY < HEADER_HOVER_TRIGGER_Y) {
      showHeader()
    }
  } else {
    scheduleHeaderHide()
  }
  // 进度条独立控制
  if (!progressVisible.value) {
    const fromBottom = (window.innerHeight || 0) - (e?.clientY || 0)
    if (e && e.clientY != null && fromBottom < PROGRESS_HOVER_TRIGGER_OFFSET) {
      showProgress()
    }
  } else {
    scheduleProgressHide()
  }
}
function onLyricMouseLeave() {
  clearTimeout(headerTimer)
  headerTimer = null
  clearTimeout(progressTimer)
  progressTimer = null
}

const player = usePlayerStore()
const ui = useUiStore()
const scrollEl = ref(null)

const activeIndex = computed(() => {
  const lines = player.lyricLines
  const t = player.progress
  let idx = -1
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= t) idx = i
    else break
  }
  return idx
})

const coverStyle = computed(() => {
  const c = player.current?.cover
  return c ? { backgroundImage: `url(${c})` } : {}
})

const statusText = computed(() => {
  if (player.lyricLoading) return '加载中…'
  if (player.lyricError) return '加载失败'
  if (!player.lyricLines.length && player.lyric) return '解析失败'
  if (!player.lyricLines.length) return '暂无歌词'
  return `共 ${player.lyricLines.length} 句`
})
const statusClass = computed(() => {
  if (player.lyricLoading) return 'is-loading'
  if (player.lyricError || (!player.lyricLines.length && player.lyric)) return 'is-warn'
  if (!player.lyricLines.length) return 'is-empty'
  return 'is-ok'
})

function scrollToActive() {
  const box = scrollEl.value
  if (!box) return
  const active = box.querySelector('.line.active')
  if (!active) return
  const target = active.offsetTop - box.clientHeight / 2 + active.clientHeight / 2
  box.scrollTo({ top: Math.max(0, target), behavior: 'smooth' })
}

// ─── 进度条 + 粒子特效 ───────────────────────────────────────────────────────
const PARTICLE_COUNT = 11

function formatTime(t) {
  const n = Math.max(0, Math.floor(Number(t) || 0))
  const m = Math.floor(n / 60)
  const s = n % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const progressPct = computed(() => {
  const d = Number(player.duration) || 0
  const p = Number(player.progress) || 0
  if (d <= 0) return 0
  return Math.max(0, Math.min(100, (p / d) * 100))
})

// 粒子位置: 固定在 fill 容器内随机分布, 各自有不同 delay/duration/size/亮度
//   使用确定性伪随机 (i 索引), 避免每次 reactive 重算导致粒子"抖动"
function particleStyle(i) {
  // 11 颗粒子, left 6%~94% 之间均匀分布, 再加点偏移
  const base = ((i + 0.5) / PARTICLE_COUNT) * 100
  const jitter = ((i * 37) % 7) - 3 // -3 ~ +3
  const left = Math.max(4, Math.min(96, base + jitter))
  const size = 2 + ((i * 13) % 4) * 0.5 // 2 ~ 3.5 px
  const delay = ((i * 0.43) % 2.6).toFixed(2)
  const dur = (1.8 + ((i * 0.31) % 1.4)).toFixed(2)
  const bottom = 4 + ((i * 11) % 7) // 4 ~ 10 px
  return {
    left: `${left}%`,
    bottom: `${bottom}px`,
    width: `${size}px`,
    height: `${size}px`,
    animationDelay: `${delay}s`,
    animationDuration: `${dur}s`,
  }
}

function onProgressSeek(e) {
  const v = Number(e.target.value)
  if (Number.isFinite(v) && player.duration) {
    player.seek(v)
  }
  // 拖动期间保持显示
  showProgress()
}

watch(activeIndex, () => nextTick(scrollToActive))
watch(() => player.lyricLines, () => nextTick(scrollToActive))
// 打开歌词页: 头立即显示 + 启动 5s 倒计时; 关闭时清理定时器
watch(() => player.showLyric, (v) => {
  if (v) {
    headerVisible.value = true
    scheduleHeaderHide()
    progressVisible.value = true
    scheduleProgressHide()
  } else {
    clearTimeout(headerTimer)
    headerTimer = null
    clearTimeout(progressTimer)
    progressTimer = null
  }
})

function onKey(e) {
  if (e.key === 'Escape' && player.showLyric) {
    player.toggleLyric()
  }
}

// 歌手 chip 点击: 有 id 直跳, id 缺失走 searchSinger 兜底 (与 DiscoverView/SearchView/AlbumView 同款)
//   - 跳转前先关闭歌词面板, 避免全屏 lyric 压在新 artist-detail 上
async function onArtist(payload) {
  if (payload.id) {
    player.toggleLyric()
    ui.openArtist({ id: payload.id, name: payload.name, platform: payload.platform })
    return
  }
  if (payload.needSearch && payload.name) {
    try {
      const r = await api.searchSinger(payload.platform, payload.name)
      const hit = (r && r.list && r.list[0]) || null
      if (hit && hit.id) {
        player.toggleLyric()
        ui.openArtist({ id: hit.id, name: hit.name, platform: payload.platform })
      } else {
        ui.showToast(`未找到歌手「${payload.name}」`)
      }
    } catch (e) {
      ui.showToast(`查询歌手失败：${e.message || e}`)
    }
  }
}

onMounted(() => {
  loadLyricGlass()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  clearTimeout(headerTimer)
  headerTimer = null
  clearTimeout(progressTimer)
  progressTimer = null
})
</script>

<style lang="scss" scoped>
// 全屏歌词: 毛玻璃层 (alpha + blur 由 inline CSS 变量实时驱动)
.lyric-full {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  flex-direction: column;
  color: var(--text-1);
  overflow: hidden;
  // 默认值 (滑块未初始化时) — alpha 0.288 / blur 17.2
  background: rgba(18, 20, 32, var(--lyric-bg-alpha, 0.288));
  backdrop-filter: blur(var(--lyric-bg-blur, 17px)) saturate(1.35);
  -webkit-backdrop-filter: blur(var(--lyric-bg-blur, 17px)) saturate(1.35);
}

// 顶部操作条
.lyric-full__head {
  position: absolute;
  top: 18px;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 22px;
  z-index: 2;
  // 5s 无操作自动隐藏, 移入顶部自动浮现
  transition: opacity 0.32s ease, transform 0.32s ease;
  will-change: opacity, transform;
  &.is-hidden {
    opacity: 0;
    transform: translateY(-10px);
    pointer-events: none;
  }

  .head-btn {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.32);
    border: 0.5px solid rgba(255, 255, 255, 0.16);
    color: rgba(255, 255, 255, 0.92);
    font-size: 12px;
    backdrop-filter: blur(14px) saturate(1.2);
    -webkit-backdrop-filter: blur(14px) saturate(1.2);
    cursor: pointer;
    transition: all 0.18s ease;
    &:hover {
      background: rgba(0, 0, 0, 0.48);
      border-color: rgba(255, 255, 255, 0.28);
    }
    &--icon {
      padding: 7px 12px;
      font-size: 15px;
      line-height: 1;
    }
    &--close {
      background: rgba(160, 30, 30, 0.50);
      border-color: rgba(255, 150, 150, 0.40);
      color: #ffdada;
      &:hover {
        background: rgba(190, 35, 35, 0.70);
        color: #fff;
      }
    }
  }
  .status {
    font-size: 11px;
    padding: 5px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    color: rgba(255, 255, 255, 0.85);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    &.is-ok      { background: rgba(79, 142, 247, 0.45);  color: #e6eeff; }
    &.is-loading { background: rgba(255, 255, 255, 0.18); color: rgba(255, 255, 255, 0.85); }
    &.is-warn    { background: rgba(255, 178, 89, 0.45);  color: #ffdca8; }
    &.is-empty   { background: rgba(255, 255, 255, 0.18); color: rgba(255, 255, 255, 0.65); }
  }

  // 字幕页独立毛玻璃滑块 (居中, 比返回/关闭按钮稍宽, 但仍紧凑)
  .glass-control {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 6px 14px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.32);
    border: 0.5px solid rgba(255, 255, 255, 0.16);
    color: rgba(255, 255, 255, 0.88);
    font-size: 11px;
    backdrop-filter: blur(14px) saturate(1.2);
    -webkit-backdrop-filter: blur(14px) saturate(1.2);
    cursor: pointer;
    transition: background 0.18s ease, border-color 0.18s ease;
    &:hover {
      background: rgba(0, 0, 0, 0.46);
      border-color: rgba(255, 255, 255, 0.28);
    }
    .glass-label {
      letter-spacing: 0.3px;
      color: rgba(255, 255, 255, 0.78);
      white-space: nowrap;
    }
    .glass-slider {
      appearance: none;
      -webkit-appearance: none;
      width: 110px;
      height: 4px;
      margin: 0;
      background: rgba(255, 255, 255, 0.18);
      border-radius: 999px;
      outline: none;
      cursor: pointer;
      // WebKit thumb
      &::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #fff;
        border: 0.5px solid rgba(0, 0, 0, 0.18);
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
        cursor: grab;
        transition: transform 0.12s ease;
      }
      &:active::-webkit-slider-thumb { cursor: grabbing; transform: scale(1.18); }
      // Firefox thumb
      &::-moz-range-thumb {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #fff;
        border: 0.5px solid rgba(0, 0, 0, 0.18);
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
        cursor: grab;
      }
    }
    .glass-val {
      color: rgba(255, 255, 255, 0.65);
      min-width: 36px;
      text-align: right;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.2px;
    }
  }
}

// 主体左右分栏容器 (左 meta / 右 scroll)
.lyric-full__body {
  flex: 1;
  display: flex;
  flex-direction: row;
  align-items: stretch;
  min-height: 0;
  padding-top: 78px; // 顶部操作条区域留白
}

// 歌曲信息 (左侧栏: 大封面 + 标题 + 艺人)
.lyric-full__meta {
  flex: 0 0 clamp(280px, 36vw, 380px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding: 24px 28px 100px;
  flex-shrink: 0;

  .cover {
    width: 180px;
    height: 180px;
    border-radius: 22px;
    background-color: rgba(255, 255, 255, 0.18);
    background-size: cover;
    background-position: center;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow:
      0 18px 56px rgba(0, 0, 0, 0.48),
      0 0 0 0.5px rgba(255, 255, 255, 0.18) inset;
    color: rgba(255, 255, 255, 0.78);
  }
  .title {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 320px;
  }
  .name {
    font-size: 22px;
    font-weight: 600;
    line-height: 1.32;
    color: rgba(255, 255, 255, 0.95);
    text-shadow: 0 2px 14px rgba(0, 0, 0, 0.35);
    word-break: break-word;
  }
  .artists {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.75);
  }
  .hint-text {
    margin-top: 4px;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.45);
    user-select: none;
    letter-spacing: 0.3px;
  }
}

// 歌词滚动主区 (直接落到背景, 无卡片) — 右侧占满, 垂直滚动
//   底部 padding 留够底部进度条 (position: absolute bottom:22px, 高 ~50px) + 呼吸空间
//   永远保留, 进度条 5s 隐藏时最后一行的位置也不会跳
.lyric-full__scroll {
  flex: 1;
  overflow-y: auto;
  padding: 0 32px 110px;
  scroll-behavior: smooth;
  mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    #000 6%,
    #000 94%,
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    #000 6%,
    #000 94%,
    transparent 100%
  );

  .lines {
    list-style: none;
    margin: 0 auto;
    padding: 0;
    max-width: 720px;
  }
  .line {
    text-align: center;
    font-size: 17px;
    line-height: 1.85;
    padding: 9px 8px;
    color: rgba(255, 255, 255, 0.42);
    cursor: pointer;
    transition: color 0.28s ease, transform 0.28s ease,
                font-size 0.28s ease, font-weight 0.28s ease,
                text-shadow 0.28s ease, opacity 0.28s ease;

    &:hover { color: rgba(255, 255, 255, 0.65); }

    &.past {
      color: rgba(255, 255, 255, 0.32);
      opacity: 0.7;
    }
    &.future {
      color: rgba(255, 255, 255, 0.45);
    }

    &.active {
      color: #fff;
      font-size: 26px;
      font-weight: 700;
      line-height: 1.5;
      transform: scale(1.04);
      padding: 14px 8px;
      text-shadow:
        0 0 22px rgba(79, 142, 247, 0.55),
        0 0 6px  rgba(255, 255, 255, 0.45),
        0 2px 12px rgba(0, 0, 0, 0.4);
    }
  }

  .hint {
    text-align: center;
    color: rgba(255, 255, 255, 0.55);
    font-size: 13px;
    padding: 80px 0;
    &--warn { color: #ffdca8; padding: 20px 0 10px; text-align: left; font-size: 11px; }
    &--err  { color: #ff9b9b; }
  }
  .lyric-raw pre {
    white-space: pre-wrap;
    word-break: break-all;
    font-family: inherit;
    font-size: 13px;
    line-height: 1.8;
    color: rgba(255, 255, 255, 0.7);
    padding: 8px 0;
    max-width: 720px;
    margin: 0 auto;
  }
}

// ─── 底部进度条 + 粒子特效 ──────────────────────────────────────────────────
.lyric-full__progress {
  position: absolute;
  left: 50%;
  bottom: 22px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 14px;
  width: min(640px, 86vw);
  padding: 10px 18px;
  border-radius: 999px;
  // 不要黑色阴影: 用浅色玻璃质感替代深黑底+box-shadow
  background: rgba(255, 255, 255, 0.06);
  border: 0.5px solid rgba(255, 255, 255, 0.10);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  z-index: 2;
  // 5s 无操作自动下移隐藏, 鼠标进入屏幕底部 120px 区域自动浮现
  transition: opacity 0.32s ease, transform 0.32s ease;
  will-change: opacity, transform;
  &.is-hidden {
    opacity: 0;
    transform: translate(-50%, 14px);
    pointer-events: none;
  }

  .time {
    color: rgba(255, 255, 255, 0.85);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.3px;
    min-width: 36px;
    user-select: none;
    &--cur   { text-align: right;  color: rgba(255, 255, 255, 0.92); }
    &--total { text-align: left;   color: rgba(255, 255, 255, 0.55); }
  }

  .progress {
    position: relative;
    flex: 1;
    height: 24px;
    display: flex;
    align-items: center;
    cursor: pointer;
    overflow: visible;
  }

  .progress__rail {
    position: absolute;
    left: 0; right: 0;
    top: 50%;
    transform: translateY(-50%);
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.18);
    pointer-events: none;
    transition: height 0.18s ease;
  }

  // 已播放进度 (fill 容器) — 粒子 + thumb 都装在这里, 跟随 width 一起裁剪显示区
  .progress__fill {
    position: absolute;
    left: 0; top: 0; bottom: 0;
    border-radius: 999px;
    pointer-events: none;
    overflow: visible; // 粒子向上漂浮可超出 fill 边界
    // 用渐变 + 内阴影做发光条 (无 background-image, 避免动画卡顿)
    &::before {
      content: '';
      position: absolute;
      left: 0; right: 0;
      top: 50%;
      transform: translateY(-50%);
      height: 4px;
      border-radius: 999px;
      background: linear-gradient(
        90deg,
        rgba(79, 142, 247, 0.92) 0%,
        rgba(122, 178, 255, 1)   60%,
        rgba(196, 220, 255, 1)  100%
      );
      box-shadow:
        0 0 14px rgba(79, 142, 247, 0.55),
        0 0 4px  rgba(255, 255, 255, 0.55) inset;
      transition: height 0.18s ease, box-shadow 0.18s ease;
    }
  }

  .progress:hover .progress__rail,
  .progress:hover .progress__fill::before { height: 6px; }
  .progress:hover .progress__fill::before {
    box-shadow:
      0 0 20px rgba(79, 142, 247, 0.75),
      0 0 6px  rgba(255, 255, 255, 0.65) inset;
  }

  // 当前位置指示器 (发光圆点)
  .progress__thumb {
    position: absolute;
    right: -7px;
    top: 50%;
    transform: translateY(-50%);
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #fff;
    box-shadow:
      0 0 12px rgba(79, 142, 247, 0.85),
      0 0 4px  rgba(255, 255, 255, 0.95),
      0 2px 6px rgba(0, 0, 0, 0.35);
    transition: transform 0.14s ease;
  }
  .progress:hover .progress__thumb {
    transform: translateY(-50%) scale(1.25);
  }

  // 粒子层 — 11 颗小光点, 沿 fill 容器宽度内分布, 各自上浮+淡出循环
  .progress__particles {
    position: absolute;
    left: 0; right: 0;
    bottom: 6px;
    height: 24px;
    pointer-events: none;
  }
  .particle {
    position: absolute;
    border-radius: 50%;
    background: rgba(190, 220, 255, 0.95);
    box-shadow:
      0 0 6px rgba(120, 180, 255, 0.85),
      0 0 2px rgba(255, 255, 255, 0.7);
    animation-name: particleFloat;
    animation-iteration-count: infinite;
    animation-timing-function: ease-out;
    will-change: transform, opacity;
    // 单独 nth-child 调一点颜色/亮度差异, 看起来更"活"
    &:nth-child(3n)   { background: rgba(255, 235, 195, 0.95); box-shadow: 0 0 6px rgba(255, 210, 140, 0.85); }
    &:nth-child(5n)   { background: rgba(195, 230, 255, 1);    box-shadow: 0 0 8px rgba(140, 200, 255, 0.95); }
    &:nth-child(7n+2) { background: rgba(220, 200, 255, 0.92); box-shadow: 0 0 6px rgba(180, 150, 255, 0.80); }
  }

  // native range 覆盖在视觉层之上, 整条都可点击/拖动, 自定义样式
  .progress__input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
    z-index: 3;
  }
}

// 粒子动画: 从底向上漂浮 22px, 同时缩小+淡出 (QQ 音乐频谱条风格)
@keyframes particleFloat {
  0% {
    transform: translateY(0) scale(1);
    opacity: 0;
  }
  15% { opacity: 1; }
  60% { opacity: 0.85; }
  100% {
    transform: translateY(-22px) scale(0.35);
    opacity: 0;
  }
}

// 入场/出场动画 (QQ 音乐由远拉近)
.lyric-full-enter-active,
.lyric-full-leave-active {
  transition: opacity 0.32s ease;
}
.lyric-full-enter-from,
.lyric-full-leave-to {
  opacity: 0;
}
.lyric-full-enter-active .lyric-full__head,
.lyric-full-leave-active .lyric-full__head,
.lyric-full-enter-active .lyric-full__meta,
.lyric-full-leave-active .lyric-full__meta,
.lyric-full-enter-active .lyric-full__scroll,
.lyric-full-leave-active .lyric-full__scroll,
.lyric-full-enter-active .lyric-full__progress,
.lyric-full-leave-active .lyric-full__progress {
  transition: transform 0.32s ease, opacity 0.32s ease;
}
.lyric-full-enter-from .lyric-full__head,
.lyric-full-leave-to   .lyric-full__head {
  transform: translateY(-10px);
  opacity: 0;
}
.lyric-full-enter-from .lyric-full__meta,
.lyric-full-leave-to   .lyric-full__meta {
  transform: translateY(10px) scale(0.98);
  opacity: 0;
}
.lyric-full-enter-from .lyric-full__scroll,
.lyric-full-leave-to   .lyric-full__scroll {
  transform: scale(0.96);
  opacity: 0;
}
.lyric-full-enter-from .lyric-full__progress,
.lyric-full-leave-to   .lyric-full__progress {
  transform: translate(-50%, 14px);
  opacity: 0;
}
</style>
