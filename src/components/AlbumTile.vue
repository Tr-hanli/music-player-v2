<template>
  <div class="album-tile" @click="emit('click', song)">
    <div class="cover">
      <img
        v-if="song.cover && !imgFailed"
        class="cover__img"
        :src="song.cover"
        :alt="song.name"
        loading="lazy"
        @error="imgFailed = true"
      />
      <svg
        v-else
        class="cover__ph"
        viewBox="0 0 24 24"
        width="32"
        height="32"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
      >
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
      <button v-if="showPlay" class="play-overlay" @click.stop="emit('play', song)" aria-label="播放">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
      </button>
    </div>
    <div class="name" :title="song.name">{{ song.name }}</div>
    <div class="meta" v-if="metaText" :title="metaText">{{ metaText }}</div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  song: { type: Object, required: true },
  showPlay: { type: Boolean, default: true },
  // 支持 Boolean(true=显示 artists/album, false=不显示) 或 String(直接显示该文案, 如 "5 首 · 我创建")
  meta: { type: [Boolean, String], default: true },
})
const emit = defineEmits(['click', 'play'])

// meta 解析: 字符串直接显示; Boolean true 显示 artists/album; false 不显示
const metaText = computed(() => {
  if (typeof props.meta === 'string') return props.meta
  if (props.meta === false) return ''
  return props.song.artists || props.song.album || ''
})

// 图片加载失败兜底: cover 是个外部 URL 时（QQ / 网易云 / 专辑封面等）都可能 404 / CORS / 网速慢
// 用 <img> + @error 而不是 background-image —— 前者有原生 error 事件, 后者没
const imgFailed = ref(false)
// song.cover 变化时重置（歌单 / 平台 tab 切换后用同组件）
watch(
  () => props.song.cover,
  () => {
    imgFailed.value = false
  }
)
</script>

<style lang="scss" scoped>
.album-tile {
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0; /* 允许在 grid 列内收缩, 防止长歌名撑宽整列 */
  transition: transform 0.25s ease;
  &:hover {
    transform: translateY(-4px);
    .play-overlay {
      opacity: 1;
      transform: translate(-50%, 0) scale(1);
    }
  }
}
.cover {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: 14px;
  background-color: rgba(255, 255, 255, 0.18);
  background-size: cover;
  background-position: center;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.7);
  overflow: hidden;
}
.cover__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.cover__ph {
  opacity: 0.7;
  z-index: 1;
}
.play-overlay {
  position: absolute;
  left: 50%;
  bottom: 10px;
  transform: translate(-50%, 0) scale(0.85);
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(79, 142, 247, 0.92);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: all 0.25s ease;
  backdrop-filter: blur(6px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
  z-index: 2;
}
.name {
  font-size: 13px;
  color: var(--text-1);
  font-weight: 500;
  min-width: 0; /* 让 text-overflow: ellipsis 在 flex 子项里生效 */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  font-size: 11px;
  color: var(--text-2);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
