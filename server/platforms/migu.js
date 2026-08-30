// 咪咕音乐搜索（尽力而为：搜索接口部分网络被 SPA 网关拦截，失败返回空，不影响整体）
const UA = 'Mozilla/5.0 (Linux; U; Android 12; zh-cn) AppleWebKit/533.1 (KHTML, like Gecko) Version/5.0 Mobile Safari/533.1';

async function searchSong(keyword, limit = 30, page = 1) {
  try {
    const url =
      'https://music.migu.cn/api/search/searchAll?keyword=' +
      encodeURIComponent(keyword) +
      '&type=2&pageSize=' +
      limit +
      '&pageNo=' +
      page;
    const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://music.migu.cn/' } });
    const t = await r.text();
    let j;
    try {
      j = JSON.parse(t);
    } catch (e) {
      return [];
    }
    const list = (j.data && j.data.list) || [];
    return list.slice(0, limit).map((it) => ({
      id: String(it.id || it.songId || it.copyrightId || ''),
      name: it.name || it.songName || '(未知)',
      artists: Array.isArray(it.singer)
        ? it.singer.map((a) => a.name).join('/')
        : it.artists || it.singer || '',
      album: it.album || it.albumName || '',
      duration: (parseInt(it.duration, 10) || 0) * 1000,
      cover: it.pic || it.cover || '',
      needPay: false,
    }));
  } catch (e) {
    return [];
  }
}

module.exports = { searchSong };
