/**
 * HanLi Radio — 网易云音乐扫码登录（基于官方 web 端 weapi 加密接口）
 *
 * 协议版本：v10 — 必须先 GET https://music.163.com/ 拿初始 __csrf cookie,
 *                 业务 weapi 必须把 csrf_token + Cookie 头带上, 否则 2025 后
 *                 服务端直接返空 200 (sanctum 收紧).
 *
 * 流程:
 *   1) 首次请求前 GET 主站拿初始 cookie jar (含 __csrf / NMTID / _ntes_nuid / _ntes_nnid ...).
 *      jar 全程复用, 每次响应的 Set-Cookie 合并进 jar 给下一跳用.
 *   2) 拿 unikey:  weapi 加密请求 /weapi/login/qrcode/unikey  (body {type:1, csrf_token:真值})
 *   3) qrUrl:      本地拼 https://music.163.com/login?codekey=unikey, 前端 qrcode 包渲染
 *   4) 轮询:       weapi POST /weapi/login/qrcode/client/login  (body {key, type:1, csrf_token})
 *      - code 800  expired
 *      - code 801  waiting
 *      - code 802  scanned (手机已扫)
 *      - code 803  success (从 Set-Cookie 抠 MUSIC_U/__csrf/MUSIC_A/NMTID 等, 拼成字符串)
 *
 * 加密: weapi = AES-128-CBC(presetKey) → AES-128-CBC(random16) → RSA(random16)
 *        constants: pubKey=010001, presetKey=0CoJUm6Qyw8W8jud, iv=0102030405060708
 *
 * Reference (协议层):
 *   - shezhipeng/NeteaseCloudMusicApi DeepWiki "Security and Encryption":
 *       createRequest() → "Extract CSRF token from cookies" → "Add csrf_token to data"
 *   - sspai.com/post/101011 (2025-05): 网易收紧了 weapi, 必须从官方 cookie 取 csrf_token
 */
const crypto = require('crypto')

const modulus =
  '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7'
const pubKey = '010001'
const presetKey = '0CoJUm6Qyw8W8jud'
const iv = '0102030405060708'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

// 全程 cookie jar, start() 内首次 GET 主站初始化, poll() 复用并持续合并
let wyJar = ''

function aesEncrypt(text, key) {
  const cipher = crypto.createCipheriv(
    'aes-128-cbc',
    Buffer.from(key, 'utf-8'),
    Buffer.from(iv, 'utf-8')
  )
  let enc = cipher.update(text, 'utf-8', 'base64')
  enc += cipher.final('base64')
  return enc
}

function rsaEncrypt(text) {
  const reversed = text.split('').reverse().join('')
  const biText = BigInt('0x' + Buffer.from(reversed, 'utf-8').toString('hex'))
  const biEx = BigInt('0x' + pubKey)
  const biMod = BigInt('0x' + modulus)
  const result = biText ** biEx % biMod
  return result.toString(16).padStart(256, '0')
}

function createSecretKey(size) {
  const keys = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let k = ''
  for (let i = 0; i < size; i++) k += keys.charAt(Math.floor(Math.random() * keys.length))
  return k
}

function weapi(obj) {
  const text = JSON.stringify(obj)
  const sec = createSecretKey(16)
  const encText = aesEncrypt(aesEncrypt(text, presetKey), sec)
  return { params: encText, encSecKey: rsaEncrypt(sec) }
}

// 从 Set-Cookie 字符串抠一个字段 (兼容 ", " 和 "; " 分隔)
function pickCookie(all, key) {
  if (!all) return ''
  const m = all.match(
    new RegExp(`(?:^|;\\s*|,\\s*)${key}=([^;,\\s]*)`, 'i')
  )
  return m ? m[1] : ''
}

// jar + 响应 set-cookie 合并去重
function mergeJar(oldJar, newSetCookieArr) {
  const map = new Map()
  for (const pair of (oldJar || '').split(/;\s*/).filter(Boolean)) {
    const i = pair.indexOf('=')
    if (i > 0) map.set(pair.slice(0, i), pair.slice(i + 1))
  }
  for (const sc of newSetCookieArr || []) {
    const first = sc.split(';')[0] // 名=值 部分
    const i = first.indexOf('=')
    if (i > 0) {
      const k = first.slice(0, i).trim()
      const v = first.slice(i + 1).trim()
      if (k && v) map.set(k, v)
    }
  }
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

// 首次兜底: GET 主站拿初始 cookie (含 __csrf / NMTID / _ntes_*)
async function initJar() {
  if (wyJar) return wyJar
  try {
    const r = await fetch('https://music.163.com/', {
      redirect: 'manual',
      headers: {
        'User-Agent': UA,
        'Referer': 'https://music.163.com/',
      },
    })
    const setCookies = r.headers.getSetCookie ? r.headers.getSetCookie() : []
    wyJar = mergeJar('', setCookies)
  } catch (e) {
    // 容错: GET 失败也允许继续, 服务端可能只校验 csrf_token 字段
    wyJar = ''
  }
  return wyJar
}

async function wePost(apiPath, data) {
  // 1) 确保 jar 已初始化 (取 __csrf)
  const jar = await initJar()
  const csrf = pickCookie(jar, '__csrf') || ''

  // 2) weapi 加密 (csrf_token 必带)
  const body = weapi({ ...data, csrf_token: csrf })
  const form = new URLSearchParams()
  form.append('params', body.params)
  form.append('encSecKey', body.encSecKey)

  // 3) 业务 weapi POST, 必带 Cookie 头
  const res = await fetch('https://music.163.com' + apiPath, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': UA,
      'Referer': 'https://music.163.com/',
      'Origin': 'https://music.163.com',
      'Cookie': jar, // ← 关键: 带上 jar
    },
    body: form.toString(),
  })

  // 4) 合并响应 set-cookie 进 jar
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : []
  if (setCookies.length) wyJar = mergeJar(wyJar, setCookies)

  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = { code: -1, raw: text.slice(0, 200) }
  }

  // 透传给调用方: setCookie 数组 (与原版兼容) + raw 文本 + 状态码
  json.__setCookie = setCookies
  json.__raw = text
  json.__status = res.status
  return json
}

function pickUnikey(res) {
  if (res.unikey) return res.unikey
  if (res.data && res.data.unikey) return res.data.unikey
  if (res.data && res.data.data && res.data.data.unikey) return res.data.data.unikey
  return ''
}

async function start() {
  // 先 GET 主站拿到 __csrf 后再调业务接口 (否则返空 200)
  await initJar()
  const keyRes = await wePost('/weapi/login/qrcode/unikey', { type: 1 })
  const unikey = pickUnikey(keyRes)
  if (!unikey) {
    // 网易云 2026-08 全面封禁 web 扫码 → 返 code:8821 + redirectUrl:anquanhuanjingfengxian
    // 业内 nonebot/chaunsin/netease-cloud-music 等均已放弃, 改走 cookie 导入.
    // 这里单独把这个分支做成 "降级" 信号, 让前端自动切到粘贴 Cookie 模式.
    if (Number(keyRes.code) === 8821) {
      return {
        degraded: true,
        code: 8821,
        message: keyRes.message || '网易云已封禁网页扫码，请用一键书签导出 Cookie',
        redirectUrl: keyRes.redirectUrl || 'https://qa-yyy.igame.163.com/anquanhuanjingfengxian',
        fallbackHint:
          '推荐方式：在电脑浏览器登录 music.163.com → 收藏本页书签 → 拖动"一键导出 Cookie"按钮到书签栏 → 在网易云页面点一下这个书签，复制整段 Cookie 粘贴进下方输入框。',
      }
    }
    throw new Error(
      '网易云获取二维码 key 失败: code=' +
        keyRes.code +
        ' status=' +
        keyRes.__status +
        ' raw=' +
        (keyRes.__raw || '').slice(0, 140)
    )
  }
  const qrUrl = `https://music.163.com/login?codekey=${encodeURIComponent(unikey)}`
  return { unikey, qrUrl, createdAt: Date.now() }
}

async function poll(session) {
  if (!session) return { status: 'expired', rc: 'NOSESSION', msg: '会话已过期' }
  if (Date.now() - (session.createdAt || 0) > 180 * 1000) {
    return { status: 'expired', rc: 'TIMEOUT', msg: '二维码已超时，请刷新' }
  }

  const res = await wePost('/weapi/login/qrcode/client/login', {
    key: session.unikey,
    type: 1,
  })

  switch (res.code) {
    case 800:
      return { status: 'expired', rc: '800', msg: '二维码已过期' }
    case 801:
      return { status: 'waiting', rc: '801', msg: '等待扫码' }
    case 802:
      return { status: 'scanned', rc: '802', msg: '已扫码，请在手机上确认' }
    case 803: {
      let cookie = extractCookieFromSetCookie(res.__setCookie || [])
      if (!cookie && res.cookie) cookie = res.cookie
      if (!cookie)
        return {
          status: 'error',
          rc: '803_NO_COOKIE',
          msg: '网易云 803 但响应里无 Cookie',
        }
      return { status: 'success', rc: '803', cookie, msg: '登录成功' }
    }
    default:
      return {
        status: 'error',
        rc: String(res.code ?? 'UNKNOWN'),
        msg:
          '网易云接口返回异常: ' +
          JSON.stringify({ code: res.code, msg: res.message, raw: res.__raw }).slice(0, 200),
      }
  }
}

// 从 Set-Cookie 数组里抠出播放所需的关键字段
function extractCookieFromSetCookie(setCookieArr) {
  const all = setCookieArr.join('\n')
  const keys = [
    'MUSIC_U',
    '__csrf',
    'MUSIC_A',
    'NMTID',
    '__remember_me',
    '__u',
    'ntes_kaola_session',
    'deviceId',
    'WNMCID',
    'WEVNSM',
    '_ntes_nuid',
    '_ntes_nnid',
    '_iuqxldmzr_',
  ]
  const parts = []
  const seen = new Set()
  for (const k of keys) {
    const m = all.match(new RegExp(`(?:^|;\\s*|,\\s*)${k}=([^;,\\s]*)`, 'i'))
    if (m && !seen.has(k)) {
      parts.push(`${k}=${m[1]}`)
      seen.add(k)
    }
  }
  return parts.join('; ')
}

function _resetJarForTest() {
  // 仅供测试用: 重置 jar, 让下一次 start() 重新 GET 主站拿
  wyJar = ''
}

module.exports = { start, poll, _resetJarForTest }
