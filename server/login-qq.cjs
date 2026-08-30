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

// 把 fetch 响应的所有 Set-Cookie 头收集成一个 name=value 字符串（保留 path/expires 等不要）
// 关键: ptqrlogin 接口要求后续请求带这些 cookie, 否则服务端会判 session 已失效
function collectCookieJar(res) {
  const all = []
  try { all.push(...(res.headers.getSetCookie ? res.headers.getSetCookie() : [])) } catch {}
  // 兜底：万一 node 版本没有 getSetCookie, 用 get('set-cookie') 拿字符串手工拆
  if (!all.length) {
    const raw = res.headers.get('set-cookie') || ''
    raw.split(/,(?=[^;]+=[^;]+)/).forEach((s) => all.push(s))
  }
  const seen = new Set()
  const parts = []
  for (const sc of all) {
    if (!sc) continue
    const m = sc.trim().match(/^([^=]+)=([^;]*)/)
    if (!m) continue
    const k = m[1].trim()
    const v = decodeURIComponent(m[2])
    if (seen.has(k)) continue
    seen.add(k)
    parts.push(`${k}=${v}`)
  }
  return parts.join('; ')
}

// ptqrtoken 算法（QQ 客户端必须，基于 qrsig 用 hash33 计算）
// 注意：QQ 接口只下发 qrsig cookie，没有 ptqrtoken cookie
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
  // 1) 访问 xlogin 拿 login_sig (cookie: pt_login_sig)
  const xloginUrl = `${QR_API.xlogin}?appid=${APPID}&daid=${DAID}&pt_no_onekey=1&s_url=${encodeURIComponent(S_URL)}`
  const xloginRes = await fetch(xloginUrl, {
    redirect: 'manual',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': 'https://y.qq.com/',
    },
  })
  const xloginSetCookie = xloginRes.headers.getSetCookie ? xloginRes.headers.getSetCookie() : []
  const xloginSetHeader = xloginRes.headers.get('set-cookie') || ''
  const loginSig = (() => {
    for (const sc of xloginSetCookie) {
      const v = pickFromCookieHeader(sc, 'pt_login_sig')
      if (v) return v
    }
    return pickFromCookieHeader(xloginSetHeader, 'pt_login_sig')
  })()

  if (!loginSig) {
    throw new Error('未能获取 QQ 登录会话标识(loginSig 缺失)，可能是风控拦截。请先在浏览器登录一次 y.qq.com 再来扫码')
  }

  // 2) 访问 ptqrshow 拿 qrcode (Set-Cookie: qrsig)
  // t 参数必须带随机小数, 让 QQ 每次返回不同 QR 二进制流
  const showUrl = `${QR_API.show}?appid=${APPID}&e=2&l=M&s=3&d=72&v=4&t=0.${Date.now()}&daid=${DAID}`
  const showRes = await fetch(showUrl, {
    redirect: 'manual',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': 'https://y.qq.com/',
    },
  })
  const showSetCookie = showRes.headers.getSetCookie ? showRes.headers.getSetCookie() : []
  const showSetHeader = showRes.headers.get('set-cookie') || ''
  // QQ 实际下发的是 qrsig, ptqrtoken = hash33(qrsig) 本地计算
  const qrsig = (() => {
    for (const sc of showSetCookie) {
      const v = pickFromCookieHeader(sc, 'qrsig')
      if (v) return v
    }
    return pickFromCookieHeader(showSetHeader, 'qrsig')
  })()
  if (!qrsig) {
    throw new Error('未能获取 QQ 二维码标识(qrsig 缺失)，可能是风控拦截。请稍候重试')
  }
  const ptqrtokenValue = ptqrtoken(qrsig)

  // 3) 把 ptqrshow 接口返回的 PNG 图片**原封不动** base64 编码给前端
  //    关键: 这个 PNG 图片本身就是 QQ 生成的可扫码内容, 不允许客户端用 qrcode 包二次编码 (会丢隐藏 token)
  const pngBuffer = Buffer.from(await showRes.arrayBuffer())
  const contentType = showRes.headers.get('content-type') || 'image/png'
  if (!pngBuffer.length || !contentType.includes('image')) {
    throw new Error('QQ 接口未返回二维码图片 (content-type=' + contentType + ', len=' + pngBuffer.length + ')')
  }
  const qrBase64 = `data:${contentType};base64,${pngBuffer.toString('base64')}`

  // 4) 关键: 合并 xlogin + ptqrshow 两次响应的 Set-Cookie, 作为 ptqrlogin 轮询时的 Cookie 头
  //    不带 cookie → QQ 服务端立即判 session 失效 (retcode=68)，二维码 3 秒就过期
  const cookieJar = collectCookieJar(xloginRes) + '; ' + collectCookieJar(showRes)
  // 兜底: 即便上面 collect 没拿到, 用 xlogin/loginSig + show/qrsig 强制补上
  const forced = []
  if (!/pt_login_sig=/.test(cookieJar)) forced.push(`pt_login_sig=${loginSig}`)
  if (!/qrsig=/.test(cookieJar)) forced.push(`qrsig=${qrsig}`)
  const finalCookies = (forced.length ? forced.join('; ') + '; ' : '') + cookieJar.replace(/;\s*$/, '')

  return {
    loginSig,
    qrsig,
    ptqrtokenValue,
    qrBase64,
    cookies: finalCookies,
    createdAt: Date.now(),
  }
}

async function poll(session) {
  if (!session) return { status: 'expired', msg: '会话已过期' }
  if (Date.now() - (session.createdAt || 0) > 180 * 1000) {
    return { status: 'expired', msg: '二维码已超时，请刷新' }
  }

  // ptqrtoken = hash33(qrsig) 本地算
  // 关键: 必须把 xlogin + ptqrshow 两个响应的 cookie (含 pt_login_sig/qrsig) 一并带上,
  //       否则 QQ 服务端判 session 失效 → retcode=68 → 「二维码已失效」
  const pollUrl = `${QR_API.poll}?u1=${encodeURIComponent(S_URL)}&ptqrtoken=${ptqrtoken(session.qrsig)}&login_sig=${session.loginSig}&pt_uistyle=40&appid=${APPID}&daid=${DAID}&s_url=${encodeURIComponent(S_URL)}&low_login=0`
  const r = await fetch(pollUrl, {
    redirect: 'manual',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Cookie': session.cookies || `pt_login_sig=${session.loginSig}; qrsig=${session.qrsig}`,
    },
  })
  const text = (await r.text()).trim()

  const result = parsePtuiCB(text)
  if (!result) return { status: 'error', rc: 'PARSE_FAIL', msg: '无法解析 QQ 接口响应: ' + text.slice(0, 120) }

  // QQ ptlogin 轮询 retcode 表（lyswhut/lx-music-desktop LoginQR 同款协议）：
  //   0/65  → 等待扫码
  //   67    → 已扫码，待手机上点确认
  //   66    → 登录成功 (redirectUrl 不为空)
  //   68    → 二维码已失效
  //   7     → 参数错误 (多为 cookie 没带 / IP 风控)
  switch (result.retcode) {
    case '0':
    case '65':
      return { status: 'waiting', rc: result.retcode, msg: '等待扫码' }
    case '67':
      return { status: 'scanned', rc: result.retcode, msg: '已扫码，请在手机上点击「确认登录」' }
    case '66':
    case '0_login': // 一些旧客户端兼容值
      if (!result.redirectUrl) {
        return { status: 'error', rc: result.retcode, msg: 'QQ 返回成功但无 redirectUrl: ' + text.slice(0, 120) }
      }
      {
        const cookie = await fetchFinalCookie(result.redirectUrl, session)
        if (!cookie) return { status: 'error', rc: result.retcode, msg: '未能提取 QQ 登录 Cookie (可能风控拦截 redirect)' }
        return { status: 'success', rc: result.retcode, cookie, msg: '登录成功' }
      }
    case '68':
      return { status: 'expired', rc: result.retcode, msg: '二维码已失效' }
    default:
      // 兜底：按 msg 文案再判一次（不同 QQ 客户端文案偶有差异）
      if (/已扫描/.test(result.msg)) return { status: 'scanned', rc: result.retcode, msg: result.msg }
      if (/未失效|未使用|等待扫码/.test(result.msg)) return { status: 'waiting', rc: result.retcode, msg: result.msg }
      if (/登录成功/.test(result.msg) && result.redirectUrl) {
        const cookie = await fetchFinalCookie(result.redirectUrl, session)
        if (!cookie) return { status: 'error', rc: result.retcode, msg: '未能提取 QQ 登录 Cookie' }
        return { status: 'success', rc: result.retcode, cookie, msg: result.msg }
      }
      if (/已失效|已超时/.test(result.msg)) return { status: 'expired', rc: result.retcode, msg: result.msg }
      return { status: 'error', rc: result.retcode, msg: result.msg + ' (retcode=' + result.retcode + ')' }
  }
}

async function fetchFinalCookie(redirectUrl, session) {
  // 用 redirect:follow 让 node 自动跟随所有 302, 最后看响应头里的 Set-Cookie
  // 由于 qq 登录 redirect 会经过多个域名(y.qq.com), 需要聚合所有 set-cookie
  const r = await fetch(redirectUrl, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': 'https://y.qq.com/',
      // 带上 xlogin 给的 pt_login_sig, QQ portal 页面会基于它发 qqmusic_key 等登录 cookie
      ...(session && session.cookies ? { 'Cookie': session.cookies } : {}),
    },
  })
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
