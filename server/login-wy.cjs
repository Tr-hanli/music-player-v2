/**
 * HanLi Radio — 网易云音乐扫码登录（基于官方 web 端 weapi 加密接口）
 * 流程：
 *   1) start(): weapi 加密请求 /weapi/login/qrcode/unikey 拿 unikey
 *                       再本地拼出二维码地址 https://music.163.com/login?codekey=unikey
 *   2) poll():  轮询 /weapi/login/qrcode/client/login，根据 code 返回 waiting/scanned/expired/success
 *   3) 成功后从响应的 Set-Cookie 头提取 MUSIC_U 等关键 Cookie，拼接成 cookie 字符串
 *
 * 端点路径经源码核对（NeteaseCloudMusicApi 的 login_qr_* 模块）：
 *   key   = /weapi/login/qrcode/unikey   (body: {type:1})
 *   check = /weapi/login/qrcode/client/login (body: {key, type:1})
 *   create 不需要服务端调用，二维码内容即 login?codekey=unikey
 *
 * 加密：weapi = AES-128-CBC( presetKey ) → AES-128-CBC( random16 ) → RSA( random16 )
 * 常量与官方 web 端一致（pubKey=010001, presetKey=0CoJUm6Qyw8W8jud, iv=0102030405060708）
 */
const crypto = require('crypto')

const modulus =
  '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7'
const pubKey = '010001'
const presetKey = '0CoJUm6Qyw8W8jud'
const iv = '0102030405060708'

// AES-128-CBC 加密，输出 base64
function aesEncrypt(text, key) {
  const cipher = crypto.createCipheriv('aes-128-cbc', Buffer.from(key, 'utf-8'), Buffer.from(iv, 'utf-8'))
  let enc = cipher.update(text, 'utf-8', 'base64')
  enc += cipher.final('base64')
  return enc
}

// RSA 加密 random16 密钥：反转字符串 → hex → 大数 mod 公钥 → 256 位零填充 hex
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
  let key = ''
  for (let i = 0; i < size; i++) key += keys.charAt(Math.floor(Math.random() * keys.length))
  return key
}

// 生成 weapi 加密表单：{ params, encSecKey }
function weapi(obj) {
  const text = JSON.stringify(obj)
  const encText = aesEncrypt(aesEncrypt(text, presetKey), createSecretKey(16))
  const secKey = createSecretKey(16)
  const encSecKey = rsaEncrypt(secKey)
  return { params: encText, encSecKey }
}

async function wePost(apiPath, data) {
  const body = weapi({ ...data, csrf_token: '' })
  const form = new URLSearchParams()
  form.append('params', body.params)
  form.append('encSecKey', body.encSecKey)
  const res = await fetch('https://music.163.com' + apiPath, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Referer: 'https://music.163.com/',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
    body: form.toString(),
  })
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    json = { code: -1, raw: text.slice(0, 200) }
  }
  // 把 Set-Cookie 透传给调用方，803 时用于提取 MUSIC_U 等
  json.__setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : []
  return json
}

// 从 unikey 响应里稳健地取出 unikey（兼容顶层 / data.unikey 两种结构）
function pickUnikey(res) {
  if (res.unikey) return res.unikey
  if (res.data && res.data.unikey) return res.data.unikey
  if (res.data && res.data.data && res.data.data.unikey) return res.data.data.unikey
  return ''
}

async function start() {
  const keyRes = await wePost('/weapi/login/qrcode/unikey', { type: 1 })
  const unikey = pickUnikey(keyRes)
  if (!unikey) {
    throw new Error('网易云获取二维码 key 失败: ' + JSON.stringify(keyRes).slice(0, 140))
  }
  // 二维码内容即登录页地址，前端用 qrcode 包渲染
  const qrUrl = `https://music.163.com/login?codekey=${encodeURIComponent(unikey)}`
  return { unikey, qrUrl, createdAt: Date.now() }
}

async function poll(session) {
  if (!session) return { status: 'expired', msg: '会话已过期' }
  if (Date.now() - (session.createdAt || 0) > 180 * 1000) {
    return { status: 'expired', msg: '二维码已超时，请刷新' }
  }

  const res = await wePost('/weapi/login/qrcode/client/login', { key: session.unikey, type: 1 })
  switch (res.code) {
    case 800:
      return { status: 'expired', msg: '二维码已过期' }
    case 801:
      return { status: 'waiting', msg: '等待扫码' }
    case 802:
      return { status: 'scanned', msg: '已扫码，请在手机上确认' }
    case 803: {
      // 优先从 Set-Cookie 头抠关键字段（官方返回在响应头）
      let cookie = extractCookieFromSetCookie(res.__setCookie || [])
      // 兜底：body.cookie 字段
      if (!cookie && res.cookie) cookie = res.cookie
      if (!cookie) return { status: 'error', msg: '未能提取网易云登录 Cookie' }
      return { status: 'success', cookie, msg: '登录成功' }
    }
    default:
      return { status: 'error', msg: '网易云接口返回异常: ' + JSON.stringify(res).slice(0, 140) }
  }
}

// 从 Set-Cookie 数组里抠出播放所需的关键字段
function extractCookieFromSetCookie(setCookieArr) {
  const all = setCookieArr.join('\n')
  const keys = ['MUSIC_U', '__csrf', 'MUSIC_A', 'NMTID', '__remember_me', 'ntes_kaola_session', 'deviceId']
  const parts = []
  const seen = new Set()
  for (const k of keys) {
    const m = all.match(new RegExp(`(?:^|;\\s*|,\\s*)${k}=([^;,\\s]*)`))
    if (m && !seen.has(k)) {
      parts.push(`${k}=${m[1]}`)
      seen.add(k)
    }
  }
  return parts.join('; ')
}

module.exports = { start, poll }
