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

// ==================== 取链: 咪咕官方 listen-url (无第三方依赖) =================
// 流程 (参考 foamzou/media-get、zonemeen/musicn 等开源实现):
//   1) 搜索返回的 id 多为 copyrightId, 需先经 resourceinfo.do 解析出 contentId
//      (listen-url 只认 contentId, 传 copyrightId 会返 "资源类型错误 444001")
//   2) 调 listen-url?contentId=...&toneFlag=... 取 data.url
//        - 免费曲: code=000000 且 data.url 有值 → 直链可播
//        - VIP/会员曲: code=000000 但 data.cannotCode=440006, 无 url → 返回 null (本应用未接咪咕登录)
// 关键: channel 必须作为【请求头】传入 (作为 query 参数会被服务端判 "channel不能为空")
const MIGU_RESINFO = 'https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do';
const MIGU_LISTEN = 'https://app.c.nf.migu.cn/MIGUM2.0/v2.0/content/listen-url';
const MIGU_HEADERS = { 'User-Agent': UA, Referer: 'https://music.migu.cn/' };
// 前端音质 → 咪咕 toneFlag
const QUALITY_TONE = { '128k': 'LQ', '192k': 'PQ', '320k': 'HQ', 'flac': 'SQ', 'hires': 'ZQ' };

// copyrightId / contentId / songId → contentId (listen-url 只认 contentId)
async function resolveContentId(id) {
  for (const key of ['copyrightId', 'contentId']) {
    try {
      const u = `${MIGU_RESINFO}?${key}=${encodeURIComponent(id)}&resourceType=2`;
      const r = await fetch(u, { headers: MIGU_HEADERS });
      const j = await r.json();
      const res = j.resource && j.resource[0];
      if (res && res.contentId) return String(res.contentId);
    } catch (e) {
      /* 忽略, 试下一个 key */
    }
  }
  return null;
}

// 用 contentId 取播放直链
async function listenUrl(contentId, tone) {
  try {
    const u =
      `${MIGU_LISTEN}?netType=01&toneFlag=${tone}&resourceType=2&contentId=${encodeURIComponent(contentId)}`;
    const r = await fetch(u, { headers: { ...MIGU_HEADERS, channel: '14' } });
    const j = await r.json();
    if (j.code === '000000' && j.data && (j.data.url || j.data.playUrl)) {
      const url = j.data.url || j.data.playUrl;
      console.log(`[migu] getUrl ${contentId} ✅ 官方直链 (tone=${tone})`);
      return url;
    }
    if (j.code === '000000' && j.data && j.data.cannotCode) {
      console.log(`[migu] getUrl ${contentId} 受限 (cannotCode=${j.data.cannotCode}, 多为VIP/会员曲)`);
    } else {
      console.log(`[migu] getUrl ${contentId} 异常响应 code=${j.code} info=${j.info}`);
    }
  } catch (e) {
    console.log(`[migu] getUrl ${contentId} 异常:`, e.message);
  }
  return null;
}

async function getUrl(id, quality = '320k') {
  const tone = QUALITY_TONE[quality] || 'HQ';
  const cid = await resolveContentId(id);
  const target = cid || id; // 已解析用 contentId, 否则原样尝试 (可能本身就是 contentId)
  return listenUrl(target, tone);
}

module.exports = { searchSong, getUrl };
