<template>
  <section class="hero">
    <div class="hero__bg" :style="coverStyle"></div>
    <div class="hero__overlay"></div>
    <div class="hero__body">
      <div class="hero__meta">
        <div class="hero__tag">热门歌单</div>
        <h1 class="hero__title">{{ title }}</h1>
        <div class="hero__sub">
        <!-- 多歌手 (含 / 分隔) → chip 可点击跳歌手详情; 否则保留纯文本 -->
        <ArtistChips
          v-if="subtitle && subtitle.includes('/')"
          :artists="subtitle"
          :platform="platform"
          @artist="emit('artist', $event)"
        />
        <span v-else>{{ subtitle }}</span>
      </div>
      </div>
      <button class="hero__btn" @click="emit('play')">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
        立即播放
      </button>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import ArtistChips from './ArtistChips.vue'

const props = defineProps({
  title: { type: String, default: '夜海漫游' },
  subtitle: { type: String, default: '精选轻柔夜间背景音乐' },
  cover: { type: String, default: '' },
  // 该 hero 关联的平台, 用于歌手跳转时携带
  platform: { type: String, default: 'netease' },
})
const emit = defineEmits(['play', 'artist'])

const coverStyle = computed(() =>
  props.cover ? { backgroundImage: `url(${props.cover})` } : {}
)
</script>

<style lang="scss" scoped>
.hero {
  position: relative;
  height: 220px;
  border-radius: 20px;
  overflow: hidden;
  display: flex;
  align-items: flex-end;
  padding: 24px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.18);
}
.hero__bg {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(135deg, #88B4F0, #F2A6CB),
    radial-gradient(circle at center, rgba(255,255,255,0.2), transparent 60%);
  background-size: cover;
  background-position: center;
}
.hero__overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 40%, rgba(0, 0, 0, 0.5) 100%);
}
.hero__body {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  width: 100%;
  color: #fff;
}
.hero__tag {
  display: inline-block;
  font-size: 11px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.25);
  border: 0.5px solid rgba(255, 255, 255, 0.4);
  margin-bottom: 8px;
}
.hero__title {
  font-size: 28px;
  font-weight: 500;
  letter-spacing: 1px;
  text-shadow: 0 2px 8px rgba(0,0,0,0.3);
}
.hero__sub {
  font-size: 13px;
  margin-top: 4px;
  opacity: 0.85;
}
.hero__btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 18px;
  border-radius: 999px;
  background: var(--brand);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  box-shadow: 0 6px 18px rgba(79, 142, 247, 0.4);
  transition: all 0.2s ease;
  &:hover {
    background: var(--brand-hover);
    transform: translateY(-1px);
  }
}
</style>