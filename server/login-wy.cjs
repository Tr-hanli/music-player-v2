/**
 * HanLi Radio — 网易云音乐扫码登录
 *
 * v12 — 改用 NeteaseCloudMusicApi 开源包 (与 Mineradio 一致), 走官方 eapi QR 流程,
 *       不再自己手搓 weapi (之前 /weapi/ + type:1 三处错 → 8821 风控)。
 *
 * 协议 (扒 Mineradio 源码 + NeteaseCloudMusicApi@4.32.0 模块确认):
 *   login_qr_key   → POST /api/login/qrcode/unikey (包内部转 /eapi/, eapi 加密, type:3) → 返 unikey
 *   login_qr_check → POST /api/login/qrcode/client/login (eapi 加密, type:3) → 800/801/802/803
 *   二维码内容: https://music.163.com/login?codekey=<unikey>
 *
 * 返回:
 *   start() → { unikey, qrUrl, keyCookie, createdAt } | { degraded:true, code, ... } (极端 8821 兜底)
 *   poll()  → { status:'waiting'|'scanned'|'expired'|'success'|'error', rc, msg, cookie? }
 */

const NeteaseCloudMusicApi = require('NeteaseCloudMusicApi')
const { login_qr_key, login_qr_check } = NeteaseCloudMusicApi

// 从 login_qr_key 的返回里抠 unikey (兼容几种嵌套形态)
function extractUnikey(res) {
  const b = res && res.body
  if (!b) return ''
  if (b.data && b.data.unikey) return b.data.unikey
  if (b.data && b.data.data && b.data.data.unikey) return b.data.data.unikey
  if (b.unikey) return b.unikey
  return ''
}

async function start() {
  const keyRes = await login_qr_key({ type: 3 })
  const unikey = extractUnikey(keyRes)

  if (!unikey) {
    // 安全网: 极个别网络/风控环境下仍可能 8821, 保留降级信号让前端切粘贴 Cookie
    const code =
      (keyRes && keyRes.body && keyRes.body.code) ||
      (keyRes && keyRes.body && keyRes.body.data && keyRes.body.data.code) ||
      (keyRes && keyRes.code)
    if (Number(code) === 8821) {
      return {
        degraded: true,
        code: 8821,
        message:
          (keyRes && keyRes.body && (keyRes.body.message || (keyRes.body.data && keyRes.body.data.message))) ||
          '网易云扫码异常，请用一键书签导出 Cookie',
        redirectUrl: keyRes && keyRes.body && keyRes.body.redirectUrl,
        fallbackHint:
          '推荐方式：在电脑浏览器登录 music.163.com → 收藏本页书签 → 拖动"一键导出 Cookie"按钮到书签栏 → 在网易云页面点一下这个书签，复制整段 Cookie 粘贴进下方输入框。',
      }
    }
    throw new Error(
      '网易云获取二维码 key 失败: ' +
        JSON.stringify(keyRes && keyRes.body ? keyRes.body : keyRes).slice(0, 200)
    )
  }

  const qrUrl = `https://music.163.com/login?codekey=${encodeURIComponent(unikey)}`
  // 把 key 响应里的 cookie 透传下去, 让 check 复用同一会话 (csrf / 匿名 token)
  const keyCookie = Array.isArray(keyRes.cookie)
    ? keyRes.cookie.join('; ')
    : keyRes.cookie || ''
  return { unikey, qrUrl, keyCookie, createdAt: Date.now() }
}

async function poll(session) {
  if (!session) return { status: 'expired', rc: 'NOSESSION', msg: '会话已过期' }
  if (Date.now() - (session.createdAt || 0) > 180 * 1000) {
    return { status: 'expired', rc: 'TIMEOUT', msg: '二维码已超时，请刷新' }
  }

  const res = await login_qr_check({
    key: session.unikey,
    cookie: session.keyCookie || '',
  })

  const code = res && res.body && res.body.code
  switch (code) {
    case 800:
      return { status: 'expired', rc: '800', msg: '二维码已过期' }
    case 801:
      return { status: 'waiting', rc: '801', msg: '等待扫码' }
    case 802:
      return { status: 'scanned', rc: '802', msg: '已扫码，请在手机上确认' }
    case 803: {
      const cookie =
        (res.body && res.body.cookie) ||
        (Array.isArray(res.cookie) ? res.cookie.join('; ') : '')
      if (!cookie || !/MUSIC_U=/.test(cookie)) {
        return {
          status: 'error',
          rc: '803_NO_COOKIE',
          msg: '网易云 803 但响应里无 MUSIC_U Cookie',
        }
      }
      return { status: 'success', rc: '803', cookie, msg: '登录成功' }
    }
    default:
      return {
        status: 'error',
        rc: String(code ?? 'UNKNOWN'),
        msg:
          '网易云接口返回异常: ' +
          JSON.stringify(res && res.body ? res.body : res).slice(0, 200),
      }
  }
}

module.exports = { start, poll }
