/**
 * HanLi Radio — QQ 音乐扫码登录（基于官方 web 端 ptlogin2 接口）
 * 流程：
 *   1) start(): 访问 xlogin 拉 login_sig, 访问 ptqrshow 拉 ptqrtoken, 返回 session 标识
 *   2) poll():  轮询 ptqrlogin, 根据 ptuiCB 文本返回状态 (waiting/scanned/expired/success)
 *   3) 成功后跟随 redirect URL 拿 Set-Cookie, 提取关键字段, 拼成 cookie 字符串
 *
 * 参考: lyswhut/lx-music-desktop LoginQR 模块
 */
const QR_API = {
  xlogin: 'https://xui.ptlogin2.qq.com/cgi-bin/xlogin',
  show: 'https://ssl.ptlogin2.qq.com/ptqrshow',
  poll: 'https://ssl.ptlogin2.qq.com/ptqrlogin',
}
const APPID = '716027609'
const DAID = '384'
const S_URL = 'https://y.qq.com/portal.html'

// ptqrtoken 算法（QQ 客户端必须）
function ptqrtoken(s) {
  if (!s) return '0'
  let h = 0
  for (let i = 0; i < s.length; i++) {
    h = (h + ((h << 5) & 0x7fffffff) + s.charCodeAt(i)) & 0x7fffffff
  }
  return String(h)
}

// 解析 ptuiCB('retcode','unknown','url','msg', 'nickname')
function parsePtuiCB(text) {
  const m = text.match(/ptuiCB\('([^']*)','([^']*)','([^']*)','([^']*)'/)
  if (!m) return null
  return { retcode: m[1], unknown: m[2], redirectUrl: m[3], msg: m[4] }
}

// 从 Set-Cookie 字符串数组里提取 name=value
function extractCookies(setCookieArr, keys) {
  const out = {}
  for (const sc of setCookieArr) {
    if (!sc) continue
    // 一个 set-cookie 头可能是多个 cookie（逗号分隔），但通常 node fetch 拆分了
    for (const part of sc.split(/, (?=[^ ]+=)/)) {
      const m = part.trim().match(/^([^=]+)=([^;]*)/)
      if (m && keys.includes(m[1])) out[m[1]] = decodeURIComponent(m[2])
    }
  }
  return out
}

// 头部值提取（从 set-cookie 字符串里抠出指定字段）
function pickFromCookieHeader(setCookieStr, key) {
  const re = new RegExp(`(?:^|;\\s*|,\\s*)${key}=([^;,\\s]*)`)
  const m = setCookieStr.match(re)
  return m ? decodeURIComponent(m[1]) : ''
}

async function start() {
  // 1) 访问 xlogin 拿 login_sig
  const xloginUrl = `${QR_API.xlogin}?appid=${APPID}&daid=${DAID}&pt_no_onekey=1&s_url=${encodeURIComponent(S_URL)}`
  const xloginRes = await fetch(xloginUrl, { redirect: 'manual' })
  const xloginSetCookie = xloginRes.headers.getSetCookie ? xloginRes.headers.getSetCookie() : []
  const xloginSetHeader = xloginRes.headers.get('set-cookie') || ''
  const loginSig = (() => {
    for (const sc of xloginSetCookie) {
      const v = pickFromCookieHeader(sc, 'pt_login_sig')
      if (v) return v
    }
    return pickFromCookieHeader(xloginSetHeader, 'pt_login_sig')
  })()

  // 2) 访问 ptqrshow 拿 ptqrtoken
  const showUrl = `${QR_API.show}?appid=${APPID}&e=2&l=M&s=3&d=72&v=4&t=0.${Date.now()}&daid=${DAID}`
  const showRes = await fetch(showUrl, { redirect: 'manual' })
  const showSetCookie = showRes.headers.getSetCookie ? showRes.headers.getSetCookie() : []
  const showSetHeader = showRes.headers.get('set-cookie') || ''
  const ptqrtokenRaw = (() => {
    for (const sc of showSetCookie) {
      const v = pickFromCookieHeader(sc, 'ptqrtoken')
      if (v) return v
    }
    return pickFromCookieHeader(showSetHeader, 'ptqrtoken')
  })()

  if (!loginSig || !ptqrtokenRaw) {
    throw new Error('未能获取 QQ 登录会话标识(loginSig/ptqrtoken 缺失)，可能是网络或接口变更')
  }

  // 二维码内容（前端用 qrcode 包渲染成图片）
  const qrUrl = showUrl

  return { loginSig, ptqrtokenRaw, qrUrl, createdAt: Date.now() }
}

async function poll(session) {
  if (!session) return { status: 'expired', msg: '会话已过期' }
  if (Date.now() - (session.createdAt || 0) > 180 * 1000) {
    return { status: 'expired', msg: '二维码已超时，请刷新' }
  }

  const pollUrl = `${QR_API.poll}?u1=${encodeURIComponent(S_URL)}&ptqrtoken=${ptqrtoken(session.ptqrtokenRaw)}&login_sig=${session.loginSig}&pt_uistyle=40&appid=${APPID}&daid=${DAID}&s_url=${encodeURIComponent(S_URL)}&low_login=0`
  const r = await fetch(pollUrl, { redirect: 'manual' })
  const text = (await r.text()).trim()

  const result = parsePtuiCB(text)
  if (!result) return { status: 'error', msg: '无法解析 QQ 接口响应: ' + text.slice(0, 120) }

  if (result.retcode === '0') {
    if (/已扫描/.test(result.msg)) return { status: 'scanned', msg: result.msg }
    if (/未失效|未使用/.test(result.msg)) return { status: 'waiting', msg: result.msg }
    if (/登录成功/.test(result.msg) && result.redirectUrl) {
      // 跟随 redirect 拿最终 cookie
      const cookie = await fetchFinalCookie(result.redirectUrl)
      if (!cookie) return { status: 'error', msg: '未能提取 QQ 登录 Cookie' }
      return { status: 'success', cookie, msg: result.msg }
    }
  }
  if (/已失效/.test(result.msg)) return { status: 'expired', msg: result.msg }
  return { status: 'error', msg: result.msg + ' (retcode=' + result.retcode + ')' }
}

async function fetchFinalCookie(redirectUrl) {
  // 用 redirect:follow 让 node 自动跟随所有 302, 最后看响应头里的 Set-Cookie
  // 由于 qq 登录 redirect 会经过多个域名(y.qq.com), 需要聚合所有 set-cookie
  const r = await fetch(redirectUrl, { redirect: 'follow' })
  const setCookies = r.headers.getSetCookie ? r.headers.getSetCookie() : []

  // 全部 set-cookie 拼接成一个字符串，统一抠字段
  const all = setCookies.join('\n')
  const KEYS = ['uin','qqmusic_key','qqmusic_uin','qm_keyst','qqmusic_fromtag','ts_uid','psrf_qqaccess_token','psrf_qqopenid','psrf_qqrefresh_token','wxopenid']
  const parts = []
  const seen = new Set()
  for (const k of KEYS) {
    const v = pickFromCookieHeader(all, k)
    if (v && !seen.has(k)) { parts.push(`${k}=${v}`); seen.add(k) }
  }
  return parts.join('; ')
}

module.exports = { start, poll }
