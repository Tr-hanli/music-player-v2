// LX Music (洛雪) 音源加载器
// 复刻 globalThis.lx 沙箱环境，加载社区音源脚本(.js)，暴露 getMusicUrl 取播放链接
// 音源脚本来源: https://github.com/guoyue2010/lxmusic- (V260817/推荐/墨澜聚合音源，免费)
const fs = require('fs');
const crypto = require('crypto');

const md5 = (str) => crypto.createHash('md5').update(str).digest('hex');

function aesEncrypt(data, mode, key, iv) {
  const keyBuf = Buffer.isBuffer(key) ? key : Buffer.from(key, 'utf8');
  const ivBuf = !iv || iv === '' ? null : Buffer.isBuffer(iv) ? iv : Buffer.from(iv, 'utf8');
  const c = crypto.createCipheriv(mode, keyBuf, ivBuf);
  const dataBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
  return Buffer.concat([c.update(dataBuf), c.final()]);
}

function bufToString(buffer, encoding) {
  return Buffer.from(buffer).toString(encoding || 'utf8');
}

// 实现 lx.request(url, options, callback)
function lxRequest(url, options, callback) {
  const opts = options || {};
  const method = (opts.method || 'GET').toUpperCase();
  const headers = opts.headers || {};
  const timeout = opts.timeout || 12000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let body = opts.body;
  fetch(url, { method, headers, body, signal: ctrl.signal })
    .then((r) =>
      r.text().then((text) => ({
        statusCode: r.status,
        headers: r.headers || {},
        body: text,
      }))
    )
    .then((res) => {
      clearTimeout(timer);
      callback(null, res);
    })
    .catch((e) => {
      clearTimeout(timer);
      callback(e);
    });
}

function loadSource(scriptPath) {
  const script = fs.readFileSync(scriptPath, 'utf8');
  let requestHandler = null;
  let initData = null;

  const lx = {
    EVENT_NAMES: { inited: 'inited', request: 'request', created: 'created' },
    request: lxRequest,
    on(event, handler) {
      if (event === lx.EVENT_NAMES.request) requestHandler = handler;
    },
    send(event, data) {
      if (event === lx.EVENT_NAMES.inited) initData = data;
    },
    utils: {
      crypto: { md5, aesEncrypt },
      buffer: { bufToString },
    },
    env: {},
    version: '1.0.0',
    currentScriptInfo: { rawScript: script },
  };

  globalThis.lx = lx;
  try {
    // 脚本通过 const { ... } = globalThis.lx 取环境；用 Function 运行避免污染全局
    new Function(script)();
  } finally {
    delete globalThis.lx;
  }

  if (!requestHandler) throw new Error('音源未注册 request 事件，可能不是合法 LX 音源');

  const sourceList = (initData && initData.sources) || {};

  return {
    name: (initData && initData.sources && Object.keys(sourceList)[0]) || 'lx',
    sources: sourceList,
    // source: tx(腾讯) / wy(网易) / kw(酷我) / kg(酷狗) / mg(咪咕)
    // songId: 各平台歌曲 id（hash / songmid / id 任一）
    // musicInfo: 可选，传入歌名/歌手可触发"按名取链"后端（墨澜等音源支持）
    getMusicUrl(source, songId, quality = '128k', musicInfo = {}) {
      return requestHandler({
        action: 'musicUrl',
        source,
        info: {
          musicInfo: {
            hash: songId,
            songmid: songId,
            id: songId,
            name: musicInfo.name || '',
            singer: musicInfo.singer || musicInfo.artist || '',
            albumName: musicInfo.albumName || musicInfo.album || '',
            interval: musicInfo.interval || musicInfo.duration || '',
          },
          type: quality,
        },
      });
    },
  };
}

module.exports = { loadSource };
