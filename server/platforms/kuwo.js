// 酷我音乐搜索（尽力而为：部分网络需 kw_token csrf，失败返回空，不影响整体）
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

async function searchSong(keyword, limit = 30, page = 1) {
  try {
    const token =
      Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
    const url =
      'https://www.kuwo.cn/api/www/search/searchMusicByKeyWord?key=' +
      encodeURIComponent(keyword) +
      '&pn=' +
      page +
      '&rn=' +
      limit;
    const r = await fetch(url, {
      headers: { Referer: 'https://www.kuwo.cn/', Cookie: 'kw_token=' + token, 'User-Agent': UA },
    });
    const j = await r.json();
    const list = (j.data && j.data.list) || [];
    return list.map((it) => ({
      id: String(it.rid),
      name: it.name,
      artists: it.artist || '',
      album: it.album || '',
      duration: (parseInt(it.duration, 10) || 0) * 1000,
      cover: it.pic || '',
      needPay: false,
    }));
  } catch (e) {
    return [];
  }
}

module.exports = { searchSong };
