<template>
  <div class="view search">
    <div class="search-bar">
      <GlassCard class="search-bar__box">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>
        <input
          v-model="kw"
          placeholder="搜索歌曲、歌手、专辑"
          @keyup.enter="runSearch"
        />
        <select v-model="platform" class="platform">
          <option value="all">全网</option>
          <option value="netease">网易云</option>
          <option value="tencent">QQ</option>
          <option value="kugou">酷狗</option>
          <option value="kuwo">酷我</option>
          <option value="migu">咪咕</option>
        </select>
      </GlassCard>
    </div>
    <GlassCard class="result-card">
      <div class="result-head">
        <span>共 {{ results.length }} 条结果{{ errors.length ? ' · 部分平台失败' : '' }}</span>
      </div>
      <div class="list-header">
        <span></span>
        <span>歌曲名</span>
        <span>歌手</span>
        <span>专辑</span>
        <span>时长</span>
      </div>
      <ListRow
        v-for="(s, i) in results"
        :key="s.platform + s.id"
        :song="s"
        :idx="i + 1"
        :active="player.current && player.current.id === s.id && player.current.platform === s.platform"
        clickable-artist
        @play="onPlay"
        @artist="onArtist"
      />
      <div v-if="loading" class="state">搜索中…</div>
      <div v-else-if="!results.length" class="state">
        <p v-if="kw">没找到 "{{ kw }}" 的结果，换个关键词试试</p>
        <p v-else>在上方输入关键词开始搜索</p>
      </div>
    </GlassCard>
    <div v-if="errors.length" class="errors">
      <div v-for="e in errors" :key="e.platform">· {{ e.platformName }}: {{ e.msg }}</div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import GlassCard from '@/components/GlassCard.vue'
import ListRow from '@/components/ListRow.vue'
import { usePlayerStore } from '@/stores/player'
import { useUiStore } from '@/stores/ui'
import * as api from '@/api'

const props = defineProps({ keyword: { type: String, default: '' } })
const player = usePlayerStore()
const ui = useUiStore()
const kw = ref(props.keyword || '')
const platform = ref('all')
const results = ref([])
const errors = ref([])
const loading = ref(false)

async function runSearch() {
  const k = kw.value.trim()
  if (!k) return
  loading.value = true
  errors.value = []
  try {
    const r = await api.search(k, platform.value, 1)
    if (r.status === 'success') {
      results.value = r.data
      errors.value = r.errors || []
    } else {
      results.value = []
    }
  } catch (e) {
    results.value = []
    console.warn(e)
  } finally {
    loading.value = false
  }
}

function onPlay(song) {
  player.playSong(song)
}

// ==================== 歌手 chip 跳转 (v19.2 修复) ====================
// 优先级: singer 自带 platform > 当前搜索选择 platform > 'netease' 兜底
// (v19.2 之前写死 fallback = 'tencent', 现改用更合理的层级; 'tencent' 在 NeteaseCloudMusicApi 没
//  singer 接口实现时, QQ 平台 singers 是站外 hip-hop 厂牌仍可走 QQ 搜补 mid)
async function onArtist(singer) {
  if (!singer || !singer.name) return
  const platform = singer.platform || platform.value || 'netease'

  // 已有 id → 直接跳
  if (singer.id) {
    ui.openArtist({ id: singer.id, name: singer.name, platform })
    return
  }

  // id 缺失 → 按名字二次搜 (需要 chip 已声明 needSearch:true 才会触发)
  if (singer.needSearch) {
    try {
      ui.showToast?.(`正在查找歌手「${singer.name}」的 mid…`)
    } catch (_) { /* 兜底 */ }
    try {
      const r = await api.searchSinger(platform, singer.name)
      if (r.status === 'success' && r.list && r.list.length) {
        const hit = r.list[0]
        try { ui.showToast?.(`已找到歌手「${hit.name}」`) } catch (_) { /* 兜底 */ }
        ui.openArtist({ id: hit.id, name: hit.name, platform })
      } else {
        try { ui.showToast?.(`未能找到歌手「${singer.name}」的 id，请换平台试试`) } catch (_) { /* 兜底 */ }
      }
    } catch (e) {
      try { ui.showToast?.('歌手查询失败：' + (e.message || '网络异常')) } catch (_) { /* 兜底 */ }
    }
  }
}

if (props.keyword) runSearch()
</script>

<style lang="scss" scoped>
.view { padding: 24px 48px 120px; }
.search-bar {
  display: flex;
  justify-content: center;
  margin-bottom: 20px;
}
.search-bar__box {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 520px;
  padding: 0 16px;
  height: 44px;
  input {
    flex: 1;
    background: transparent;
    border: none;
    outline: none;
    font-size: 14px;
    color: var(--text-1);
    &::placeholder { color: var(--text-3); }
  }
  svg { color: var(--text-2); }
}
.platform {
  background: rgba(255,255,255,0.18);
  border: none;
  outline: none;
  border-radius: 999px;
  padding: 4px 10px;
  color: var(--text-1);
  font-size: 12px;
  cursor: pointer;
  option { color: #1A1F36; }
}
.result-card {
  padding: 14px 16px 18px;
}
.result-head {
  font-size: 12px;
  color: var(--text-3);
  padding: 4px 12px 10px;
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
.state {
  padding: 60px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}
.errors {
  margin-top: 16px;
  padding: 12px 16px;
  border-radius: 10px;
  background: rgba(226, 75, 75, 0.10);
  font-size: 12px;
  color: rgba(255, 200, 200, 0.9);
}
</style>