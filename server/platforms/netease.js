'use strict';
// 网易云音乐 —— weapi 加密直连（免登录）
const crypto = require('crypto');

const iv = Buffer.from('0102030405060708');
const presetKey = Buffer.from('0CoJUm6Qyw8W8jud');
const pubKey = '010001';
const modulus =
  '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';

const BASE = 'https://music.163.com';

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
  const resp = await fetch(BASE + apiPath, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: BASE,
      Referer: BASE + '/',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      Cookie: 'appver=1.5.2;',
    },
    body: new URLSearchParams(body).toString(),
  });
  return resp.json();
}

async function searchSong(keyword, limit = 30, page = 1) {
  const res = await post('/weapi/cloudsearch/get/web?csrf_token=', {
    s: keyword,
    type: 1,
    limit,
    offset: (page - 1) * limit,
  });
  const songs = (res.result && res.result.songs) || [];
  return songs.map((item) => ({
    id: String(item.id),
    name: item.name,
    artists: (item.ar || []).map((a) => a.name).join(' / '),
    album: (item.al && item.al.name) || '',
    duration: Math.round((item.dt || 0) / 1000),
    cover: item.al && item.al.picUrl ? item.al.picUrl + '?param=300y300' : '',
    needPay: (item.fee || 0) > 0,
  }));
}

async function getUrl(id, br = 320) {
  const res = await post('/weapi/song/enhance/player/url', {
    ids: [String(id)],
    br: br * 1000,
    level: 'standard',
    encodeType: 'mp3',
  });
  const d = res.data && res.data[0];
  return d && d.url ? d.url : null;
}

async function getLyric(id) {
  const res = await post('/weapi/song/lyric?csrf_token=', {
    id: String(id),
    lv: -1,
    kv: -1,
    tv: -1,
  });
  return (res.lrc && res.lrc.lyric) || (res.tlyric && '') || '';
}

module.exports = { searchSong, getUrl, getLyric };
