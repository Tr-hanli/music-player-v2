<template>
  <div class="album-tile" @click="emit('click', song)">
    <div class="cover" :style="coverStyle">
      <svg v-if="!song.cover" class="cover__ph" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
      <button v-if="showPlay" class="play-overlay" @click.stop="emit('play', song)" aria-label="播放">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
      </button>
    </div>
    <div class="name" :title="song.name">{{ song.name }}</div>
    <div class="meta" v-if="meta !== false" :title="song.artists">{{ song.artists || song.album }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  song: { type: Object, required: true },
  showPlay: { type: Boolean, default: true },
  meta: { type: Boolean, default: true },
})
const emit = defineEmits(['click', 'play'])

const coverStyle = computed(() =>
  props.song.cover ? { backgroundImage: `url(${props.song.cover})` } : {}
)
</script>

<style lang="scss" scoped>
.album-tile {
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: transform 0.25s ease;
  &:hover {
    transform: translateY(-4px);
    .play-overlay { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  }
}
.cover {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: 14px;
  background-color: rgba(255, 255, 255, 0.18);
  background-size: cover;
  background-position: center;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.7);
  overflow: hidden;
}
.cover__ph { opacity: 0.7; }
.play-overlay {
  position: absolute;
  left: 50%;
  bottom: 10px;
  transform: translate(-50%, 0) scale(0.85);
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(79, 142, 247, 0.92);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: all 0.25s ease;
  backdrop-filter: blur(6px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
}
.name {
  font-size: 13px;
  color: var(--text-1);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  font-size: 11px;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>