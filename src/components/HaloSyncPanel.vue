<template>
  <section class="settings__section">
    <div class="settings__section-head">
      <h3 class="settings__section-title">花再 Halo PixelBar 联动</h3>
      <p class="settings__section-sub">
        把正在播放的歌词实时同步到漫步者花再 Halo PixelBar 点阵屏。需用 USB 数据线连接，并在 Windows 下以管理员权限运行 HanLi Radio。
      </p>
    </div>

    <div class="halo-panel">
      <div class="halo-row">
        <div class="halo-switch">
          <button
            class="switch"
            :class="{ 'is-on': halo.enabled }"
            role="switch"
            :aria-checked="halo.enabled"
            @click="halo.setEnabled(!halo.enabled)"
          >
            <span class="switch__dot" />
          </button>
          <span class="halo-switch__label">{{ halo.enabled ? '已开启同步' : '未开启' }}</span>
        </div>

        <div class="halo-status" :class="{ 'is-ok': halo.connected, 'is-sim': halo.simulated }">
          <span class="dot" />
          {{ halo.note || '初始化中…' }}
        </div>
      </div>

      <div v-if="halo.enabled" class="halo-extra">
        <div class="halo-block">
          <div class="halo-block__title">像素屏文字颜色</div>
          <div class="halo-colors">
            <button
              v-for="c in halo.HALO_COLORS"
              :key="c.name"
              class="halo-color"
              :class="{ 'is-active': halo.color.name === c.name }"
              :style="{ background: `rgb(${c.r}, ${c.g}, ${c.b})` }"
              :title="c.name"
              @click="halo.setColor(c)"
            />
          </div>
        </div>

        <div class="halo-block">
          <div class="halo-block__title">显示方式</div>
          <div class="halo-seg">
            <button
              class="halo-seg__btn"
              :class="{ 'is-active': halo.lyricLayout === 'scroll' }"
              @click="halo.setLyricLayout('scroll')"
            >滚动</button>
            <button
              class="halo-seg__btn"
              :class="{ 'is-active': halo.lyricLayout === 'center' }"
              @click="halo.setLyricLayout('center')"
            >居中</button>
          </div>
          <p class="halo-hint">选「居中」若音箱屏仍不显示，说明此固件只支持滚动，请切回「滚动」。</p>
        </div>

        <div class="halo-block">
          <div class="halo-block__title">发送测试文字</div>
          <div class="halo-test">
            <input
              v-model="testText"
              class="halo-input"
              type="text"
              maxlength="16"
              placeholder="输入最多 16 字"
              @keyup.enter="send"
            />
            <button class="halo-btn" @click="send">发送到音箱</button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { useHaloStore } from '@/stores/halo'

const halo = useHaloStore()
const testText = ref('HanLi Radio')

function send() {
  halo.sendTest((testText.value || '').trim() || 'Halo PixelBar')
}
</script>

<style lang="scss" scoped>
.halo-panel {
  padding: 18px;
  background: rgba(255, 255, 255, 0.06);
  border: 0.5px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
}
.halo-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.halo-switch {
  display: flex;
  align-items: center;
  gap: 12px;
}
.switch {
  width: 46px;
  height: 26px;
  border-radius: 999px;
  border: none;
  background: rgba(255, 255, 255, 0.2);
  position: relative;
  cursor: pointer;
  transition: background 0.2s ease;
  &.is-on { background: var(--brand, #4f8ef7); }
  &__dot {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fff;
    transition: transform 0.2s ease;
    .is-on & { transform: translateX(20px); }
  }
}
.halo-switch__label {
  font-size: 13px;
  color: var(--text-1);
}
.halo-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-3);
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #888;
  }
  &.is-ok .dot { background: #46d17a; }
  &.is-ok { color: #46d17a; }
  &.is-sim .dot { background: #f0b429; }
  &.is-sim { color: #f0b429; }
}
.halo-extra {
  margin-top: 18px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.halo-block__title {
  font-size: 12px;
  color: var(--text-2);
  margin-bottom: 10px;
}
.halo-colors {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.halo-color {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 2px solid transparent;
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease;
  &:hover { transform: scale(1.1); }
  &.is-active {
    border-color: #fff;
    box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.4);
  }
}
.halo-seg {
  display: inline-flex;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  padding: 3px;
  gap: 3px;
}
.halo-seg__btn {
  padding: 7px 20px;
  font-size: 13px;
  color: var(--text-2);
  background: transparent;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
  &:hover { color: var(--text-1); }
  &.is-active {
    color: #fff;
    background: var(--brand, #4f8ef7);
  }
}
.halo-hint {
  margin: 10px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-3);
}
.halo-test {
  display: flex;
  gap: 10px;
}
.halo-input {
  flex: 1;
  max-width: 280px;
  padding: 9px 12px;
  font-size: 13px;
  color: var(--text-1);
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  outline: none;
  &:focus { border-color: var(--brand, #4f8ef7); }
}
.halo-btn {
  padding: 9px 18px;
  font-size: 13px;
  font-weight: 500;
  color: #fff;
  background: var(--brand, #4f8ef7);
  border: none;
  border-radius: 10px;
  cursor: pointer;
  transition: opacity 0.2s ease;
  &:hover { opacity: 0.9; }
}
</style>
