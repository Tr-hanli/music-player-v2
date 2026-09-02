<template>
  <div class="view artist-detail">
    <!-- 顶部: 返回按钮 -->
    <header class="head">
      <button class="back" @click="onBack" aria-label="返回">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
        <span>返回</span>
      </button>
    </header>

    <!-- 加载/错误 -->
    <div v-if="loading && !info" class="state">歌手信息加载中…</div>
    <div v-else-if="error" class="state state--err">{{ error }}</div>

    <!-- 歌手头: 头像 + 名字 + 平台徽 + 统计 -->
    <section v-else-if="info" class="profile">
      <div class="profile__avatar">
        <img v-if="info.avatar && !avatarFailed" :src="info.avatar" :alt="info.name" @error="avatarFailed = true" />
        <svg v-else viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
      </div>
      <div class="profile__body">
        <div class="profile__name">
          {{ info.name }}
          <span class="profile__platform" :class="`is-${meta?.platform}`">{{ platformLabel }}</span>
        </div>
        <div class="profile__stats">
          <span><b>{{ info.songsCount || 0 }}</b> 歌曲</span>
          <span class="dot">·</span>
          <span><b>{{ info.albumsCount || 0 }}</b> 专辑</span>
          <span class="dot">·</span>
          <span><b>{{ formatNumber(info.fans) }}</b> 粉丝</span>
        </div>
      </div>
    </section>

    <!-- v22.5: info 拉不到时的"无详情"占位 (QQ 平台未实现, 失败时不红条报错, 走友好提示)
         仍渲染 tabs, 让用户能切去看 songs/albums (songs 接口可能能拉到一部分)
         名字仍从 meta.value.name 取, 平台徽标保留用户来源 (QQ/网易云) -->
    <section v-else class="profile profile--empty">
      <div class="profile__avatar profile__avatar--empty">
        <svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
      </div>
      <div class="profile__body">
        <div class="profile__name">
          {{ meta?.name || '未知歌手' }}
          <span class="profile__platform" :class="`is-${meta?.platform}`">{{ platformLabel }}</span>
        </div>
        <div class="profile__hint">{{ emptyHint }}</div>
      </div>
    </section>

    <!-- 三个 tab -->
    <nav class="tabs">
      <button
        v-for="t in tabs"
        :key="t.id"
        :class="['tab', { 'is-active': activeTab === t.id }]"
        @click="onTabChange(t.id)"
      >{{ t.label }}</button>
    </nav>

    <!-- ============ 音乐 tab ============ -->
    <section v-if="activeTab === 'songs'" class="pane">
      <GlassCard class="songs-card">
        <ListRow
          v-for="(s, i) in songs"
          :key="s.id + ':' + i"
          :song="s"
          :idx="i + 1"
          :active="player.current && player.current.id === s.id && player.current.platform === s.platform"
          @play="onPlaySong"
        />
        <div v-if="songsLoading" class="pane__state">加载中…</div>
        <div v-else-if="songsError" class="pane__state pane__state--err">{{ songsError }}</div>
        <div v-else-if="!songs.length" class="pane__state">
          {{ meta?.platform === 'netease' ? '该歌手网易云暂未收录歌曲' : '该歌手QQ音乐暂未收录歌曲' }}
        </div>
      </GlassCard>
    </section>

    <!-- ============ 专辑 tab ============ -->
    <section v-else-if="activeTab === 'albums'" class="pane">
      <div class="album-grid">
        <div v-for="a in albums" :key="a.id" class="album-tile-mini" @click="onAlbumClick(a)" :title="`查看专辑「${a.name}」详情`">
          <div class="album-tile-mini__cover">
            <img
              v-if="a.cover && !albumImgFailed[a.id]"
              :src="a.cover"
              :alt="a.name"
              loading="lazy"
              @error.stop="albumImgFailed[a.id] = true"
            />
            <svg v-else viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>
          </div>
          <div class="album-tile-mini__name" :title="a.name">{{ a.name }}</div>
          <div class="album-tile-mini__meta">
            {{ a.publishTime || '—' }}<template v-if="a.songCount"> · {{ a.songCount }} 首</template>
          </div>
        </div>
      </div>
      <div v-if="albumsLoading" class="pane__state">加载中…</div>
      <div v-else-if="albumsError" class="pane__state pane__state--err">{{ albumsError }}</div>
      <div v-else-if="!albums.length" class="pane__state">该歌手暂无专辑</div>
    </section>

    <!-- ============ 信息 tab ============ -->
    <section v-else-if="activeTab === 'info'" class="pane">
      <GlassCard class="info-desc-card">
        <h3>歌手简介</h3>
        <div v-if="descLoading" class="desc desc--loading">简介加载中…</div>
        <p v-else class="desc">{{ desc || info?.desc || (meta?.platform === 'netease' ? '该歌手暂无简介' : '该歌手暂无简介') }}</p>
      </GlassCard>
      <GlassCard class="info-meta-card">
        <div class="info-row"><span>歌手 ID</span><b>{{ info?.id }}</b></div>
        <div class="info-row"><span>平台</span><b>{{ platformLabel }}</b></div>
        <div class="info-row"><span>歌曲总数</span><b>{{ info?.songsCount || 0 }}</b></div>
        <div class="info-row"><span>专辑总数</span><b>{{ info?.albumsCount || 0 }}</b></div>
        <div class="info-row"><span>粉丝数</span><b>{{ formatNumber(info?.fans) }}</b></div>
      </GlassCard>
    </section>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import GlassCard from '@/components/GlassCard.vue'
import ListRow from '@/components/ListRow.vue'
import { useUiStore } from '@/stores/ui'
import { usePlayerStore } from '@/stores/player'
import * as api from '@/api'

const ui = useUiStore()
const player = usePlayerStore()
const meta = computed(() => ui.artistMeta)
const platformLabel = computed(() => (meta.value?.platform === 'netease' ? '☁️ 网易云' : '🐧 QQ音乐'))
// v22.5: info 拉不到时的友好提示 (不再用红条报错, 也未做跨平台 fallback)
const emptyHint = computed(() => {
  if (loading.value) return ''
  if (meta.value?.platform === 'tencent') return 'QQ 音乐暂未收录该歌手详情'
  if (meta.value?.platform === 'netease') return '网易云暂未收录该歌手详情'
  return '该平台暂不支持歌手详情'
})

const tabs = [
  { id: 'songs', label: '音乐' },
  { id: 'albums', label: '专辑' },
  { id: 'info', label: '信息' },
]
const activeTab = ref('songs')

const info = ref(null)
const songs = ref([])
const albums = ref([])
const desc = ref('')
const loading = ref(false)
const songsLoading = ref(false)
const songsError = ref('')
const albumsLoading = ref(false)
const albumsError = ref('')
const descLoading = ref(false)
const error = ref('')
const avatarFailed = ref(false)
// 专辑封面 img @error 失败记录
const albumImgFailed = reactive({})

// 歌手 ID 变化(meta 改变 → 切换了歌手) → 全量重置再拉
watch(
  () => (meta?.value?.id || '') + '|' + (meta?.value?.platform || ''),
  async (key) => {
    if (!meta.value || !meta.value.id) return
    info.value = null
    songs.value = []
    albums.value = []
    desc.value = ''
    songsError.value = ''
    albumsError.value = ''
    avatarFailed.value = false
    for (const k of Object.keys(albumImgFailed)) delete albumImgFailed[k]
    activeTab.value = 'songs'
    error.value = ''
    loading.value = true
    // 1. 先拉 info (拿到头像/名字/统计/粉丝)
    try {
      // 把 name 也传给 info (网易云匿名 fallback 需要, 服务端走 cloudsearch(type:100) 兜底)
      const r1 = await api.getArtist(meta.value.platform, meta.value.id, 'info', meta.value.name || '')
      if (r1.status === 'success') {
        info.value = r1.info
      }
      // info 失败时, 不设置 error —— 让下方 pane 走"该平台暂未收录"的友好兜底,
      //   而不是顶部红条 + 三 tab 空状态的尴尬并显
      //   (主人反馈 v22.4 的红条"该歌手信息加载失败 (QQ 音乐暂时无法获取该歌手详情, 可换平台或歌手名重试)" 体验不好)
    } catch (e) {
      /* 静默失败, 同上交给 pane 兜底 */
    } finally {
      loading.value = false
    }
    // 2. 拉音乐 (默认 tab 是音乐, 必须有数据)
    songsLoading.value = true
    songsError.value = ''
    try {
      const r2 = await api.getArtist(meta.value.platform, meta.value.id, 'songs')
      if (r2.status === 'success') {
        songs.value = r2.list || []
      } else {
        songsError.value = r2.msg || '歌曲列表加载失败'
      }
    } catch (e) {
      songsError.value = '歌曲列表异常：' + (e.message || '')
    } finally {
      songsLoading.value = false
    }
  },
  { immediate: true }
)

// 切到 albums/desc tab 时懒加载
async function loadAlbums() {
  if (!meta.value || !meta.value.id) return
  if (albums.value.length || albumsLoading.value) return
  albumsLoading.value = true
  albumsError.value = ''
  try {
    const r = await api.getArtist(meta.value.platform, meta.value.id, 'albums')
    if (r.status === 'success') albums.value = r.list || []
    else albumsError.value = r.msg || '专辑加载失败'
  } catch (e) {
    albumsError.value = '专辑加载异常：' + (e.message || '')
  } finally {
    albumsLoading.value = false
  }
}
async function loadDesc() {
  if (!meta.value || !meta.value.id) return
  if (desc.value || descLoading.value) return
  descLoading.value = true
  try {
    const r = await api.getArtistDesc(meta.value.platform, meta.value.id)
    if (r.status === 'success') desc.value = r.desc || ''
  } catch (e) {
    /* 兜底: info 接口偶尔也会带 desc */
  } finally {
    descLoading.value = false
  }
}
// ================= 专辑点击跳转专辑详情 =================
function onAlbumClick(a) {
  if (!a || !a.id) return
  ui.openAlbum({
    id: a.id,
    name: a.name,
    cover: a.cover,
    artists: info.value?.name || '',
    platform: meta.value?.platform || 'netease',
  })
}

function onTabChange(id) {
  activeTab.value = id
  if (id === 'albums') loadAlbums()
  if (id === 'info') loadDesc()
}

function onPlaySong(s) {
  player.playSong(s)
}

function onBack() {
  // 栈式返回: 从搜索 → 歌手 → 专辑 进入时, 返回应回到歌手页; 不是直接回首页
  ui.goBack()
}

function formatNumber(n) {
  n = Number(n || 0)
  if (n >= 10000) return (n / 10000).toFixed(1) + ' 万'
  return String(n)
}
</script>

<style lang="scss" scoped>
.view { padding: 24px 48px 120px; animation: fade-in 0.35s ease; }
.head {
  display: flex;
  align-items: center;
  margin-bottom: 16px;
}
.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px 7px 10px;
  border-radius: 18px;
  background: rgba(255,255,255,0.12);
  border: 0.5px solid rgba(255,255,255,0.18);
  color: var(--text-1);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover {
    background: rgba(255,255,255,0.20);
    transform: translateX(-2px);
  }
}

// 歌手头
.profile {
  display: flex;
  align-items: center;
  gap: 22px;
  padding: 18px 22px;
  margin-bottom: 22px;
  border-radius: 16px;
  background: rgba(255,255,255,0.10);
  border: 0.5px solid rgba(255,255,255,0.20);
  backdrop-filter: blur(14px) saturate(1.2);
  box-shadow: 0 10px 30px rgba(0,0,0,0.18);
}
// v22.5: info 拉不到时的变体 — 暗一档, 头像简化, 加 hint 提示
.profile--empty {
  background: rgba(255,255,255,0.06);
  border-color: rgba(255,255,255,0.12);
}
.profile__avatar--empty {
  background: rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.45);
}
.profile__hint {
  margin-top: 10px;
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.5;
}
.profile__avatar {
  width: 96px;
  height: 96px;
  border-radius: 50%;
  background: rgba(255,255,255,0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  color: rgba(255,255,255,0.6);
  box-shadow: 0 8px 24px rgba(0,0,0,0.25);
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
}
.profile__body { min-width: 0; }
.profile__name {
  font-size: 24px;
  font-weight: 500;
  color: var(--text-1);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.profile__platform {
  font-size: 11px;
  font-weight: 400;
  padding: 3px 9px;
  border-radius: 999px;
  color: #fff;
  &.is-tencent { background: linear-gradient(135deg, rgba(79,142,247,.65), rgba(110,156,245,.55)); }
  &.is-netease { background: linear-gradient(135deg, rgba(198,143,227,.65), rgba(242,166,203,.55)); }
}
.profile__stats {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-2);
  flex-wrap: wrap;
  b { color: var(--text-1); font-weight: 500; margin-right: 2px; font-variant-numeric: tabular-nums; }
  .dot { color: var(--text-3); }
}

// tabs
.tabs {
  display: flex;
  gap: 24px;
  margin-bottom: 16px;
  border-bottom: 0.5px solid rgba(255,255,255,0.20);
}
.tab {
  padding: 8px 4px;
  position: relative;
  font-size: 13px;
  color: var(--text-2);
  background: transparent;
  border: none;
  cursor: pointer;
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

// pane
.pane { min-height: 200px; }
.songs-card { padding: 6px 8px; }
.pane__state {
  padding: 32px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}
.pane__state--err {
  color: rgba(255, 180, 180, 0.85);
}
.desc--loading {
  color: var(--text-3);
  font-style: italic;
}

// album grid
.album-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, 168px);
  gap: 22px;
  padding: 6px 2px;
}
.album-tile-mini {
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: transform 0.25s ease;
  &:hover { transform: translateY(-3px); }
  &:hover .album-tile-mini__cover {
    box-shadow: 0 8px 24px rgba(79, 142, 247, 0.32);
  }
}
.album-tile-mini__cover {
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: 12px;
  background: rgba(255,255,255,0.18);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.65);
  box-shadow: 0 4px 14px rgba(0,0,0,0.18);
  transition: box-shadow 0.25s ease;
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
}
.album-tile-mini__name {
  font-size: 13px;
  color: var(--text-1);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.album-tile-mini__meta {
  font-size: 11px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

// info
.info-desc-card {
  padding: 16px 20px;
  margin-bottom: 16px;
  h3 { font-size: 14px; font-weight: 500; color: var(--text-1); margin-bottom: 10px; }
}
.desc {
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
  white-space: pre-wrap;
  word-break: break-word;
}
.info-meta-card {
  padding: 4px 0;
}
.info-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 20px;
  font-size: 13px;
  color: var(--text-2);
  border-bottom: 0.5px solid rgba(255,255,255,0.10);
  &:last-child { border-bottom: none; }
  b { color: var(--text-1); font-weight: 500; font-variant-numeric: tabular-nums; }
}

// 错误/加载
.state {
  padding: 80px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 14px;
}
.state--err { color: rgba(255,180,180,0.85); }
</style>