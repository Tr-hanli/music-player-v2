<template>
  <div class="view library">
    <div class="lib-layout">
      <aside class="lib-side">
        <GlassCard class="lib-side__card">
          <button class="lib-side__item is-active">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
            全部歌曲
          </button>
          <button class="lib-side__item" @click="tab = 'fav'">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            我的收藏
          </button>
          <button class="lib-side__item" @click="tab = 'recent'">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9"/><path d="M3 12V7M3 12h5M12 7v5l3 2"/></svg>
            最近播放
          </button>
          <button class="lib-side__item" @click="tab = 'recent'">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h18M3 12h18M3 17h12"/></svg>
            下载管理
          </button>
          <button class="lib-side__item">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
            本地音乐
          </button>
        </GlassCard>
      </aside>

      <main class="lib-main">
        <div class="lib-toolbar">
          <div class="lib-toolbar__left">
            <GlassCard class="lib-toolbar__select">
              <span>筛选</span>
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
            </GlassCard>
          </div>
          <div class="lib-toolbar__right">
            <GlassCard class="lib-toolbar__btn">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h13M3 12h13M3 18h13M21 6v12M18 9l3-3 3 3"/></svg>
              筛选
            </GlassCard>
            <GlassCard class="lib-toolbar__btn">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-9-9"/><path d="M21 3v6h-6"/></svg>
              按时间排序
            </GlassCard>
          </div>
        </div>
        <div class="grid grid--4">
          <AlbumTile
            v-for="s in list"
            :key="s.platform + s.id"
            :song="s"
            @click="play(s)"
            @play="play(s)"
          />
        </div>
        <div v-if="!list.length" class="empty">
          <p>{{ emptyText }}</p>
        </div>
      </main>

      <aside class="lib-aside">
        <GlassCard class="lib-pl">
          <div class="lib-pl__title">
            <span>我的歌单</span>
            <button class="lib-pl__add" @click="newPl" aria-label="新建">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8"/></svg>
            </button>
          </div>
          <div class="lib-pl__list">
            <div v-for="p in lib.playlists" :key="p.id" class="lib-pl__item">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h13M3 12h13M3 18h13M21 6v12M18 9l3-3 3 3"/></svg>
              {{ p.name }}
            </div>
          </div>
        </GlassCard>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import GlassCard from '@/components/GlassCard.vue'
import AlbumTile from '@/components/AlbumTile.vue'
import { usePlayerStore } from '@/stores/player'
import { useLibraryStore } from '@/stores/library'
import * as api from '@/api'

const tab = ref('all')
const all = ref([])
const player = usePlayerStore()
const lib = useLibraryStore()

const list = computed(() => {
  if (tab.value === 'fav') return lib.favorites
  if (tab.value === 'recent') return lib.history
  return all.value
})

const emptyText = computed(() => {
  if (tab.value === 'fav') return '还没有收藏歌曲，去搜索添加吧 →'
  if (tab.value === 'recent') return '还没有播放历史'
  return '正在加载…'
})

function play(s) { player.playSong(s) }
function newPl() {
  const name = prompt('新建歌单名称', '新歌单')
  if (name) lib.createPlaylist(name)
}

onMounted(async () => {
  try {
    const r = await api.search('周杰伦', 'all', 1)
    if (r.status === 'success') all.value = r.data.slice(0, 12)
  } catch (e) { console.warn(e) }
})
</script>

<style lang="scss" scoped>
.view { padding: 24px 48px 120px; }
.lib-layout {
  display: grid;
  grid-template-columns: 180px 1fr 220px;
  gap: 16px;
}
.lib-side__card {
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lib-side__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  font-size: 13px;
  color: var(--text-2);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s ease;
  &:hover { background: rgba(255,255,255,0.1); color: var(--text-1); }
  &.is-active {
    background: var(--brand);
    color: #fff;
    box-shadow: 0 6px 16px rgba(79, 142, 247, 0.35);
  }
}
.lib-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}
.lib-toolbar__right, .lib-toolbar__left {
  display: flex;
  gap: 10px;
}
.lib-toolbar__select, .lib-toolbar__btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  font-size: 12px;
  color: var(--text-2);
}
.lib-toolbar__btn { color: var(--text-1); }
.grid--4 {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 24px;
}
.empty {
  padding: 40px 0;
  text-align: center;
  color: var(--text-3);
}
.lib-pl {
  padding: 16px;
}
.lib-pl__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: var(--text-1);
  margin-bottom: 12px;
}
.lib-pl__add {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(255,255,255,0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-2);
  &:hover { background: rgba(255,255,255,0.3); color: var(--text-1); }
}
.lib-pl__item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 4px;
  font-size: 12px;
  color: var(--text-2);
  border-radius: 6px;
  cursor: pointer;
  &:hover { background: rgba(255,255,255,0.1); color: var(--text-1); }
}
</style>