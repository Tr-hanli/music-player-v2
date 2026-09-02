// HanLi Radio - API 客户端
// 所有路径走 Vite 代理 (开发) / Electron 内嵌 (桌面)

export async function search(keyword, platform = 'all', page = 1) {
  const url = `/api/search?keyword=${encodeURIComponent(keyword)}&platform=${platform}&page=${page}`
  const r = await fetch(url)
  return r.json()
}

export async function getMusicUrl(song, quality = '128k', forceLx = false) {
  const params = new URLSearchParams({
    platform: song.platform,
    id: song.id,
    name: song.name,
    artist: song.artists || '',
    album: song.album || '',
    duration: String(song.duration || ''),
    quality,
  })
  if (forceLx) params.set('forceLx', '1')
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

// ===== 登录态用户数据（QQ音乐）=====
// 未登录时返回 { status:'success', needLogin:true }，不抛错

export async function getUserProfile(platform = 'tencent') {
  const r = await fetch(`/api/user/profile?platform=${platform}`)
  return r.json()
}

export async function getUserPlaylists(platform = 'tencent') {
  const r = await fetch(`/api/user/playlists?platform=${platform}`)
  return r.json()
}

// 歌手搜索补 mid: 搜索结果里 singer.id 缺失时按名字查
export async function searchSinger(platform, name) {
  const r = await fetch(`/api/artist/search?platform=${encodeURIComponent(platform)}&name=${encodeURIComponent(name)}`)
  return r.json()
}

// 歌手详情/歌曲/专辑 (type=info|songs|albums|desc)
// name 用于 fallback: 部分接口 (如 artist_detail) 网易云匿名返空时, 用 name + cloudsearch(type=100) 兜底拿完整字段
export async function getArtist(platform, mid, type = 'info', name = '') {
  const r = await fetch(`/api/artist?platform=${encodeURIComponent(platform)}&mid=${encodeURIComponent(mid)}&type=${encodeURIComponent(type)}&name=${encodeURIComponent(name)}`)
  return r.json()
}

// 单独取歌手简介 (懒加载, info tab 切到时才拉)
export async function getArtistDesc(platform, mid) {
  const r = await fetch(`/api/artist?platform=${encodeURIComponent(platform)}&mid=${encodeURIComponent(mid)}&type=desc`)
  return r.json()
}

// dissid 为歌单 id, platform 决定用哪个 cookie (tencent/netease), 不传默认 tencent
export async function getPlaylistSongs(dissid, platform = 'tencent') {
  const r = await fetch(`/api/user/playlist/songs?dissid=${encodeURIComponent(dissid)}&platform=${encodeURIComponent(platform)}`)
  return r.json()
}

// 专辑详情: 歌曲列表 + 封面 + 歌手 + 发布时间; 目前仅 netease 实装
export async function getAlbum(platform, id) {
  const r = await fetch(`/api/album?platform=${encodeURIComponent(platform)}&id=${encodeURIComponent(id)}`)
  return r.json()
}

// ===== SongMoreMenu 用的 3 个能力 =====
// 相似歌曲 (用于 "播放相似单曲"): 后端调 simi_song, 返回 [{platform,id,name,...}]
export async function getSimilarSongs(platform, id, limit = 30) {
  const r = await fetch(`/api/similar?platform=${encodeURIComponent(platform)}&id=${encodeURIComponent(id)}&limit=${limit}`)
  return r.json()
}

// MV 播放链接 (用于 "播放MV"):
//   仅给 songId → 后端内部走 song_detail 拿 mvid 再拉 url
//   给 mvid → 直接拉
//   返回 { status, mvid, url }   mvid=0 或 url='' 时表示该歌曲没有 MV
export async function getMv(platform, { id, mvid, r = 1080 } = {}) {
  const params = new URLSearchParams({ platform })
  if (id) params.set('id', id)
  if (mvid) params.set('mvid', mvid)
  params.set('r', String(r))
  const res = await fetch(`/api/mv?${params.toString()}`)
  return res.json()
}