<template>
  <div class="app">
    <div class="bg" :class="{ 'bg--custom': background.hasCustom }">
      <!-- 自定义背景层: 图片 / 视频 -->
      <div v-if="background.hasCustom" class="bg__custom" :class="`bg__custom--${background.type}`">
        <img v-if="background.type === 'image'" :src="background.url" alt="" />
        <video v-else-if="background.type === 'video'" :src="background.url" autoplay muted loop playsinline></video>
      </div>
      <!-- 暗色 overlay: 保证文字在亮图上依然清晰 -->
      <div v-if="background.hasCustom" class="bg__overlay"></div>
      <div class="glow glow--blue"></div>
      <div class="glow glow--purple"></div>
      <div class="glow glow--pink"></div>
      <VinylDisc class="vinyl--left" :size="320" />
      <VinylDisc class="vinyl--right" :size="380" />
    </div>
    <TopNav
      :active="route"
      @change="onTab"
      @search="onSearch"
      @open-settings="onOpenSettings"
      @open-login="safeOpenLogin"
    />
    <main class="main" :class="{ 'is-search': route === 'search', 'is-lyric-hidden': player.showLyric }">
      <transition name="fade" mode="out-in">
        <component :is="currentView" :keyword="searchKeyword" :key="route + ':' + searchKeyword" />
      </transition>
    </main>
    <PlayBar @toggle-queue="queueOpen = !queueOpen" />
    <QueueDrawer :open="queueOpen" @close="queueOpen = false" />
    <LyricPanel />
    <LoginModal :visible="!!auth && auth.showLogin" @close="safeCloseLogin" />
    <!-- 全局轻量 toast -->
    <transition name="toast-fade">
      <div v-if="ui.toast" class="toast">{{ ui.toast }}</div>
    </transition>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import TopNav from '@/components/TopNav.vue'
import PlayBar from '@/components/PlayBar.vue'
import QueueDrawer from '@/components/QueueDrawer.vue'
import LyricPanel from '@/components/LyricPanel.vue'
import VinylDisc from '@/components/VinylDisc.vue'
import LoginModal from '@/components/LoginModal.vue'
import DiscoverView from '@/views/DiscoverView.vue'
import LibraryView from '@/views/LibraryView.vue'
import AlbumView from '@/views/AlbumView.vue'
import ArtistView from '@/views/ArtistView.vue'
import SearchView from '@/views/SearchView.vue'
import PlaylistView from '@/views/PlaylistView.vue'
import SettingsView from '@/views/SettingsView.vue'
import ArtistDetailView from '@/views/ArtistDetailView.vue'
import { usePlayerStore } from '@/stores/player'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { useThemeStore } from '@/stores/theme'
import { useBackgroundStore } from '@/stores/background'
import { useHaloStore } from '@/stores/halo'

const ui = useUiStore()
// 顶层路由统一由 ui store 持有 (含详情页栈式管理), 这里只是 view 组件映射
const route = computed(() => ui.route)
const searchKeyword = ref('')
// 播放队列抽屉开关 (PlayBar "..."按钮 toggle)
const queueOpen = ref(false)

const map = {
  home: DiscoverView,
  discover: DiscoverView,
  playlist: LibraryView,
  artist: ArtistView,
  member: AlbumView,
  album: AlbumView,
  search: SearchView,
  'songlist': PlaylistView, // 我的 QQ 音乐 详情页
  settings: SettingsView,    // ⚙ 设置入口
  'artist-detail': ArtistDetailView, // 搜索 → 点歌手 → 歌手信息页
  'album-detail': AlbumView,         // 歌手详情 → 点专辑 → 专辑详情页
}

const currentView = computed(() => map[route.value] || DiscoverView)

// 顶 nav 切 tab → 顶层导航, 走 ui.navigate() 自动清栈
function onTab(t) {
  if (t === 'home' || t === 'discover') ui.navigate('discover')
  else if (t === 'playlist') ui.navigate('playlist')
  else if (t === 'artist') ui.navigate('artist')
  else if (t === 'member') ui.navigate('album')
  else ui.navigate(t)
}
function onSearch(kw) {
  // 搜索也是顶层入口, 清栈; 关键字由 App.vue 单独维护 (SearchView 走 prop)
  ui.navigate('search')
  searchKeyword.value = kw
}
function onOpenSettings() {
  // 设置页与歌单/歌手/专辑详情页对称: 走 openSettings() 压栈, 返回时弹栈回原页面
  ui.openSettings()
}

// 防御性: auth store 在 HMR / chunk 异常状态下可能未注入, 直接调 .openLogin 会抛 "Cannot read properties of undefined"
function safeOpenLogin() {
  const fn = typeof auth?.openLogin === 'function' ? auth.openLogin : null
  if (fn) fn()
}
function safeCloseLogin() {
  const fn = typeof auth?.closeLogin === 'function' ? auth.closeLogin : null
  if (fn) fn()
}

const player = usePlayerStore()
const auth = useAuthStore()
const themeStore = useThemeStore()
const background = useBackgroundStore()
const halo = useHaloStore()

onMounted(() => {
  player.initVolume()
  auth.load()
  // 应用持久化的主题到 <html data-theme>, 刷新后立刻生效
  themeStore.applyToDom()
  // 应用持久化的整体窗口透明度到 Electron 主进程
  ui.applyWindowOpacity()
  // 窗口 show 后再补发一次, 防止 onMounted 早于窗口可见导致 setOpacity 未生效
  setTimeout(() => ui.applyWindowOpacity(), 600)
  // 还原上次上传的自定义背景 (图片/视频)
  background.init()
  // 花再 Halo PixelBar 联动: 注册状态监听 + 若曾开启则启动歌词扫描器
  halo.init()
})
</script>

<style lang="scss" scoped>
.app {
  position: relative;
  height: 100%;
  overflow: hidden;
}
.bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
}
// 自定义背景层 (图片/视频) — 最底层, 由 bg--custom 控制光晕压暗
.bg__custom {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  img,
  video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}
// 暗色蒙版: 让文字在亮图/亮视频上仍清晰可读
.bg__overlay {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    linear-gradient(180deg, rgba(18, 20, 32, 0.42) 0%, rgba(18, 20, 32, 0.28) 45%, rgba(18, 20, 32, 0.38) 100%);
}
.glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(160px);
  opacity: 0.6;
  pointer-events: none;
  z-index: 2;
}
.glow--blue { width: 480px; height: 480px; left: -120px; top: -160px; background: #6E9CF5; }
.glow--purple { width: 520px; height: 520px; right: -100px; bottom: -160px; background: #C68FE3; opacity: 0.55; }
.glow--pink { width: 380px; height: 380px; left: 30%; top: 30%; background: #F2A6CB; opacity: 0.4; }
// 自定义背景激活时, 压暗光晕, 避免和照片/视频打架
.bg--custom .glow {
  opacity: 0.22;
}
.bg--custom .glow--pink { opacity: 0.16; }
.vinyl--left {
  position: absolute;
  left: -120px;
  bottom: 80px;
  opacity: 0.55;
  z-index: 2;
}
.vinyl--right {
  position: absolute;
  right: -100px;
  top: 180px;
  opacity: 0.45;
  z-index: 2;
}
.main {
  position: relative;
  z-index: 1;
  height: calc(100% - 64px);
  overflow-y: auto;
  overflow-x: hidden;
  transition: opacity 0.32s ease;
}
// 全屏歌词打开时: 隐去 main 内容, 让背景光晕/黑胶透出来做歌词底色
.main.is-lyric-hidden {
  opacity: 0;
  pointer-events: none;
}
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.fade-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
// 全局 toast (顶部居中浮窗)
.toast {
  position: fixed;
  top: 86px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  padding: 10px 18px;
  border-radius: 999px;
  background: rgba(20, 22, 36, 0.78);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: #fff;
  font-size: 13px;
  letter-spacing: 0.3px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  border: 0.5px solid rgba(255, 255, 255, 0.18);
  pointer-events: none;
}
.toast-fade-enter-active,
.toast-fade-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.toast-fade-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(-12px);
}
.toast-fade-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-6px);
}
</style>