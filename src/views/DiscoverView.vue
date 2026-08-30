<template>
  <div class="view discover">
    <h2 class="section-title">今日音乐灵感</h2>

    <div class="hero-row">
      <HeroBanner
        :title="hero.title"
        :subtitle="hero.subtitle"
        :cover="hero.cover"
        @play="onHeroPlay"
      />
    </div>

    <div class="stats">
      <GlassCard v-for="s in stats" :key="s.label" class="stat">
        <div class="stat__label">{{ s.label }}</div>
        <div class="stat__num">{{ s.num }}</div>
        <div class="stat__ico">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
        </div>
      </GlassCard>
    </div>

    <div class="layout">
      <div class="layout__main">
        <h2 class="section-title">推荐歌单</h2>
        <div class="grid grid--5">
          <AlbumTile
            v-for="s in recommend"
            :key="s.id + s.platform"
            :song="s"
            @click="onPick"
            @play="onPlay"
          />
          <div v-if="!recommend.length && !loading" class="empty">
            <p>暂无推荐，去搜索开始吧 →</p>
          </div>
        </div>
      </div>
      <aside class="layout__side">
        <GlassCard class="now-card">
          <h3 class="now-title">正在播放</h3>
          <div v-if="!player.current" class="now-empty">还没有歌曲在播放</div>
          <div v-else>
            <div class="now-item is-active">
              <div class="cover" :style="coverStyle">
                <svg v-if="!player.current.cover" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
              </div>
              <div class="text">
                <div class="name">{{ player.current.name }}</div>
                <div class="artists">{{ player.current.artists }}</div>
              </div>
              <span class="badge">{{ player.source === 'lx' ? 'LX' : '直连' }}</span>
            </div>
            <div class="upnext">
              <div class="upnext__label">即将播放</div>
              <div v-for="(s, i) in upNext" :key="i" class="upnext__row">
                <span class="upnext__num">{{ i + 1 }}</span>
                <span class="upnext__name">{{ s.name }}</span>
                <span class="upnext__dur">{{ formatDur(s.duration) }}</span>
              </div>
              <div v-if="!upNext.length" class="upnext__empty">队列为空</div>
            </div>
          </div>
        </GlassCard>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import GlassCard from '@/components/GlassCard.vue'
import HeroBanner from '@/components/HeroBanner.vue'
import AlbumTile from '@/components/AlbumTile.vue'
import { usePlayerStore } from '@/stores/player'
import { useLibraryStore } from '@/stores/library'
import * as api from '@/api'

const player = usePlayerStore()
const lib = useLibraryStore()
const recommend = ref([])
const loading = ref(false)

const stats = computed(() => [
  { label: '推荐歌单', num: lib.favorites.length || 12 },
  { label: '播放次数', num: lib.history.length || 36 },
  { label: '收藏歌曲', num: lib.favorites.length || 8 },
  { label: '每日播放', num: '2h' },
  { label: '新歌上架', num: 12 },
])

const hero = computed(() => ({
  title: player.current?.name || '夜海漫游',
  subtitle: player.current?.artists || 'Luna Chen · 18 首轻柔背景音乐',
  cover: player.current?.cover || '',
}))

const coverStyle = computed(() =>
  player.current?.cover ? { backgroundImage: `url(${player.current.cover})` } : {}
)

const upNext = computed(() => {
  const idx = player.currentIndex
  if (idx < 0) return player.queue.slice(0, 5)
  return player.queue.slice(idx + 1, idx + 6)
})

function formatDur(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function onPick(song) {
  player.playSong(song)
}
function onPlay(song) {
  player.playSong(song)
}
function onHeroPlay() {
  if (player.current) player.togglePlay()
}

onMounted(async () => {
  loading.value = true
  try {
    const r = await api.search('周杰伦', 'all', 1)
    if (r.status === 'success') recommend.value = r.data.slice(0, 10)
  } catch (e) {
    console.warn('recommend load failed', e)
  } finally {
    loading.value = false
  }
})
</script>

<style lang="scss" scoped>
.view {
  padding: 32px 48px 120px;
  animation: fade-in 0.35s ease;
}
.section-title {
  font-size: 24px;
  font-weight: 500;
  margin-bottom: 20px;
  letter-spacing: 0.5px;
}
.hero-row {
  margin-bottom: 24px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 16px;
  margin-bottom: 32px;
}
.stat {
  position: relative;
  padding: 18px 16px 14px;
  &__label {
    font-size: 11px;
    color: var(--text-2);
    margin-bottom: 4px;
  }
  &__num {
    font-size: 24px;
    font-weight: 500;
    letter-spacing: 0.5px;
  }
  &__ico {
    position: absolute;
    top: 16px;
    right: 16px;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.25);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-1);
  }
}
.layout {
  display: grid;
  grid-template-columns: 1fr 280px;
  gap: 24px;
}
.layout__side {
  min-width: 0;
}
.now-card {
  padding: 20px;
  position: sticky;
  top: 88px;
}
.now-title {
  font-size: 14px;
  font-weight: 500;
  margin-bottom: 14px;
  color: var(--text-1);
}
.now-empty {
  font-size: 12px;
  color: var(--text-3);
  padding: 20px 0;
  text-align: center;
}
.now-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.10);
  margin-bottom: 14px;
  &.is-active {
    background: rgba(79, 142, 247, 0.20);
    .name { color: var(--brand-hover); }
  }
}
.now-item .cover {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background-size: cover;
  background-color: rgba(255,255,255,0.2);
  background-position: center;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.now-item .name {
  font-size: 13px;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
.now-item .artists {
  font-size: 11px;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.badge {
  margin-left: auto;
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(79, 142, 247, 0.35);
}
.upnext__label {
  font-size: 11px;
  color: var(--text-3);
  margin-bottom: 8px;
}
.upnext__row {
  display: grid;
  grid-template-columns: 20px 1fr 48px;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  font-size: 12px;
  color: var(--text-2);
}
.upnext__num { color: var(--text-3); text-align: center; font-variant-numeric: tabular-nums; }
.upnext__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.upnext__dur { color: var(--text-3); text-align: right; font-variant-numeric: tabular-nums; }
.upnext__empty {
  font-size: 11px;
  color: var(--text-3);
  text-align: center;
  padding: 10px 0;
}
.grid--5 {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 24px;
}
.empty {
  grid-column: 1 / -1;
  padding: 40px 0;
  text-align: center;
  color: var(--text-3);
}
</style>