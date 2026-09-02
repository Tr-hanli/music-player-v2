<template>
  <div class="view playlist-view">
    <!-- 顶部条：返回 + 标题 + 操作 -->
    <div class="pv-top">
      <button class="pv-back" @click="ui.goBack()" aria-label="返回上一级">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M19 12H5M12 19l-7-7 7-7" />
        </svg>
      </button>
      <span :class="['pv-platform', `pv-platform--${playlistPlatform}`]">{{ platformLabel }}</span>
      <div class="pv-title">
        <span class="t">{{ meta?.name || '歌单' }}</span>
        <span class="sub">{{ songs.length }} 首歌</span>
      </div>
      <div class="pv-top-spacer"></div>
    </div>

    <div class="pv-loading" v-if="loading">
      <div class="spinner"></div>
      <p>正在打开歌单…</p>
    </div>

    <div v-else-if="error" class="pv-error">
      <p>😅 {{ error }}</p>
      <button class="retry" @click="loadSongs">重试</button>
    </div>

    <div v-else class="pv-body">
      <!-- 头图区：左侧大封 + 右侧信息 -->
      <section class="pv-head">
        <div class="pv-cover">
          <img v-if="cover" :src="cover" :alt="meta?.name" />
          <div v-else class="pv-cover__fallback">
            <svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.2">
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
          </div>
          <div v-if="songs.length" class="pv-cover__count">♬ {{ songs.length }}</div>
        </div>

        <div class="pv-info">
          <h1 class="pv-name">{{ meta?.name || '歌单' }}</h1>
          <div class="pv-creator">
            <img v-if="creatorAvatar" :src="creatorAvatar" :alt="creatorNick" class="creator__avatar" />
            <span class="creator__nick">{{ creatorNick }}</span>
            <span v-if="creatorVip" class="creator__vip">VIP</span>
          </div>
          <p class="pv-desc">{{ desc }}</p>

          <div class="pv-actions">
            <button class="act act--play" @click="playAll" :disabled="!songs.length">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              <span>播放</span>
            </button>
            <button class="act" :disabled="!songs.length" @click="onBatch">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 11l3 3 8-8" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
              <span>批量操作</span>
            </button>
            <button class="act" :disabled="!songs.length" @click="favAll">
              <svg viewBox="0 0 24 24" width="14" height="14" :fill="allFaved ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2">
                <path d="M12 21s-7-4.5-9.5-9C1 8 3.5 4 7 4c2 0 3.5 1.2 5 3 1.5-1.8 3-3 5-3 3.5 0 6 4 4.5 8-2.5 4.5-9.5 9-9.5 9z" />
              </svg>
              <span>{{ allFaved ? '已收藏' : '收藏歌单' }}</span>
            </button>
            <button class="act" @click="onShare">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98" />
              </svg>
              <span>分享</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Tab 栏 -->
      <div class="pv-tabs">
        <button
          v-for="t in tabs"
          :key="t.key"
          :class="['tab', { 'is-active': tab === t.key }]"
          @click="tab = t.key"
        >
          <span class="tab__label">{{ t.label }}</span>
          <span v-if="t.count != null" class="tab__count">{{ t.count }}</span>
          <span class="tab__bar"></span>
        </button>
      </div>

      <!-- 歌曲列表 -->
      <section v-if="tab === 'songs'" class="pv-list">
        <div class="list-head">
          <span></span>
          <span>标题</span>
          <span></span>
          <span>专辑</span>
          <span>时长</span>
        </div>
        <PlaylistRow
          v-for="(s, i) in songs"
          :key="s.platform + ':' + s.id"
          :song="s"
          :idx="i + 1"
          :active="isActive(s)"
          @play="onPlayAt(i)"
          @artist="onArtist"
        />
        <div v-if="!songs.length" class="empty">歌单暂无歌曲</div>
      </section>

      <section v-else-if="tab === 'faved'" class="pv-faved">
        <div v-if="!favedSongs.length" class="empty">这个歌单里还没收藏的歌曲</div>
        <div v-else>
          <PlaylistRow
            v-for="(s, i) in favedSongs"
            :key="'fv:' + s.platform + ':' + s.id"
            :song="s"
            :idx="i + 1"
            :active="isActive(s)"
            @play="onFavedPlay(i)"
            @artist="onArtist"
          />
        </div>
      </section>

      <section v-else-if="tab === 'comment'" class="pv-comment">
        <div class="empty">💬 评论功能暂未上线</div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { useLibraryStore } from '@/stores/library'
import PlaylistRow from '@/components/PlaylistRow.vue'
import * as api from '@/api'

const player = usePlayerStore()
const auth = useAuthStore()
const ui = useUiStore()
const lib = useLibraryStore()

const meta = computed(() => ui.playlistMeta)
const songs = ref([])
const loading = ref(false)
const error = ref('')
const tab = ref('songs')

const tabs = computed(() => [
  { key: 'songs', label: '歌曲', count: songs.value.length },
  { key: 'faved', label: '最近收藏', count: favedSongs.value.length },
  { key: 'comment', label: '评论' },
])

const cover = computed(() => songs.value[0]?.cover || meta.value?.cover || '')
const favedSongs = computed(() => songs.value.filter((s) => lib.favorites.some((f) => f.id === s.id && f.platform === s.platform)))
const allFaved = computed(() => songs.value.length > 0 && favedSongs.value.length === songs.value.length)

// 当前歌单所属平台, 决定 creator 头像/昵称/VIP 取哪个 store
const playlistPlatform = computed(() => meta.value?.platform || 'tencent')
const currentProfile = computed(() =>
  playlistPlatform.value === 'netease' ? auth.wyProfile : auth.txProfile
)
const hasCurrentVip = computed(() =>
  playlistPlatform.value === 'netease' ? auth.hasWy : auth.hasTx
)
const creatorNick = computed(() => currentProfile.value?.nick || 'HanLi Radio 用户')
const creatorAvatar = computed(() => currentProfile.value?.avatar || '')
const creatorVip = computed(() => Boolean(hasCurrentVip.value))
const platformLabel = computed(() => (playlistPlatform.value === 'netease' ? '网易云' : 'QQ 音乐'))

const desc = computed(() => {
  const n = songs.value.length
  if (!n) return 'HanLi Radio · 用心整理的好歌单'
  const totalDur = songs.value.reduce((a, s) => a + (s.duration || 0), 0)
  return `${n} 首歌，约 ${formatTotal(totalDur)} · 整理人：韩立`
})

function formatTotal(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h > 0) return `${h} 小时 ${m} 分`
  return `${m} 分钟`
}

function isActive(s) {
  return player.current && player.current.id === s.id && player.current.platform === s.platform
}

async function loadSongs() {
  if (!meta.value?.id) return
  loading.value = true
  error.value = ''
  try {
    const platform = meta.value.platform || 'tencent'
    const r = await api.getPlaylistSongs(meta.value.id, platform)
    if (r.status === 'success') {
      songs.value = r.data || []
      if (!songs.value.length && r.msg) error.value = r.msg
    } else {
      error.value = r.msg || '加载歌单失败'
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

function onFavedPlay(i) {
  const list = favedSongs.value
  if (!list.length) return
  player.setQueue(list, i)
}

// ==================== v19.2: 歌手 chip 跳转 ====================
// 行内点歌手 chip 时调用 (ArtistChips emit).
// 复用 ui.openArtist 同一套栈式返回, 这样从歌单进入歌手详情后 "← 返回" 还能回本歌单 (不是首页)
async function onArtist(singer) {
  if (!singer || !singer.name) return
  const platform = singer.platform || meta.value?.platform || 'netease'
  if (singer.id) {
    ui.openArtist({ id: singer.id, name: singer.name, platform })
    return
  }
  // id 缺失 → 按名字补查 mid (只在 chip 点出来时才异步, 不阻塞列表渲染)
  if (singer.needSearch) {
    try {
      ui.showToast?.(`正在查找歌手「${singer.name}」的 mid…`)
    } catch (_) { /* 兜底 */ }
    try {
      const r = await api.searchSinger(platform, singer.name)
      if (r.status === 'success' && r.list && r.list.length) {
        const hit = r.list[0]
        ui.openArtist({ id: hit.id, name: hit.name, platform })
      } else {
        try { ui.showToast?.(`未能找到歌手「${singer.name}」的 id，请换平台试试`) } catch (_) { /* 兜底 */ }
      }
    } catch (e) {
      try { ui.showToast?.('歌手查询失败：' + (e.message || '网络异常')) } catch (_) { /* 兜底 */ }
    }
  }
}

function favAll() {
  if (!songs.value.length) return
  if (typeof lib.toggleFavor !== 'function') return
  // 切换：若全部已收藏就取消，否则把所有未收藏的加上
  if (allFaved.value) {
    for (const s of songs.value) {
      if (lib.favorites.some((f) => f.id === s.id && f.platform === s.platform)) {
        lib.toggleFavor(s) // 取消
      }
    }
  } else {
    for (const s of songs.value) {
      if (!lib.favorites.some((f) => f.id === s.id && f.platform === s.platform)) {
        lib.toggleFavor(s) // 加上
      }
    }
  }
}

function onBatch() {
  // 占位: 实际多选留待后续
  if (!songs.value.length) return
  player.setQueue(songs.value, 0)
}

async function onShare() {
  try {
    await navigator.clipboard.writeText(`${location.origin}#playlist/${meta.value?.id || ''}`)
    // eslint-disable-next-line no-alert
    alert('歌单链接已复制到剪贴板')
  } catch {
    /* 用户拒权限或非安全上下文 */
  }
}

onMounted(() => {
  loadSongs()
})

watch(
  () => meta.value && meta.value.id,
  () => {
    songs.value = []
    error.value = ''
    if (meta.value) loadSongs()
  }
)
</script>

<style lang="scss" scoped>
.view {
  padding: 24px 48px 120px;
  animation: fade-in 0.35s ease;
}
@keyframes fade-in { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }

.pv-top {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 22px;
}
.pv-platform {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
  letter-spacing: 0.5px;
}
.pv-platform--tencent {
  background: rgba(110,156,245,0.35);
  color: #fff;
  box-shadow: 0 0 0 0.5px rgba(110,156,245,0.6);
}
.pv-platform--netease {
  background: rgba(198,143,227,0.35);
  color: #fff;
  box-shadow: 0 0 0 0.5px rgba(198,143,227,0.6);
}
.pv-back {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.16);
  color: var(--text-1);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0.5px solid var(--glass-border);
  transition: background 0.2s ease;
  &:hover { background: rgba(255, 255, 255, 0.28); }
}
.pv-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  .t {
    font-size: 18px;
    font-weight: 500;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 480px;
  }
  .sub {
    font-size: 12px;
    color: var(--text-3);
  }
}
.pv-top-spacer { flex: 1; }

.pv-loading,
.pv-error {
  text-align: center;
  padding: 80px 0;
  color: var(--text-3);
  .spinner {
    width: 36px;
    height: 36px;
    border: 3px solid rgba(255, 255, 255, 0.18);
    border-top-color: var(--brand);
    border-radius: 50%;
    margin: 0 auto 16px;
    animation: spin 0.8s linear infinite;
  }
  p { font-size: 13px; margin-bottom: 10px; }
  .retry {
    padding: 7px 18px;
    border-radius: 999px;
    background: var(--brand);
    color: #fff;
    font-size: 12px;
    border: none;
  }
}
@keyframes spin { to { transform: rotate(360deg) } }

/* ====== 头图区 ====== */
.pv-body {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.pv-head {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 28px;
}

.pv-cover {
  position: relative;
  width: 260px;
  height: 260px;
  border-radius: 18px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.15);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.32);
  align-self: flex-start;
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
}
.pv-cover__fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.55);
  background:
    radial-gradient(at 20% 20%, rgba(110, 156, 245, 0.45), transparent 55%),
    radial-gradient(at 80% 70%, rgba(198, 143, 227, 0.45), transparent 55%),
    rgba(255, 255, 255, 0.10);
}
.pv-cover__count {
  position: absolute;
  bottom: 12px;
  left: 12px;
  font-size: 12px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  padding: 3px 10px;
  border-radius: 999px;
  backdrop-filter: blur(8px);
  font-variant-numeric: tabular-nums;
}

.pv-info {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.pv-name {
  font-size: 28px;
  font-weight: 600;
  color: var(--text-1);
  line-height: 1.2;
  letter-spacing: 0.5px;
}
.pv-creator {
  display: flex;
  align-items: center;
  gap: 8px;
  .creator__avatar {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    object-fit: cover;
  }
  .creator__nick {
    font-size: 13px;
    color: var(--text-1);
    font-weight: 500;
  }
  .creator__vip {
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 4px;
    background: linear-gradient(90deg, #f6c859, #e89e3b);
    color: #5a3f00;
    font-weight: 600;
  }
}
.pv-desc {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.5;
  padding: 12px 16px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.10);
  border: 0.5px solid var(--glass-border);
}

.pv-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.act {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.20);
  border: 0.5px solid var(--glass-border);
  color: var(--text-1);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.34);
  }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
}
.act--play {
  background: rgba(79, 142, 247, 0.85);
  border-color: transparent;
  &:hover:not(:disabled) {
    background: rgba(79, 142, 247, 1);
  }
}

/* ====== Tabs ====== */
.pv-tabs {
  display: flex;
  gap: 24px;
  border-bottom: 0.5px solid var(--glass-border);
  padding-bottom: 0;
}
.tab {
  position: relative;
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 0 4px 14px;
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--text-2);
  font-size: 14px;
  font-weight: 500;
  &__count { font-size: 11px; color: var(--text-3); }
  &__bar {
    position: absolute;
    left: 0; right: 0;
    bottom: -0.5px;
    height: 2px;
    background: transparent;
    border-radius: 2px;
    transition: background 0.2s ease;
  }
  &.is-active {
    color: var(--text-1);
    .tab__bar { background: var(--brand); }
    .tab__count { color: var(--text-2); }
  }
  &:hover:not(.is-active) { color: var(--text-1); }
}

/* ====== 列表 ====== */
.pv-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 6px 12px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.08);
  border: 0.5px solid var(--glass-border);
}
.list-head {
  display: grid;
  grid-template-columns: 50px minmax(220px, 1.6fr) 40px minmax(120px, 1fr) 64px;
  align-items: center;
  gap: 14px;
  padding: 4px 18px 8px;
  font-size: 11px;
  color: var(--text-3);
  font-weight: 500;
  border-bottom: 0.5px solid var(--glass-border);
  margin-bottom: 4px;
}
.pv-faved {
  padding: 14px 0;
}
.empty {
  padding: 40px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}
</style>
