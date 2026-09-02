<!--
  SongMoreMenu.vue —— 歌曲"..."按钮弹出的通用菜单
  4 个动作:
    1. 播放          - 立即播这首歌 (player.playSong)
    2. 下一首播放    - 插入当前播放歌曲的下一首位置 (player.playNext)
    3. 播放相似单曲  - 拉 simi_song 列表, 取第一条自动播
    4. 播放MV        - 拉 mv_url, 弹全屏 video 覆盖层 (ui.playMv)
  设计:
    - 用 Teleport 到 body 避免被歌单列表玻璃面板挡住
    - 定位贴 anchor 下方, 空间不够则贴上方; 横向右溢出则右对齐
    - 点击外部/ESC/scroll 关闭
    - props: anchor (DOM 元素), song (对象), platform
    - emit: close (菜单关闭时)
-->
<template>
  <Teleport to="body">
    <transition name="menu-fade">
      <div
        v-if="song"
        ref="menuEl"
        class="song-more-menu"
        :style="menuStyle"
        @click.stop
      >
        <div class="song-more-menu__head" v-if="song.name">
          <div class="song-more-menu__name">{{ song.name }}</div>
          <div class="song-more-menu__sub">{{ song.artists || '未知歌手' }}</div>
        </div>
        <button class="song-more-menu__item" :disabled="busy" @click="onPlay">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          <span>播放</span>
        </button>
        <button class="song-more-menu__item" :disabled="busy" @click="onPlayNext">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>
          <span>下一首播放</span>
        </button>
        <button class="song-more-menu__item" :disabled="busy" @click="onPlaySimilar">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/><path d="M11 8v6M8 11h6"/></svg>
          <span>播放相似单曲</span>
        </button>
        <button class="song-more-menu__item" :disabled="busy" @click="onPlayMv">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2"/><polygon points="22 8 16 12 22 16 22 8"/></svg>
          <span>播放MV</span>
        </button>
        <p v-if="busy" class="song-more-menu__hint">{{ busyHint || '处理中…' }}</p>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as api from '@/api'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'

const props = defineProps({
  anchor: { type: HTMLElement, default: null },
  song: { type: Object, default: null },
})
const emit = defineEmits(['close'])

const player = usePlayerStore()
const ui = useUiStore()

const menuEl = ref(null)
// 预设菜单尺寸常量 (与 <style> 里的 width/height 一致) — 不依赖 menuEl 测量,
// 避免 Teleport 内菜单首次挂载时 CSS transition enter 帧测量偏差导致 top 飘到视口外
const MENU_W = 220
const MENU_HEAD_H = 56
const MENU_ITEM_H = 40
const MENU_H = MENU_HEAD_H + MENU_ITEM_H * 4 + 16  // head + 4 项 + 上下 padding ≈ 232
const GAP = 8

const menuStyle = ref({ left: '0px', top: '-9999px' })  // 默认隐藏到视口外, 防止 updatePos 未跑前闪烁
const busy = ref(false)
const busyHint = ref('')

// 重新计算菜单位置 (贴 anchor 下方/上方, 横向防溢出)
function updatePos() {
  const anchor = props.anchor
  if (!anchor) {
    menuStyle.value = { left: '0px', top: '-9999px' }
    return
  }
  const r = anchor.getBoundingClientRect()
  if (!r.width && !r.height) return  // anchor 离屏/未渲染, 不算

  // 横向: 默认左对齐 anchor.left, 右溢出则夹紧到视口内
  let left = r.left
  if (left + MENU_W > window.innerWidth - 12) {
    left = Math.max(12, window.innerWidth - MENU_W - 12)
  }

  // 纵向: 默认贴 anchor.bottom + gap; 底部空间不足则贴 anchor.top - MENU_H - gap; 都夹在视口内
  let top = r.bottom + GAP
  if (top + MENU_H > window.innerHeight - 12) {
    const topAlt = r.top - MENU_H - GAP
    top = topAlt >= 12 ? topAlt : 12  // 上方也不够则贴视口顶部 (PlayBar 底部按钮场景更稳)
  }
  menuStyle.value = { left: `${left}px`, top: `${top}px` }
}

// 装外部点击/ESC/scroll/resize 监听
function attachListeners() {
  document.addEventListener('mousedown', onDocClick, true)
  document.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', updatePos)
  // 用 capture+passive 监 scroll: 大多数 overlay 滚动可能不冒泡到 window, 用 capture: true 兜底
  window.addEventListener('scroll', onScroll, true)
}
function detachListeners() {
  document.removeEventListener('mousedown', onDocClick, true)
  document.removeEventListener('keydown', onKey, true)
  window.removeEventListener('resize', updatePos)
  window.removeEventListener('scroll', onScroll, true)
}

// v21.1 核心修复: Vue 3 watch 默认 lazy, 组件 mount 时 props.song 若已是 truthy 不会 fire.
// 这里加 immediate: true 让 mount 时立刻执行一次定位, 否则菜单永远停在 {top:0,left:0}
watch(
  () => props.song,
  (v) => {
    if (!v) return
    busy.value = false
    busyHint.value = ''
    // nextTick 等 DOM mount, 再 rAF 等 CSS transition layout 稳定, 双保险
    nextTick(() => {
      updatePos()
      requestAnimationFrame(() => {
        updatePos()  // 二次确认 (例如图片 cover 异步加载完成让 anchor 微移)
        attachListeners()
      })
    })
  },
  { immediate: true }
)

// 兜底: onMounted 主动 run 一次, 即使 watch immediate 调度出意外也能 work
onMounted(() => {
  if (props.song) {
    nextTick(() => {
      updatePos()
      requestAnimationFrame(updatePos)
    })
  }
})

function close() {
  emit('close')
}
function onScroll() {
  // 滚动时直接关, 避免定位漂移
  close()
}
function onKey(e) {
  if (e.key === 'Escape') close()
}
function onDocClick(e) {
  const menu = menuEl.value
  const anchor = props.anchor
  if (menu && menu.contains(e.target)) return
  if (anchor && anchor.contains(e.target)) return
  close()
}
onBeforeUnmount(() => {
  detachListeners()
})

// ==================== 4 个动作 ====================

async function onPlay() {
  if (!props.song) return
  busy.value = true
  try {
    await player.playSong(props.song)
    ui.showToast?.(`已开始播放「${props.song.name}」`)
  } catch (e) {
    ui.showToast?.('播放失败: ' + (e.message || '未知错误'))
  } finally {
    close()
  }
}

function onPlayNext() {
  if (!props.song) return
  // 如果是当前播放歌曲, 直接关掉菜单即可, 不重复入队
  const cur = player.current
  if (cur && cur.platform === props.song.platform && cur.id === props.song.id) {
    ui.showToast?.('当前正在播放')
    close()
    return
  }
  player.playNext(props.song)
  ui.showToast?.(`已添加到下一首播放`)
  close()
}

async function onPlaySimilar() {
  if (!props.song) return
  busy.value = true
  busyHint.value = '正在查找相似单曲…'
  try {
    const r = await api.getSimilarSongs(props.song.platform || 'netease', props.song.id, 20)
    const list = (r && r.status === 'success' && Array.isArray(r.list)) ? r.list : []
    if (!list.length) {
      ui.showToast?.((r && r.msg) || '暂无相似歌曲')
      busy.value = false
      busyHint.value = ''
      return
    }
    const first = list[0]
    await player.playSong(first)
    // 把剩余列表塞进队列 (从 idx=1 开始, 因为 idx=0 已经在播)
    for (let i = 1; i < list.length; i++) player.addToQueue(list[i])
    ui.showToast?.(`已播放相似单曲「${first.name}」+ 加入 ${list.length - 1} 首到队列`)
    close()
  } catch (e) {
    ui.showToast?.('相似单曲拉取失败: ' + (e.message || '网络异常'))
    busy.value = false
    busyHint.value = ''
  }
}

async function onPlayMv() {
  if (!props.song) return
  busy.value = true
  busyHint.value = '正在查找 MV…'
  try {
    const r = await api.getMv(props.song.platform || 'netease', { id: props.song.id })
    if (r && r.status === 'success' && r.url) {
      ui.playMv({ url: r.url, name: props.song.name, artists: props.song.artists })
      close()
    } else {
      ui.showToast?.((r && r.msg) || '该歌曲暂无 MV')
      busy.value = false
      busyHint.value = ''
    }
  } catch (e) {
    ui.showToast?.('MV 拉取失败: ' + (e.message || '网络异常'))
    busy.value = false
    busyHint.value = ''
  }
}
</script>

<style lang="scss" scoped>
.song-more-menu {
  position: fixed;
  z-index: 998;
  width: 220px;
  padding: 6px;
  background: rgba(28, 30, 42, 0.92);
  backdrop-filter: blur(20px) saturate(1.4);
  -webkit-backdrop-filter: blur(20px) saturate(1.4);
  border: 0.5px solid rgba(255, 255, 255, 0.18);
  border-radius: 14px;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.4);
  color: #fff;
  font-size: 13px;
}
.song-more-menu__head {
  padding: 8px 10px 10px;
  margin-bottom: 4px;
  border-bottom: 0.5px solid rgba(255, 255, 255, 0.10);
}
.song-more-menu__name {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.song-more-menu__sub {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.55);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-top: 2px;
}
.song-more-menu__item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 9px;
  background: transparent;
  border: none;
  color: #fff;
  text-align: left;
  cursor: pointer;
  transition: background 0.18s ease;
  &:hover:not(:disabled) {
    background: rgba(79, 142, 247, 0.22);
  }
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}
.song-more-menu__hint {
  margin: 4px 10px 0;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.5);
  text-align: center;
}

.menu-fade-enter-active, .menu-fade-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.menu-fade-enter-from {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
.menu-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
}
</style>