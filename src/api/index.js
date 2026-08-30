// HanLi Radio - API 客户端
// 所有路径走 Vite 代理 (开发) / Electron 内嵌 (桌面)

export async function search(keyword, platform = 'all', page = 1) {
  const url = `/api/search?keyword=${encodeURIComponent(keyword)}&platform=${platform}&page=${page}`
  const r = await fetch(url)
  return r.json()
}

export async function getMusicUrl(song, quality = '128k') {
  const params = new URLSearchParams({
    platform: song.platform,
    id: song.id,
    name: song.name,
    artist: song.artists || '',
    album: song.album || '',
    duration: String(song.duration || ''),
    quality,
  })
  const r = await fetch(`/api/url?${params.toString()}`)
  return r.json()
}

export async function getLyric(song) {
  const params = new URLSearchParams({ platform: song.platform, id: song.id })
  const r = await fetch(`/api/lyric?${params.toString()}`)
  return r.json()
}

// ===== VIP 登录（Cookie） =====
export async function getCookieStatus() {
  const r = await fetch('/api/cookie/status')
  return r.json()
}

// payload: { tx_cookie?, wy_cookie? } —— 仅传需更新的字段；传 null 清除
export async function saveCookie(payload) {
  const r = await fetch('/api/cookie', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return r.json()
}

export async function logoutCookie() {
  const r = await fetch('/api/cookie', { method: 'DELETE' })
  return r.json()
}

// ===== QQ 音乐扫码登录 =====
export async function startQQQrcode() {
  const r = await fetch('/api/login/qq/qrcode', { method: 'POST' })
  return r.json()
}

export async function pollQQQrcode() {
  const r = await fetch('/api/login/qq/status')
  return r.json()
}

export async function cancelQQQrcode() {
  const r = await fetch('/api/login/qq/qrcode', { method: 'DELETE' })
  return r.json()
}

// ===== 网易云音乐扫码登录 =====
export async function startWYQrcode() {
  const r = await fetch('/api/login/wy/qrcode', { method: 'POST' })
  return r.json()
}

export async function pollWYQrcode() {
  const r = await fetch('/api/login/wy/status')
  return r.json()
}

export async function cancelWYQrcode() {
  const r = await fetch('/api/login/wy/qrcode', { method: 'DELETE' })
  return r.json()
}