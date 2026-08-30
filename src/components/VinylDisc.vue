<template>
  <div class="vinyl" :style="{ width: size + 'px', height: size + 'px' }">
    <div class="vinyl__disc" :class="{ 'is-spin': spin }">
      <div class="vinyl__label">
        <slot>{{ initials }}</slot>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  size: { type: Number, default: 280 },
  spin: { type: Boolean, default: true },
  initials: { type: String, default: 'YL' },
})
</script>

<style lang="scss" scoped>
.vinyl {
  position: relative;
  pointer-events: none;
}
.vinyl__disc {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background:
    radial-gradient(circle at center,
      transparent 26%,
      rgba(255,255,255,0.05) 27%, transparent 28%,
      rgba(255,255,255,0.04) 42%, transparent 43%,
      rgba(255,255,255,0.04) 58%, transparent 59%,
      rgba(255,255,255,0.03) 74%, transparent 75%,
      rgba(255,255,255,0.03) 88%, transparent 89%),
    #0a0a0e;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.32), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
  display: flex;
  align-items: center;
  justify-content: center;
}
.vinyl__disc.is-spin {
  animation: spin 20s linear infinite;
}
.vinyl__label {
  width: 38%;
  height: 38%;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--brand), #B89AE5);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 500;
  font-size: 14px;
  letter-spacing: 2px;
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.2);
}
</style>