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

        <!-- 平台切换 -->
        <div class="tabs">
          <button :class="['tab', { 'is-active': tab === 'tx' }]" @click="onTabChange('tx')">QQ音乐</button>
          <button :class="['tab', { 'is-active': tab === 'wy' }]" @click="onTabChange('wy')">网易云</button>
        </div>

        <!-- 登录方式切换 —— QQ tab 下隐藏"扫码登录"（2026-08 起 QQ 协议 postMessage 化，服务端拿不到 qqmusic_key）-->
        <!-- Electron 模式下 QQ 一键登录入口 —— 提到顶部作为推荐方式（v12.7 真实窗口扫码）-->
        <div v-if="hasElectron && tab === 'tx'" class="electron-banner">
          <div class="electron-banner__icon">⚡</div>
          <div class="electron-banner__body">
            <div class="electron-banner__title">QQ 音乐推荐：一键登录</div>
            <div class="electron-banner__sub">点下面按钮自动弹出 QQ 音乐窗口，VIP 账号登录后 cookie 自动回传，5 秒搞定</div>
          </div>
          <button class="btn btn--primary electron-banner__btn" :disabled="qqAutoBusy" @click="startQQAutoLogin">
            {{ qqAutoBusy ? '正在打开…' : '🚀 一键登录' }}
          </button>
        </div>
        <p v-if="hasElectron && tab === 'tx' && qqAutoMsg" class="electron-banner-msg" :class="qqAutoMsgCls">{{ qqAutoMsg }}</p>

        <div class="mode-tabs">
          <button
            v-if="tab !== 'tx'"
            :class="['mode-tab', { 'is-active': mode === 'qr' }]"
            @click="mode = 'qr'"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3z M18 18h3v3 M14 19h1"/></svg>
            扫码登录
          </button>
          <button :class="['mode-tab', { 'is-active': mode === 'bm' }]" @click="mode = 'bm'">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
            一键书签
          </button>
          <button :class="['mode-tab', { 'is-active': mode === 'paste' }]" @click="mode = 'paste'">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg>
            粘贴 Cookie
          </button>
        </div>

        <!-- 网易云扫码风控提示 (2026-08 起网易云封禁 web 扫码) -->
        <div v-if="tab === 'wy' && mode === 'qr' && !tabLoggedIn" class="wy-notice">
          ⚠️ 网易云 2026-08 起网页扫码（code 8821）已全面风控封禁，请使用
          <button class="link" @click="mode = 'paste'">粘贴 Cookie</button>
          或
          <button class="link" @click="mode = 'bm'">一键书签</button>
          自动导出登录态
        </div>

        <!-- 当前登录态：仅在已登录时显示，未登录不展示黄条提示 -->
        <div v-if="tabLoggedIn" class="status" :class="tabStatus.cls">
          <span class="dot"></span>{{ tabStatus.text }}
          <button class="btn btn--ghost btn--sm status__clear" @click="onClear">退出登录</button>
        </div>

        <!-- 扫码登录模式（仅网易云可用；QQ 的 OAuth 已改 postMessage，服务端扫码拿不到 qqmusic_key，故 QQ 不提供扫码）-->
        <div v-if="mode === 'qr' && tab === 'wy'" class="panel panel-qr">
          <template v-if="!tabLoggedIn">
            <div v-if="qrLoading" class="qr-loading">
              <div class="spinner"></div>
              <p>正在生成二维码…</p>
            </div>
            <div v-else-if="qrError" class="qr-error">
              <p>{{ qrError }}</p>
              <button class="btn btn--ghost btn--sm" @click="startQr">重试</button>
            </div>
            <div v-else class="qr-container">
              <div class="qr-img-wrap">
                <img v-if="qrImgUrl" :src="qrImgUrl" alt="QR Code" class="qr-img"/>
              </div>
              <div class="qr-status" :class="qrStatusCls">
                <span class="dot"></span>{{ qrStatusText }}
              </div>
              <p class="qr-hint">请打开手机 {{ tab === 'tx' ? 'QQ音乐' : '网易云音乐' }} APP，扫一扫上方二维码</p>
              <p v-if="isDev" class="qr-debug">调试 retcode: <b>{{ qrDebug || '(等待第一次轮询返回...)' }}</b> · 第 {{ qrPollCount }} 次轮询</p>
              <p v-if="isDev && qrRaw" class="qr-debug qr-debug--raw">响应: {{ qrRaw }}</p>
              <button v-if="qrExpired" class="btn btn--ghost btn--sm" @click="startQr">二维码已过期，点击刷新</button>
            </div>
          </template>
          <template v-else>
            <div class="qr-success">
              <div class="check">
                <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              </div>
              <p>已登录，付费歌可听全曲</p>
              <button class="btn btn--ghost" @click="onClear">退出登录</button>
            </div>
          </template>
        </div>

        <!-- 书签导入模式 -->
        <div v-else-if="mode === 'bm'" class="panel panel-bm">
          <!-- QQ 一键登录按钮已挪到 modal 顶部 banner (v12.7+) -->

          <div class="bm-step">
            <div class="bm-num">1</div>
            <div class="bm-body">
              <p>把下方链接 <b>拖到浏览器收藏栏</b>（或右键收藏）</p>
              <a
                :href="bookmarkletHref"
                class="bookmarklet-link"
                draggable="true"
                @click.prevent.stop="copyBookmarklet"
                title="点一下复制到剪贴板；拖到收藏栏可永久使用"
              >📥 HanLi Radio 登录助手</a>
              <p class="bm-tip">点一下复制代码到剪贴板 / 拖到收藏栏 → 拖不动？右键 → "添加到收藏夹" 也行，URL 会自动填上</p>
              <p v-if="bmCopied" class="bm-copied">✓ 代码已复制，去浏览器地址栏粘贴（<kbd>Ctrl+V</kbd>）然后回车即可</p>
            </div>
          </div>
          <div class="bm-step">
            <div class="bm-num">2</div>
            <div class="bm-body">
              <p>去 <code>{{ tab === 'tx' ? 'y.qq.com' : 'music.163.com' }}</code> 用 VIP 账号登录</p>
            </div>
          </div>
          <div class="bm-step">
            <div class="bm-num">3</div>
            <div class="bm-body">
              <p>点一下收藏栏里的「HanLi Radio 登录助手」，Cookie 自动发送到本机，全曲立即生效</p>
            </div>
          </div>
          <div class="bm-tip-block">
            <p>· 自动识别 QQ音乐 / 网易云，无需切换平台</p>
            <p>· Cookie 仅发送到本机 <code>127.0.0.1:7002</code>，不外传</p>
          </div>
        </div>

        <!-- 粘贴 Cookie 模式 -->
        <div v-else class="panel panel-paste">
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
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import * as api from '@/api'
import QRCode from 'qrcode'

const props = defineProps({ visible: { type: Boolean, default: false } })
const emit = defineEmits(['close'])

const auth = useAuthStore()
const tab = ref('tx')
// QQ 平台默认用"一键书签"：QQ 官方 OAuth 已改为 postMessage 跨域消息，服务端扫码永远拿不到歌单/头像所需的 qqmusic_key 完整会话。
// 网易云扫码已修好（8821 风控绕过），故切到 wy 时回到扫码。
const mode = ref('bm')
watch(
  tab,
  (t) => {
    mode.value = t === 'tx' ? 'bm' : 'qr'
  },
  { immediate: true }
)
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

// ===== Bookmarklet（一键书签）=====
// 自动识别 y.qq.com / music.163.com，提取关键 cookie，POST 到本机后端
const bookmarkletJs = `javascript:void(async function(){
var h=location.hostname;
var cfg=null;
if(/y\\.qq\\.com/.test(h))cfg={apiKey:'tx_cookie',keys:['uin','qqmusic_key','qqmusic_uin','qm_keyst','qqmusic_fromtag','ts_uid','psrf_qqaccess_token','psrf_qqopenid','psrf_qqrefresh_token','wxopenid'],label:'QQ音乐'};
else if(/163\\.com/.test(h))cfg={apiKey:'wy_cookie',keys:['MUSIC_U','__csrf','MUSIC_A','os','osver','appver','deviceId','ntes_artistid','ntes_kaola_session','__remember_me','NMTID'],label:'网易云'};
if(!cfg){alert('请在 y.qq.com 或 music.163.com 登录后使用此书签');return;}
var ms=document.cookie.split('; ').reduce(function(a,b){var p=b.split('=');a[p[0]]=decodeURIComponent(p.slice(1).join('='));return a;},{});
var parts=[];
for(var i=0;i<cfg.keys.length;i++){var k=cfg.keys[i];if(ms[k])parts.push(k+'='+ms[k]);}
var s=parts.join('; ');
if(!s){alert('未找到 '+cfg.label+' Cookie，请先用 VIP 账号登录');return;}
try{
  var r=await fetch('http://127.0.0.1:7002/api/cookie',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({[cfg.apiKey]:s})});
  var j=await r.json();
  if(j.status==='success')alert(cfg.label+' Cookie 已发送到 HanLi Radio！全曲立即生效');
  else alert('保存失败: '+(j.msg||'未知错误'));
}catch(e){
  alert('连接 HanLi Radio 失败 ('+e.message+')。\\n请确认 HanLi Radio 已启动(端口 7002)。');
}
})();`
const bookmarkletHref = computed(() => bookmarkletJs)
const bmCopied = ref(false)

// 点一下书签链接：复制 javascript: 字符串到剪贴板，给弹窗提示
// 这样在 Chrome/Edge 新版（默认拦截 javascript: 链接直接点击）也能用
async function copyBookmarklet() {
  bmCopied.value = false
  try {
    await navigator.clipboard.writeText(bookmarkletJs)
    bmCopied.value = true
    setTimeout(() => { bmCopied.value = false }, 6000)
  } catch (e) {
    // 旧浏览器或非 https 下 clipboard API 不可用，降级为选中文本
    const ta = document.createElement('textarea')
    ta.value = bookmarkletJs
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    try { document.execCommand('copy'); bmCopied.value = true; setTimeout(() => { bmCopied.value = false }, 6000) }
    catch (_) { alert('复制失败，请右键"添加到收藏夹"或手动复制: ' + bookmarkletJs.slice(0, 80) + '...') }
    document.body.removeChild(ta)
  }
}

// ===== 一键登录（Electron 环境可用）=====
// Electron 主进程已暴露 qqAutoLogin(): 自动开 BrowserWindow 弹 y.qq.com, 登录后抓 cookie 自动 POST
const hasElectron = !!(typeof window !== 'undefined' && window.hanliradio && window.hanliradio.qqAutoLogin)
const qqAutoBusy = ref(false)
const qqAutoMsg = ref('')
const qqAutoMsgCls = ref('')

let qqAutoUnlisten = null
async function startQQAutoLogin() {
  if (!window.hanliradio || !window.hanliradio.qqAutoLogin) {
    qqAutoMsg.value = '当前不在 Electron 环境，请用"粘贴 Cookie"或书签导入'
    qqAutoMsgCls.value = 'err'
    return
  }
  qqAutoBusy.value = true
  qqAutoMsg.value = '正在打开 QQ 音乐登录窗口…'
  qqAutoMsgCls.value = ''
  try {
    // 监听主进程推送的进度
    if (window.hanliradio.onQQAutoLoginProgress) {
      qqAutoUnlisten = window.hanliradio.onQQAutoLoginProgress(async (data) => {
        if (data.status === 'success') {
          qqAutoMsg.value = '✓ 登录成功！正在刷新头像和歌单…'
          qqAutoMsgCls.value = 'ok'
          qqAutoBusy.value = false
          try {
            await auth.load()
            await auth.loadProfile()
          } catch {}
          setTimeout(() => emit('close'), 1400)
        } else if (data.status === 'cancelled') {
          qqAutoMsg.value = '已取消（窗口已关闭），可重试'
          qqAutoMsgCls.value = 'err'
          qqAutoBusy.value = false
        } else if (data.status === 'error') {
          qqAutoMsg.value = '失败：' + (data.msg || data.stage || '未知错误')
          qqAutoMsgCls.value = 'err'
          qqAutoBusy.value = false
        } else if (data.status === 'started') {
          qqAutoMsg.value = data.msg || '已弹出登录窗口'
          qqAutoMsgCls.value = ''
        } else if (data.status === 'saving') {
          qqAutoMsg.value = data.msg || '已捕获 cookie, 正在保存...'
          qqAutoMsgCls.value = ''
        } else if (data.status === 'waiting') {
          qqAutoMsg.value = data.msg || '还在轮询等待 cookie...'
          qqAutoMsgCls.value = ''
        }
      })
    }
    const r = await window.hanliradio.qqAutoLogin()
    if (r && r.status === 'error') {
      qqAutoMsg.value = '启动失败：' + (r.msg || '')
      qqAutoMsgCls.value = 'err'
      qqAutoBusy.value = false
    }
  } catch (e) {
    qqAutoMsg.value = '启动失败：' + (e.message || String(e))
    qqAutoMsgCls.value = 'err'
    qqAutoBusy.value = false
  }
}

onBeforeUnmount(() => {
  if (qqAutoUnlisten) qqAutoUnlisten()
})

// ===== 扫码登录（QQ / 网易云 双平台）=====
const qrLoading = ref(false)
const qrError = ref('')
const qrImgUrl = ref('')
const qrStatus = ref('idle') // idle | waiting | scanned | success | expired | error
const qrExpired = ref(false)
const qrType = ref('tx') // 当前扫码所属平台：tx=QQ音乐，wy=网易云
const qrDebug = ref('') // dev 模式下显示后端轮询返回的原始 retcode, 便于排查
const qrRaw = ref('') // dev 模式下显示后端轮询返回的 QQ ptuiCB 原始响应片段
const qrPollCount = ref(0) // 第几次轮询, 让用户判断 poll 是否在跑
const isDev = import.meta.env.DEV
let qrPollTimer = null

async function startQr() {
  qrLoading.value = true
  qrError.value = ''
  qrImgUrl.value = ''
  qrStatus.value = 'waiting'
  qrExpired.value = false
  qrType.value = tab.value // 记录本次扫码平台，供轮询/取消使用
  stopQr()

  const startFn = tab.value === 'tx' ? api.startQQQrcode : api.startWYQrcode
  try {
    const r = await startFn()
    // 网易云 8821 降级引导: 收到 degraded 时直接切到粘贴 Cookie tab
    if (r.status === 'degraded') {
      qrError.value = '网易云已封禁网页扫码（' + (r.code || '8821') + '），请改用「粘贴 Cookie」'
      qrStatus.value = 'expired'
      qrExpired.value = true
      stopQr()
      // 自动切到粘贴 Cookie tab, 并聚焦输入框
      mode.value = 'paste'
      nextTick(() => {
        const el = document.querySelector('.paste-textarea')
        if (el) el.focus()
      })
      return
    }
    if (r.status !== 'success') {
      qrError.value = r.msg || '生成二维码失败'
      qrStatus.value = 'error'
      return
    }
    if (tab.value === 'tx') {
      // QQ: 直接用后端返回的 PNG（QQ 接口自带隐藏 token，不能用 qrcode 包二次编码）
      qrImgUrl.value = r.qrBase64
    } else {
      // 网易云: 服务器只下发 unikey 字符串，本地用 qrcode 包渲染
      qrImgUrl.value = await QRCode.toDataURL(r.qrUrl, {
        width: 200,
        margin: 0,
        color: { dark: '#1a1f36', light: '#ffffff' },
      })
    }
    qrStatus.value = 'waiting'
    startPolling()
  } catch (e) {
    qrError.value = e.message || String(e)
    qrStatus.value = 'error'
  } finally {
    qrLoading.value = false
  }
}

function startPolling() {
  stopQr()
  qrPollCount.value = 0
  const pollFn = qrType.value === 'tx' ? api.pollQQQrcode : api.pollWYQrcode
  qrPollTimer = setInterval(async () => {
    qrPollCount.value++
    try {
      const r = await pollFn()
      // 关键: 即使后端只返 status 字段没返 rc, 也显个标记, 避免调试面板空白
      qrDebug.value = r.rc || '(无rc: ' + (r.status || '?') + ')'
      qrRaw.value = r.raw || (r.msg ? r.msg.slice(0, 100) : '')
      if (r.status === 'waiting') {
        qrStatus.value = 'waiting'
      } else if (r.status === 'scanned') {
        qrStatus.value = 'scanned'
      } else if (r.status === 'expired') {
        qrStatus.value = 'expired'
        qrExpired.value = true
        stopQr()
      } else if (r.status === 'success') {
        qrStatus.value = 'success'
        stopQr()
        // 刷新登录态
        await auth.load()
      } else {
        qrStatus.value = 'error'
        qrError.value = r.msg || '轮询失败'
        stopQr()
      }
    } catch (e) {
      // 网络抖动也至少显个错 (dev 模式), 否则静默重试永远看不到
      qrDebug.value = '网络: ' + (e.message || String(e)).slice(0, 80)
    }
  }, 2000)
}

const qrStatusText = computed(() => {
  switch (qrStatus.value) {
    case 'waiting': return '等待扫码…'
    case 'scanned': return '已扫码，请在手机上点击「确认登录」'
    case 'success': return '登录成功'
    case 'expired': return '二维码已过期'
    case 'error': return '扫码失败'
    default: return ''
  }
})

const qrStatusCls = computed(() => {
  switch (qrStatus.value) {
    case 'scanned': return 'is-scanned'
    case 'success': return 'is-on'
    case 'expired': return 'is-expired'
    case 'error': return 'is-error'
    default: return 'is-waiting'
  }
})

function stopQr() {
  // 只负责清轮询计时器；不要在这里发 DELETE！否则 startQr→startPolling→stopQr 会把刚生成的 session 误删
  if (qrPollTimer) { clearInterval(qrPollTimer); qrPollTimer = null }
}

// 只有「用户显式取消」时才删服务端 session（弹窗关闭 / tab 切换 / 组件卸载）
async function cancelQr() {
  // 注意: 不在 stopQr 里调, 这就消除了 v3-v7 所有「startQr 后立即把 session 自己删掉」的隐性 bug
  if (!qrType.value) return
  if (qrStatus.value === 'success') return // 已成功就不要再 DELETE
  // QQ 已无扫码通道, 仅网易云需要释放 session
  if (qrType.value === 'tx') return
  const cancelFn = api.cancelWYQrcode
  try { await cancelFn() } catch (_) {}
}

// ===== 通用 =====
// 注意: QQ 已不存在扫码通道(官方 OAuth 改 postMessage, 服务端 fetch 拿不到 qqmusic_key)
// 故扫码逻辑仅在切到网易云(wy)时触发, 杜绝 QQ tab 误渲染网易云二维码的串台 bug
watch(tab, () => {
  input.value = ''; msg.value = ''
  if (mode.value === 'qr' && tab.value === 'wy') {
    cancelQr()  // 旧 tab 的 session 显式释放
    stopQr()
    qrImgUrl.value = ''
    qrStatus.value = 'idle'
    qrExpired.value = false
    startQr()
  }
})

function onTabChange(t) {
  tab.value = t
}

watch(() => props.visible, (v) => {
  if (v) {
    // 按平台选默认方式：QQ 用一键书签（服务端扫码拿不到完整会话），网易云用扫码（已修好）
    mode.value = tab.value === 'tx' ? 'bm' : 'qr'
    // 仅网易云在打开时自动起扫码；QQ 无扫码通道
    if (mode.value === 'qr' && tab.value === 'wy' && !tabLoggedIn.value) startQr()
  } else {
    cancelQr()  // 关闭弹窗 = 显式取消
    stopQr()
  }
})

onBeforeUnmount(() => {
  cancelQr()
  stopQr()
})

async function onSave() {
  const v = input.value.trim()
  if (!v) return
  saving.value = true
  msg.value = ''
  const payload = tab.value === 'tx' ? { tx_cookie: v } : { wy_cookie: v }
  const ok = await auth.save(payload)
  saving.value = false
  if (ok) {
    msg.value = '保存成功，已热重载音源'
    input.value = ''
  } else {
    msg.value = '保存失败，请稍后重试'
  }
  msgCls.value = ok ? 'ok' : 'err'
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
  width: 560px;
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
  display: flex; gap: 8px; margin: 18px 0 10px;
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
.mode-tabs {
  display: flex; gap: 6px; margin: 0 0 12px;
  padding: 3px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  .mode-tab {
    flex: 1; display: inline-flex; align-items: center; justify-content: center;
    gap: 5px; padding: 7px 0;
    border-radius: 8px; font-size: 12px; font-weight: 500;
    background: transparent; color: rgba(255, 255, 255, 0.7);
    transition: all 0.2s ease;
    &.is-active {
      background: rgba(255, 255, 255, 0.22);
      color: #fff;
    }
  }
}
.electron-banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  margin: 14px 0 10px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(110,156,245,0.28), rgba(198,143,227,0.28));
  border: 0.5px solid rgba(255,255,255,0.28);
  box-shadow: 0 4px 14px rgba(110,156,245,0.15);
}
.electron-banner__icon {
  font-size: 28px;
  line-height: 1;
  flex-shrink: 0;
}
.electron-banner__body {
  flex: 1;
  min-width: 0;
}
.electron-banner__title {
  font-size: 13px;
  font-weight: 600;
  color: #fff;
  margin-bottom: 2px;
}
.electron-banner__sub {
  font-size: 11px;
  color: rgba(255,255,255,0.78);
  line-height: 1.4;
}
.electron-banner__btn {
  flex-shrink: 0;
  padding: 8px 14px;
  font-size: 12px;
  font-weight: 600;
}
.electron-banner-msg {
  font-size: 11px;
  margin: -6px 0 10px;
  padding: 6px 12px;
  border-radius: 6px;
  background: rgba(255,255,255,0.1);
  color: rgba(255,255,255,0.85);
  &.is-success { background: rgba(80,200,130,0.22); color: #b6f5d0; }
  &.is-error   { background: rgba(220,90,90,0.22); color: #ffd6d6; }
}
.status {
  display: flex; align-items: center; gap: 8px;
  font-size: 12px; padding: 8px 12px; border-radius: 10px; margin-bottom: 14px;
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  &.is-on { background: rgba(80, 200, 130, 0.22); color: #b6f5d0; .dot { background: #4fd98a; } }
  &.is-off { background: rgba(255, 255, 255, 0.12); color: rgba(255, 255, 255, 0.75); .dot { background: #ffcf6b; } }
  .status__clear {
    margin-left: auto;
    flex-shrink: 0;
    padding: 4px 12px;
    font-size: 11px;
  }
}
.panel { margin-top: 6px; }

// 扫码
.panel-qr { padding: 6px 0 4px; }
.qr-loading {
  display: flex; flex-direction: column; align-items: center; gap: 12px;
  padding: 40px 0; color: rgba(255, 255, 255, 0.7); font-size: 13px;
  .spinner {
    width: 28px; height: 28px; border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.2);
    border-top-color: #8fb6ff;
    animation: spin 0.8s linear infinite;
  }
}
@keyframes spin { to { transform: rotate(360deg); } }
.qr-container { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.qr-img-wrap {
  width: 180px; height: 180px;
  background: #fff; border-radius: 12px;
  padding: 8px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  display: flex; align-items: center; justify-content: center;
}
.qr-img { width: 100%; height: 100%; display: block; }
.qr-status {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; border-radius: 999px; font-size: 12px;
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  &.is-waiting { background: rgba(255, 255, 255, 0.12); color: rgba(255, 255, 255, 0.8); .dot { background: #ffd98a; } }
  &.is-scanned { background: rgba(143, 182, 255, 0.2); color: #b6d4ff; .dot { background: #8fb6ff; } }
  &.is-on { background: rgba(80, 200, 130, 0.22); color: #b6f5d0; .dot { background: #4fd98a; } }
  &.is-expired { background: rgba(255, 159, 159, 0.2); color: #ffb6b6; .dot { background: #ff9b9b; } }
  &.is-error { background: rgba(255, 207, 107, 0.2); color: #ffe4a8; .dot { background: #ffcf6b; } }
}
.qr-hint { font-size: 12px; color: rgba(255, 255, 255, 0.65); text-align: center; margin: 4px 0 0; }
.qr-debug { font-size: 11px; color: rgba(255, 160, 122, 0.85); text-align: center; margin: 4px 0 0; font-family: ui-monospace, monospace; word-break: break-all; }
.qr-debug--raw { color: rgba(180, 200, 220, 0.8); font-size: 10.5px; line-height: 1.5; max-width: 360px; }
.qr-error {
  padding: 16px; text-align: center;
  background: rgba(255, 207, 107, 0.12);
  border-radius: 10px;
  p { font-size: 12px; color: rgba(255, 255, 255, 0.85); margin: 0 0 12px; line-height: 1.6; }
}

// 网易云扫码风控提示横幅
.wy-notice {
  margin: 12px 4px 16px;
  padding: 10px 12px;
  background: rgba(255, 167, 38, 0.14);
  border: 1px solid rgba(255, 167, 38, 0.35);
  border-radius: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.85);
  line-height: 1.6;
  text-align: left;
  .link {
    display: inline;
    padding: 0 4px;
    background: transparent;
    border: none;
    color: #6BA0FA;
    font-size: 12px;
    font-weight: 600;
    text-decoration: underline;
    cursor: pointer;
    &:hover { color: #4F8EF7; }
  }
}
.qr-success {
  display: flex; flex-direction: column; align-items: center; gap: 14px;
  padding: 30px 0;
  .check {
    width: 80px; height: 80px; border-radius: 50%;
    background: linear-gradient(135deg, #4fd98a, #2db46d);
    display: flex; align-items: center; justify-content: center;
    color: #fff;
  }
  p { font-size: 14px; color: rgba(255, 255, 255, 0.9); margin: 0; }
}

// 书签
.panel-bm { display: flex; flex-direction: column; gap: 14px; }
// Electron 一键登录高亮按钮
.bm-auto {
  padding: 14px 16px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(79, 142, 247, 0.18), rgba(184, 154, 229, 0.18));
  border: 0.5px solid rgba(79, 142, 247, 0.35);
  margin-bottom: 4px;
  .btn--block { width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
  .bm-auto-hint { margin: 8px 0 0; font-size: 11.5px; color: rgba(255, 255, 255, 0.7); line-height: 1.6; text-align: center; }
  .bm-auto-msg { margin: 8px 0 0; padding: 8px 10px; border-radius: 6px; font-size: 12px; }
  .bm-auto-msg.ok { background: rgba(80, 200, 120, 0.18); color: #b6f5d0; }
  .bm-auto-msg.err { background: rgba(255, 107, 107, 0.18); color: #ffb6b6; }
}
.bm-step {
  display: flex; gap: 12px; align-items: flex-start;
  font-size: 12px; color: rgba(255, 255, 255, 0.85); line-height: 1.6;
  p { margin: 0; }
  code { background: rgba(255, 255, 255, 0.16); padding: 1px 5px; border-radius: 4px; font-size: 11px; }
}
.bm-num {
  width: 22px; height: 22px; border-radius: 50%;
  background: linear-gradient(135deg, #4F8EF7, #B89AE5);
  color: #fff; font-size: 12px; font-weight: 600;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; margin-top: 1px;
}
.bm-body { flex: 1; }
.bm-tip { font-size: 11px; color: rgba(255, 255, 255, 0.55); margin-top: 6px; }
.bm-copied { font-size: 12px; color: #b8f0c2; margin: 8px 0 0; padding: 6px 10px; background: rgba(80, 200, 120, 0.18); border: 1px solid rgba(80, 200, 120, 0.35); border-radius: 6px; }
.bookmarklet-link {
  display: inline-block; margin-top: 8px;
  padding: 8px 14px; border-radius: 999px;
  background: linear-gradient(135deg, #4F8EF7, #B89AE5);
  color: #fff !important; font-size: 13px; font-weight: 500;
  cursor: grab;
  &:hover { transform: translateY(-1px); }
  &:active { cursor: grabbing; }
}
.bm-tip-block {
  margin-top: 4px; padding: 10px 12px;
  background: rgba(255, 255, 255, 0.08); border-radius: 10px;
  font-size: 11px; color: rgba(255, 255, 255, 0.65); line-height: 1.8;
  p { margin: 0; }
  code { background: rgba(255, 255, 255, 0.16); padding: 1px 5px; border-radius: 4px; font-size: 11px; }
}

// 粘贴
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
.btn--sm { padding: 6px 14px; font-size: 12px; }
.btn--primary { background: linear-gradient(135deg, #4F8EF7, #B89AE5); color: #fff; }
.btn--ghost { background: rgba(255, 255, 255, 0.12); color: rgba(255, 255, 255, 0.85); }
.msg { font-size: 12px; margin: 10px 0 0; text-align: right; }
.msg.ok { color: #9ff0c0; }
.msg.err { color: #ff9b9b; }

.modal-fade-enter-active, .modal-fade-leave-active { transition: opacity 0.22s ease; }
.modal-fade-enter-from, .modal-fade-leave-to { opacity: 0; }
</style>
