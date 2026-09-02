'use strict';
// 网易云音乐
// v12.2 修复: 搜索/歌词改走官方 NeteaseCloudMusicApi 包 (与扫码同源协议, 端点 /api/cloudsearch/pc + /api/song/lyric)
//   - 之前自己拼 /weapi/cloudsearch/get/web 与 /weapi/song/lyric 被网易云限流返空 → 搜不到歌 + 无歌词
//   - 官方包自动注入 WY_COOKIE 登录态 + 匿名 token, 未登录也能搜, 已登录解锁更全结果
// v12.3 新增: getUserProfile / getUserPlaylists / getPlaylistSongs, 走官方包 userAccount / userPlaylist / playlist_track_all
//   - 与 QQ 平台对齐, 前端 DiscoverView 用平台 tab 切换显示不同平台歌单
// 取链回退仍走 weapi 直连 (主取链走 LX molan, 见 index.cjs); 带 WY_COOKIE + 超时容错
const crypto = require('crypto');
const NeteaseCloudMusicApi = require('NeteaseCloudMusicApi');
const { cloudsearch, lyric, user_account, user_playlist, playlist_track_all, artist_detail, artist_songs, artist_album, artist_desc, album, simi_song, mv_url, song_detail, song_url_v1 } = NeteaseCloudMusicApi;

const WY_COOKIE = () => process.env.WY_COOKIE || '';

// ==================== 搜索 (官方包 cloudsearch) ====================
async function searchSong(keyword, limit = 30, page = 1) {
  try {
    const res = await cloudsearch({
      keywords: keyword,
      type: 1, // 单曲
      limit,
      offset: (page - 1) * limit,
      cookie: WY_COOKIE(),
    });
    const songs = (res && res.body && res.body.result && res.body.result.songs) || [];
    return songs.map((item) => ({
      id: String(item.id),
      name: item.name,
      artists: (item.ar || []).map((a) => a.name).join(' / '),
      singers: (item.ar || []).map((a) => ({ id: String(a.id || ''), name: a.name || '' })),
      album: (item.al && item.al.name) || '',
      duration: Math.round((item.dt || 0) / 1000),
      cover: item.al && item.al.picUrl ? item.al.picUrl + '?param=300y300' : '',
      needPay: (item.fee || 0) > 0,
    }));
  } catch (e) {
    console.error('[netease] searchSong 失败:', e.message);
    return []; // 任何异常都返回空列表, 不让搜索接口炸红条
  }
}

// ==================== 取链: 官方包 song_url_v1 优先 (参考 Mineradio, 带会员 cookie 解锁高音质), weapi 直连兜底 ====================
// weapi 直连所需的加密辅助 (仅作 song_url_v1 全部失败时的终极兜底)
const iv = Buffer.from('0102030405060708');
const presetKey = Buffer.from('0CoJUm6Qyw8W8jud');
const pubKey = '010001';
const modulus =
  '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';
const BASE = 'https://music.163.com';

function buildCookie() {
  const base = 'appver=1.5.2;';
  const wy = WY_COOKIE();
  return wy ? base + ' ' + wy : base;
}

function aesCbc(text, key) {
  const cipher = crypto.createCipheriv('aes-128-cbc', key, iv);
  return cipher.update(text, 'utf8', 'base64') + cipher.final('base64');
}
function createSecretKey(size) {
  const keys = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let r = '';
  for (let i = 0; i < size; i++) r += keys[Math.floor(Math.random() * keys.length)];
  return r;
}
function rsaEncrypt(text) {
  const reversed = text.split('').reverse().join('');
  const hex = Buffer.from(reversed, 'utf8').toString('hex');
  const bi = BigInt('0x' + hex);
  const ret = bi ** BigInt(pubKey) % BigInt('0x' + modulus);
  return ret.toString(16).padStart(256, '0');
}
function weapi(obj) {
  const text = JSON.stringify(obj);
  const secKey = createSecretKey(16);
  const params = aesCbc(aesCbc(text, presetKey), secKey);
  const encSecKey = rsaEncrypt(secKey);
  return { params, encSecKey };
}

async function post(apiPath, obj) {
  const body = weapi(obj);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let text = '';
  try {
    const resp = await fetch(BASE + apiPath, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: BASE,
        Referer: BASE + '/',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Cookie: buildCookie(),
      },
      body: new URLSearchParams(body).toString(),
      signal: ctrl.signal,
    });
    text = await resp.text();
  } catch (e) {
    return {};
  } finally {
    clearTimeout(timer);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    return {};
  }
}

// quality (前端传) → 网易云 level 枚举映射
const QUALITY_LEVEL = {
  '128k': 'standard',
  '192k': 'higher',
  '320k': 'higher',
  'flac': 'lossless',
  'hires': 'hires',
};

// 原 weapi 直连实现, 作为 song_url_v1 全部失败的终极兜底
async function getUrlWeapi(id, br = 320) {
  try {
    const res = await post('/weapi/song/enhance/player/url', {
      ids: [String(id)],
      br: br * 1000,
      level: 'standard',
      encodeType: 'mp3',
    });
    const d = res.data && res.data[0];
    return d && d.url ? d.url : null;
  } catch (e) {
    return null;
  }
}

// 主取链: 官方 song_url_v1 (与扫码同源协议, 自动注入 WY_COOKIE 登录态)
//   - 高音质无权限 (未登录/非会员) 时 NCM 包会返回 url=null, 这里逐级降级 standard 保证总能拿到可播链接
//   - 全部失败再回退 weapi 直连 (绕过 NCM 包的某些限流)
async function getUrl(id, quality = '320k') {
  const want = QUALITY_LEVEL[quality] || 'higher';
  const levels = [want, 'higher', 'standard'].filter((v, i, a) => a.indexOf(v) === i);
  for (const lv of levels) {
    try {
      const res = await song_url_v1({ id: String(id), level: lv, cookie: WY_COOKIE() });
      const list = (res && res.body && res.body.data) || [];
      const d = list[0];
      if (d && d.url) {
        console.log(`[netease] getUrl ${id} ✅ song_url_v1 level=${lv}`);
        return d.url;
      }
    } catch (e) {
      console.log(`[netease] song_url_v1 level=${lv} 失败:`, e.message);
    }
  }
  console.log(`[netease] getUrl ${id} 降级 weapi 直连`);
  return getUrlWeapi(id, 320);
}

// ==================== 歌词 (官方包 lyric) ====================
async function getLyric(id) {
  try {
    const res = await lyric({
      id: String(id),
      cookie: WY_COOKIE(),
    });
    return (res && res.body && res.body.lrc && res.body.lrc.lyric) || '';
  } catch (e) {
    console.error('[netease] getLyric 失败:', e.message);
    return '';
  }
}

// ==================== 用户数据 (官方包 userAccount / userPlaylist / playlistTrackAll) ====================
// 注: NeteaseCloudMusicApi.userAccount 内部读 cookie 头判断登录态, 不需要手动传 uid.
//   - 命中登录态 → res.body.account.{id, userName, avatarUrl} 真实数据
//   - 未登录或匿名 token → res.body.account 可能是匿名空对象 {id: -1, ...} 或 301 错误码
// 鉴权判定以 status==301 / account.id<0 视为 needLogin

// 提取登录错误码: NeteaseCloudMusicApi 通常把 status 放在 res.body.status
// 实际接口: /api/nuser/account/get 返回 res.body = { account: {...}, profile: {...} }
//          登录失效时 res.status (外层) === 301 表示"未登录"
function parseWyStatus(res) {
  // NeteaseCloudMusicApi 用 (status, body, cookie) 形态返回
  const outer = (res && res.status) || 0
  const body = (res && res.body) || {}
  if (outer === 301) return { needLogin: true }
  if (body.account && Number(body.account.id) < 0) return { needLogin: true }
  if (body.code === 301 || body.code === -460) return { needLogin: true }
  return { needLogin: false }
}

async function getUserProfile(_cookie) {
  try {
    const res = await user_account({ cookie: WY_COOKIE() })
    const st = parseWyStatus(res)
    if (st.needLogin) return { needLogin: true }
    const a = (res && res.body && res.body.account) || {}
    const p = (res && res.body && res.body.profile) || {}
    const uid = a.id || p.userId || 0
    const nick = a.userName || p.nickname || ''
    const avatar = p.avatarUrl || a.avatarUrl || ''
    if (!uid || uid < 0) return { needLogin: true }
    return { nick, avatar, uid, vipType: p.vipType || 0 }
  } catch (e) {
    console.log('[netease] getUserProfile 异常:', e.message)
    return { needLogin: true }
  }
}

async function getUserPlaylists(_cookie) {
  try {
    // 第一步: 拿 uid
    const profileRes = await user_account({ cookie: WY_COOKIE() })
    const st = parseWyStatus(profileRes)
    if (st.needLogin) return { needLogin: true, list: [] }
    const uid = ((profileRes.body && profileRes.body.account && profileRes.body.account.id) || 0)
    if (!uid || uid < 0) return { needLogin: true, list: [] }

    // 第二步: 拉歌单
    const res = await user_playlist({ uid, cookie: WY_COOKIE(), limit: 100, offset: 0 })
    const list = (res && res.body && res.body.playlist) || []
    if (!Array.isArray(list)) return { needLogin: true, list: [] }

    const normalized = list.map((p) => ({
      id: String(p.id),
      name: p.name || '',
      cover: p.coverImgUrl ? p.coverImgUrl + '?param=300y300' : '',
      songCount: p.trackCount || 0,
      // 网易云没有 hostUin 概念, 用 creator.userId 兜底 (创作者 uid); 通常就是当前用户自己
      hostUin: (p.creator && p.creator.userId) || uid,
      creatorNick: (p.creator && p.creator.nickname) || '',
    }))
    return { needLogin: false, list: normalized }
  } catch (e) {
    console.log('[netease] getUserPlaylists 异常:', e.message)
    return { needLogin: true, list: [] }
  }
}

async function getPlaylistSongs(_cookie, playlistId) {
  if (!playlistId) return []
  try {
    const res = await playlist_track_all({
      id: playlistId,
      cookie: WY_COOKIE(),
      limit: 1000,
      offset: 0,
    })
    // res.body 是 song_detail 返回的 songs 数组
    const songs = (res && res.body && res.body.songs) || (res && res.body) || []
    if (!Array.isArray(songs)) return []
    return songs
      .map((item) => ({
        id: String(item.id),
        name: item.name || '',
        artists: (item.ar || []).map((a) => a.name).join(' / '),
        singers: (item.ar || []).map((a) => ({ id: String(a.id || ''), name: a.name || '' })),
        album: (item.al && item.al.name) || '',
        duration: Math.round((item.dt || 0) / 1000),
        cover: item.al && item.al.picUrl ? item.al.picUrl + '?param=300y300' : '',
        needPay: (item.fee || 0) > 0,
        platform: 'netease',
      }))
      .filter((s) => s.id)
  } catch (e) {
    console.log('[netease] getPlaylistSongs 异常:', e.message)
    return []
  }
}

// ==================== 歌手详情 (官方包: artist_detail = /api/artist/head/info/get) ====================
// 双策略 + fallback:
//   1. 优先走 artist_detail (端点 /api/artist/head/info/get), 该接口 crypto=''(直发) 依赖登录态, 匿名 token 经常返空
//   2. fallback 用 cloudsearch(type=100) 单独搜歌手, 该接口是网易云最稳的 5 年老 API, 全字段 (picUrl/musicSize/albumSize/fans) 都有
// 字段回退做厚: 兼容 v3/v4 不同版本的字段命名差异
async function getArtistInfo(id, name) {
  if (!id) return null
  // ===== 第一策略: artist_detail =====
  let data = {}
  try {
    const res = await artist_detail({ id })
    data =
      (res && res.body && res.body.data) ||
      (res && res.body && res.body.artist) ||
      (res && res.body && res.body.intro) ||
      (res && res.body) ||
      {}
    if (process.env.DEBUG_ARTIST) {
      console.log('[netease] artist_detail bodyKeys:', res && res.body ? Object.keys(res.body) : 'null')
      console.log('[netease] artist_detail data 摘要:', JSON.stringify(data).slice(0, 500))
    }
  } catch (e) {
    if (process.env.DEBUG_ARTIST) console.log('[netease] artist_detail 异常:', e.message)
  }
  // ===== 第二策略: cloudsearch type=100 兜底 (常字段更全) =====
  let fall = {}
  if ((!data || !data.id) && name) {
    try {
      const res2 = await cloudsearch({ keywords: name, type: 100, limit: 1 })
      fall = (res2 && res2.body && res2.body.result && res2.body.result.artists && res2.body.result.artists[0]) || {}
      if (process.env.DEBUG_ARTIST) {
        console.log('[netease] cloudsearch fallback 摘要:', JSON.stringify(fall).slice(0, 500))
      }
    } catch (e) {
      if (process.env.DEBUG_ARTIST) console.log('[netease] cloudsearch fallback 异常:', e.message)
    }
  }
  // ===== 合并两套数据 (fallback 字段优先, 因为它更稳) =====
  const merged = { ...(data || {}), ...(fall || {}) }
  if (!merged || !merged.id) {
    if (process.env.DEBUG_ARTIST) console.log('[netease] 两套策略都拿不到 id, 合并后空')
    return null
  }
  return {
    id: String(merged.id || id),
    name: merged.name || '',
    avatar:
      (merged.picUrl ? merged.picUrl + '?param=300y300' : null) ||
      (merged.img1v1Url ? merged.img1v1Url + '?param=300y300' : null) ||
      (merged.cover) ||
      (merged.avatarUrl) ||
      (merged.headPic) ||
      '',
    fans: Number(
      merged.fanCount ||
      merged.fans ||
      merged.fansCnt ||
      merged.fansCount ||
      merged.followedCount ||
      merged.followCount ||
      merged.fans_count ||
      0
    ),
    songsCount: Number(merged.musicSize || merged.songCount || merged.songSize || merged.song_count || 0),
    albumsCount: Number(merged.albumSize || merged.albumCount || merged.album_count || 0),
    platform: 'netease',
  }
}

// 单独拉歌手简介 (artist_desc = /api/artist/introduction). 独立成函数, 懒加载 (info tab 切换时再拉)
// 网易云的 introduction 是数组 [{ti:小标题, txt:正文}, ...], 之前 String() 一刀切会被转成
// "[object Object],[object Object]". 这里解析为多行文本: ti + '\n' + txt, 项之间用 '\n\n' 分隔.
async function getArtistDesc(id) {
  if (!id) return ''
  try {
    const res = await artist_desc({ id })
    const body = (res && res.body) || {}
    let text = ''
    if (Array.isArray(body.introduction)) {
      text = body.introduction
        .map((it) => {
          if (!it) return ''
          const ti = typeof it.ti === 'string' ? it.ti : ''
          const txt = typeof it.txt === 'string' ? it.txt : ''
          if (ti && txt) return ti + '\n' + txt
          return txt || ti || ''
        })
        .filter(Boolean)
        .join('\n\n')
    }
    // introduction 没有的话, 退回 briefDesc (短版) 或 desc
    if (!text) text = String(body.briefDesc || body.desc || '')
    return text.trim()
  } catch (e) {
    console.log('[netease] getArtistDesc 失败:', e.message)
    return ''
  }
}

// ==================== 相似歌曲 + MV (用于"播放相似单曲" / "播放MV") ====================
// 取歌曲详情, 顺带拿 mvid (song_detail 的 mv 字段). mvid=0 表示该歌曲没有 MV
// NeteaseCloudMusicApi 没有专门的"按 songid 查 mvid" 端点, 但 song_detail 返回 mv 字段
async function getSongDetail(ids) {
  try {
    if (!ids) return { mvid: 0, songs: [] }
    const idArr = Array.isArray(ids) ? ids : [ids]
    const res = await song_detail({ ids: idArr.map(String).join(',') })
    const songs = (res && res.body && res.body.songs) || []
    if (!songs.length) return { mvid: 0, songs: [] }
    const first = songs[0]
    return { mvid: Number(first.mv || 0), songs }
  } catch (e) {
    console.log('[netease] getSongDetail 失败:', e.message)
    return { mvid: 0, songs: [] }
  }
}

// 相似歌曲 (simi_song = /api/v1/discovery/simiSong)
async function getSimilarSongs(id, limit = 30) {
  if (!id) return []
  try {
    const res = await simi_song({ id: String(id), limit })
    const songs = (res && res.body && res.body.songs) || []
    return songs.map((item) => ({
      id: String(item.id),
      name: item.name,
      artists: (item.ar || []).map((a) => a.name).join(' / '),
      singers: (item.ar || []).map((a) => ({ id: String(a.id || ''), name: a.name || '' })),
      album: (item.al && item.al.name) || '',
      duration: Math.round((item.dt || 0) / 1000),
      cover: item.al && item.al.picUrl ? item.al.picUrl + '?param=300y300' : '',
      needPay: (item.fee || 0) > 0,
      platform: 'netease',
    }))
  } catch (e) {
    console.log('[netease] getSimilarSongs 失败:', e.message)
    return []
  }
}

// MV 播放链接 (mv_url = /api/song/enhance/play/mv/url)
async function getMvUrl(mvid, r = 1080) {
  if (!mvid) return ''
  try {
    const res = await mv_url({ id: String(mvid), r })
    return (res && res.body && res.body.data && res.body.data.url) || ''
  } catch (e) {
    console.log('[netease] getMvUrl 失败:', e.message)
    return ''
  }
}

// ==================== 专辑详情 (官方包: album = /api/v1/album/${id}, 含 songs) ====================
// 一并返回专辑元信息和歌曲列表; 老版可能拆 album_detail + album_detail_dynamic 两次拉, 我们偷懒一次性走 album
async function getAlbumDetail(id) {
  if (!id) return null
  try {
    const res = await album({ id })
    const body = (res && res.body) || {}
    // 响应通常: res.body = { album: { id, name, picUrl, artist, publishTime, description, size }, songs: [...] }
    const a = body.album || body || {}
    const songsRaw = body.songs || []
    if (!a.id) return null
    return {
      id: String(a.id || id),
      name: a.name || '',
      cover: a.picUrl ? a.picUrl + '?param=600y600' : (a.blurPicUrl || ''),
      artists: (a.artist && a.artist.name) || (Array.isArray(a.artists) ? a.artists.map((x) => x.name).join(' / ') : ''),
      artistId: (a.artist && a.artist.id) || (Array.isArray(a.artists) && a.artists[0] && a.artists[0].id) || '',
      publishTime: a.publishTime ? new Date(a.publishTime).toISOString().slice(0, 10) : '',
      songCount: Number(a.size || songsRaw.length || 0),
      description: a.description || a.briefDesc || '',
      songs: (Array.isArray(songsRaw) ? songsRaw : []).map((s) => ({
        id: String(s.id),
        name: s.name || '',
        artists: (s.ar || []).map((x) => x.name).join(' / '),
        singers: (s.ar || []).map((x) => ({ id: String(x.id || ''), name: x.name || '' })),
        album: (s.al && s.al.name) || a.name || '',
        albumId: String(a.id || id),
        duration: Math.round((s.dt || 0) / 1000),
        cover: s.al && s.al.picUrl ? s.al.picUrl + '?param=300y300' : (a.picUrl ? a.picUrl + '?param=300y300' : ''),
        needPay: (s.fee || 0) > 0,
        platform: 'netease',
      })).filter((x) => x.id),
      platform: 'netease',
    }
  } catch (e) {
    console.log('[netease] getAlbumDetail 失败:', e.message)
    return null
  }
}

// ==================== 歌手歌曲 (官方包: artist_songs = /api/v1/artist/songs) ====================
async function getArtistSongs(id, page = 1, num = 50) {
  if (!id) return []
  try {
    const res = await artist_songs({ id, limit: num, offset: (page - 1) * num, order: 'hot' })
    // /api/v1/artist/songs 响应: res.body = { songs: [...], total: ... }
    // 老 artist/top/song 端点响应: res.body = { hotSongs: [...], code }
    // 兜底到 res.body.list / 直接是数组
    const list =
      (res && res.body && res.body.songs) ||
      (res && res.body && res.body.hotSongs) ||
      (res && res.body && res.body.list) ||
      (Array.isArray(res && res.body) ? res.body : [])
    if (!Array.isArray(list)) return []
    return list
      .map((item) => ({
        id: String(item.id),
        name: item.name || '',
        artists: (item.ar || []).map((a) => a.name).join(' / '),
        singers: (item.ar || []).map((a) => ({ id: String(a.id || ''), name: a.name || '' })),
        album: (item.al && item.al.name) || '',
        duration: Math.round((item.dt || 0) / 1000),
        cover: item.al && item.al.picUrl ? item.al.picUrl + '?param=300y300' : '',
        needPay: (item.fee || 0) > 0,
        platform: 'netease',
      }))
      .filter((s) => s.id)
  } catch (e) {
    console.log('[netease] getArtistSongs 失败:', e.message)
    return []
  }
}

// ==================== 歌手专辑 (artist_album 接口) ====================
async function getArtistAlbums(id, page = 1, num = 30) {
  if (!id) return []
  try {
    const res = await artist_album({ id, limit: num, offset: (page - 1) * num })
    const list = (res && res.body && res.body.hotAlbums) || (res && res.body && res.body.albums) || (res && res.body) || []
    if (!Array.isArray(list)) return []
    return list
      .map((item) => ({
        id: String(item.id),
        name: item.name || '',
        cover: item.picUrl ? item.picUrl + '?param=300y300' : '',
        publishTime: item.publishTime ? new Date(item.publishTime).toISOString().slice(0, 10) : '',
        songCount: Number(item.size || 0),
        platform: 'netease',
      }))
      .filter((a) => a.id)
  } catch (e) {
    console.log('[netease] getArtistAlbums 失败:', e.message)
    return []
  }
}

// ==================== 歌手搜索 (补 id) ====================
// 网易云搜索歌曲返回的 ar[].id 通常是有值的, 但万一缺失, 用 cloudsearch type=100 歌手类型兜底
async function searchSinger(name, limit = 5) {
  if (!name) return []
  try {
    const res = await cloudsearch({
      keywords: name,
      type: 100, // 100 = 歌手
      limit,
      offset: 0,
      cookie: WY_COOKIE(),
    })
    const list = (res && res.body && res.body.result && res.body.result.artists) || []
    return list
      .map((a) => ({ id: String(a.id || ''), name: a.name || '' }))
      .filter((s) => s.id && s.name)
  } catch (e) {
    console.log('[netease] searchSinger 失败:', e.message)
    return []
  }
}

module.exports = {
  searchSong,
  getUrl,
  getLyric,
  getUserProfile,
  getUserPlaylists,
  getPlaylistSongs,
  getArtistInfo,
  getArtistDesc,
  getArtistSongs,
  getArtistAlbums,
  searchSinger,
  getAlbumDetail,
  getSongDetail,
  getSimilarSongs,
  getMvUrl,
};
