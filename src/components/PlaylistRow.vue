<template>
  <div class="pl-row" :class="{ 'is-active': active }" @dblclick="onDbl">
    <div class="pl-col pl-col--idx">
      <span v-if="!showPlaying" class="num">{{ idx }}</span>
      <svg
        v-else
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="currentColor"
      >
        <path d="M3 12h2v6H3zm4-4h2v10H7zm4-2h2v12h-2zm4 4h2v8h-2z" />
      </svg>
    </div>

    <div class="pl-col pl-col--song">
      <div class="cover" :style="coverStyle" @click="emit('play', song)">
        <svg
          v-if="!song.cover"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
        >
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
        <button v-if="showPlayBtn" class="play-overlay" @click.stop="emit('play', song)">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        </button>
      </div>
      <div class="text">
        <div class="name" :title="song.name">
          {{ song.name }}
          <span v-if="song.needPay" class="vip-tag">VIP</span>
        </div>
        <!-- 歌手：用通用 ArtistChips 渲染, 默认可点击跳歌手详情 (v19.2 修复 "歌单里点歌手没反应" 的 bug) -->
        <ArtistChips
          :artists="song.singers && song.singers.length ? song.singers : (song.artists || '')"
          :platform="song.platform || 'netease'"
          @artist="$emit('artist', $event)"
        />
      </div>
    </div>

    <button
      class="pl-col pl-col--fav"
      :class="{ 'is-faved': faved }"
      @click.stop="toggleFav"
      :title="faved ? '取消收藏' : '收藏'"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" :fill="faved ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2">
        <path d="M12 21s-7-4.5-9.5-9C1 8 3.5 4 7 4c2 0 3.5 1.2 5 3 1.5-1.8 3-3 5-3 3.5 0 6 4 4.5 8-2.5 4.5-9.5 9-9.5 9z" />
      </svg>
    </button>

    <div class="pl-col pl-col--album" :title="song.album">{{ song.album || '—' }}</div>
    <div class="pl-col pl-col--dur">{{ formatTime(song.duration) }}</div>
    <button
      class="pl-col pl-col--more"
      ref="moreBtnEl"
      @click.stop="openMoreMenu"
      aria-label="更多"
      title="更多"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
        <circle cx="5" cy="12" r="1.6" />
        <circle cx="12" cy="12" r="1.6" />
        <circle cx="19" cy="12" r="1.6" />
      </svg>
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
import { useLibraryStore } from '@/stores/library'
import ArtistChips from '@/components/ArtistChips.vue'
import SongMoreMenu from '@/components/SongMoreMenu.vue'

const props = defineProps({
  song: { type: Object, required: true },
  idx: { type: Number, default: 0 },
  active: { type: Boolean, default: false },
  showPlayBtn: { type: Boolean, default: true },
})
// v19.2: 加 emit 'artist' 给上层 PlaylistView 处理 chip 跳转
const emit = defineEmits(['play', 'artist'])

const player = usePlayerStore()
const lib = useLibraryStore()

// 歌曲更多菜单 ("..."按钮) 状态
const moreBtnEl = ref(null)
const moreOpen = ref(false)
function openMoreMenu() {
  moreOpen.value = true
}

const showPlaying = computed(() => props.active && player.isPlaying)
const coverStyle = computed(() =>
  props.song.cover ? { backgroundImage: `url(${props.song.cover})` } : {}
)
const faved = computed(() => lib.favorites.some((s) => s.id === props.song.id && s.platform === props.song.platform))

function formatTime(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function onDbl() {
  emit('play', props.song)
}
function toggleFav() {
  lib.toggleFavor(props.song)
}
</script>

<style lang="scss" scoped>
.pl-row {
  display: grid;
  grid-template-columns: 50px minmax(220px, 1.6fr) 40px minmax(120px, 1fr) 64px 40px;
  align-items: center;
  gap: 14px;
  padding: 8px 18px;
  border-radius: 8px;
  font-size: 13px;
  color: var(--text-2);
  cursor: pointer;
  transition: background 0.15s ease;
  &:hover {
    background: rgba(255, 255, 255, 0.10);
    .name { color: var(--text-1); }
    .play-overlay { opacity: 1; }
    .pl-col--more { opacity: 1; }
  }
  &.is-active {
    background: rgba(79, 142, 247, 0.10);
    .name { color: var(--brand-hover); }
    .num { color: var(--brand-hover); }
  }
}

.pl-col--idx {
  text-align: center;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: var(--text-3);
  .num { line-height: 1; }
  svg { color: var(--brand-hover); }
}

.pl-col--song {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  .cover {
    width: 40px;
    height: 40px;
    border-radius: 6px;
    background-color: rgba(255, 255, 255, 0.18);
    background-size: cover;
    background-position: center;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    position: relative;
    color: rgba(255, 255, 255, 0.6);
  }
  .play-overlay {
    position: absolute;
    inset: 0;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.40);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    opacity: 0;
    transition: opacity 0.2s ease;
    border: none;
  }
  .text {
    min-width: 0;
    flex: 1;
  }
  .name {
    font-size: 13px;
    color: var(--text-2);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .vip-tag {
    font-size: 10px;
    padding: 0 5px;
    height: 14px;
    line-height: 14px;
    border-radius: 3px;
    background: linear-gradient(90deg, #f6c859, #e89e3b);
    color: #5a3f00;
    font-weight: 600;
    flex-shrink: 0;
  }
  .artists {
    margin-top: 2px;
    font-size: 11px;
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.pl-col--fav {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: var(--text-3);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: all 0.2s ease;
  /* 默认半透明可见, hover 全显 — 比纯 opacity:0 更易发现 */
  opacity: 0.45;
  .pl-row:hover & { opacity: 1; }
  &.is-faved {
    opacity: 1;
    color: #ff6b8a;
  }
  &:hover { background: rgba(255, 255, 255, 0.12); color: #ff6b8a; opacity: 1; }
}

.pl-col--album {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
  font-size: 12px;
}

.pl-col--dur {
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: var(--text-3);
  text-align: right;
}

.pl-col--more {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  color: var(--text-3);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: all 0.2s ease;
  opacity: 0.45;
  .pl-row:hover & { opacity: 1; }
  &:hover { background: rgba(255, 255, 255, 0.12); color: var(--text-1); opacity: 1; }
}
</style>
