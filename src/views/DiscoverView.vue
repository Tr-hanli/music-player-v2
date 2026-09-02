<template>
  <div class="view discover">
    <h2 class="section-title">今日音乐灵感</h2>

    <div class="hero-row">
      <HeroBanner
        :title="hero.title"
        :subtitle="hero.subtitle"
        :cover="hero.cover"
        :platform="hero.platform"
        @play="onHeroPlay"
        @artist="onHeroArtist"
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

    <!-- 我的音乐库：QQ音乐 + 网易云 tab 切换 -->
    <section v-if="auth.hasTx || auth.hasWy" class="mine">
      <div class="mine__tabs">
        <button
          v-for="t in platforms"
          :key="t.key"
          :class="['mine__tab', { 'is-active': tab === t.key, 'is-disabled': !t.logged }]"
          :disabled="!t.logged"
          @click="tab = t.key"
          :title="t.logged ? '' : `请先登录 ${t.label}`"
        >
          <span class="mine__tab-icon">{{ t.icon }}</span>
          <span class="mine__tab-label">{{ t.label }}</span>
          <span v-if="t.logged" class="mine__tab-vip">VIP</span>
        </button>
      </div>

      <div class="mine__head">
        <div class="mine__avatar">
          <img
            v-if="avatarUrl"
            class="mine__avatar-img"
            :src="avatarUrl"
            :alt="currentProfile?.nick || '头像'"
            @error="avatarFailed = true"
          />
          <svg v-else viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/></svg>
        </div>
        <div class="mine__info">
          <div class="mine__nick">{{ currentProfile?.nick || (tab === 'tencent' ? 'QQ音乐用户' : '网易云用户') }}</div>
          <div class="mine__sub">
            我的音乐库<template v-if="playlists.length"> · {{ playlists.length }} 个歌单</template>
            <span class="mine__vip">{{ tab === 'tencent' ? 'QQ' : '网易云' }} VIP</span>
          </div>
        </div>
        <button class="mine__refresh" @click="loadPlaylists(tab)" :disabled="plLoading" title="刷新歌单">↻</button>
      </div>

      <div class="grid grid--5">
        <AlbumTile
          v-for="p in playlists"
          :key="tab + ':' + p.id + ':' + p.name"
          :song="plTile(p)"
          :meta="plMeta(p)"
          @click="openPlaylist(p)"
          @play="playPlaylist(p)"
        />
        <div v-if="plLoading" class="empty">歌单加载中…</div>
        <div v-else-if="plError" class="empty">{{ plError }}</div>
        <div v-else-if="!playlists.length" class="empty">还没有歌单，去 {{ tab === 'tencent' ? 'QQ音乐' : '网易云' }} 创建几个吧</div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import GlassCard from '@/components/GlassCard.vue'
import HeroBanner from '@/components/HeroBanner.vue'
import AlbumTile from '@/components/AlbumTile.vue'
import { usePlayerStore } from '@/stores/player'
import { useLibraryStore } from '@/stores/library'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import * as api from '@/api'

const player = usePlayerStore()
const lib = useLibraryStore()
const auth = useAuthStore()
const ui = useUiStore()
const recommend = ref([])
const loading = ref(false)

// ===== 我的音乐库（QQ音乐 + 网易云 tab）=====
// tab 默认指向已登录的平台, 没有登录态时退化为 tencent 但 disabled
const tab = ref('tencent')
const platforms = computed(() => [
  { key: 'tencent', label: 'QQ 音乐', icon: '🐧', logged: auth.hasTx },
  { key: 'netease', label: '网易云',   icon: '☁️', logged: auth.hasWy },
])
const currentProfile = computed(() => (tab.value === 'tencent' ? auth.txProfile : auth.wyProfile))

// 头像/歌单 缓存, 避免 tab 切换时反复拉
const txPlaylists = ref([])
const wyPlaylists = ref([])
const txLoaded = ref(false)
const wyLoaded = ref(false)
const playlists = computed(() => (tab.value === 'tencent' ? txPlaylists.value : wyPlaylists.value))

const plLoading = ref(false)
const plError = ref('')

// 头像加载失败时置空 → 自动回落到人形占位图标
const avatarFailed = ref(false)
const avatarUrl = computed(() => {
  if (avatarFailed.value) return ''
  return (tab.value === 'tencent' ? auth.txProfile?.avatar : auth.wyProfile?.avatar) || ''
})

// tab 切换 + 头像变化都重置 avatarFailed
watch([tab, () => auth.txProfile?.avatar, () => auth.wyProfile?.avatar], () => {
  avatarFailed.value = false
})

// 歌单 → AlbumTile 需要的形状（meta 位显示歌曲数）
// 「我喜欢」歌单（isFav=true）→ 强制走稳定的 fallback 封面 (红色 ♥),
// 不依赖接口 cover, 那个 URL 经常 404/加载慢 + 各用户观感不一致
function plTile(p) {
  const useFallback = !p.cover || p.isFav
  return {
    id: p.id,
    name: p.name,
    cover: useFallback ? fallbackCover(p, !!p.isFav) : p.cover,
    artists: '',
    album: '',
    duration: 0,
    platform: tab.value, // 'tencent' | 'netease' — 给后续播放/详情用
    needPay: false,
  }
}

// meta 显示统一 → 不管歌单名字多长, 都显示「N 首」, 让 tile 高度一致
function plMeta(p) {
  const owner = p.isFav ? ' · 我的收藏' : ''
  return `${p.songCount || 0} 首${owner}`
}

// 给没封面的歌单生成稳定的渐变 dataUrl (紫/蓝/粉随机色, 配 ♪ 图标)
// isFav=true 时 → 固定红 ♥ 封面 (我的最爱, 视觉一眼认得)
function fallbackCover(p, isFav = false) {
  let a, b, letter
  if (isFav) {
    a = '#FF6E7F'
    b = '#FFB199'
    letter = '♥'
  } else {
    const id = String(p.id || p.name || 'x')
    let h = 0
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
    const palettes = [
      ['#6E9CF5', '#C68FE3'],
      ['#F2A6CB', '#B89AE5'],
      ['#88B4F0', '#F2A6CB'],
      ['#A1C4FD', '#C2E9FB'],
      ['#FBC2EB', '#A6C1EE'],
      ['#84FAB0', '#8FD3F4'],
    ]
    ;[a, b] = palettes[Math.abs(h) % palettes.length]
    letter = (p.name || '♪').slice(0, 1).toUpperCase()
  }
  // 注意: SVG 内部 url(#id) 不要写 %23, 整个 SVG 串会被外层 encodeURIComponent 自动转义 #
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>
    </linearGradient></defs>
    <rect width="200" height="200" fill="url(#g)"/>
    <text x="100" y="135" font-size="${isFav ? 110 : 90}" font-family="PingFang SC,Microsoft YaHei,sans-serif" fill="rgba(255,255,255,0.92)" text-anchor="middle" font-weight="600">${letter}</text>
  </svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

// 在飞守卫: 每个平台独立计数, 避免 tab 切换时重复拉同一个平台
let plFetching = { tencent: false, netease: false }
async function loadPlaylists(platform = tab.value) {
  const has = platform === 'tencent' ? auth.hasTx : auth.hasWy
  if (!has || plFetching[platform]) return
  plFetching[platform] = true
  plLoading.value = true
  plError.value = ''
  try {
    const r = await api.getUserPlaylists(platform)
    const list = (r.status === 'success' && (r.list || [])) || []
    if (r.status === 'success') {
      if (platform === 'tencent') { txPlaylists.value = list; txLoaded.value = true }
      else { wyPlaylists.value = list; wyLoaded.value = true }
      if (r.needLogin) plError.value = '登录态已失效，请重新扫码登录'
      else if (r.message) plError.value = r.message
    } else {
      plError.value = r.msg || '歌单加载失败'
    }
  } catch (e) {
    plError.value = '歌单加载失败：' + (e.message || '')
  } finally {
    plLoading.value = false
    plFetching[platform] = false
  }
}

// 点歌单：路由切到详情页, 详情页再去拉歌曲
function openPlaylist(p) {
  if (!p || !p.id) return
  ui.openPlaylist({
    id: p.id,
    name: p.name,
    cover: p.cover || '',
    songCount: p.songCount || 0,
    hostUin: p.hostUin || 0,
    platform: tab.value, // 关键: 让 PlaylistView 知道是哪个平台, 决定 cookie + 取链路径
  })
}

// 点歌单上的 ▶ overlay: 立即替换队列并播放
async function playPlaylist(p) {
  if (!p || !p.id) return
  plError.value = ''
  try {
    const r = await api.getPlaylistSongs(p.id, tab.value)
    const list = (r && r.data) || []
    if (r.status === 'success' && list.length) {
      await player.setQueue(list, 0)
    } else {
      plError.value = r.msg || '这个歌单没有可播放的歌曲'
    }
  } catch (e) {
    plError.value = '歌单打开失败：' + (e.message || '')
  }
}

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
  platform: player.current?.platform || 'netease',
}))

// Hero 上的歌手 chip 点击 → 跳歌手详情 (含 searchSinger 兜底)
async function onHeroArtist(payload) {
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

function onPick(song) {
  // 推荐歌单已移除, 保留函数体兼容旧代码, 实际不再触发
  // eslint-disable-next-line no-undef
  player.playSong(song)
}
function onPlay(song) {
  // 推荐歌单已移除, 保留函数体兼容旧代码
  // eslint-disable-next-line no-undef
  player.playSong(song)
}
function onHeroPlay() {
  if (player.current) player.togglePlay()
}

onMounted(async () => {
  // 推荐歌单已移除, 跳过搜索加载以节省启动时间
  loading.value = false
  // 登录态若已就绪, 直接拉歌单 (每个平台只拉一次)
  if (auth.hasTx) loadPlaylists('tencent')
  if (auth.hasWy) loadPlaylists('netease')
  // 默认 tab 指向第一个已登录平台
  if (auth.hasTx) tab.value = 'tencent'
  else if (auth.hasWy) tab.value = 'netease'
})

// tab 切换: 已登录就拉歌单 (用缓存避免重复)
watch(tab, (t) => {
  const has = t === 'tencent' ? auth.hasTx : auth.hasWy
  const loaded = t === 'tencent' ? txLoaded.value : wyLoaded.value
  if (has && !loaded) loadPlaylists(t)
})

// 登录态变化: 新登录平台自动拉一次
watch(
  () => [auth.hasTx, auth.hasWy],
  ([tx, wy], [oldTx, oldWy]) => {
    if (tx && !oldTx) loadPlaylists('tencent')
    if (wy && !oldWy) loadPlaylists('netease')
    if (!tx) { txPlaylists.value = []; txLoaded.value = false }
    if (!wy) { wyPlaylists.value = []; wyLoaded.value = false }
    // 登出当前所在平台 → 切到另一个
    if (tab.value === 'tencent' && !tx && wy) tab.value = 'netease'
    else if (tab.value === 'netease' && !wy && tx) tab.value = 'tencent'
  }
)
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
/* ===== 我的 QQ 音乐 ===== */
.mine {
  margin-bottom: 24px;
  padding: 2px 0 4px;
}
.mine__tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 18px;
}
.mine__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.12);
  border: 0.5px solid rgba(255, 255, 255, 0.18);
  color: var(--text-2);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}
.mine__tab:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.2);
  color: var(--text-1);
}
.mine__tab.is-active {
  background: linear-gradient(135deg, rgba(110,156,245,.45), rgba(198,143,227,.45));
  border-color: rgba(255,255,255,0.4);
  color: #fff;
  box-shadow: 0 4px 14px rgba(110,156,245,.25);
}
.mine__tab:disabled {
  opacity: 0.4;
  filter: grayscale(0.5);
  cursor: not-allowed;
}
.mine__tab-icon { font-size: 14px; line-height: 1; }
.mine__tab-vip {
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 217, 100, 0.45);
  font-size: 9px;
  color: #fff;
  margin-left: 2px;
}
.mine__head {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 18px;
}
.mine__avatar {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background-color: rgba(255, 255, 255, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
  color: rgba(255, 255, 255, 0.75);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
}
.mine__avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.mine__info {
  min-width: 0;
}
.mine__nick {
  font-size: 20px;
  font-weight: 500;
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mine__sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-2);
  display: flex;
  align-items: center;
  gap: 8px;
}
.mine__vip {
  padding: 1px 7px;
  border-radius: 4px;
  background: rgba(79, 142, 247, 0.35);
  font-size: 10px;
  color: #fff;
}
.mine__refresh {
  margin-left: auto;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  font-size: 15px;
  color: var(--text-2);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  &:hover:not(:disabled) {
    color: var(--text-1);
    background: rgba(255, 255, 255, 0.15);
  }
  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}
.grid--5 {
  display: grid;
  /* 固定卡片宽度 200px + auto-fill 自适应列数: 卡片尺寸恒定, 不随窗口大小缩放
     (全屏→多排几列, 小窗口→少排几列, 但每张卡片永远 200px 见方) */
  grid-template-columns: repeat(auto-fill, 200px);
  justify-content: start; /* 卡片左对齐, 右侧留白不拉伸 */
  align-items: start; /* tile 顶部对齐, 高度差也不会错位 */
  column-gap: 44px;
  row-gap: 22px;
  padding: 4px 2px;
}
.empty {
  grid-column: 1 / -1;
  padding: 40px 0;
  text-align: center;
  color: var(--text-3);
}
</style>