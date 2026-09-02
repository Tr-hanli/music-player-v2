<template>
  <div class="view settings">
    <header class="settings__head">
      <button class="settings__back" @click="onBack" aria-label="返回">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
      </button>
      <h2 class="settings__title">设置</h2>
    </header>

    <!-- 界面外观 section -->
    <section class="settings__section">
      <div class="settings__section-head">
        <h3 class="settings__section-title">界面外观</h3>
        <p class="settings__section-sub">换一套主题色，立刻改变整个 App 的氛围。设置会跟随账号自动保存。</p>
      </div>

      <div class="theme-grid">
        <button
          v-for="t in themes"
          :key="t.id"
          :class="['theme-card', { 'is-active': theme.current === t.id }]"
          @click="onPickTheme(t.id)"
        >
          <div class="theme-card__preview" :style="{ background: t.gradient }">
            <svg v-if="theme.current === t.id" class="theme-card__check" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <div class="theme-card__body">
            <div class="theme-card__label">{{ t.label }}</div>
            <div class="theme-card__sub">{{ t.sub }}</div>
          </div>
        </button>
      </div>

      <!-- 整体窗口透明度 -->
      <div class="transparency">
        <div class="transparency__head">
          <div class="transparency__label">整体透明度</div>
          <div class="transparency__val">{{ ui.windowOpacity }}%</div>
        </div>
        <input
          class="transparency__range"
          type="range"
          min="0"
          max="100"
          step="1"
          :value="ui.windowOpacity"
          :style="{ '--_t': ui.windowOpacity }"
          @input="onGlass($event.target.value)"
        />
        <p class="transparency__hint">越往右，整个窗口越通透，桌面能透出来；越往左越厚实不透明。设置随账号本地保存。</p>
      </div>

      <!-- 自定义背景 (图片 / 视频) -->
      <div class="bg-custom">
        <div class="bg-custom__actions">
          <label class="upload-btn">
            <input
              type="file"
              accept="image/jpeg,image/png"
              hidden
              @change="onImage"
            />
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/></svg>
            上传图片
          </label>
          <label class="upload-btn">
            <input
              type="file"
              accept="video/mp4,video/webm,video/ogg"
              hidden
              @change="onVideo"
            />
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="14" height="14" rx="2"/><path d="M22 8l-6 4 6 4V8z"/></svg>
            上传视频
          </label>
        </div>

        <div v-if="background.hasCustom" class="bg-custom__current">
          <div class="bg-custom__thumb" :class="`is-${background.type}`">
            <img v-if="background.type === 'image'" :src="background.url" alt="" />
            <video v-else :src="background.url" muted autoplay loop playsinline></video>
          </div>
          <div class="bg-custom__meta">
            <div class="bg-custom__name">{{ background.name }}</div>
            <div class="bg-custom__type">{{ background.type === 'image' ? '图片背景' : '视频背景' }}</div>
          </div>
          <button class="bg-custom__clear" @click="onClear">移除</button>
        </div>

        <p v-if="background.error" class="bg-custom__error">{{ background.error }}</p>
        <p v-else-if="!background.hasCustom" class="bg-custom__hint">
          支持 JPG / JPEG / PNG 图片，或 MP4 / WebM / OGG 视频，上传后立即作为 App 背景并本地保存。
        </p>
      </div>
    </section>

    <!-- 账号 section 占位 (后续可扩展) -->
    <section class="settings__section">
      <div class="settings__section-head">
        <h3 class="settings__section-title">关于</h3>
      </div>
      <div class="settings__about">
        <div class="settings__about-line"><span>应用名</span><span>HanLi Radio</span></div>
        <div class="settings__about-line"><span>当前主题</span><span>{{ currentThemeLabel }}</span></div>
        <div class="settings__about-line"><span>整理人</span><span>韩立</span></div>
      </div>
    </section>

    <HaloSyncPanel />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { THEMES, useThemeStore } from '@/stores/theme'
import { useBackgroundStore } from '@/stores/background'
import { useUiStore } from '@/stores/ui'
import HaloSyncPanel from '@/components/HaloSyncPanel.vue'

const theme = useThemeStore()
const themes = THEMES
const background = useBackgroundStore()
const ui = useUiStore()

const currentThemeLabel = computed(
  () => (themes.find((t) => t.id === theme.current) || themes[0]).label
)

function onPickTheme(id) {
  theme.set(id)
}

function onGlass(v) {
  ui.setWindowOpacity(Number(v))
  ui.showToast('整体透明度 ' + Math.round(Number(v)) + '%')
}

function onImage(e) {
  const f = e.target.files && e.target.files[0]
  if (f) background.setFile('image', f)
  e.target.value = '' // 允许重复选同一文件
}
function onVideo(e) {
  const f = e.target.files && e.target.files[0]
  if (f) background.setFile('video', f)
  e.target.value = ''
}
function onClear() {
  background.clear()
}

function onBack() {
  // 设置页返回: 弹栈回进入前的页面 (歌单详情 / 首页 / 歌手页 等), 而非回首页
  ui.goBack()
}
</script>

<style lang="scss" scoped>
.view {
  padding: 32px 48px 120px;
  animation: fade-in 0.35s ease;
}
.settings__head {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 28px;
}
.settings__back {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-1);
  transition: background 0.2s ease;
  &:hover { background: rgba(255, 255, 255, 0.15); }
}
.settings__title {
  font-size: 24px;
  font-weight: 500;
  letter-spacing: 0.5px;
}

.settings__section {
  margin-bottom: 32px;
}
.settings__section-head { margin-bottom: 16px; }
.settings__section-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-1);
  margin-bottom: 4px;
}
.settings__section-sub {
  font-size: 12px;
  color: var(--text-3);
}

/* 主题卡片网格 4 列 */
.theme-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
@media (max-width: 900px) {
  .theme-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.theme-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  background: rgba(255, 255, 255, 0.10);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 16px;
  padding: 0;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
  &:hover {
    transform: translateY(-2px);
    border-color: rgba(255, 255, 255, 0.35);
  }
  &.is-active {
    border-color: var(--brand);
    box-shadow: 0 8px 24px rgba(79, 142, 247, 0.18), inset 0 0 0 1.5px var(--brand);
  }
}
.theme-card__preview {
  width: 100%;
  aspect-ratio: 16 / 9;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}
.theme-card__check {
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.4));
}
.theme-card__body {
  padding: 12px 14px 14px;
}
.theme-card__label {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
  margin-bottom: 2px;
}
.theme-card__sub {
  font-size: 11px;
  color: var(--text-2);
}

/* 整体窗口透明度 */
.transparency {
  margin-top: 20px;
  padding: 18px;
  background: rgba(255, 255, 255, 0.06);
  border: 0.5px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
}
.transparency__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 14px;
}
.transparency__label {
  font-size: 14px;
  font-weight: 500;
  color: var(--text-1);
}
.transparency__val {
  font-size: 13px;
  font-weight: 600;
  color: var(--brand);
  font-variant-numeric: tabular-nums;
}
.transparency__range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--brand) 0%,
    var(--brand) calc(var(--_t, 50) * 1%),
    rgba(255, 255, 255, 0.14) calc(var(--_t, 50) * 1%),
    rgba(255, 255, 255, 0.14) 100%
  );
  outline: none;
  cursor: pointer;
}
.transparency__range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  border: 3px solid var(--brand);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  cursor: pointer;
  transition: transform 0.12s ease;
}
.transparency__range::-webkit-slider-thumb:hover {
  transform: scale(1.12);
}
.transparency__range::-moz-range-thumb {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  border: 3px solid var(--brand);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  cursor: pointer;
}
.transparency__range::-moz-range-progress {
  background: var(--brand);
  height: 6px;
  border-radius: 999px;
}
.transparency__hint {
  margin-top: 12px;
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.6;
}

/* 关于 */
.settings__about {
  display: flex;
  flex-direction: column;
  gap: 0;
  background: rgba(255, 255, 255, 0.08);
  border: 0.5px solid rgba(255, 255, 255, 0.18);
  border-radius: 14px;
  overflow: hidden;
}
.settings__about-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 18px;
  font-size: 13px;
  color: var(--text-2);
  border-bottom: 0.5px solid rgba(255, 255, 255, 0.10);
  &:last-child { border-bottom: none; }
  & > span:last-child { color: var(--text-1); font-weight: 500; }
}

/* 自定义背景 */
.bg-custom {
  margin-top: 20px;
  padding: 18px;
  background: rgba(255, 255, 255, 0.06);
  border: 0.5px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
}
.bg-custom__actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
  background: var(--glass-bg-strong);
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  cursor: pointer;
  transition: transform 0.2s ease, border-color 0.2s ease, background 0.2s ease;
  &:hover {
    transform: translateY(-1px);
    border-color: var(--brand);
    background: rgba(255, 255, 255, 0.34);
  }
}
.bg-custom__current {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 16px;
  padding: 12px;
  background: rgba(255, 255, 255, 0.06);
  border: 0.5px solid rgba(255, 255, 255, 0.14);
  border-radius: 12px;
}
.bg-custom__thumb {
  width: 96px;
  height: 60px;
  flex: 0 0 auto;
  border-radius: 8px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.25);
  img,
  video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}
.bg-custom__meta {
  flex: 1 1 auto;
  min-width: 0;
}
.bg-custom__name {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bg-custom__type {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 2px;
}
.bg-custom__clear {
  flex: 0 0 auto;
  padding: 7px 16px;
  font-size: 12px;
  font-weight: 500;
  color: #FF8A8A;
  background: rgba(255, 138, 138, 0.12);
  border: 1px solid rgba(255, 138, 138, 0.4);
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.2s ease;
  &:hover { background: rgba(255, 138, 138, 0.22); }
}
.bg-custom__hint {
  margin-top: 12px;
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.6;
}
.bg-custom__error {
  margin-top: 12px;
  font-size: 12px;
  color: #FF9B9B;
}
</style>
