<template>
  <!--
    通用「歌手 chips」组件
    - 接受 artists 字段: 字符串 '周杰伦 / 温岚' (按 / 拆) 或 数组 [{id, name}, ...]
    - 全部默认可点击, 点歌手跳 ArtistDetailView
    - id 缺失 (纯文本拆分) → 仍可点, 触发 needSearch=true 由父组件补 mid
    - emit('artist', {id, name, platform, needSearch})
  -->
  <div class="artists artists--chip">
    <span
      v-for="(s, i) in chips"
      :key="(s.id || s.name) + ':' + i"
      class="artists__chip"
      :class="chipClass(s)"
      :title="titleOf(s)"
      @click.stop="onClick(s)"
    >
      {{ s.name }}<span v-if="i < chips.length - 1" class="artists__sep"> / </span>
    </span>
    <span v-if="!chips.length && fallback" class="artists__plain">{{ fallback }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  // 接受字符串 '周杰伦 / 温岚' 或 数组 [{id, name}, ...] 或 null/undefined
  artists: { type: [String, Array], default: null },
  // 该 chip 列表所属平台 (netease / tencent), 跳转歌手页时用
  platform: { type: String, default: 'netease' },
  // 没有歌手时的兜底占位 (如 "—" / "未知艺人")
  fallback: { type: String, default: '' },
  // 不可点击 (静默展示, 但仍走 chip 视觉): 用于硬性不可跳的场景
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['artist'])

// 把字符串 '周杰伦 / 温岚' 拆成 [{name:'周杰伦'},{name:'温岚'}] 形态
const chips = computed(() => {
  if (Array.isArray(props.artists)) {
    return props.artists
      .filter((s) => s && (s.name || s.id))
      .map((s) => ({ id: String(s.id || ''), name: s.name || '' }))
      .filter((s) => s.name)
  }
  if (typeof props.artists === 'string' && props.artists.trim()) {
    return props.artists
      .split('/')
      .map((n) => n.trim())
      .filter(Boolean)
      .map((n) => ({ id: '', name: n }))
  }
  return []
})

function chipClass(s) {
  if (props.disabled) return 'is-plain'
  if (s.id) return 'is-clickable'
  return 'is-no-id' // 没 id 但仍可点, 上层 searchSinger 兜底
}

function titleOf(s) {
  if (props.disabled) return s.name
  return s.id ? `查看歌手「${s.name}」详情` : `点击按名字查找歌手「${s.name}」`
}

function onClick(s) {
  if (props.disabled || !s || !s.name) return
  if (!s.id) {
    // id 缺失 → emit needSearch 让父组件触发 searchSinger 补 mid
    emit('artist', { id: '', name: s.name, platform: props.platform, needSearch: true })
    return
  }
  emit('artist', { id: s.id, name: s.name, platform: props.platform })
}
</script>

<style lang="scss" scoped>
.artists--chip {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 2px;
  white-space: normal;
}
.artists__chip {
  display: inline-block;
  padding: 1px 4px;
  margin: 0 -2px;
  border-radius: 4px;
  color: var(--text-2);
  transition: background 0.15s ease, color 0.15s ease;
  user-select: none;
  // 去掉浏览器默认 focus 虚线框 + 自定义 outline 也不显示
  outline: none;
  &:focus,
  &:focus-visible {
    outline: none;
  }
  &.is-clickable {
    cursor: pointer;
    &:hover {
      background: rgba(79, 142, 247, 0.25);
      color: #fff;
      // 不再加 text-decoration: underline, 看起来像虚线太丑
    }
  }
  // id 缺失的 chip: 颜色更暗即可, 不加 dashed 边框 (用户要求)
  &.is-no-id {
    cursor: pointer;
    color: var(--text-3);
    &:hover {
      background: rgba(79, 142, 247, 0.15);
      color: var(--text-2);
    }
  }
  &.is-plain {
    cursor: default;
    color: var(--text-2);
  }
}
.artists__sep {
  color: var(--text-3);
  margin: 0 1px;
}
.artists__plain {
  color: var(--text-3);
  font-size: 12px;
}
</style>