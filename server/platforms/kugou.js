'use strict';
// 酷狗音乐 —— 搜索（可用）/ 播放链接 + 歌词（best-effort，需正确签名）
const crypto = require('crypto');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const SECRET = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';
const SEARCH_SECRET = 'NVPhEkGkGrn47WOZ';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

// 酷狗 songinfo 签名：参数按固定顺序以 key=value 直接拼接（无 &），头尾夹密钥后 MD5
const SIGN_ORDER = [
  'appid',
  'clienttime',
  'clientver',
  'dfid',
  'encode_album_audio_id',
  'mid',
  'platid',
  'srcappid',
  'token',
  'userid',
  'uuid',
];
function songinfoSign(p) {
  let s = SECRET;
  for (const k of SIGN_ORDER) s += k + '=' + p[k];
  s += SECRET;
  return md5(s);
}

async function searchSong(keyword, limit = 30, page = 1) {
  const mid = Math.random().toString(36).slice(2, 13);
  const clienttime = Date.now();
  const params = {
    keyword,
    page: String(page),
    pagesize: String(limit),
    platform: 'WebFilter',
    userid: '-1',
    clienttime: String(clienttime),
    mid,
    privilege: '2',
    srcappid: '2919',
    apiver: '1',
    sign: md5(keyword + clienttime + mid + SEARCH_SECRET),
  };
  const url =
    'https://songsearch.kugou.com/song_search_v2?' + new URLSearchParams(params).toString();
  const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://www.kugou.com/' } });
  const j = await r.json();
  const list = (j && j.data && j.data.lists) || [];
  return list.map((item) => ({
    id: item.FileHash || item.HQFileHash, // 播放用 hash
    rawId: item.FileHash,
    hqHash: item.HQFileHash,
    name: item.SongName,
    artists: item.SingerName || (item.Singers || []).map((s) => s.name).join(' / '),
    album: item.AlbumName || '',
    duration: Number(item.Duration) || 0,
    cover: item.Image || item.AlbumImage || '',
  }));
}

async function getUrl(id) {
  const uuid = crypto.randomUUID().replace(/-/g, '');
  const clienttime = Date.now();
  const dfid = '74a7fd31239b4df8a624e8ef94c45d70';
  const p = {
    appid: '1014',
    clientver: '20000',
    clienttime: String(clienttime),
    dfid,
    encode_album_audio_id: id,
    mid: uuid,
    platid: '4',
    srcappid: '2919',
    token: '',
    userid: '0',
    uuid,
  };
  p.signature = songinfoSign(p);
  const url =
    'https://wwwapi.kugou.com/play/songinfo?' + new URLSearchParams(p).toString();
  const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://www.kugou.com/' } });
  const j = await r.json();
  const playUrl = j && j.data && j.data.play_url;
  return playUrl || null;
}

async function getLyric(id) {
  const uuid = crypto.randomUUID().replace(/-/g, '');
  const clienttime = Date.now();
  const dfid = '74a7fd31239b4df8a624e8ef94c45d70';
  const p = {
    appid: '1014',
    clientver: '20000',
    clienttime: String(clienttime),
    dfid,
    encode_album_audio_id: id,
    mid: uuid,
    platid: '4',
    srcappid: '2919',
    token: '',
    userid: '0',
    uuid,
  };
  p.signature = songinfoSign(p);
  const url =
    'https://wwwapi.kugou.com/play/songinfo?' + new URLSearchParams(p).toString();
  const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://www.kugou.com/' } });
  const j = await r.json();
  return (j && j.data && j.data.lyrics) || '';
}

module.exports = { searchSong, getUrl, getLyric };
