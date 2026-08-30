<template>
  <div class="glass-card" :class="{ 'glass-card--strong': strong }">
    <slot />
  </div>
</template>

<script setup>
defineProps({ strong: { type: Boolean, default: false } })
</script>

<style lang="scss" scoped>
.glass-card {
  background: var(--glass-bg);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border: 0.5px solid var(--glass-border);
  border-radius: var(--radius-card);
  color: var(--text-1);
  &--strong {
    background: var(--glass-bg-strong);
  }
}
</style>