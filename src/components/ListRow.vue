<template>
  <div class="list-row" :class="{ 'is-active': active }" @dblclick="emit('play', song)">
    <div class="idx">
      <span v-if="!active || !player.isPlaying" class="num">{{ idx }}</span>
      <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M3 12h2v6H3zm4-4h2v10H7zm4-2h2v12h-2zm4 4h2v8h-2z"/></svg>
    </div>
    <div class="info">
      <div class="cover" :style="coverStyle">
        <svg v-if="!song.cover" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
      </div>
      <div class="text">
        <div class="name" :class="{ 'is-active': active }">{{ song.name }}</div>
        <div class="artists">{{ song.artists || '—' }}</div>
      </div>
    </div>
    <div class="album" :title="song.album">{{ song.album || '—' }}</div>
    <div class="duration">{{ formatTime(song.duration) }}</div>
    <button class="more" @click.stop="emit('more', song, $event)" aria-label="更多">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { usePlayerStore } from '@/stores/player'

const props = defineProps({
  song: { type: Object, required: true },
  idx: { type: Number, default: 0 },
  active: { type: Boolean, default: false },
})
const emit = defineEmits(['play', 'more'])
const player = usePlayerStore()

const coverStyle = computed(() =>
  props.song.cover ? { backgroundImage: `url(${props.song.cover})` } : {}
)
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
.artists {
  font-size: 11px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  opacity: 0;
  transition: opacity 0.2s ease, background 0.2s ease;
  .list-row:hover & { opacity: 1; }
  &:hover { background: rgba(255,255,255,0.15); color: var(--text-1); }
}
</style>