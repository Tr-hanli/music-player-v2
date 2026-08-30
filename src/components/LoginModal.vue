<template>
  <transition name="modal-fade">
    <div v-if="visible" class="modal-mask" @click.self="emit('close')">
      <div class="modal glass">
        <header class="modal__head">
          <div>
            <h2>账号登录</h2>
            <p class="sub">登录 QQ音乐 / 网易云 VIP，解锁付费歌完整音源</p>
          </div>
          <button class="icon-btn" @click="emit('close')" aria-label="关闭">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </header>

        <div class="tabs">
          <button :class="['tab', { 'is-active': tab === 'tx' }]" @click="tab = 'tx'">QQ音乐</button>
          <button :class="['tab', { 'is-active': tab === 'wy' }]" @click="tab = 'wy'">网易云</button>
        </div>

        <div class="panel">
          <div class="status" :class="tabStatus.cls">
            <span class="dot"></span>{{ tabStatus.text }}
          </div>

          <label class="field-label">
            粘贴 {{ tab === 'tx' ? 'QQ音乐' : '网易云音乐' }} 网页版登录后的 Cookie
          </label>
          <textarea
            v-model="input"
            class="cookie-input"
            :placeholder="tab === 'tx'
              ? '例如: uin=xxxx; qqmusic_key=xxxx; qqmusic_fromtag=; ...'
              : '例如: MUSIC_U=xxxx; __csrf=xxxx; ...'"
            rows="4"
          ></textarea>

          <div class="hint">
            <p><b>如何获取：</b></p>
            <ol>
              <li>电脑浏览器打开 <code>{{ tab === 'tx' ? 'y.qq.com' : 'music.163.com' }}</code> 并用 <b>VIP 账号</b> 登录</li>
              <li>按 <kbd>F12</kbd> → 网络(Network) → 随便点一个请求</li>
              <li>在请求头里复制 <code>Cookie</code> 那一整串，粘贴到上方</li>
              <li>点"保存"，无需重启，立即生效</li>
            </ol>
            <p class="warn">Cookie 仅保存在本机配置文件中（已 gitignore，不会上传）。</p>
          </div>

          <div class="actions">
            <button class="btn btn--ghost" @click="onClear" :disabled="!tabLoggedIn">清除该平台</button>
            <button class="btn btn--primary" @click="onSave" :disabled="!input.trim() || saving">
              {{ saving ? '保存中…' : '保存' }}
            </button>
          </div>
          <p v-if="msg" class="msg" :class="msgCls">{{ msg }}</p>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({ visible: { type: Boolean, default: false } })
const emit = defineEmits(['close'])

const auth = useAuthStore()
const tab = ref('tx')
const input = ref('')
const saving = ref(false)
const msg = ref('')
const msgCls = ref('')

const tabLoggedIn = computed(() => (tab.value === 'tx' ? auth.hasTx : auth.hasWy))

const tabStatus = computed(() => {
  const ok = tabLoggedIn.value
  return {
    cls: ok ? 'is-on' : 'is-off',
    text: ok ? `${tab.value === 'tx' ? 'QQ音乐' : '网易云'} VIP 已登录，付费歌可听全曲` : '未登录，付费歌仅 60 秒试听',
  }
})

// 切换 Tab 时清空输入框（不显示已存明文）
watch(tab, () => { input.value = ''; msg.value = '' })

async function onSave() {
  const v = input.value.trim()
  if (!v) return
  saving.value = true
  msg.value = ''
  const payload = tab.value === 'tx' ? { tx_cookie: v } : { wy_cookie: v }
  const ok = await auth.save(payload)
  saving.value = false
  if (ok) {
    msg.value = '保存成功，已热重载音源 ✔'
    msgCls.value = 'ok'
    input.value = ''
  } else {
    msg.value = '保存失败，请稍后重试'
    msgCls.value = 'err'
  }
}

async function onClear() {
  const payload = tab.value === 'tx' ? { tx_cookie: null } : { wy_cookie: null }
  await auth.save(payload)
  msg.value = '已清除该平台登录态'
  msgCls.value = 'ok'
}
</script>

<style lang="scss" scoped>
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(20, 24, 45, 0.45);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.modal {
  width: 520px;
  max-width: 100%;
  border-radius: 20px;
  padding: 22px 24px 24px;
  background: rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(26px) saturate(1.3);
  -webkit-backdrop-filter: blur(26px) saturate(1.3);
  border: 0.5px solid rgba(255, 255, 255, 0.4);
  box-shadow: 0 24px 60px rgba(40, 30, 80, 0.35);
  color: #fff;
}
.modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  h2 { font-size: 18px; font-weight: 600; margin: 0; }
  .sub { font-size: 12px; color: rgba(255, 255, 255, 0.65); margin: 4px 0 0; }
}
.icon-btn {
  width: 32px; height: 32px; border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  color: rgba(255, 255, 255, 0.85);
  &:hover { background: rgba(255, 255, 255, 0.16); }
}
.tabs {
  display: flex; gap: 8px; margin: 18px 0 14px;
  .tab {
    flex: 1; padding: 8px 0; border-radius: 10px;
    background: rgba(255, 255, 255, 0.12);
    color: rgba(255, 255, 255, 0.75); font-size: 13px; font-weight: 500;
    transition: all 0.2s ease;
    &.is-active {
      background: linear-gradient(135deg, #4F8EF7, #B89AE5);
      color: #fff;
    }
  }
}
.status {
  display: flex; align-items: center; gap: 8px;
  font-size: 12px; padding: 8px 12px; border-radius: 10px; margin-bottom: 14px;
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  &.is-on { background: rgba(80, 200, 130, 0.22); color: #b6f5d0; .dot { background: #4fd98a; } }
  &.is-off { background: rgba(255, 255, 255, 0.12); color: rgba(255, 255, 255, 0.75); .dot { background: #ffcf6b; } }
}
.field-label { font-size: 12px; color: rgba(255, 255, 255, 0.8); display: block; margin-bottom: 8px; }
.cookie-input {
  width: 100%; resize: vertical;
  background: rgba(255, 255, 255, 0.14);
  border: 0.5px solid rgba(255, 255, 255, 0.3);
  border-radius: 10px; padding: 10px 12px;
  color: #fff; font-size: 12px; line-height: 1.5;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  &::placeholder { color: rgba(255, 255, 255, 0.45); }
  &:focus { outline: none; border-color: #8fb6ff; background: rgba(255, 255, 255, 0.18); }
}
.hint {
  font-size: 11px; color: rgba(255, 255, 255, 0.7); margin-top: 12px; line-height: 1.6;
  ol { margin: 4px 0 4px 18px; padding: 0; }
  code { background: rgba(255, 255, 255, 0.16); padding: 1px 5px; border-radius: 4px; font-size: 11px; }
  kbd { background: rgba(255, 255, 255, 0.2); padding: 1px 5px; border-radius: 4px; font-size: 10px; }
  .warn { color: #ffd98a; margin-top: 6px; }
}
.actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
.btn {
  padding: 8px 18px; border-radius: 999px; font-size: 13px; font-weight: 500;
  transition: all 0.2s ease;
  &:disabled { opacity: 0.4; cursor: not-allowed; }
}
.btn--primary { background: linear-gradient(135deg, #4F8EF7, #B89AE5); color: #fff; }
.btn--ghost { background: rgba(255, 255, 255, 0.12); color: rgba(255, 255, 255, 0.85); }
.msg { font-size: 12px; margin: 10px 0 0; text-align: right; }
.msg.ok { color: #9ff0c0; }
.msg.err { color: #ff9b9b; }

.modal-fade-enter-active, .modal-fade-leave-active { transition: opacity 0.22s ease; }
.modal-fade-enter-from, .modal-fade-leave-to { opacity: 0; }
</style>
