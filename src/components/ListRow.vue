<template>
  <div class="list-row" :class="{ 'is-active': active }" @dblclick="emit('play', song)">
    <div class="idx">
      <span v-if="!active || !player.isPlaying" class="num">{{ idx }}</span>
      <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M3 12h2v6H3zm4-4h2v10H7zm4-2h2v12h-2zm4-4h2v8h-2z"/></svg>
    </div>
    <div class="info">
      <div class="cover" :style="coverStyle">
        <svg v-if="!song.cover" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
      </div>
      <div class="text">
        <div class="name" :class="{ 'is-active': active }">{{ song.name }}</div>
        <!-- v19.2 统一: 改用 ArtistChips 渲染歌手 chip (消除之前两份 chip 逻辑漂移) -->
        <ArtistChips
          :artists="song.singers && song.singers.length ? song.singers : (song.artists || '')"
          :platform="song.platform || 'netease'"
          @artist="onArtistChip"
        />
      </div>
    </div>
    <div class="album" :title="song.album">{{ song.album || '—' }}</div>
    <div class="duration">{{ formatTime(song.duration) }}</div>
    <button class="more" ref="moreBtnEl" @click.stop="openMoreMenu" aria-label="更多">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
    </button>
  </div>

  <!-- 歌曲更多菜单: 4 选项 (播放/下一首播放/播放相似单曲/播放MV) -->
  <SongMoreMenu
    v-if="moreOpen"
    :anchor="moreBtnEl"
    :song="song"
    @close="moreOpen = false"
  />
</template>

<script setup>
import { computed, ref } from 'vue'
import { usePlayerStore } from '@/stores/player'
import ArtistChips from '@/components/ArtistChips.vue'
import SongMoreMenu from '@/components/SongMoreMenu.vue'

const props = defineProps({
  song: { type: Object, required: true },
  idx: { type: Number, default: 0 },
  active: { type: Boolean, default: false },
  // v19.1 默认 true; v19.2 由 ArtistChips 内部 disabled 自管, 此参数保留兼容旧调用
  clickableArtist: { type: Boolean, default: true },
})
const emit = defineEmits(['play', 'more', 'artist'])
const player = usePlayerStore()

// 歌曲更多菜单 ("..."按钮) 状态
const moreBtnEl = ref(null)
const moreOpen = ref(false)
function openMoreMenu() {
  // 保留兼容: 上层 (老代码) 仍可接 @more; 但菜单内已自带动作
  emit('more', props.song, { source: 'row' })
  moreOpen.value = true
}

const coverStyle = computed(() =>
  props.song.cover ? { backgroundImage: `url(${props.song.cover})` } : {}
)

// ArtistChips emit('artist') 直接转发, 上层 (SearchView / PlaylistView / ArtistDetailView) 接住跳
function onArtistChip(singer) {
  // 旧 clickableArtist=false 的兼容: 默认 true 时全透传
  if (!props.clickableArtist) return
  emit('artist', singer)
}

function formatTime(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
</script>

<style lang="scss" scoped>
.list-row {
  display: grid;
  grid-template-columns: 40px 1fr 1fr 80px 36px;
  align-items: center;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13px;
  color: var(--text-2);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
  &:hover {
    background: rgba(255, 255, 255, 0.10);
    color: var(--text-1);
    .name { color: var(--text-1); }
  }
  &.is-active {
    color: var(--brand-hover);
    .name { color: var(--brand-hover); }
  }
}
.idx {
  text-align: center;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: var(--text-3);
  .is-active & { color: var(--brand-hover); }
}
.info {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.cover {
  width: 36px;
  height: 36px;
  border-radius: 6px;
  background-color: rgba(255, 255, 255, 0.2);
  background-size: cover;
  background-position: center;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.text {
  min-width: 0;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
  font-weight: 500;
}
.album {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
  font-size: 12px;
}
.duration {
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: var(--text-3);
  text-align: right;
}
.more {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  opacity: 0.45;  /* 默认半透明可见, 而非 0 (主人反馈"位置不对" — hover 才显按钮太隐蔽) */
  transition: opacity 0.2s ease, background 0.2s ease, color 0.2s ease;
  .list-row:hover & { opacity: 1; }
  &:hover { background: rgba(255,255,255,0.15); color: var(--text-1); opacity: 1; }
}
</style>
