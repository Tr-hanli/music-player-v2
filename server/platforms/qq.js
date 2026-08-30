'use strict';
// QQ音乐 —— 搜索/播放链接/歌词（免登录，免费歌曲）
const crypto = require('crypto');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const base64strip = (buf) => Buffer.from(buf).toString('base64').replace(/[+/=]/g, '');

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

async function searchSong(keyword, limit = 30, page = 1) {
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
    album: item.albumname || '',
    duration: Number(item.interval) || 0,
    cover: item.albummid
      ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${item.albummid}.jpg`
      : '',
    needPay: item.pay ? item.pay.payplay === 1 : false,
  }));
}

async function getUrl(id) {
  const guid = String(Math.floor(Math.random() * 1e9));
  const data = {
    req_0: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        guid,
        songmid: [id],
        filename: [`M500${id}.mp3`],
        songtype: [0],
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
  const info = j && j.req_0 && j.req_0.data && j.req_0.data.midurlinfo && j.req_0.data.midurlinfo[0];
  const purl = info && info.purl;
  if (!purl) return null;
  return purl.startsWith('http') ? purl : 'https://dl.stream.qqmusic.qq.com/' + purl;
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

module.exports = { searchSong, getUrl, getLyric };
