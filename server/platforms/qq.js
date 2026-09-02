'use strict';
// QQ音乐 —— 搜索/播放链接/歌词（免登录，免费歌曲）
const crypto = require('crypto');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const base64strip = (buf) => Buffer.from(buf).toString('base64').replace(/[+/=]/g, '');

// 歌手详情/歌曲/专辑: 走 QQ 官方 musicu.fcg 协议层 (参考 Mineradio 源码)
//   v22.6: 之前复用 NeteaseCloudMusicApi 的 tencent_*, 该包 tencent 端几乎全废
//          现手搓 music.web_singer_info_svr.get_singer_detail_info, 自带 QQ cookie 也可 (已登录用户拿更多字段)
// v22.5 之前的 import (NCM 包) 已删除, 不再需要任何额外 npm 依赖

// QQ musicu.fcg 规范签名（zzb 前缀算法）
const headMap = [21, 4, 9, 26, 16, 20, 27, 30];
const tailMap = [18, 11, 3, 2, 1, 7, 6, 25];
const middleMap = [212, 45, 80, 68, 195, 163, 163, 203, 157, 220, 254, 91, 204, 79, 104, 6];

function qqSign(data) {
  const hex = md5(data);
  const middle = [];
  for (let i = 0; i < 16; i++) {
    const x1 = parseInt(hex[2 * i], 16);
    const x2 = parseInt(hex[2 * i + 1], 16);
    const x3 = (x1 * 16) ^ x2 ^ middleMap[i];
    middle.push(x3 & 0xff);
  }
  const mid = base64strip(Buffer.from(middle));
  let sign = 'zzb' + headMap.map((i) => hex[i]).join('') + mid + tailMap.map((i) => hex[i]).join('');
  return sign.toLowerCase();
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

// 可选协议层：qq-music-api（jsososo 维护，npm 包名 qq-music-api）。
// 若用户本机 npm i 安装过则用作更稳的官方协议层；未安装或任何报错都自动回退到下方自带 fetch 实现（永不阻断）。
let _qmApi = null;
let _qmApiTried = false;
function qmApi() {
  if (_qmApiTried) return _qmApi;
  _qmApiTried = true;
  try {
    _qmApi = require('qq-music-api');
    console.log('[qq] qq-music-api 已加载，搜索走官方协议层');
  } catch (e) {
    _qmApi = null;
    console.log('[qq] qq-music-api 未安装（可选），搜索用自带实现');
  }
  return _qmApi;
}

// 把 qq-music-api 的搜索返回项映射成本项目统一歌曲结构
function mapQmSong(item) {
  return {
    id: item.songmid || item.mid,
    name: item.songname || item.name || '',
    artists: (item.singer || []).map((s) => s.name).join(' / '),
    singers: (item.singer || []).map((s) => ({ id: s.mid || s.singer_mid || '', name: s.name || '' })),
    album: item.albumname || item.album || '',
    duration: Number(item.interval) || 0,
    cover: item.albummid
      ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${item.albummid}.jpg`
      : '',
    needPay: item.pay ? item.pay.payplay === 1 : false,
  };
}

async function searchSong(keyword, limit = 30, page = 1) {
  // 优先：qq-music-api 官方协议层（若已安装）
  const api = qmApi();
  if (api) {
    try {
      const j = await api.api('search', { key: keyword, limit: String(limit), page: String(page) });
      const list =
        (j && j.data && j.data.song && j.data.song.list) ||
        (j && j.data && j.data.list) ||
        [];
      if (Array.isArray(list) && list.length) {
        return list.map(mapQmSong).filter((s) => s.id);
      }
    } catch (e) {
      console.log('[qq] search 走 qq-music-api 失败，回退自带实现:', e.message);
    }
  }
  // 回退：自带 fetch 实现
  const url =
    'https://c.y.qq.com/soso/fcgi-bin/client_search_cp?' +
    new URLSearchParams({
      p: String(page),
      n: String(limit),
      w: keyword,
      aggr: '1',
      lossless: '1',
      cr: '1',
      format: 'json',
    }).toString();
  const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://y.qq.com/' } });
  const j = await r.json();
  const list = (j && j.data && j.data.song && j.data.song.list) || [];
  return list.map((item) => ({
    id: item.songmid,
    name: item.songname,
    artists: (item.singer || []).map((s) => s.name).join(' / '),
    singers: (item.singer || []).map((s) => ({ id: s.mid || s.singer_mid || '', name: s.name || '' })),
    album: item.albumname || '',
    duration: Number(item.interval) || 0,
    cover: item.albummid
      ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${item.albummid}.jpg`
      : '',
    needPay: item.pay ? item.pay.payplay === 1 : false,
  }));
}

// ==================== 取链: 带登录态 VIP 取链优先, 匿名 vkey 兜底 (v23 修复: 支持 quality + 自动降级) ===
// 参考 Mineradio qq-vip-api: 走登录态官方接口, 不依赖第三方公益后端
// 参考 Mineradio server.js: 走官方 vkey.GetVkeyServer, 带登录态 (uin + authst=musicKey + Cookie) 解锁 VIP 曲
// 关键参数: comm.ct = musicKey?19:24, comm.authst = musicKey, param.uin = 真实 uin (非 '0')
//
// 音质档位 (与前端 player.quality 对齐):
//   '128k'  → M800{id}.mp3   MP3 128k
//   '320k'  → M500{id}.mp3   MP3 320k
//   'flac'  → F000{id}.flac  无损 FLAC (需普通绿钻)
//   'hires' → RS01{id}.flac  母带 Hi-Res (需豪华绿钻)
// 自动降级: 一次 vkey 请求把降级链全传 (hires→flac→320k→128k), vkey 按顺序填 purl,
//   无权限的留空, 取首个有 purl 的即可 — 用户拿不到顶级音质但至少能听

// QQ filename 前缀 (按音质档位)
const QUALITY_FILENAME = {
  '128k':  (id) => `M800${id}.mp3`,
  '320k':  (id) => `M500${id}.mp3`,
  'flac':  (id) => `F000${id}.flac`,
  'hires': (id) => `RS01${id}.flac`,
};
// 降级链顺序 (高到低)
const QUALITY_LADDER = ['hires', 'flac', '320k', '128k'];

// 构造 filename 降级链: 从指定 quality 开始, 一路降到最低
function filenameLadder(id, quality) {
  const startIdx = QUALITY_LADDER.indexOf(quality);
  const ladder = startIdx >= 0 ? QUALITY_LADDER.slice(startIdx) : ['320k', '128k'];
  return ladder.map((q) => QUALITY_FILENAME[q](id));
}

// 带登录态的官方 VIP 取链 (解锁付费/VIP 曲)
//   quality: '128k'|'320k'|'flac'|'hires', 自动降级
async function getUrlVip(id, cookie, quality = '320k') {
  const uin = getUin(cookie);
  const m = cookieMap(cookie);
  // musicKey 优先级与 Mineradio 一致: qm_keyst > qqmusic_key > music_key > wxskey
  const musicKey = m.qm_keyst || m.qqmusic_key || m.music_key || m.wxskey || '';
  const guid = String(Math.floor(Math.random() * 1e9));
  const comm = { uin: uin ? Number(uin) : 0, format: 'json', ct: musicKey ? 19 : 24, cv: 0 };
  if (musicKey) comm.authst = musicKey;
  const filenames = filenameLadder(id, quality);
  const data = {
    comm,
    req_0: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        guid,
        songmid: filenames.map(() => id), // 必须与 filename 长度一致 (对齐 Mineradio: filenames.map(()=>songmid))
        filename: filenames, // 降级链全传, vkey 按数组顺序填 purl
        songtype: filenames.map(() => 0),
        uin: String(uin || 0),
        loginflag: 1,
        platform: '20',
      },
    },
  };
  const ds = JSON.stringify(data);
  const sign = qqSign(ds);
  const url =
    QQ_MUSICU_URL +
    '?' +
    new URLSearchParams({
      loginUin: String(uin || 0),
      hostUin: '0',
      format: 'json',
      inCharset: 'utf8',
      outCharset: 'utf-8',
      notice: '0',
      platform: 'yqq.json',
      needNewCode: '0',
      sign,
      data: ds,
    }).toString();
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, Referer: 'https://y.qq.com/', Cookie: cookie },
  });
  const j = await r.json();
  const d = j && j.req_0 && j.req_0.data;
  const infos = d && d.midurlinfo;
  if (!Array.isArray(infos) || !infos.length) return null;
  const sip = (d && d.sip && d.sip[0]) || 'https://dl.stream.qqmusic.qq.com/';
  // 找到第一个有 purl 的 (对应的 filename 即实际命中音质)
  for (let i = 0; i < infos.length; i++) {
    const info = infos[i];
    if (info && info.purl) {
      const gotName = filenames[i] || '';
      // 日志: 实际命中的音质 (供排查 Hi-Res 拿不到自动降到 FLAC/MP3 的情况)
      console.log(`[qq] VIP 命中 ${gotName} (请求 q=${quality}, 降级链 ${filenames.join('|')})`);
      return info.purl.startsWith('http') ? info.purl : sip + info.purl;
    }
  }
  console.log(`[qq] VIP 全降级链返空 (q=${quality}, 链 ${filenames.join('|')})`);
  return null;
}

// 匿名 vkey (免费曲兜底, 无需登录态) — 也按 quality 自动降级
async function getUrlFree(id, quality = '320k') {
  const guid = String(Math.floor(Math.random() * 1e9));
  const filenames = filenameLadder(id, quality);
  const data = {
    req_0: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        guid,
        songmid: filenames.map(() => id), // 必须与 filename 长度一致 (对齐 Mineradio)
        filename: filenames,
        songtype: filenames.map(() => 0),
        uin: '0',
        loginflag: 1,
        platform: '20',
      },
    },
    comm: { uin: 0, format: 'json', ct: 24, cv: 0 },
  };
  const ds = JSON.stringify(data);
  const sign = qqSign(ds);
  const url =
    'https://u.y.qq.com/cgi-bin/musicu.fcg?' +
    new URLSearchParams({
      loginUin: '0',
      hostUin: '0',
      format: 'json',
      inCharset: 'utf8',
      outCharset: 'utf-8',
      notice: '0',
      platform: 'yqq.json',
      needNewCode: '0',
      sign,
      data: ds,
    }).toString();
  const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://y.qq.com/' } });
  const j = await r.json();
  const infos = j && j.req_0 && j.req_0.data && j.req_0.data.midurlinfo;
  if (!Array.isArray(infos) || !infos.length) return null;
  const sip = (j.req_0.data.sip && j.req_0.data.sip[0]) || 'https://dl.stream.qqmusic.qq.com/';
  for (let i = 0; i < infos.length; i++) {
    const info = infos[i];
    if (info && info.purl) {
      const gotName = filenames[i] || '';
      console.log(`[qq] FREE 命中 ${gotName} (请求 q=${quality})`);
      return info.purl.startsWith('http') ? info.purl : sip + info.purl;
    }
  }
  console.log(`[qq] FREE 全降级链返空 (q=${quality})`);
  return null;
}

// 主取链: 登录态 VIP 取链优先 → 匿名 vkey 兜底 (免费曲)
//   quality 支持 '128k'|'320k'|'flac'|'hires', 内部按降级链自动尝试
async function getUrl(id, quality = '320k') {
  const cookie = process.env.TX_COOKIE || '';
  if (cookie) {
    try {
      const url = await getUrlVip(id, cookie, quality);
      if (url) {
        console.log(`[qq] getUrl ${id} ✅ VIP 取链 (q=${quality})`);
        return url;
      }
      console.log(`[qq] getUrl ${id} VIP 取链返空, 降级匿名 vkey (q=${quality})`);
    } catch (e) {
      console.log(`[qq] getUrl ${id} VIP 取链异常:`, e.message);
    }
  }
  return getUrlFree(id, quality);
}

async function getLyric(id) {
  const url =
    'https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?' +
    new URLSearchParams({
      songmid: id,
      format: 'json',
      nobit: '1',
      nobtformat: '1',
      _: String(Date.now()),
    }).toString();
  const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://y.qq.com/' } });
  const j = await r.json();
  let lyric = (j && j.lyric) || '';
  // 部分情况下歌词是 base64
  if (lyric && !lyric.includes('[')) {
    try {
      lyric = Buffer.from(lyric, 'base64').toString('utf8');
    } catch (e) {
      /* ignore */
    }
  }
  return lyric || '';
}

// ===== 登录态相关：用户信息 / 我的歌单 / 歌单歌曲 =====
// 依赖 process.env.TX_COOKIE（QQ扫码登录后写入，含 uin / p_skey / g_tk / qqmusic_key）

// cookie 串 → map
function cookieMap(cookie) {
  const m = {};
  if (!cookie) return m;
  cookie.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) m[k] = v;
  });
  return m;
}

// uin：cookie 里形如 o1234567890（带 o 前缀）或纯数字，统一取数字部分
// 来源顺序：uin > qqmusic_uin > loginUin > pt2gguin（QQ 群号）> p_uin（hex）
//   兜底：wxuin（微信登录态）> openid（取尾部数字）
function getUin(cookie) {
  const m = cookieMap(cookie);
  // 1) 直接数字字段
  for (const k of ['uin', 'qqmusic_uin', 'loginUin', 'pt2gguin']) {
    if (m[k]) {
      const d = String(m[k]).replace(/\D/g, '');
      if (d) return d;
    }
  }
  // 2) p_uin 是 hex（如 "0A1B2C3D4E"），截取非零部分纯数字
  if (m.p_uin) {
    const hex = String(m.p_uin).replace(/[^0-9a-fA-F]/g, '');
    if (hex) {
      try {
        const dec = BigInt('0x' + hex).toString();
        if (dec && dec.length >= 5) return dec;
      } catch (_) { /* fall through */ }
    }
  }
  // 3) 微信登录态 wxuin
  if (m.wxuin) {
    const d = String(m.wxuin).replace(/\D/g, '');
    if (d) return d;
  }
  return '';
}

// hash33 —— QQ 系 g_tk 标准算法（与 ptlogin2 的 ptqrtoken 同源）
function hash33(s) {
  let hash = 5381;
  for (let i = 0; i < s.length; i++) {
    hash += (hash << 5) + s.charCodeAt(i);
  }
  return hash & 0x7fffffff;
}

// g_tk：cookie 里带了就直接用，否则用 skey 算（p_skey 优先，其次 y.qq.com 的 qm_keyst，再 skey），都没有才 5381 兜底
// 关键：书签导入的 cookie 在 y.qq.com 域，含 qqmusic_key/qm_keyst 但不含 p_skey（p_skey 是 graph.qq.com 域）。
// 因此必须拿 qm_keyst 当 skey 来算 g_tk，否则 fcg_user_created_diss / fcg_ucc_getcdinfo_byids_cp 会校验失败 → 歌单空。
function getGtk(cookie) {
  const m = cookieMap(cookie);
  if (m.g_tk) return String(m.g_tk);
  const skey = m.p_skey || m.qm_keyst || m.skey || '';
  return skey ? String(hash33(skey)) : '5381';
}

// 带 cookie 的统一 GET：12s 超时 + JSON 解析容错（坏响应返 {} 不抛）
// 关键：QQ 对 c.y.qq.com 的反爬要求「Origin: https://y.qq.com」+ 完整浏览器头，
// 否则 fcg_user_created_diss 等会返占位（disslist.len=1）。Origin 由 caller 传。
async function qqGet(url, params, cookie, referer, origin) {
  const qs = new URLSearchParams(params).toString();
  const full = url + (url.includes('?') ? '&' : '?') + qs;
  const ref = referer || 'https://y.qq.com/';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(full, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        Referer: ref,
        Origin: origin || new URL(ref).origin,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      signal: ctrl.signal,
    });
    const text = await r.text();
    try {
      return JSON.parse(text);
    } catch (e) {
      return {};
    }
  } catch (e) {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

// 用户信息（昵称 + 头像）
// 端点：c.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg（需登录 cookie，未登录返 code 1000）
// 关键：扒 jsososo 源码确认此接口只传 cid/userid/reqfrom，g_tk/loginUin/hostUin 都不要传
// （多传会被 QQ 校验拒绝返 1000）
async function getUserProfile(cookie) {
  const uin = getUin(cookie);
  if (!uin) {
    console.log('[qq] getUserProfile: no uin in cookie');
    return { needLogin: true };
  }
  // 诊断日志：完整 cookie 字段 dump（你重启后看 cmd 一眼能看出 uin 究竟有没有）
  const m = cookieMap(cookie);
  const allKeys = Object.keys(m);
  console.log(
    `[qq] getUserProfile uin=${uin || '(no uin!)'} ` +
    `cookieKeys=[${allKeys.join(',')}] (${allKeys.length} fields)`
  );
  for (const k of allKeys) {
    const v = String(m[k] || '');
    const preview = v.length > 40 ? v.slice(0, 40) + '...' : v;
    console.log(`[qq]   ${k}=${preview} (len=${v.length})`);
  }

  const j = await qqGet(
    'https://c.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg',
    {
      cid: 205360838,
      userid: uin,
      reqfrom: 1,
    },
    cookie,
    'https://y.qq.com/portal/profile.html'
  );
  console.log(
    `[qq] profile resp: code=${j.code} hasData=${!!j.data} ` +
    `creator.nick=${(j.data && j.data.creator && j.data.creator.nick) || '(empty)'}`
  );
  if (j.code === 1000) return { needLogin: true };

  const d = j.data || {};
  const c = d.creator || {};
  const encryptUin = c.encrypt_uin || d.encrypt_uin || '';

  // 头像：优先接口字段，兜底用 encrypt_uin 拼（QQ音乐头像 URL 规则固定），再兜底用 uin
  const avatar =
    c.avatar ||
    c.headpic ||
    c.pic ||
    c.logo ||
    (encryptUin
      ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${encryptUin}.jpg`
      : `https://y.gtimg.cn/music/photo_new/T001R300x300M000${uin}.jpg`);

  return {
    nick: c.nick || c.hostname || d.hostname || '',
    avatar,
    uin,
    encryptUin,
  };
}

// 我创建的歌单（含"我喜欢"，dirid === 201）
// 端点：c.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss（code 1000 未登录 / 4000 未公开）
// 关键：扒 jsososo 源码确认 hostUin 和 loginUin 都写死 0（不传真实 uin），
// g_tk 此接口对校验不严，源码直接写 5381；我们优先用 cookie 里的真实 g_tk 拿更好
async function getUserPlaylists(cookie) {
  const uin = getUin(cookie);
  if (!uin) {
    console.log('[qq] getUserPlaylists: no uin in cookie');
    return { needLogin: true, list: [] };
  }
  const m = cookieMap(cookie);
  const g_tk = getGtk(cookie);
  console.log(
    `[qq] getUserPlaylists uin=${uin} g_tk=${g_tk} ` +
    `qm_keyst.len=${(m.qm_keyst || '').length} qqmusic_key.len=${(m.qqmusic_key || '').length}`
  );

  const j = await qqGet(
    'https://c.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss',
    {
      hostUin: 0, // 写死 0（不要传真实 uin，会触发 1000）
      hostuin: uin,
      sin: 0,
      ein: 200,
      size: 200,
      g_tk,
      loginUin: uin || 0, // 真实 uin（关键！jsososo 写 0 是错的, 真实 uin 才能拿到歌单列表）
      format: 'json',
      inCharset: 'utf8',
      outCharset: 'utf-8',
      notice: 0,
      platform: 'yqq.json',
      needNewCode: 0,
      utf8: 1,
      t: Date.now(),
    },
    cookie,
    'https://y.qq.com/portal/profile.html'
  );
  console.log(
    `[qq] playlists resp: code=${j.code} ` +
    `disslist.len=${(j.data && j.data.disslist || []).length} ` +
    `dataKeys=${j.data ? Object.keys(j.data).join(',') : '(no data)'}`
  );
  if (j.code === 1000) return { needLogin: true };
  if (j.code === 4000) return { list: [], message: '该账号未公开歌单' };

  const disslist = (j.data && j.data.disslist) || [];
  const list = disslist
    .map((v) => ({
      id: String(v.dissid || v.tid || ''),
      name: v.diss_name || v.title || '未命名歌单',
      cover: v.diss_cover || v.picurl || v.logo || '',
      songCount: Number(v.song_cnt || v.songnum) || 0,
      playCount: Number(v.listen_num || v.listennum) || 0,
      isFav: Number(v.dirid) === 201,
    }))
    .filter((v) => v.id);

  return {
    list,
    encryptUin: (j.data && j.data.encrypt_uin) || '',
    hostname: (j.data && j.data.hostname) || '',
  };
}

// 歌单详情 → 歌曲列表
// 端点：c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg
async function getPlaylistSongs(cookie, dissid) {
  if (!dissid) return [];
  const uin = getUin(cookie);
  const j = await qqGet(
    'https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg',
    {
      type: 1,
      utf8: 1,
      disstid: String(dissid),
      loginUin: uin || 0,
      g_tk: getGtk(cookie),
      format: 'json',
      inCharset: 'utf8',
      outCharset: 'utf-8',
      platform: 'yqq.json',
      needNewCode: 0,
    },
    cookie,
    'https://y.qq.com/n/yqq/playlist'
  );
  const cd = (j.cdlist && j.cdlist[0]) || {};
  const songlist = cd.songlist || [];
  return songlist
    .map((item) => ({
      id: item.songmid || item.mid,
      name: item.songname || item.name || '',
      artists: (item.singer || []).map((s) => s.name).join(' / '),
      singers: (item.singer || []).map((s) => ({ id: s.mid || s.singer_mid || '', name: s.name || '' })),
      album: item.albumname || item.album || '',
      duration: Number(item.interval) || 0,
      cover: item.albummid
        ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${item.albummid}.jpg`
        : '',
      needPay: item.pay ? item.pay.payplay === 1 : false,
      platform: 'tencent',
    }))
    .filter((s) => s.id);
}

// ==================== 歌手/歌曲/专辑: QQ musicu.fcg 协议层 (v22.6) ====================
// 参考 Mineradio `handleQQArtistDetail` (XxHuberrr/Mineradio/server.js), 自己手搓, 端点:
//   - music.web_singer_info_svr / get_singer_detail_info  → 一次拿 info+singer_brief+songs+stats
//   - music.web_singer_info_svr / get_singer_album        → 专辑列表
// 签名: zzb 算法 (已有内联实现), 不带 cookie 也能匿名使用 (Mineradio 也是匿名), 登录态可选
const QQ_MUSICU_URL = 'https://u.y.qq.com/cgi-bin/musicu.fcg'

// QQ 歌手头像兜底 (T001 模板, 与网页显示一致)
function qqSingerAvatar(singerMid, size) {
  if (!singerMid) return ''
  const px = size || 300
  return `https://y.gtimg.cn/music/photo_new/T001R${px}x${px}M000${singerMid}.jpg`
}

// QQ 专辑封面兜底 (T002 模板)
function qqAlbumCover(albumMid, size) {
  if (!albumMid) return ''
  const px = size || 300
  return `https://y.gtimg.cn/music/photo_new/T002R${px}x${px}M000${albumMid}.jpg`
}

// 把 QQ musicu 里的 track_info 数组元素映射成本项目统一歌曲结构
function mapQQTrack(raw) {
  if (!raw) return null
  const singerList = Array.isArray(raw.singer) ? raw.singer : []
  const album = raw.album || {}
  return {
    id: raw.mid || raw.songmid || '',
    name: raw.name || raw.songname || raw.title || '',
    artists: singerList.map((s) => s.name || s.title || '').filter(Boolean).join(' / '),
    singers: singerList.map((s) => ({ id: s.mid || '', name: s.name || s.title || '' })).filter((s) => s.name),
    album: album.name || album.title || '',
    albumMid: album.mid || '',
    duration: Number(raw.interval) || 0,
    cover: album.mid ? qqAlbumCover(album.mid, 300) : '',
    mvId: raw.mv && raw.mv.id ? Number(raw.mv.id) || 0 : 0,
    mvVid: raw.mv && raw.mv.vid ? String(raw.mv.vid) : '',
    publishTime: raw.time_public || (album && album.time_public) || '',
    platform: 'tencent',
  }
}

// QQ musicu.fcg 通用 POST: entryName 是 payload 里的 key, 自动包 comm/ct/24/cv/0, 自动签 sign
//   失败/非 JSON 返 null. cookie 可选 (登录态)
async function qqMusicuRequest(entryName, moduleName, methodName, param, cookie) {
  const payload = {
    comm: { ct: 24, cv: 0 },
    [entryName]: { module: moduleName, method: methodName, param: param || {} },
  }
  const data = JSON.stringify(payload)
  const sign = qqSign(data)
  const url =
    QQ_MUSICU_URL +
    '?' +
    new URLSearchParams({
      loginUin: '0',
      hostUin: '0',
      format: 'json',
      inCharset: 'utf8',
      outCharset: 'utf-8',
      notice: '0',
      platform: 'yqq.json',
      needNewCode: '0',
      sign,
      data,
    }).toString()
  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Referer: 'https://y.qq.com/',
        ...(cookie ? { Cookie: cookie } : {}),
      },
    })
    const text = await r.text()
    let j
    try {
      j = JSON.parse(text)
    } catch (_) {
      return null
    }
    const block = j && j[entryName]
    if (!block || Number(block.code || 0) !== 0) {
      console.log(`[qq] musicu ${entryName}/${methodName} 失败: code=${block && block.code}, msg=${block && block.message}`)
      return null
    }
    return block.data || null
  } catch (e) {
    console.log(`[qq] musicu ${entryName}/${methodName} 异常:`, e.message)
    return null
  }
}

// ==================== 歌手详情 (v22.6: 一次拿全 info+brief+stats+songs) ====================
// 失败 (sign 错/cookie 黑/IP 黑等) 返 null, 前端走 pane 空态
// 实测: 匿名也能拿到 2228万粉丝/754首/67专辑 (G.E.M. 邓紫棋 mid=001fNHEf1SFEFN)
async function getArtistInfo(mid) {
  if (!mid) return null
  const data = await qqMusicuRequest(
    'singer',
    'music.web_singer_info_svr',
    'get_singer_detail_info',
    { sort: 5, singermid: mid, sin: 0, num: 36 }
  )
  if (!data) return null
  const info = data.singer_info || {}
  const baseId = info.id ? String(info.id) : mid
  const baseMid = info.mid || mid
  const brief = typeof data.singer_brief === 'string' ? data.singer_brief : ''
  return {
    id: baseId,
    mid: baseMid,
    name: info.name || '',
    avatar: info.pic || qqSingerAvatar(baseMid, 300),
    fans: Number(info.fans) || 0,
    songsCount: Number(data.total_song) || 0,
    albumsCount: Number(data.total_album) || 0,
    mvSize: Number(data.total_mv) || 0,
    desc: brief,
    brief,
    platform: 'tencent',
  }
}

// 歌手简介 (v22.6: 复用 getArtistInfo 的 singer_brief, 避免重复请求)
async function getArtistDesc(mid) {
  if (!mid) return ''
  const info = await getArtistInfo(mid)
  return (info && (info.desc || info.brief)) || ''
}

// ==================== 歌手歌曲 (v22.6 重写: 走 musicu get_singer_detail_info, sin/num 控制分页) ====================
async function getArtistSongs(mid, page = 1, num = 30) {
  if (!mid) return []
  const _p = Math.max(1, Number(page) || 1)
  const _n = Math.max(1, Number(num) || 30)
  const sin = (_p - 1) * _n
  const data = await qqMusicuRequest(
    'singer',
    'music.web_singer_info_svr',
    'get_singer_detail_info',
    { sort: 5, singermid: mid, sin, num: _n }
  )
  if (!data) return []
  const rawSongs = Array.isArray(data.songlist) ? data.songlist : []
  return rawSongs
    .map((it) => mapQQTrack(it && (it.track_info || it.songInfo || it.songinfo || it.song) || it))
    .filter((s) => s && s.id)
}

// ==================== 歌手专辑 (v22.6: music.web_singer_info_svr / get_singer_album) ====================
async function getArtistAlbums(mid, page = 1, num = 30) {
  if (!mid) return []
  const _p = Math.max(1, Number(page) || 1)
  const _n = Math.max(1, Number(num) || 30)
  const begin = (_p - 1) * _n
  const data = await qqMusicuRequest(
    'singerAlbum',
    'music.web_singer_info_svr',
    'get_singer_album',
    { singermid: mid, order: 'time', begin, num: _n, exstatus: 1 }
  )
  if (!data) return []
  const list = Array.isArray(data.list) ? data.list : []
  return list
    .map((a) => {
      const albumMid = a.album_mid || ''
      const singers = Array.isArray(a.singers) ? a.singers : []
      return {
        id: albumMid,
        name: a.album_name || '',
        cover: albumMid ? qqAlbumCover(albumMid, 300) : '',
        publishTime: a.pub_time || '',
        songCount: Number((a.latest_song && a.latest_song.song_count) || 0),
        artistMid: a.singer_mid || '',
        artists: singers.map((s) => s.singer_name || s.name || '').filter(Boolean).join(' / '),
        singers: singers.map((s) => ({ id: s.singer_mid || '', name: s.singer_name || '' })).filter((s) => s.name),
        platform: 'tencent',
      }
    })
    .filter((a) => a.id)
}

// ==================== 歌手搜索 (补 mid) ====================
// QQ 搜索歌曲接口返回的 singer 数组经常没有 mid (只有 name)
// 用此接口按名字搜歌手, 返回 [{id: singermid, name}], 给 chip 点击 fallback 用
async function searchSinger(name, limit = 5) {
  if (!name) return []
  const url =
    'https://c.y.qq.com/soso/fcgi-bin/client_search_singer?' +
    new URLSearchParams({
      w: name,
      n: String(limit),
      format: 'json',
      _: String(Date.now()),
    }).toString()
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://y.qq.com/' } })
    const j = await r.json()
    const list = (j && j.data && j.data.singer && j.data.singer.list) || []
    return list
      .map((s) => ({
        id: s.singer_mid || s.mid || '',
        name: s.singer_name || s.name || '',
      }))
      .filter((s) => s.id && s.name)
  } catch (e) {
    console.log('[qq] searchSinger 失败:', e.message)
    return []
  }
}

// 占位返回: 相似歌曲 + MV (QQ 平台 musicu 未明文支持)
//   v22.6: musicu 已有 `music.mv.mv_first_request` 和 `music.web_singer_info_svr.get_singer_mv`,
//         但是为了不偏离本次修复焦点, 先保留占位, 下次迭代再加
async function getSongDetail(_ids) { return { mvid: 0, songs: [] } }
async function getSimilarSongs(_id, _limit) { return [] }
async function getMvUrl(_mvid) { return '' }
// QQ 平台专辑详情接口: v22.6 暂未实现, 返 null 占位 (前端会显示空态)
async function getAlbumDetail(_albumMid) { return null }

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
  getAlbumDetail,
  searchSinger,
  getUin,
  getGtk,
  getSongDetail,
  getSimilarSongs,
  getMvUrl,
};
