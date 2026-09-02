/**
 * HanLi Radio — QQ 音乐扫码登录（基于官方 web 端 ptlogin2 接口）
 * 流程：
 *   1) start(): 访问 xlogin 拉 login_sig, 访问 ptqrshow 拉 ptqrtoken, 返回 session 标识
 *   2) poll():  轮询 ptqrlogin, 根据 ptuiCB 文本返回状态 (waiting/scanned/expired/success)
 *   3) 成功后跟随 redirect URL 拿 Set-Cookie, 提取关键字段, 拼成 cookie 字符串
 *
 * 参考: lyswhut/lx-music-desktop LoginQR 模块
 */
// APPID/DAID 来自 Rain120/qq-music-api 的最新版: appid=716027609 (QQ音乐 web),
// daid=383 是配 QQ音乐 用的; pt_3rd_aid=100497308 是普通 web QQ 的 appid, 作为第三方登录标识.
const QR_API = {
  xlogin: 'https://xui.ptlogin2.qq.com/cgi-bin/xlogin',
  show: 'https://ssl.ptlogin2.qq.com/ptqrshow',
  poll: 'https://ssl.ptlogin2.qq.com/ptqrlogin',
}
const APPID = '716027609'
const DAID = '383'
const PT_3RD_AID = '100497308'
// ptqrlogin 调用的入口 URL：必须是 graph.qq.com 的 OAuth 跳转, 而不是 y.qq.com/portal.html.
// 用错 QQ 会直接判 session 错 (retcode=68).
const S_URL_QR = 'https://graph.qq.com/oauth2.0/login_jump'
// 最终 fetchFinalCookie 跟随 redirect 落到的目标 (y.qq.com, 用于设置 qqmusic_key 等)
const S_URL_FINAL = 'https://y.qq.com/portal.html'
// 统一 UA（fetchFinalCookie 多跳 + 主动交换都用它）
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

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
  const xloginUrl = `${QR_API.xlogin}?appid=${APPID}&daid=${DAID}&pt_no_onekey=1&s_url=${encodeURIComponent(S_URL_FINAL)}`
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
  //    关键: 必须带 pt_3rd_aid=100497308, QQ 服务端以此关联第三方登录 session
  //    漏这个参数 → poll 拿到 retcode=68 → 二维码 3 秒就过期
  const showUrl = `${QR_API.show}?appid=${APPID}&e=2&l=M&s=3&d=72&v=4&t=0.${Date.now()}&daid=${DAID}&pt_3rd_aid=${PT_3RD_AID}`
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
  // 关键参数（缺一就会 retcode=68）：
  //   - u1 必须用 https://graph.qq.com/oauth2.0/login_jump (QQ 互联 OAuth, 不是 y.qq.com/portal.html)
  //   - pt_3rd_aid=100497308 (与 ptqrshow 对应)
  //   - has_onekey=1 (让 QQ 走第三方 OAuth 流程, 否则会走错流程判失败)
  //   - cookie 头必须包含 xlogin(pt_login_sig) + ptqrshow(qrsig) 的所有 set-cookie
  const pollUrl = `${QR_API.poll}?u1=${encodeURIComponent(S_URL_QR)}&ptqrtoken=${ptqrtoken(session.qrsig)}&login_sig=${session.loginSig}&pt_uistyle=40&appid=${APPID}&daid=${DAID}&pt_3rd_aid=${PT_3RD_AID}&has_onekey=1&from_ui=1&ptlang=2052&js_type=1&js_ver=20102616&s_url=${encodeURIComponent(S_URL_FINAL)}&low_login=0`
  const r = await fetch(pollUrl, {
    redirect: 'manual',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Cookie': session.cookies || `pt_login_sig=${session.loginSig}; qrsig=${session.qrsig}`,
    },
  })
  const text = (await r.text()).trim()

  // 暴露原始响应文本, 调试用 (前端 dev 模式展示, 截图就能看出来)
  const _raw = text.length > 220 ? text.slice(0, 220) + '…' : text

  const result = parsePtuiCB(text)
  if (!result) return { status: 'error', rc: 'PARSE_FAIL', msg: '无法解析 QQ 接口响应: ' + _raw, raw: _raw }

  // QQ ptlogin2 真实 retcode 表 (基于 scienjus.com + sandbox 实测修正):
  //   66 → 等待扫码 (msg:「二维码未失效」)
  //   67 → 已扫描, 待用户手机上点「确认登录」(msg:「二维码认证中」)
  //   65 → 二维码已失效 (msg:「二维码已失效」)
  //   0  → 登录成功 (redirectUrl 非空, 用作 fetchFinalCookie 入口)
  //   7  → 参数错误 / IP 风控
  switch (result.retcode) {
    case '66':
      return { status: 'waiting', rc: result.retcode, msg: '等待扫码', raw: _raw }
    case '67':
      return { status: 'scanned', rc: result.retcode, msg: '已扫码，请在手机上点击「确认登录」', raw: _raw }
    case '65':
      return { status: 'expired', rc: result.retcode, msg: '二维码已失效', raw: _raw }
    case '0':
      if (!result.redirectUrl) {
        return { status: 'error', rc: result.retcode, msg: 'QQ 返回成功但无 redirectUrl: ' + _raw, raw: _raw }
      }
      {
        const cookie = await fetchFinalCookie(result.redirectUrl, session)
        if (!cookie) return { status: 'error', rc: result.retcode, msg: '未能提取 QQ 登录 Cookie (可能风控拦截 redirect)', raw: _raw }
        return { status: 'success', rc: result.retcode, cookie, msg: '登录成功', raw: _raw }
      }
    default:
      // 兜底: 按 msg 文案再判一次, 不同客户端文案偶有差异
      if (/二维码未失效|等待扫码/.test(result.msg)) return { status: 'waiting', rc: result.retcode, msg: result.msg, raw: _raw }
      if (/二维码认证中|已扫描/.test(result.msg)) return { status: 'scanned', rc: result.retcode, msg: result.msg, raw: _raw }
      if (/二维码已失效|已超时/.test(result.msg)) return { status: 'expired', rc: result.retcode, msg: result.msg, raw: _raw }
      if (/登录成功/.test(result.msg) && result.redirectUrl) {
        const cookie = await fetchFinalCookie(result.redirectUrl, session)
        if (!cookie) return { status: 'error', rc: result.retcode, msg: '未能提取 QQ 登录 Cookie', raw: _raw }
        return { status: 'success', rc: result.retcode, cookie, msg: result.msg, raw: _raw }
      }
      return { status: 'error', rc: result.retcode, msg: result.msg + ' (retcode=' + result.retcode + ')', raw: _raw }
  }
}

// 关键: check_sig 中转页 → graph.qq.com/oauth2.0/login_jump → y.qq.com 多跳
//       每跳可能带不同 domain 的 Set-Cookie (graph.qq.com 上的 p_skey / p_uin / pt4_token /
//       y.qq.com 上的 qqmusic_key / qm_keyst / uin / qqmusic_uin / qqmusic_fromtag), 必须逐跳聚合
//       用 redirect: 'manual' 自己跳, 每跳保存 cookie + 抠字段, 比 redirect: 'follow' 鲁棒
const FINAL_COOKIE_KEYS = [
  // 来自 y.qq.com (QQ 音乐 web 登录态)
  'uin', 'qqmusic_key', 'qqmusic_uin', 'qm_keyst', 'qqmusic_fromtag', 'ts_uid',
  // 来自 graph.qq.com (跨域 OAuth 授权态, 部分 API 需要)
  'p_uin', 'p_skey', 'pt4_token', 'pt2gguin', 'g_tk',
  // 来自 y.qq.com (登录态扩展)
  'psrf_qqaccess_token', 'psrf_qqopenid', 'psrf_qqrefresh_token', 'wxopenid',
]

async function fetchFinalCookie(redirectUrl, session) {
  let url = redirectUrl
  let jar = session && session.cookies ? session.cookies : ''  // 已收集 cookie 串
  const parts = []
  const seen = new Set()
  let hopsLeft = 12
  let capturedCode = ''
  console.log(`[qq-fetch] START redirectUrl=${String(redirectUrl).slice(0, 160)}`)

  while (url && hopsLeft-- > 0) {
    let r
    try {
      r = await fetch(url, {
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Referer': url.includes('y.qq.com') ? 'https://y.qq.com/' : 'https://graph.qq.com/',
          ...(jar ? { 'Cookie': jar } : {}),
        },
      })
    } catch (e) {
      console.log(`[qq-fetch] hop error: ${e.message}`)
      // 网络异常, 跳出循环(已拿多少就多少)
      break
    }
    // 把这一跳响应里的 Set-Cookie 加到 jar, 给下一跳用
    const setCookies = r.headers.getSetCookie ? r.headers.getSetCookie() : []
    const setCookieStr = setCookies.length
      ? setCookies.join(', ')
      : (r.headers.get('set-cookie') || '')
    if (setCookieStr) {
      jar = [jar, setCookieStr].filter(Boolean).join('; ')
    }
    // 抓 OAuth code（后续可用于主动交换 y.qq.com 会话）
    try {
      const _u = new URL(url)
      const _c = _u.searchParams.get('code') || _u.searchParams.get('sig') || _u.searchParams.get('pt_sig') || _u.searchParams.get('auth_code')
      if (_c) capturedCode = _c
    } catch {}

    // 诊断：每跳打印 status + 域名 + Set-Cookie 数量 + 抠到的关键字段
    const scCount = setCookies.length || (setCookieStr ? 1 : 0)
    const host = (() => { try { return new URL(url).host } catch { return '?' } })()
    const hitKeys = []
    for (const k of FINAL_COOKIE_KEYS) {
      if (seen.has(k)) continue
      const v = pickFromCookieHeader(setCookieStr, k) || pickFromCookieHeader(jar, k)
      if (v) hitKeys.push(k)
    }
    const _scPreview = setCookieStr.replace(/, /g, ' | ').slice(0, 260)
    console.log(
      `[qq-fetch] hop${12 - hopsLeft} status=${r.status} host=${host} setCookieCount=${scCount} ` +
      `newKeys=[${hitKeys.join(',')}] sc="${_scPreview}" -> ${url.slice(0, 90)}`
    )

    // 抠该跳 Set-Cookie + 当前 jar 已有 cookie 中的关键字段
    for (const k of FINAL_COOKIE_KEYS) {
      if (seen.has(k)) continue
      const v = pickFromCookieHeader(setCookieStr, k) || pickFromCookieHeader(jar, k)
      if (v) { parts.push(`${k}=${v}`); seen.add(k) }
    }

    // 找下一跳 Location；没有则看是不是 JS/meta/form 跳转（QQ 常见 200 + 页面内 top.location 等）
    const loc = r.headers.get('location') || r.headers.get('Location')
    let nextBody = ''
    if (!loc) {
      if (r.status === 200) {
        try {
          nextBody = await r.text()
          // 1) JS 跳转: top/window/parent/document.location.* = 'url'
          const _m1 = nextBody.match(/(?:window|top|parent|document|self|frames?\.top)\.location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/i)
          // 2) window.location.replace / assign / open
          const _m2a = _m1 ? null : nextBody.match(/\.location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/)
          // 3) form action: <form ... action='url' ...>(自动提交场景)
          const _m3 = nextBody.match(/<form[^>]*\saction=["']([^"'>]+)["']/i)
          // 4) meta refresh: <meta http-equiv=refresh content='0;url=...'>
          const _m4 = nextBody.match(/<meta[^>]+http-equiv=["']?refresh["']?[^>]+url=([^>"'\s;]+)/i)
          // 5) location.replace 直接调用
          const _m5 = nextBody.match(/location\.replace\s*\(\s*['"]([^'"]+)['"]/)
          let bodyRedirect = ''
          if (_m1) bodyRedirect = _m1[1]
          else if (_m2a) bodyRedirect = _m2a[1]
          else if (_m4) bodyRedirect = _m4[1]
          else if (_m5) bodyRedirect = _m5[1]
          else if (_m3) bodyRedirect = _m3[1]  // form 暂存备用
          // body 兜底再扫一次, 把 OAuth code 从 form 隐藏域 / window.__qtmeta 里抠出来
          try {
            const _hm = nextBody.match(/<input[^>]+name=["']code["'][^>]+value=["']([^"']+)["']/i)
            const _hm2 = !_hm && nextBody.match(/<input[^>]+value=["']([^"']+)["'][^>]+name=["']code["']/i)
            if (_hm && !capturedCode) capturedCode = _hm[1]
            else if (_hm2 && !capturedCode) capturedCode = _hm2[1]
          } catch {}
          if (bodyRedirect) {
            console.log(`[qq-fetch] hop${12 - hopsLeft} 200 body-redirect (form=${!!_m3}) -> ${bodyRedirect.slice(0, 90)}`)
            url = bodyRedirect.startsWith('http') ? bodyRedirect : new URL(bodyRedirect, url).toString()
            continue
          }
        } catch {}
      }
      // 诊断: chain end 时把残留 body dump 出来, 看清真实跳转写法
      if (nextBody && nextBody.length) {
        const _dump = nextBody.replace(/\s+/g, ' ').slice(0, 1500)
        console.log(`[qq-fetch] chain-end bodyDump(len=${nextBody.length}) <<<${_dump}>>>`)
      } else {
        console.log(`[qq-fetch] chain end: no Location (final URL: ${url.slice(0, 90)})`)
      }
      break
    }
    url = loc.startsWith('http') ? loc : new URL(loc, url).toString()
  }

  // 兜底：如果没拿到 y.qq.com 的关键 cookie (qqmusic_key/qm_keyst/uin/qqmusic_uin)，
  // 显式访问 y.qq.com/portal/profile.html 触发 OAuth 验证 + Set-Cookie。
  // 适用场景：redirect 链根本没跳到 y.qq.com（停在 graph.qq.com），
  // 这种情况下 y.qq.com 的 session 凭证根本就没被 Set-Cookie 出来。
  const gotYq = ['qqmusic_key', 'qm_keyst', 'uin', 'qqmusic_uin'].some((k) => seen.has(k))
  console.log(`[qq-fetch] after-chain gotYq=${gotYq} capturedCode=${capturedCode ? 'yes' : 'no'} keys=[${[...seen].join(',')}]`)

  // 尝试 1: 主动走 graph.qq.com/oauth2.0/login_jump 把 OAuth code 换成 y.qq.com 会话
  if (!gotYq && capturedCode) {
    const exch = `https://graph.qq.com/oauth2.0/login_jump?appid=${APPID}&daid=${DAID}&pt_3rd_aid=${PT_3RD_AID}&u1=${encodeURIComponent(S_URL_FINAL)}&code=${encodeURIComponent(capturedCode)}`
    console.log(`[qq-fetch] exchange#1 login_jump (code=${capturedCode.slice(0, 12)}...)`)
    try {
      const er = await fetch(exch, { redirect: 'manual', headers: { 'User-Agent': UA, 'Referer': 'https://graph.qq.com/', 'Cookie': jar } })
      const esc = er.headers.getSetCookie ? er.headers.getSetCookie() : []
      const escStr = esc.length ? esc.join(', ') : (er.headers.get('set-cookie') || '')
      if (escStr) jar = [jar, escStr].filter(Boolean).join('; ')
      for (const k of FINAL_COOKIE_KEYS) { if (seen.has(k)) continue; const v = pickFromCookieHeader(escStr, k) || pickFromCookieHeader(jar, k); if (v) { parts.push(`${k}=${v}`); seen.add(k); console.log(`[qq-fetch] exchange#1 got ${k}`) } }
      const eloc = er.headers.get('location') || er.headers.get('Location')
      console.log(`[qq-fetch] exchange#1 status=${er.status} setCookieCount=${esc.length} loc=${eloc ? eloc.slice(0, 70) : '(none)'}`)
      if (eloc) {
        const eu2 = eloc.startsWith('http') ? eloc : new URL(eloc, exch).toString()
        const er2 = await fetch(eu2, { redirect: 'manual', headers: { 'User-Agent': UA, 'Referer': 'https://y.qq.com/', 'Cookie': jar } })
        const esc2 = er2.headers.getSetCookie ? er2.headers.getSetCookie() : []
        const escStr2 = esc2.length ? esc2.join(', ') : (er2.headers.get('set-cookie') || '')
        if (escStr2) jar = [jar, escStr2].filter(Boolean).join('; ')
        for (const k of FINAL_COOKIE_KEYS) { if (seen.has(k)) continue; const v = pickFromCookieHeader(escStr2, k) || pickFromCookieHeader(jar, k); if (v) { parts.push(`${k}=${v}`); seen.add(k); console.log(`[qq-fetch] exchange#1 hop2 got ${k}`) } }
        console.log(`[qq-fetch] exchange#1 hop2 status=${er2.status} setCookieCount=${esc2.length}`)
      }
    } catch (e) { console.log(`[qq-fetch] exchange#1 error: ${e.message}`) }
  } else if (!gotYq && !capturedCode) {
    console.log(`[qq-fetch] 无 capturedCode, 跳过 login_jump 主动交换`)
  }

  const gotYq2 = ['qqmusic_key', 'qm_keyst', 'uin', 'qqmusic_uin'].some((k) => seen.has(k))
  if (!gotYq2 && jar) {
    // fallback#1: 多路径轮询打 y.qq.com 各种可能的 OAuth callback 端点.
    // 老的 portal/qq_login_jump.html 用户实测 404, 现在的 callback 可能在 SPA 路由 / 静态资源.
    // 任意一个返 Set-Cookie 就停; 全失败再走 fallback#2.
    const qsBase = `appid=${APPID}&daid=${DAID}&pt_3rd_aid=${PT_3RD_AID}&u1=${encodeURIComponent(S_URL_FINAL)}`
    const qs = capturedCode ? `&code=${encodeURIComponent(capturedCode)}` : ''
    const candidates = [
      `https://y.qq.com/portal/qq_login_jump.html?${qsBase}${qs}`,
      `https://y.qq.com/n/ryqq/qqLogin?${qsBase}${qs}`,
      `https://y.qq.com/portal/static/qqcallback.html?${qsBase}${qs}`,
      `https://c.y.qq.com/qqmusic/static/qqcallback.html?${qsBase}${qs}`,
      `https://y.qq.com/portal.html?${qsBase}${qs}`,
    ]
    let foundInFallback1 = false
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i]
      console.log(`[qq-fetch] fallback#1[${i + 1}/${candidates.length}]: GET ${candidate.replace(/\?.*$/, '')}?…`)
      try {
        const r2 = await fetch(candidate, {
          redirect: 'manual',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Referer: 'https://graph.qq.com/',
            Cookie: jar,
          },
        })
        const setCookies2 = r2.headers.getSetCookie ? r2.headers.getSetCookie() : []
        const setCookieStr2 = setCookies2.length ? setCookies2.join(', ') : r2.headers.get('set-cookie') || ''
        const loc2 = r2.headers.get('location') || r2.headers.get('Location')
        const gotAny = setCookies2.length > 0
        console.log(
          `[qq-fetch] fallback#1[${i + 1}] status=${r2.status} setCookieCount=${setCookies2.length} ` +
          `loc=${loc2 ? loc2.slice(0, 60) : '(none)'}`
        )
        if (gotAny) {
          if (setCookieStr2) jar = [jar, setCookieStr2].filter(Boolean).join('; ')
          for (const k of FINAL_COOKIE_KEYS) {
            if (seen.has(k)) continue
            const v = pickFromCookieHeader(setCookieStr2, k) || pickFromCookieHeader(jar, k)
            if (v) { parts.push(`${k}=${v}`); seen.add(k); console.log(`[qq-fetch] fallback#1[${i + 1}] got key=${k}`) }
          }
        }
        // 无论是否 Set-Cookie, 都跟 Location (OAuth callback 通常 302 到 SPA, 但 SPA 内部 Set-Cookie)
        if (loc2) {
          const url3 = loc2.startsWith('http') ? loc2 : new URL(loc2, candidate).toString()
          const r3 = await fetch(url3, {
            redirect: 'manual',
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              Referer: 'https://y.qq.com/',
              Cookie: jar,
            },
          })
          const sc3 = r3.headers.getSetCookie ? r3.headers.getSetCookie() : []
          const sc3s = sc3.length ? sc3.join(', ') : r3.headers.get('set-cookie') || ''
          console.log(`[qq-fetch] fallback#1[${i + 1}] follow status=${r3.status} setCookieCount=${sc3.length} loc2=${url3.slice(0, 70)}`)
          if (sc3s) jar = [jar, sc3s].filter(Boolean).join('; ')
          for (const k of FINAL_COOKIE_KEYS) {
            if (seen.has(k)) continue
            const v = pickFromCookieHeader(sc3s, k) || pickFromCookieHeader(jar, k)
            if (v) { parts.push(`${k}=${v}`); seen.add(k); console.log(`[qq-fetch] fallback#1[${i + 1}] follow got key=${k}`) }
          }
          // 如果 SPA 跳了二次 Location (302→302→SPA), 再跟一跳
          const loc3 = r3.headers.get('location') || r3.headers.get('Location')
          if (loc3 && (r3.status === 301 || r3.status === 302)) {
            const url4 = loc3.startsWith('http') ? loc3 : new URL(loc3, url3).toString()
            const r4 = await fetch(url4, {
              redirect: 'manual',
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                Referer: 'https://y.qq.com/',
                Cookie: jar,
              },
            })
            const sc4 = r4.headers.getSetCookie ? r4.headers.getSetCookie() : []
            const sc4s = sc4.length ? sc4.join(', ') : r4.headers.get('set-cookie') || ''
            console.log(`[qq-fetch] fallback#1[${i + 1}] follow2 status=${r4.status} setCookieCount=${sc4.length}`)
            if (sc4s) jar = [jar, sc4s].filter(Boolean).join('; ')
            for (const k of FINAL_COOKIE_KEYS) {
              if (seen.has(k)) continue
              const v = pickFromCookieHeader(sc4s, k) || pickFromCookieHeader(jar, k)
              if (v) { parts.push(`${k}=${v}`); seen.add(k); console.log(`[qq-fetch] fallback#1[${i + 1}] follow2 got key=${k}`) }
            }
          }
          if (['qqmusic_key', 'qm_keyst', 'uin', 'qqmusic_uin'].some((k) => seen.has(k))) {
            console.log(`[qq-fetch] fallback#1[${i + 1}] 已拿到 y.qq.com 关键 cookie, 停止轮询`)
            foundInFallback1 = true
            break
          }
        }
      } catch (e) {
        console.log(`[qq-fetch] fallback#1[${i + 1}] error: ${e.message}`)
      }
    }
    if (!foundInFallback1) console.log(`[qq-fetch] fallback#1 全部候选路径均无 Set-Cookie`)

    // fallback#2: 兜底 GET profile.html
    const _after1 = ['qqmusic_key', 'qm_keyst', 'uin', 'qqmusic_uin'].some((k) => seen.has(k))
    if (!_after1) {
      console.log(`[qq-fetch] fallback#2: 仍缺, 兜底 GET y.qq.com/portal/profile.html`)
      try {
        const r4 = await fetch('https://y.qq.com/portal/profile.html', {
          redirect: 'manual',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Referer: 'https://y.qq.com/',
            Cookie: jar,
          },
        })
        const sc4 = r4.headers.getSetCookie ? r4.headers.getSetCookie() : []
        const sc4s = sc4.length ? sc4.join(', ') : r4.headers.get('set-cookie') || ''
        console.log(`[qq-fetch] fallback#2 status=${r4.status} setCookieCount=${sc4.length}`)
        if (sc4s) jar = [jar, sc4s].filter(Boolean).join('; ')
        for (const k of FINAL_COOKIE_KEYS) {
          if (seen.has(k)) continue
          const v = pickFromCookieHeader(sc4s, k) || pickFromCookieHeader(jar, k)
          if (v) { parts.push(`${k}=${v}`); seen.add(k); console.log(`[qq-fetch] fallback#2 got key=${k}`) }
        }
      } catch (e) { console.log(`[qq-fetch] fallback#2 error: ${e.message}`) }
    }
  }

  console.log(`[qq-fetch] FINAL cookieKeys=[${[...seen].join(',')}]`)
  // 如果整条链全失败至少返回 session 上的 loginSig/qrsig(几乎没用, 但避免空串返给前端误判)
  if (!parts.length) {
    return jar && jar.length ? jar : ''
  }
  return parts.join('; ')
}

module.exports = { start, poll }
