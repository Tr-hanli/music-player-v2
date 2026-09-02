<template>
  <Teleport to="body">
    <transition name="queue-fade">
      <div v-if="open" class="qd-mask" @click.self="$emit('close')">
        <transition name="queue-slide" appear>
          <aside v-if="open" class="qd-drawer" @click.stop>
            <header class="qd-head">
              <div>
                <h2 class="qd-title">播放队列</h2>
                <p class="qd-sub">{{ player.queue.length }} 首 · 当前第 {{ curIdx >= 0 ? curIdx + 1 : 0 }} 首</p>
              </div>
              <button class="qd-close" @click="$emit('close')" aria-label="关闭">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
              </button>
            </header>
            <div class="qd-body">
              <div v-if="!player.queue.length" class="qd-empty">
                <p>队列是空的</p>
                <p class="qd-empty__hint">去歌单点首歌就会自动入队</p>
              </div>
              <ul v-else class="qd-list">
                <li
                  v-for="(s, i) in player.queue"
                  :key="(s.platform || '?') + ':' + (s.id != null ? s.id : i)"
                  class="qd-row"
                  :class="{ 'is-current': i === curIdx }"
                  @click="onPlay(i)"
                >
                  <div class="qd-row__idx">
                    <svg v-if="i === curIdx && player.isPlaying" class="playing" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                      <path d="M3 12h2v6H3zm4-4h2v10H7zm4-2h2v12h-2zm4 4h2v8h-2z"/>
                    </svg>
                    <span v-else>{{ i + 1 }}</span>
                  </div>
                  <div class="qd-row__main">
                    <div class="qd-row__name" :title="s.name">{{ s.name }}<span v-if="s.needPay" class="vip-tag">VIP</span></div>
                    <div class="qd-row__sub">{{ artistText(s) }}</div>
                  </div>
                  <span class="qd-row__src" :class="`src-${s.platform || ''}`">{{ srcLabel(s.platform) }}</span>
                  <button class="qd-row__del" @click.stop="onRemove(i)" aria-label="删除" title="从队列删除">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                  </button>
                </li>
              </ul>
            </div>
            <footer v-if="player.queue.length" class="qd-foot">
              <button class="qd-clear" @click="onClear">清空队列</button>
            </footer>
          </aside>
        </transition>
      </div>
    </transition>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue'
import { usePlayerStore } from '@/stores/player'

defineProps({ open: { type: Boolean, default: false } })
defineEmits(['close'])

const player = usePlayerStore()
const curIdx = computed(() => player.currentIndex)

function artistText(s) {
  if (s.artists) return s.artists
  if (Array.isArray(s.singers) && s.singers.length) return s.singers.map((x) => x.name || x).join(' / ')
  return ''
}
function srcLabel(p) {
  if (p === 'tencent') return 'QQ'
  if (p === 'netease') return 'WY'
  return ''
}
async function onPlay(i) {
  await player.playIdx(i)
}
function onRemove(i) {
  player.removeFromQueue(i)
}
function onClear() {
  if (window.confirm('确认清空当前播放队列？')) player.clearQueue()
}
</script>

<style lang="scss" scoped>
.qd-mask {
  position: fixed;
  inset: 0;
  z-index: 1050;
  background: rgba(20, 24, 45, 0.45);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  justify-content: flex-end;
}
.qd-drawer {
  position: relative;
  width: 440px;
  max-width: 100%;
  height: 100%;
  background: rgba(255, 255, 255, 0.18);
  backdrop-filter: blur(26px) saturate(1.3);
  -webkit-backdrop-filter: blur(26px) saturate(1.3);
  border-left: 0.5px solid rgba(255, 255, 255, 0.32);
  box-shadow: -24px 0 60px rgba(40, 30, 80, 0.35);
  display: flex;
  flex-direction: column;
  color: #fff;
}
.qd-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 22px 24px 16px;
  border-bottom: 0.5px solid rgba(255, 255, 255, 0.18);
}
.qd-title { font-size: 17px; font-weight: 600; margin: 0; }
.qd-sub { font-size: 11px; color: rgba(255, 255, 255, 0.65); margin: 4px 0 0; }
.qd-close {
  width: 32px; height: 32px;
  border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  color: rgba(255, 255, 255, 0.85);
  transition: background 0.18s ease;
  &:hover { background: rgba(255, 255, 255, 0.16); }
}
.qd-body {
  flex: 1;
  overflow-y: auto;
  padding: 8px 12px 12px;
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.18); border-radius: 3px; }
}
.qd-empty {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  height: 100%; color: rgba(255, 255, 255, 0.65); font-size: 13px;
  &__hint { font-size: 11px; color: rgba(255, 255, 255, 0.4); margin-top: 6px; }
}
.qd-list { list-style: none; padding: 0; margin: 0; }
.qd-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 10px;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.15s ease;
  &:hover {
    background: rgba(255, 255, 255, 0.12);
    .qd-row__del { opacity: 1; }
  }
  &.is-current {
    background: rgba(79, 142, 247, 0.22);
    box-shadow: inset 3px 0 0 #4F8EF7;
    .qd-row__idx { color: #4F8EF7; }
    .qd-row__name { color: #fff; }
  }
}
.qd-row__idx {
  width: 26px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.6);
  flex-shrink: 0;
  .playing { color: #4F8EF7; }
}
.qd-row__main {
  flex: 1;
  min-width: 0;
}
.qd-row__name {
  font-size: 13px;
  font-weight: 500;
  color: rgba(255, 255, 255, 0.92);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.qd-row__sub {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vip-tag {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 178, 89, 0.4);
  color: #fff;
  margin-left: 4px;
  vertical-align: middle;
}
.qd-row__src {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.75);
  flex-shrink: 0;
  &.src-tencent { background: rgba(79, 142, 247, 0.35); color: #fff; }
  &.src-netease { background: rgba(226, 75, 75, 0.4); color: #fff; }
}
.qd-row__del {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  display: flex; align-items: center; justify-content: center;
  color: rgba(255, 255, 255, 0.55);
  opacity: 0;
  transition: opacity 0.15s ease, background 0.15s ease, color 0.15s ease;
  flex-shrink: 0;
  &:hover {
    background: rgba(255, 90, 90, 0.35);
    color: #fff;
  }
}
.qd-foot {
  padding: 12px 20px;
  border-top: 0.5px solid rgba(255, 255, 255, 0.18);
  display: flex;
  justify-content: flex-end;
}
.qd-clear {
  padding: 7px 16px;
  border-radius: 999px;
  background: rgba(255, 90, 90, 0.18);
  color: #ffb6b6;
  font-size: 12px;
  border: 0.5px solid rgba(255, 90, 90, 0.3);
  transition: background 0.18s ease, color 0.18s ease;
  &:hover {
    background: rgba(255, 90, 90, 0.32);
    color: #fff;
  }
}

.queue-fade-enter-active, .queue-fade-leave-active { transition: opacity 0.22s ease; }
.queue-fade-enter-from, .queue-fade-leave-to { opacity: 0; }
.queue-slide-enter-active, .queue-slide-leave-active { transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1); }
.queue-slide-enter-from, .queue-slide-leave-to { transform: translateX(100%); }
</style>
