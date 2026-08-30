<template>
  <div class="view artist">
    <div class="artist-tabs">
      <button
        v-for="t in tabs"
        :key="t.id"
        :class="['tab', { 'is-active': activeTab === t.id }]"
        @click="activeTab = t.id"
      >{{ t.label }}</button>
    </div>
    <div class="artist-carousel">
      <button class="nav-arrow nav-arrow--prev" aria-label="上一张">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <div class="cards">
        <div v-for="(a, i) in artists" :key="i" class="card" :class="{ 'is-featured': i === 2 }">
          <div class="card__cover">
            <img v-if="a.cover" :src="a.cover" />
            <svg v-else viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
          </div>
          <div class="card__name">{{ a.name }}</div>
        </div>
      </div>
      <button class="nav-arrow nav-arrow--next" aria-label="下一张">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>
      </button>
    </div>
    <div class="dots">
      <span v-for="i in 3" :key="i" class="dot" :class="{ 'is-active': i === 1 }"></span>
    </div>
    <div class="artist-title">{{ artists[2]?.name || '热门歌手' }}</div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import * as api from '@/api'

const activeTab = ref('song')
const tabs = [
  { id: 'song', label: '歌曲' },
  { id: 'artist', label: '歌手' },
  { id: 'playlist', label: '歌单' },
]
const artists = ref([
  { name: '晚风电台', cover: '' },
  { name: '霓虹雨', cover: '' },
  { name: '热门歌手', cover: '' },
  { name: 'Nova Band', cover: '' },
  { name: 'Maya', cover: '' },
  { name: 'Nova Band', cover: '' },
  { name: 'Kai', cover: '' },
])

onMounted(async () => {
  try {
    const r = await api.search('林俊杰', 'all', 1)
    if (r.status === 'success') {
      artists.value = r.data.slice(0, 7).map((s) => ({ name: s.artists || s.name, cover: s.cover }))
    }
  } catch (e) { console.warn(e) }
})
</script>

<style lang="scss" scoped>
.view { padding: 24px 48px 120px; }
.artist-tabs {
  display: flex;
  gap: 24px;
  margin-bottom: 18px;
  border-bottom: 0.5px solid rgba(255,255,255,0.2);
  padding-bottom: 0;
}
.tab {
  padding: 8px 4px;
  position: relative;
  font-size: 13px;
  color: var(--text-2);
  &.is-active {
    color: var(--text-1);
    font-weight: 500;
    &::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: -1px;
      height: 2px;
      background: var(--brand);
      border-radius: 2px;
    }
  }
}
.artist-carousel {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 20px;
}
.cards {
  flex: 1;
  display: flex;
  gap: 18px;
  justify-content: space-between;
}
.card {
  width: 130px;
  cursor: pointer;
  transition: transform 0.25s ease;
  &:hover { transform: translateY(-4px); }
  &.is-featured {
    width: 180px;
    .card__cover { box-shadow: 0 12px 40px rgba(0,0,0,0.3); }
  }
}
.card__cover {
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: 16px;
  background: rgba(255,255,255,0.2);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.6);
  img { width: 100%; height: 100%; object-fit: cover; }
}
.card__name {
  margin-top: 10px;
  text-align: center;
  font-size: 13px;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nav-arrow {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(255,255,255,0.18);
  border: 0.5px solid var(--glass-border);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-1);
  &:hover { background: rgba(255,255,255,0.32); }
}
.dots {
  display: flex;
  justify-content: center;
  gap: 6px;
  margin-top: 18px;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(255,255,255,0.35);
  &.is-active { background: var(--text-1); }
}
.artist-title {
  text-align: center;
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-2);
}
</style>