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

// ==================== 取链: 酷我官方 antiserver (免登录, 直链 mp3, 无第三方依赖) =================
// 端点: http://antiserver.kuwo.cn/anti.s?format=mp3&rid={rid}&type=convert_url&br={br}
// 参考 Mineradio/各开源播放器: 此端点是酷我官方"格式转换"服务, 返回可直接播放的 mp3 直链, 无需登录态/签名。
// br 支持 128kmp3 / 192kmp3 / 320kmp3 / 2000kflac (实测不同 br 返回同一资源池, 以 320k 为主)。
async function getUrl(id) {
  const rid = String(id).replace(/^MUSIC_/i, '');
  if (!/^\d+$/.test(rid)) return null;
  const url =
    'http://antiserver.kuwo.cn/anti.s?' +
    new URLSearchParams({ format: 'mp3', rid, type: 'convert_url', br: '320kmp3' }).toString();
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://www.kuwo.cn/' } });
    const t = await r.text();
    if (t && /^https?:\/\//i.test(t.trim())) {
      console.log(`[kuwo] getUrl ${rid} ✅ 官方直链`);
      return t.trim();
    }
    console.log(`[kuwo] getUrl ${rid} 返空 (${t.slice(0, 60)})`);
  } catch (e) {
    console.log(`[kuwo] getUrl ${rid} 异常:`, e.message);
  }
  return null;
}

module.exports = { searchSong, getUrl };
