<template>
  <div class="view album">
    <!-- 顶部条：返回 + 平台徽 + 标题 -->
    <header class="av-top">
      <button class="av-back" @click="ui.goBack()" aria-label="返回上一级">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
      </button>
      <span :class="['av-platform', `av-platform--${platform}`]">{{ platform === 'netease' ? '☁️ 网易云专辑' : '🐧 QQ 专辑' }}</span>
      <span v-if="album?.publishTime" class="av-time">{{ album.publishTime }} 发布</span>
    </header>

    <div v-if="loading" class="av-loading">
      <div class="spinner"></div>
      <p>正在加载专辑…</p>
    </div>

    <div v-else-if="error" class="av-error">
      <p>😅 {{ error }}</p>
      <button class="retry" @click="loadAlbum">重试</button>
    </div>

    <div v-else-if="album" class="av-body">
      <!-- 头图区: 左大封 + 右信息 -->
      <section class="av-head">
        <div class="av-cover">
          <img v-if="album.cover" :src="album.cover" :alt="album.name" />
          <div v-else class="av-cover__fallback">
            <svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.2">
              <path d="M9 18V5l12-2v13"/>
              <circle cx="6" cy="18" r="3"/>
              <circle cx="18" cy="16" r="3"/>
            </svg>
          </div>
          <div v-if="album.songCount" class="av-cover__count">♬ {{ album.songCount }}</div>
        </div>

        <div class="av-info">
          <div class="av-badge">{{ album.songCount || songs.length }} 首</div>
          <h1 class="av-name">{{ album.name }}</h1>
          <div class="av-artist">
            <ArtistChips
              v-if="album.artists"
              :artists="[{ id: album.artistId || '', name: album.artists }]"
              :platform="platform"
              @artist="onArtist"
            />
            <span v-else>—</span>
          </div>
          <p v-if="album.description" class="av-desc">{{ album.description }}</p>
          <div class="av-actions">
            <button class="act act--play" :disabled="!songs.length" @click="playAll">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
              <span>播放全部</span>
            </button>
            <button class="act" :disabled="!songs.length" @click="onBatch">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 11l3 3 8-8"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
              </svg>
              <span>添加到队列</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 专辑简介 -->
      <section v-if="album.description" class="av-section">
        <h2 class="section-title">专辑简介</h2>
        <div class="av-desc-text">{{ album.description }}</div>
      </section>

      <!-- 歌曲列表 -->
      <section class="av-section">
        <h2 class="section-title">曲目</h2>
        <GlassCard class="song-list-card">
          <div class="list-header">
            <span></span>
            <span>标题</span>
            <span>歌手</span>
            <span>时长</span>
          </div>
          <ListRow
            v-for="(s, i) in songs"
            :key="s.platform + ':' + s.id"
            :song="s"
            :idx="i + 1"
            :active="player.current && player.current.id === s.id && player.current.platform === s.platform"
            @play="onPlayAt(i)"
          />
          <div v-if="!songs.length && !loading" class="empty">此专辑暂无歌曲</div>
        </GlassCard>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import GlassCard from '@/components/GlassCard.vue'
import ListRow from '@/components/ListRow.vue'
import ArtistChips from '@/components/ArtistChips.vue'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import * as api from '@/api'

const player = usePlayerStore()
const ui = useUiStore()

const meta = computed(() => ui.albumMeta)
const album = ref(null)
const songs = ref([])
const loading = ref(false)
const error = ref('')
const platform = computed(() => meta.value?.platform || 'netease')

// 点专辑头部歌手 chip → 跳歌手详情 (album.artists 是 "周杰伦" 字符串)
// id 缺失时: ArtistChips emit needSearch=true → 触发 searchSinger 补 mid
async function onArtist(payload) {
  if (!payload) return
  if (payload.id) {
    ui.openArtist({ id: payload.id, name: payload.name, platform: payload.platform })
    return
  }
  if (payload.needSearch && payload.name) {
    ui.showToast(`正在查找「${payload.name}」…`)
    try {
      const r = await api.searchSinger(payload.platform, payload.name)
      const hit = (r && r.status === 'success' && r.list && r.list[0]) || null
      if (hit && hit.id) {
        ui.openArtist({ id: hit.id, name: hit.name, platform: payload.platform })
      } else {
        ui.showToast(`未找到歌手「${payload.name}」`)
      }
    } catch (e) {
      ui.showToast(`查找「${payload.name}」失败: ${e.message || ''}`)
    }
  }
}

async function loadAlbum() {
  if (!meta.value?.id) return
  loading.value = true
  error.value = ''
  try {
    const r = await api.getAlbum(platform.value, meta.value.id)
    if (r.status === 'success') {
      album.value = r.info
      songs.value = r.info?.songs || []
    } else {
      error.value = r.msg || '专辑加载失败'
      album.value = null
      songs.value = []
    }
  } catch (e) {
    error.value = e.message || '网络异常'
  } finally {
    loading.value = false
  }
}

function playAll() {
  if (!songs.value.length) return
  player.setQueue(songs.value, 0)
}

function onPlayAt(i) {
  if (!songs.value.length) return
  player.setQueue(songs.value, i)
}

function onBatch() {
  if (!songs.value.length) return
  player.setQueue(songs.value, 0)
}

onMounted(loadAlbum)

// meta.id 变化 → 重载 (从不同专辑点过来时)
watch(
  () => (meta.value && meta.value.id) || '',
  (id) => {
    album.value = null
    songs.value = []
    if (id) loadAlbum()
  }
)
</script>

<style lang="scss" scoped>
.view {
  padding: 24px 48px 120px;
  animation: fade-in 0.35s ease;
}
@keyframes fade-in { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }

.av-top {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 24px;
}
.av-back {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(255,255,255,0.16);
  color: var(--text-1);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0.5px solid var(--glass-border);
  cursor: pointer;
  transition: background 0.2s ease;
  &:hover { background: rgba(255,255,255,0.28); }
}
.av-platform {
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  color: #fff;
  letter-spacing: 0.3px;
  &--tencent { background: linear-gradient(135deg, rgba(79,142,247,.55), rgba(110,156,245,.45)); }
  &--netease { background: linear-gradient(135deg, rgba(198,143,227,.55), rgba(242,166,203,.45)); }
}
.av-time {
  font-size: 11px;
  color: var(--text-3);
}

.av-loading, .av-error {
  text-align: center;
  padding: 80px 0;
  color: var(--text-3);
  .spinner {
    width: 36px;
    height: 36px;
    border: 3px solid rgba(255,255,255,0.18);
    border-top-color: var(--brand);
    border-radius: 50%;
    margin: 0 auto 16px;
    animation: spin 0.8s linear infinite;
  }
  .retry {
    margin-top: 12px;
    padding: 7px 18px;
    border-radius: 999px;
    background: var(--brand);
    color: #fff;
    font-size: 12px;
    border: none;
    cursor: pointer;
  }
}
@keyframes spin { to { transform: rotate(360deg) } }

/* ====== 头图区 ====== */
.av-body {
  display: flex;
  flex-direction: column;
  gap: 28px;
}
.av-head {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 28px;
  align-items: flex-start;
}
.av-cover {
  position: relative;
  width: 260px;
  height: 260px;
  border-radius: 18px;
  overflow: hidden;
  background: rgba(255,255,255,0.15);
  box-shadow: 0 24px 60px rgba(0,0,0,0.32);
  align-self: flex-start;
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
}
.av-cover__fallback {
  width: 100%; height: 100%;
  display: flex; align-items: center; justify-content: center;
  color: rgba(255,255,255,0.55);
  background:
    radial-gradient(at 20% 20%, rgba(198,143,227,0.45), transparent 55%),
    radial-gradient(at 80% 70%, rgba(242,166,203,0.45), transparent 55%),
    rgba(255,255,255,0.10);
}
.av-cover__count {
  position: absolute;
  bottom: 12px; left: 12px;
  font-size: 12px;
  background: rgba(0,0,0,0.55);
  color: #fff;
  padding: 3px 10px;
  border-radius: 999px;
  backdrop-filter: blur(8px);
  font-variant-numeric: tabular-nums;
}

.av-info {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.av-badge {
  display: inline-flex;
  align-self: flex-start;
  font-size: 11px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(79,142,247,0.25);
  border: 0.5px solid rgba(79,142,247,0.45);
  color: #fff;
}
.av-name {
  font-size: 28px;
  font-weight: 600;
  color: var(--text-1);
  line-height: 1.2;
  letter-spacing: 0.5px;
}
.av-artist {
  font-size: 14px;
  color: var(--text-2);
  font-weight: 500;
}
.av-desc {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.6;
  margin-top: 4px;
}
.av-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 14px;
}
.act {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  border-radius: 999px;
  background: rgba(255,255,255,0.20);
  border: 0.5px solid var(--glass-border);
  color: var(--text-1);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover:not(:disabled) { background: rgba(255,255,255,0.34); }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
}
.act--play {
  background: rgba(79,142,247,0.85);
  border-color: transparent;
  &:hover:not(:disabled) { background: rgba(79,142,247,1); }
}

/* ====== 段落 ====== */
.av-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.section-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-2);
  letter-spacing: 0.3px;
  padding-left: 4px;
}
.av-desc-text {
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
  padding: 14px 18px;
  border-radius: 12px;
  background: rgba(255,255,255,0.10);
  border: 0.5px solid rgba(255,255,255,0.16);
  white-space: pre-wrap;
  word-break: break-word;
}

.song-list-card {
  padding: 12px 16px 16px;
}
.list-header {
  display: grid;
  grid-template-columns: 40px 1fr 1fr 80px;
  align-items: center;
  gap: 14px;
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
