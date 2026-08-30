<template>
  <div class="app">
    <div class="bg">
      <div class="glow glow--blue"></div>
      <div class="glow glow--purple"></div>
      <div class="glow glow--pink"></div>
      <VinylDisc class="vinyl--left" :size="320" />
      <VinylDisc class="vinyl--right" :size="380" />
    </div>
    <TopNav
      :active="route"
      :theme="theme"
      @change="onTab"
      @search="onSearch"
      @cycle-theme="cycleTheme"
      @open-login="auth.openLogin"
    />
    <main class="main" :class="{ 'is-search': route === 'search' }">
      <transition name="fade" mode="out-in">
        <component :is="currentView" :keyword="searchKeyword" :key="route + ':' + searchKeyword" />
      </transition>
    </main>
    <PlayBar />
    <LoginModal :visible="auth.showLogin" @close="auth.closeLogin()" />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, shallowRef } from 'vue'
import TopNav from '@/components/TopNav.vue'
import PlayBar from '@/components/PlayBar.vue'
import VinylDisc from '@/components/VinylDisc.vue'
import LoginModal from '@/components/LoginModal.vue'
import DiscoverView from '@/views/DiscoverView.vue'
import LibraryView from '@/views/LibraryView.vue'
import AlbumView from '@/views/AlbumView.vue'
import ArtistView from '@/views/ArtistView.vue'
import SearchView from '@/views/SearchView.vue'
import { usePlayerStore } from '@/stores/player'
import { useAuthStore } from '@/stores/auth'

const route = ref('discover')
const searchKeyword = ref('')
const theme = ref('aurora')

const map = {
  home: DiscoverView,
  discover: DiscoverView,
  playlist: LibraryView,
  artist: ArtistView,
  member: AlbumView,
  album: AlbumView,
  search: SearchView,
}

const currentView = computed(() => map[route.value] || DiscoverView)

function onTab(t) {
  if (t === 'home' || t === 'discover') route.value = 'discover'
  else if (t === 'playlist') route.value = 'playlist'
  else if (t === 'artist') route.value = 'artist'
  else if (t === 'member') route.value = 'album'
  else route.value = t
}
function onSearch(kw) {
  route.value = 'search'
  searchKeyword.value = kw
}
function cycleTheme() {
  theme.value = theme.value === 'aurora' ? 'sunrise' : 'aurora'
  document.documentElement.dataset.theme = theme.value
}

const player = usePlayerStore()
const auth = useAuthStore()
onMounted(() => {
  player.initVolume()
  auth.load()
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
.glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(160px);
  opacity: 0.6;
  pointer-events: none;
}
.glow--blue { width: 480px; height: 480px; left: -120px; top: -160px; background: #6E9CF5; }
.glow--purple { width: 520px; height: 520px; right: -100px; bottom: -160px; background: #C68FE3; opacity: 0.55; }
.glow--pink { width: 380px; height: 380px; left: 30%; top: 30%; background: #F2A6CB; opacity: 0.4; }
.vinyl--left {
  position: absolute;
  left: -120px;
  bottom: 80px;
  opacity: 0.55;
}
.vinyl--right {
  position: absolute;
  right: -100px;
  top: 180px;
  opacity: 0.45;
}
.main {
  position: relative;
  z-index: 1;
  height: calc(100% - 64px);
  overflow-y: auto;
  overflow-x: hidden;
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
</style>