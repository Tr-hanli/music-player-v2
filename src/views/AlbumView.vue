<template>
  <div class="view album">
    <div class="album-layout">
      <aside class="album-side">
        <div class="album-cover">
          <img v-if="cover" :src="cover" />
          <svg v-else viewBox="0 0 24 24" width="60" height="60" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
        <div class="album-meta">
          <h1 class="album-title">夜色通勤</h1>
          <p class="album-desc">把城市灯光调成背景音乐</p>
          <div class="album-stat">
            <span>18 首歌曲</span>
            <span class="dot">·</span>
            <span>2 小时 15 分钟</span>
          </div>
        </div>
        <button class="play-all" @click="playAll">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          播放全部
        </button>
      </aside>
      <main class="album-main">
        <GlassCard class="song-list-card">
          <div class="list-header">
            <span></span>
            <span>歌曲名</span>
            <span>歌手</span>
            <span>专辑</span>
            <span>时长</span>
          </div>
          <ListRow
            v-for="(s, i) in list"
            :key="s.platform + s.id"
            :song="s"
            :idx="i + 1"
            :active="player.current && player.current.id === s.id && player.current.platform === s.platform"
            @play="onPlay"
          />
          <div v-if="!list.length" class="empty">正在加载歌曲…</div>
        </GlassCard>
      </main>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref, computed } from 'vue'
import GlassCard from '@/components/GlassCard.vue'
import ListRow from '@/components/ListRow.vue'
import { usePlayerStore } from '@/stores/player'
import * as api from '@/api'

const player = usePlayerStore()
const list = ref([])

const cover = computed(() => list.value[0]?.cover || '')

function onPlay(song) {
  player.playSong(song)
}
function playAll() {
  if (list.value.length) player.setQueue(list.value, 0)
}

onMounted(async () => {
  try {
    const r = await api.search('夜曲', 'all', 1)
    if (r.status === 'success') list.value = r.data.slice(0, 12)
  } catch (e) { console.warn(e) }
})
</script>

<style lang="scss" scoped>
.view { padding: 32px 48px 120px; }
.album-layout {
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 32px;
}
.album-side {
  display: flex;
  flex-direction: column;
}
.album-cover {
  width: 320px;
  height: 320px;
  border-radius: 20px;
  background: rgba(255,255,255,0.15);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.5);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.25);
  align-self: center;
  img { width: 100%; height: 100%; object-fit: cover; }
}
.album-meta { margin-top: 24px; }
.album-title { font-size: 22px; font-weight: 500; }
.album-desc { font-size: 12px; color: var(--text-2); margin-top: 6px; }
.album-stat {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.dot { opacity: 0.5; }
.play-all {
  margin-top: 18px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 18px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.20);
  border: 0.5px solid var(--glass-border);
  font-size: 13px;
  color: var(--text-1);
  align-self: flex-start;
  transition: all 0.2s ease;
  &:hover { background: rgba(255, 255, 255, 0.32); }
}
.song-list-card {
  padding: 12px 16px 16px;
}
.list-header {
  display: grid;
  grid-template-columns: 40px 1fr 1fr 1fr 80px;
  padding: 8px 12px 12px;
  border-bottom: 0.5px solid var(--glass-border);
  font-size: 11px;
  color: var(--text-3);
  font-weight: 500;
  letter-spacing: 0.5px;
}
.empty {
  padding: 60px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}
</style>