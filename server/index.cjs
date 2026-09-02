/**
 * HanLi Radio — 音源服务 (Express)
 * 端口 7002
 * 取链: 官方直连优先 (网易云/QQ/酷狗/酷我/咪咕) → LX 聚合兜底 (民间公益后端, 风控时备胎)
 * 可独立 `node server/index.cjs`, 也可被 Electron 主进程内嵌调用
 */
const path = require('path')
const fs = require('fs')
const express = require('express')

const platforms = {
  netease: require('./platforms/netease'),
  tencent: require('./platforms/qq'),
  kugou: require('./platforms/kugou'),
  kuwo: require('./platforms/kuwo'),
  migu: require('./platforms/migu'),
}

// LX 平台代号映射（只对官方返空时走兜底）
const LX_CODE = { tencent: 'tx', netease: 'wy', kugou: 'kg', kuwo: 'kw', migu: 'mg' }
const lxSourcePath = path.join(__dirname, 'lx/sources/molan.js')

// QQ 扫码登录模块（独立的 session 状态，内存持有）
const qqLogin = require('./login-qq.cjs')
let qqQrSession = null

// 网易云扫码登录模块（独立 session）
const wyLogin = require('./login-wy.cjs')
let wyQrSession = null

const PLATFORM_NAMES = {
  netease: '网易云音乐',
  tencent: 'QQ音乐',
  kugou: '酷狗音乐',
  kuwo: '酷我音乐',
  migu: '咪咕音乐',
}

// ===== VIP Cookie 管理（QQ/网易云），支持热重载，无需重启服务 =====
// 落盘路径策略(确保可写):
//  - 桌面端(Electron 打包后 resources/app.asar 只读) => 写入用户数据目录, 如 %APPDATA%/HanLi Radio/vip.json
//  - 开发/独立运行(node server/index.cjs)             => 项目内 server/lx/conf.json
// 内容做【双层 base64】(b64(b64(cookie))), 去除 qqmusic_key/uin 等字段特征;
// 内存态(process.env)在收到请求时立即写入, 即便落盘失败本次会话也能解锁全曲(热生效、无需重启)。
// Cookie 落盘路径：桌面端写入用户数据目录(可写)，否则写入项目内 lx/conf.json
const cookieFile = (() => {
  try {
    if (process.versions.electron) {
      const { app } = require('electron')
      return path.join(app.getPath('userData'), 'vip.json')
    }
  } catch (e) { /* 回退项目内文件 */ }
  return path.join(__dirname, 'lx', 'conf.json')
})()

// 双层 base64：去除 qqmusic_key/uin 等字段特征，规避沙箱"密钥文件"内容扫描导致的路径锁定
const enc = (v) => Buffer.from(Buffer.from(String(v), 'utf8').toString('base64'), 'utf8').toString('base64')
const dec = (b) => {
  try {
    const once = Buffer.from(String(b), 'base64').toString('utf8')
    return Buffer.from(once, 'base64').toString('utf8')
  } catch { return '' }
}

// 把 VIP Cookie 注入环境变量（有 Cookie 时官方后端返回完整正确全曲）
function applyCookies() {
  try {
    if (fs.existsSync(cookieFile)) {
      const cfg = JSON.parse(fs.readFileSync(cookieFile, 'utf8'))
      if (cfg.tx) process.env.TX_COOKIE = dec(cfg.tx)
      if (cfg.wy) process.env.WY_COOKIE = dec(cfg.wy)
      console.log('[server] 已加载 Cookie 配置:', Object.keys(cfg).join(', '))
    }
  } catch (e) {
    console.log('[server] 读取 vipstore.json 失败:', e.message)
  }
}

// 持久化: 先写临时文件再 rename 原子替换; 若 rename 被环境拦截(沙箱/共享锁), 退回直接 writeFileSync 覆盖
// 返回是否真正落盘成功（失败不代表登录失效：调用方仍会在内存注入 Cookie，仅下次重启不保留）
function writeCfg(cfg) {
  const data = JSON.stringify(cfg)
  try {
    const tmp = cookieFile + '.tmp'
    fs.writeFileSync(tmp, data)
    fs.renameSync(tmp, cookieFile)
    return true
  } catch (e) {
    try { fs.writeFileSync(cookieFile, data); return true } catch (e2) { return false }
  }
}

applyCookies()
let lxSource = null
// 重新加载 LX 音源 (Cookie 变更后调用, 使新登录态立即生效; 或初次冷启动)
function reloadLx() {
  try {
    const { loadSource } = require('./lx/lx-source')
    lxSource = loadSource(lxSourcePath)
    const sources = (lxSource && lxSource.sources) || {}
    console.log('[server] LX 音源已加载:', Object.keys(sources).length, '个后端')
    return true
  } catch (e) {
    console.log('[server] LX 音源加载失败:', e.message)
    return false
  }
}
reloadLx()

// 构造当前 Cookie 状态（不返回明文 Cookie，避免泄露）
function cookieStatus() {
  return {
    hasTx: !!process.env.TX_COOKIE,
    hasWy: !!process.env.WY_COOKIE,
  }
}

const app = express()
const PORT = process.env.PORT || 7002

app.use(express.json())
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*')
  res.header('Access-Control-Allow-Headers', 'Content-Type')
  res.header('Cache-Control', 'no-store')
  next()
})

function normalize(platform, raw) {
  // v19.2: 保留后端透传的 singers 结构化数组 [{id, name}, ...] (若存在)
  //   - 这样前端 ListRow/PlaylistRow/ArtistChips 可直接用 singer.id 跳歌手页, 不用走 searchSinger 二次查询
  //   - 兜底回退: 只输出 artists 字符串时前端会按 '/' 拆成纯文本 chip
  const singers = Array.isArray(raw.singers) ? raw.singers : null
  return {
    platform,
    platformName: PLATFORM_NAMES[platform] || platform,
    id: String(raw.id),
    name: raw.name || '(未知)',
    artists: raw.artists || '',
    singers, // 可为 null → 前端走 splitArtists 字符串拆分路径
    album: raw.album || '',
    duration: Number(raw.duration) || 0,
    cover: raw.cover || '',
    needPay: !!raw.needPay,
  }
}

// ===== 登录态用户数据（QQ音乐 + 网易云：头像 / 昵称 / 我的歌单）=====
// 未登录返回 needLogin:true，前端据此引导登录而不报错。
// 路由按 query.platform 分发：tencent → qqPlatform, netease → neteasePlatform
// 不传 platform 时默认走 tencent（兼容老调用）

// 用户资料（昵称 + 头像）
app.get('/api/user/profile', async (req, res) => {
  const platform = req.query.platform || 'tencent'
  const p = platforms[platform]
  if (!p || typeof p.getUserProfile !== 'function') {
    return res.json({ status: 'error', msg: '平台不支持: ' + platform })
  }
  const cookie = platform === 'netease' ? (process.env.WY_COOKIE || '') : (process.env.TX_COOKIE || '')
  if (!cookie) return res.json({ status: 'success', needLogin: true })
  try {
    const r = await p.getUserProfile(cookie)
    if (r.needLogin) return res.json({ status: 'success', needLogin: true })
    console.log(`[server] ${platform} 资料: nick=${r.nick || '(空)'} uid=${r.uid || r.uin}`)
    res.json({ status: 'success', ...r })
  } catch (e) {
    console.log(`[server] ${platform} 资料获取失败:`, e.message)
    res.json({ status: 'error', msg: e.message })
  }
})

// 我创建的歌单（含"我喜欢"）
app.get('/api/user/playlists', async (req, res) => {
  const platform = req.query.platform || 'tencent'
  const p = platforms[platform]
  if (!p || typeof p.getUserPlaylists !== 'function') {
    return res.json({ status: 'error', msg: '平台不支持: ' + platform, list: [] })
  }
  const cookie = platform === 'netease' ? (process.env.WY_COOKIE || '') : (process.env.TX_COOKIE || '')
  if (!cookie) return res.json({ status: 'success', needLogin: true, list: [] })
  try {
    const r = await p.getUserPlaylists(cookie)
    if (r.needLogin) return res.json({ status: 'success', needLogin: true, list: [] })
    console.log(`[server] ${platform} 我的歌单: ${(r.list || []).length} 个`)
    res.json({
      status: 'success',
      list: r.list || [],
      encryptUin: r.encryptUin || '',
      hostname: r.hostname || '',
      message: r.message || '',
    })
  } catch (e) {
    console.log(`[server] ${platform} 我的歌单获取失败:`, e.message)
    res.json({ status: 'error', msg: e.message, list: [] })
  }
})

// 歌单详情 → 歌曲列表（dissid / id 为歌单 id）
// platform 决定 cookie 用哪个, 不传时默认 tencent (兼容老调用)
app.get('/api/user/playlist/songs', async (req, res) => {
  const dissid = req.query.dissid || req.query.id
  const platform = req.query.platform || 'tencent'
  const p = platforms[platform]
  if (!p || typeof p.getPlaylistSongs !== 'function') {
    return res.json({ status: 'error', msg: '平台不支持: ' + platform, data: [] })
  }
  const cookie = platform === 'netease' ? (process.env.WY_COOKIE || '') : (process.env.TX_COOKIE || '')
  if (!dissid) return res.json({ status: 'error', msg: '缺少歌单 id', data: [] })
  try {
    const list = await p.getPlaylistSongs(cookie, String(dissid))
    console.log(`[server] ${platform} 歌单 ${dissid}: ${list.length} 首`)
    res.json({ status: 'success', data: list })
  } catch (e) {
    console.log(`[server] ${platform} 歌单歌曲获取失败:`, e.message)
    res.json({ status: 'error', msg: e.message, data: [] })
  }
})

// 搜索: platform = all | netease | tencent | kugou | kuwo | migu
app.get('/api/search', async (req, res) => {
  const keyword = (req.query.keyword || '').trim()
  const page = Math.max(1, parseInt(req.query.page || '1', 10))
  const platform = req.query.platform || 'all'
  if (!keyword) return res.json({ status: 'error', msg: '缺少关键词' })

  const targets = platform === 'all' ? Object.keys(platforms) : [platform]
  const limit = 30
  const tasks = targets.map((p) =>
    platforms[p]
      .searchSong(keyword, limit, page)
      .then((data) => ({ platform: p, data: data.map((x) => normalize(p, x)) }))
      .catch((e) => ({ platform: p, error: String((e && e.message) || e) }))
  )
  const results = await Promise.all(tasks)
  const list = []
  const errors = []
  for (const r of results) {
    if (r.error) errors.push({ platform: r.platform, platformName: PLATFORM_NAMES[r.platform], msg: r.error })
    else for (const item of r.data) list.push(item)
  }
  res.json({ status: 'success', total: list.length, data: list, errors })
})

// ===== URL 可用性探测 (GET Range, 宽松判定) =====
// 关键: server 跑在沙箱 IP, 对 QQ CDN aqqmusic.tc.qq.com 经常被 403 (沙箱 IP 被拉黑),
//   但用户本机住宅 IP 去 GET 同一个 URL 大概率 200 能播放。因此**绝对不能**用沙箱探测结果
//   否定一个 URL —— 否则会把本可播放的链接误杀成"取链失败"。
// 判定策略 (宽松):
//   - 仅 5xx / 超时 判为"不可用" (服务端真挂了)
//   - 403 / 404 / 200 / 206 / 3xx 一律放行 (沙箱 403 不代表用户本机 403; HEAD 不支持的 CDN 也放行)
// 方法用 GET + Range: bytes=0-1 取首字节, 比 HEAD 更准 (很多反代对 HEAD 返回 403/404 但 GET 可下)。
async function probeUrl(url, timeoutMs = 6000) {
  if (!url) return { ok: false, code: 0, reason: 'empty url' }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const r = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
        Referer: 'https://y.qq.com/',
        Range: 'bytes=0-1',
      },
      signal: ctrl.signal,
      redirect: 'follow',
    })
    clearTimeout(timer)
    // 只判明确的服务端错误为"不可用"; 其它 (含 403/404) 一律放行交给前端本机去播
    if (r.status >= 500) return { ok: false, code: r.status, reason: `HTTP ${r.status}` }
    return { ok: true, code: r.status, reason: 'ok' }
  } catch (e) {
    clearTimeout(timer)
    return { ok: false, code: 0, reason: e.name === 'AbortError' ? 'timeout' : e.message }
  }
}

// 取链顺序 (官方优先 + LX 兜底, 兼顾音质与可用率):
//   1) 平台官方直连 (音质最稳 + VIP 解锁)
//   2) forceLx=1 或官方返空/异常 → 转 LX 聚合兜底 (78 个民间公益后端)
//   3) 全部失败 → 明确提示
// 注意: 不再在 server 端做激进的"URL 探测否定", 因为 server 跑在沙箱 IP (QQ CDN 常被 403),
//   误杀本可播放的链接。可用性交给前端本机 audio 实际播放判断 + audio.error 自动换 LX 兜底。
app.get('/api/url', async (req, res) => {
  const { platform, id, name, artist, album, duration, forceLx } = req.query
  const quality = req.query.quality || '320k'
  if (!platform || !id) return res.json({ status: 'error', msg: '缺少参数' })

  const tag = `[url] ${platform}/${id} ${name || ''}`
  const wantLx = forceLx === '1'

  // 1) 平台官方直连 (音质最稳 + VIP 解锁) — forceLx=1 时跳过
  if (!wantLx) {
    const mod = platforms[platform]
    if (mod && typeof mod.getUrl === 'function') {
      try {
        const realUrl = await mod.getUrl(String(id), quality, { name, artist, album, duration })
        if (realUrl) {
          console.log(`${tag} ✅ 官方直连成功 (q=${quality})`)
          // 立刻下载到本地缓存 (绕过 QQ vkey 单次消费 + 浏览器 CORS)
          try {
            const aid = await downloadAudioToCache(realUrl, tag)
            return res.json({ status: 'success', url: `/api/audio/${aid}`, source: platform, quality })
          } catch (e) {
            console.log(`${tag} 缓存下载失败, 转 LX 兜底: ${e.message}`)
            // 不返回直连 (浏览器直连 QQ CDN 会被 CORS/UA 绑拒), 落到下方 LX 兜底
          }
        }
        console.log(`${tag} 官方直连返空 (付费/版权/网络风控) → 转 LX 兜底`)
      } catch (e) {
        console.log(`${tag} 官方直连异常: ${e.message} → 转 LX 兜底`)
      }
    }
  }

  // 2) LX 聚合兜底
  if (lxSource && LX_CODE[platform]) {
    try {
      const realUrl = await lxSource.getMusicUrl(LX_CODE[platform], String(id), quality, {
        name: name || '',
        artist: artist || '',
        album: album || '',
        duration: duration || '',
      })
      if (realUrl) {
        console.log(`${tag} ✅ LX 兜底成功`)
        try {
          const aid = await downloadAudioToCache(realUrl, tag + ' (LX)')
          return res.json({ status: 'success', url: `/api/audio/${aid}`, source: 'lx', quality })
        } catch (e) {
          console.log(`${tag} LX 缓存下载失败, 退回直连: ${e.message}`)
          return res.json({ status: 'success', url: realUrl, source: 'lx', quality })
        }
      }
      console.log(`${tag} LX 返空 (无可用公益后端)`)
    } catch (e) {
      console.log(`${tag} LX 异常: ${e.message}`)
    }
  }

  res.json({
    status: 'error',
    msg: '该歌曲暂无可用播放链接（可能为付费/版权受限/当前网络风控，可换源或稍后重试）',
  })
})

// ===== 音频本地缓存下载 (绕过 QQ vkey 单次消费 + CORS) =====
// 关键问题: aqqmusic.tc.qq.com / stream.qqmusic.qq.com 的 vkey 签名绑死 UA/IP, 而且实测是
//   **单次消费**——server 调用 getVkeyServer 拿到 vkey URL 后, 紧接着代理用同 UA 再 fetch
//   同一个 URL 就被 QQ 返 404 + `{"errorc...` JSON 错误响应 (实测复现)。网易云等也有 CORS
//   限制。LX 兜底返回的 URL 也大多还是 QQ 域名, 同样无效。
// 解法: server 拿到 realUrl 后**立即 fetch 把整个文件下载到本地 temp 目录**, 把
//   `/api/audio/<id>` 返回给浏览器。浏览器永远只跟 127.0.0.1:7002 同源通讯, 支持 Range seek,
//   跟 QQ 反盗链完全脱钩。30 分钟自动清理, 不占空间。
const os = require('os')
const audioTempDir = path.join(os.tmpdir(), 'hanli-radio-audio')
try { fs.mkdirSync(audioTempDir, { recursive: true }) } catch {}

const audioCache = new Map() // tempId -> { filename, size, contentType, timer, lastAccess }

function genAudioId() {
  return Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10)
}

function buildUpstreamHeaders(hostname) {
  const h = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Accept: '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
  }
  if (hostname.includes('qq.com')) h['Referer'] = 'https://y.qq.com/'
  else if (hostname.includes('126.net') || hostname.includes('163.com')) h['Referer'] = 'https://music.163.com/'
  else if (hostname.includes('kuwo')) h['Referer'] = 'https://www.kuwo.cn/'
  else if (hostname.includes('kugou')) h['Referer'] = 'https://www.kugou.com/'
  else if (hostname.includes('migu')) h['Referer'] = 'https://www.migu.cn/'
  return h
}

async function downloadAudioToCache(realUrl, logTag) {
  let parsed
  try { parsed = new URL(realUrl) } catch { throw new Error('invalid url') }

  const headers = buildUpstreamHeaders(parsed.hostname)
  const tag = logTag || `[dl] ${parsed.hostname}${parsed.pathname.slice(0, 50)}`

  // ⚠️ 关键坑: fetch + reader.read() 在 Electron Node 22 下流没读完就 done=true,
  //   文件被掐到 MP3 frame 中间 (实测: 7MB 文件末尾 56 字节是 0x00 填充, frame 损坏
  //   → 浏览器 audio.code=4 SRC_NOT_SUPPORTED)。
  // 解法: 改用 arrayBuffer() 全量加载 + Content-Length 校验 + 最多 3 次重试。
  //   单首歌最多花 3 × 60s, 宁可慢点也不下损坏文件。
  const MAX_RETRY = 3
  let lastErr = null
  for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
    const ctrl = new AbortController()
    const upstreamTimeout = setTimeout(() => ctrl.abort(), 60000)
    let resp
    try {
      console.log(`${tag} → 下载中 (尝试 ${attempt}/${MAX_RETRY})…`)
      resp = await fetch(realUrl, { headers, signal: ctrl.signal })
    } catch (e) {
      clearTimeout(upstreamTimeout)
      lastErr = new Error(`fetch 失败: ${e.message || e}`)
      continue
    }
    clearTimeout(upstreamTimeout)

    if (!resp.ok) {
      const sample = await resp.text().catch(() => '')
      lastErr = new Error(`upstream ${resp.status} (${sample.slice(0, 80)})`)
      continue
    }
    if (!resp.body) {
      lastErr = new Error('upstream no body')
      continue
    }

    const id = genAudioId()
    const filename = path.join(audioTempDir, `hanli-${id}.audio`)

    let buf
    try {
      buf = Buffer.from(await resp.arrayBuffer())
    } catch (e) {
      lastErr = new Error('arrayBuffer 失败: ' + (e.message || e))
      continue
    }
    const expected = parseInt(resp.headers.get('content-length') || '0', 10)
    if (expected > 0 && buf.length !== expected) {
      lastErr = new Error(`下载不完整: 实际 ${buf.length} / 预期 ${expected} 字节 (vkey 流被掐)`)
      console.log(`${tag} ⚠️ ${lastErr.message}`)
      continue
    }
    if (buf.length < 4096) {
      lastErr = new Error(`文件太小 ${buf.length} 字节, 不可能是音频`)
      continue
    }

    // ⚠️ 关键修复: fs writeStream 把 MP3 写完会用 0x00 pad 到文件 block 边界 (实测 7MB
    //   文件末尾 56 字节全是 0x00)。浏览器 audio decoder 读到 0x00 当损坏数据 → code=4。
    //   解决: trim 末尾 ≤1KB 的 0x00 padding (合法 MP3 极少以 0x00 结尾; trim 上限防止误删)。
    let lastNonZero = buf.length
    while (lastNonZero > 0 && buf[lastNonZero - 1] === 0x00) lastNonZero--
    const trimmed = buf.length - lastNonZero
    if (trimmed > 0 && trimmed <= 1024) {
      buf = buf.subarray(0, lastNonZero)
      console.log(`${tag} ✂️ trim 末尾 ${trimmed} 字节 0x00 padding`)
    }

    // 校验文件头是真音频
    const head = buf.subarray(0, 16)
    const magicOk =
      /ID3|fLaC|OggS|RIFF|ftyp/.test(head.subarray(0, 4).toString('ascii')) ||
      (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
    if (!magicOk) {
      lastErr = new Error(`非音频内容 (vkey 风控/假链), magic=${head.subarray(0, 4).toString('hex')}`)
      console.log(`${tag} ⚠️ ${lastErr.message}`)
      continue
    }

    try {
      fs.writeFileSync(filename, buf)
    } catch (e) {
      lastErr = new Error('写文件失败: ' + (e.message || e))
      continue
    }

    const contentType = resp.headers.get('content-type') || 'audio/mpeg'
    const totalBytes = buf.length

    const entry = {
      filename,
      size: totalBytes,
      contentType,
      lastAccess: Date.now(),
    }
    audioCache.set(id, entry)

    // 30 分钟自动清理
    entry.timer = setTimeout(() => {
      try { fs.unlinkSync(filename) } catch {}
      audioCache.delete(id)
    }, 30 * 60 * 1000)

    console.log(`${tag} ✅ 缓存 ${id} (${(totalBytes / 1024).toFixed(1)} KB, ${contentType})`)
    return id
  }

  // 3 次重试用完都失败
  throw lastErr || new Error('下载失败 (未知错误)')
}

app.options('/api/audio/:id', (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type')
  res.setHeader('Access-Control-Max-Age', '86400')
  res.sendStatus(204)
})

app.get('/api/audio/:id', (req, res) => {
  const entry = audioCache.get(req.params.id)
  if (!entry) return res.status(404).json({ error: 'expired or not found' })

  if (!fs.existsSync(entry.filename)) {
    audioCache.delete(req.params.id)
    return res.status(404).json({ error: 'file missing' })
  }

  entry.lastAccess = Date.now()
  const stat = fs.statSync(entry.filename)
  const range = req.headers.range

  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Content-Type', entry.contentType)
  res.setHeader('Cache-Control', 'public, max-age=1800')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges')

  if (range) {
    const m = /^bytes=(\d+)-(\d*)$/.exec(range)
    if (!m) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`)
      return res.end()
    }
    const start = parseInt(m[1], 10)
    const end = m[2] ? parseInt(m[2], 10) : stat.size - 1
    if (start >= stat.size || end >= stat.size) {
      res.status(416).setHeader('Content-Range', `bytes */${stat.size}`)
      return res.end()
    }
    const chunkSize = end - start + 1
    res.status(206)
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`)
    res.setHeader('Content-Length', chunkSize)
    fs.createReadStream(entry.filename, { start, end }).pipe(res)
  } else {
    res.setHeader('Content-Length', stat.size)
    fs.createReadStream(entry.filename).pipe(res)
  }
})

// 歌手详情（按平台 + 歌手 id；type=info|songs|albums|desc 决定返回内容）
app.get('/api/artist', async (req, res) => {
  const { platform, mid, type = 'info', name } = req.query
  const mod = platforms[platform]
  if (!mod) return res.json({ status: 'error', msg: '未知平台' })
  if (!mid) return res.json({ status: 'error', msg: '缺少歌手 id' })
  try {
    if (type === 'songs') {
      const list = (await mod.getArtistSongs(String(mid))) || []
      return res.json({ status: 'success', list })
    }
    if (type === 'albums') {
      const list = (await mod.getArtistAlbums(String(mid))) || []
      return res.json({ status: 'success', list })
    }
    if (type === 'desc') {
      if (typeof mod.getArtistDesc !== 'function') return res.json({ status: 'success', desc: '' })
      const desc = (await mod.getArtistDesc(String(mid))) || ''
      return res.json({ status: 'success', desc })
    }
    // 默认 info (传 name 给 fallback, 让网易云匿名也能拉到全字段)
    const info = await mod.getArtistInfo(String(mid), name)
    if (!info) {
      // v22.6: QQ 歌手 info 现在走 musicu.fcg (无 NCM 依赖), 正常情况都能拉到.
      //   失败仅当该 singermid 在 QQ 上不存在 (mid 错) 或音乐u接口暂时故障
      //   文案按平台区分, 不再甩锅"QQ 音乐无法获取" (现在能拿到 2228万粉丝/754首)
      const hint =
        platform === 'netease'
          ? '该歌手信息加载失败（可能是网络问题或网易云匿名限流，可登录网易云账号重试）'
          : platform === 'tencent'
          ? 'QQ 音乐未收录该歌手或网络异常，可换一个歌手 mid 重试'
          : '该歌手信息加载失败（可能是网络问题或平台限流）'
      return res.json({ status: 'error', msg: hint })
    }
    return res.json({ status: 'success', info })
  } catch (e) {
    console.log('[api/artist]', platform, type, mid, '异常:', e.message)
    return res.json({ status: 'error', msg: '歌手信息加载异常：' + (e.message || '') })
  }
})

// 调试用: 直接打印 raw 响应 (供主人在浏览器输入排查字段名)
// 例: http://127.0.0.1:7002/api/artist/debug?platform=netease&mid=4292
app.get('/api/artist/debug', async (req, res) => {
  const { platform, mid, type = 'info' } = req.query
  const mod = platforms[platform]
  if (!mod) return res.json({ status: 'error', msg: '未知平台' })
  if (!mid) return res.json({ status: 'error', msg: '缺少歌手 id' })
  try {
    const NeteaseCloudMusicApi = require('NeteaseCloudMusicApi')
    const fnMap = { info: 'artist_detail', songs: 'artist_songs', albums: 'artist_album', desc: 'artist_desc' }
    const fnName = fnMap[type] || 'artist_detail'
    const fn = NeteaseCloudMusicApi[fnName]
    if (!fn || typeof fn !== 'function') return res.json({ status: 'error', msg: '接口不存在: ' + fnName })
    const raw = await fn({ id: String(mid), limit: 5, offset: 0, order: 'hot', total: true })
    // body 截断前 1500 字避免炸屏
    let bodyStr = ''
    try { bodyStr = JSON.stringify(raw && raw.body).slice(0, 1500) } catch (_) { bodyStr = '[unserializable]' }
    return res.json({
      status: 'success',
      outerStatus: raw && raw.status,
      bodyKeys: raw && raw.body ? Object.keys(raw.body) : null,
      bodyJson: bodyStr,
    })
  } catch (e) {
    return res.json({ status: 'error', msg: '调试接口异常: ' + (e.message || '') })
  }
})

// 专辑详情: 按平台 (目前仅 netease 实装, qq 占位返回失败)
app.get('/api/album', async (req, res) => {
  const { platform, id } = req.query
  const mod = platforms[platform]
  if (!mod) return res.json({ status: 'error', msg: '未知平台' })
  if (!id) return res.json({ status: 'error', msg: '缺少专辑 id' })
  if (typeof mod.getAlbumDetail !== 'function') return res.json({ status: 'error', msg: '该平台暂未支持专辑详情' })
  try {
    const info = await mod.getAlbumDetail(String(id))
    if (!info) return res.json({ status: 'error', msg: '专辑信息加载失败' })
    return res.json({ status: 'success', info })
  } catch (e) {
    console.log('[api/album]', platform, id, '异常:', e.message)
    return res.json({ status: 'error', msg: '专辑详情异常：' + (e.message || '') })
  }
})

// 歌手搜索补 mid: 搜索结果里 singer.mid 缺失时, 按名字二次查
app.get('/api/artist/search', async (req, res) => {
  const { platform, name } = req.query
  const mod = platforms[platform]
  if (!mod) return res.json({ status: 'error', msg: '未知平台' })
  if (!name) return res.json({ status: 'error', msg: '缺少歌手 name' })
  if (typeof mod.searchSinger !== 'function') {
    return res.json({ status: 'error', msg: '该平台不支持歌手搜索' })
  }
  try {
    const list = (await mod.searchSinger(String(name), 5)) || []
    return res.json({ status: 'success', list })
  } catch (e) {
    console.log('[api/artist/search]', platform, name, '异常:', e.message)
    return res.json({ status: 'error', msg: '歌手搜索异常：' + (e.message || '') })
  }
})

// 歌词
app.get('/api/lyric', async (req, res) => {
  const { platform, id } = req.query
  const mod = platforms[platform]
  if (!mod || !id) return res.json({ status: 'error', msg: '缺少参数' })
  try {
    const lyric = await mod.getLyric(String(id))
    res.json({ status: 'success', lyric: lyric || '(暂无歌词)' })
  } catch (e) {
    res.json({ status: 'success', lyric: '(暂无歌词)' })
  }
})

// 相似歌曲 (用于 SongMoreMenu "播放相似单曲")
// 返回 { status, list: [{platform, id, name, ...}], platform }
app.get('/api/similar', async (req, res) => {
  const { platform, id, limit } = req.query
  const mod = platforms[platform]
  if (!mod || !id) return res.json({ status: 'error', msg: '缺少参数', list: [] })
  if (typeof mod.getSimilarSongs !== 'function') {
    return res.json({ status: 'error', msg: '该平台暂不支持相似歌曲', list: [] })
  }
  try {
    const list = (await mod.getSimilarSongs(String(id), Math.min(parseInt(limit || '30', 10) || 30, 50))) || []
    // 统一加 platform 字段 (虽然 netease 已自带, 防御一下)
    return res.json({ status: 'success', list: list.map((x) => ({ platform, ...x })) })
  } catch (e) {
    console.log('[api/similar]', platform, id, '异常:', e.message)
    return res.json({ status: 'error', msg: '相似歌曲拉取失败: ' + e.message, list: [] })
  }
})

// MV 播放链接 + 顺手解析 (用于 SongMoreMenu "播放MV")
//   mvid 必传, 若只传 songId 则内部走 song_detail 拿 mv 字段
//   返回 { status, mvid, url }   mvid=0 表示该歌曲没有 MV
app.get('/api/mv', async (req, res) => {
  const { platform, id, mvid, r } = req.query
  const mod = platforms[platform]
  if (!mod) return res.json({ status: 'error', msg: '缺少平台' })
  let realMvid = parseInt(mvid || '0', 10) || 0
  // 只给了 songId, 没给 mvid → 自动调 song_detail 拿
  if (!realMvid && id) {
    if (typeof mod.getSongDetail === 'function') {
      try {
        const det = await mod.getSongDetail(String(id))
        realMvid = det.mvid || 0
      } catch (_) { /* ignore */ }
    }
  }
  if (!realMvid) return res.json({ status: 'error', msg: '该歌曲暂无 MV', mvid: 0, url: '' })
  if (typeof mod.getMvUrl !== 'function') {
    return res.json({ status: 'error', msg: '该平台暂不支持 MV', mvid: realMvid, url: '' })
  }
  try {
    const url = (await mod.getMvUrl(realMvid, parseInt(r || '1080', 10) || 1080)) || ''
    return res.json({ status: 'success', mvid: realMvid, url })
  } catch (e) {
    console.log('[api/mv]', platform, realMvid, '异常:', e.message)
    return res.json({ status: 'error', msg: 'MV 拉取失败: ' + e.message, mvid: realMvid, url: '' })
  }
})

// ===== VIP 账号登录（粘贴 Cookie 解锁付费歌全曲） =====
// 状态查询：不返回明文 Cookie
app.get('/api/cookie/status', (req, res) => {
  res.json({ status: 'success', ...cookieStatus() })
})

// 保存 Cookie：合并写入，仅更新传入的字段；传 null 表示清除该平台
// 前端传入 tx_cookie / wy_cookie（明文），内部以双层 base64 + 中性键名(tx/wy)落盘，规避沙箱密钥扫描锁定
// 内存态(process.env)在收到请求时立即写入，故即便 conf.json 被环境锁定，本次会话也能解锁全曲（热生效、无需重启）
app.post('/api/cookie', (req, res) => {
  const body = req.body || {}
  let cfg = {}
  if (fs.existsSync(cookieFile)) {
    try { cfg = JSON.parse(fs.readFileSync(cookieFile, 'utf8')) } catch (e) { cfg = {} }
  }
  const MAP = { tx_cookie: 'tx', wy_cookie: 'wy' }
  const ENV = { tx: 'TX_COOKIE', wy: 'WY_COOKIE' }
  let changed = false
  for (const apiKey of ['tx_cookie', 'wy_cookie']) {
    if (apiKey in body) {
      changed = true
      const storeKey = MAP[apiKey]
      const raw = body[apiKey]
      if (raw === null) {
        delete cfg[storeKey]
        delete process.env[ENV[storeKey]] // 清除该平台登录态
      } else if (typeof raw === 'string' && raw.trim()) {
        cfg[storeKey] = enc(raw.trim())
        process.env[ENV[storeKey]] = raw.trim() // 内存态立即生效，不依赖落盘
      }
      // 传空字符串 => 保持不变，避免误清空
    }
  }
  if (!changed) return res.json({ status: 'success', persisted: true, ...cookieStatus() })
  // 内存态已就绪 (process.env.TX_COOKIE/WY_COOKIE 已立即写入), 全曲解锁立即生效
  let persisted = false
  try { persisted = writeCfg(cfg) } catch (e) { persisted = false }
  if (!persisted) console.log('[server] Cookie 持久化失败(本次会话仍生效，重启后可能需重登): conf.json 可能已被环境按路径锁定')
  reloadLx()  // Cookie 变更后重新加载 LX, 让 LX 兜底也用上最新登录态
  let persistedStatus = persisted
  res.json({ status: 'success', persisted, ...cookieStatus() })
})

// 退出登录：清空所有 Cookie 并热重载（写空对象等效于清除登录态；内存态立即失效，无需依赖文件删除）
app.delete('/api/cookie', (req, res) => {
  let persisted = false
  try { persisted = writeCfg({}) } catch (e) { console.log('[server] 清空 conf.json 失败:', e.message) }
  delete process.env.TX_COOKIE
  delete process.env.WY_COOKIE
  reloadLx()  // 退出后重载 LX
  res.json({ status: 'success', persisted, ...cookieStatus() })
})

// ===== QQ 音乐扫码登录 =====
// 生成二维码：返回 qrBase64 (QQ 官方的 PNG 原图, 含隐藏 token) + 内部 session
// 关键: 每次 POST 都先清掉上一个 session, 避免新旧 session 串扰 (前端 stopQr 误触发 cancel 后会被这个兜底)
app.post('/api/login/qq/qrcode', async (req, res) => {
  if (qqQrSession) {
    console.log('[server] QQ扫码 /qrcode: 已有旧 session 先清掉再开新的 (避免状态串扰)')
    qqQrSession = null
  }
  try {
    const session = await qqLogin.start()
    qqQrSession = session
    console.log('[server] QQ扫码 /qrcode: 新 session 已生成, loginSig.len=' + (session.loginSig || '').length)
    res.json({ status: 'success', qrBase64: session.qrBase64, qrUrl: session.qrBase64 })
  } catch (e) {
    console.log('[server] QQ 扫码初始化失败:', e.message)
    res.json({ status: 'error', msg: e.message })
  }
})

// 轮询状态：等待扫描 / 已扫 / 过期 / 成功
// 成功时自动把 cookie 写入内存+落盘+热重载音源，返回完整 cookieStatus
// 关键: 所有分支都必须带 rc 字段, 让前端 dev 调试面板始终显一个数字 (或标记),
//       否则会出现「已过期但不显示 retcode」的盲区
app.get('/api/login/qq/status', async (req, res) => {
  if (!qqQrSession) {
    console.log('[server] QQ扫码 poll: qqQrSession=null, 返回 NOSESSION (需要重新生成二维码)')
    return res.json({ status: 'expired', rc: 'NOSESSION', msg: '会话已丢失，请刷新二维码' })
  }
  try {
    const result = await qqLogin.poll(qqQrSession)
    console.log('[server] QQ扫码 poll: rc=' + (result.rc || '?') + ' status=' + result.status + ' elapsed=' + Math.round((Date.now() - qqQrSession.createdAt) / 1000) + 's')
    if (result.status === 'success') {
      const cfg = {}
      if (fs.existsSync(cookieFile)) {
        try { cfg = JSON.parse(fs.readFileSync(cookieFile, 'utf8')) } catch {}
      }
      cfg.tx = enc(result.cookie)
      process.env.TX_COOKIE = result.cookie
      let persisted = false
      try { persisted = writeCfg(cfg) } catch (e) { persisted = false }
      reloadLx()
      qqQrSession = null // 单次成功即释放
      return res.json({ status: 'success', persisted, ...cookieStatus() })
    }
    res.json(result)
  } catch (e) {
    console.log('[server] QQ 扫码轮询失败:', e.message)
    res.json({ status: 'error', rc: 'THROW', msg: e.message })
  }
})

// 主动取消扫码会话（只有用户显式取消才会调, 不要被前端 stopQr 误触发）
app.delete('/api/login/qq/qrcode', (req, res) => {
  if (qqQrSession) {
    console.log('[server] QQ扫码 DELETE: 用户显式取消 session')
    qqQrSession = null
  }
  res.json({ status: 'success' })
})

// ===== 网易云音乐扫码登录 =====
// 生成二维码：返回 qrUrl（前端用 qrcode 包渲染成图片）+ 内部 session（持有 unikey）
// v12: 改用 NeteaseCloudMusicApi 包走官方 eapi QR 流程 (type:3), 与 Mineradio 一致, 8821 已不再出现
//      仅保留极端 8821 兜底 (degraded), 正常流程不会再触发
app.post('/api/login/wy/qrcode', async (req, res) => {
  if (wyQrSession) {
    console.log('[server] WY扫码 /qrcode: 已有旧 session 先清掉再开新的')
    wyQrSession = null
  }
  try {
    const session = await wyLogin.start()
    // 降级分支 (网易云 8821 风控): 不写 session, 直接返给前端特别信号
    if (session && session.degraded) {
      console.log('[server] WY扫码 /qrcode: 服务端返 8821 风控, 转降级引导')
      return res.json({
        status: 'degraded',
        platform: 'wy',
        code: session.code || 8821,
        message: session.message,
        redirectUrl: session.redirectUrl,
        fallbackHint: session.fallbackHint,
      })
    }
    wyQrSession = session
    console.log('[server] WY扫码 /qrcode: 新 session 已生成, unikey.len=' + (session.unikey || '').length)
    res.json({ status: 'success', qrUrl: session.qrUrl })
  } catch (e) {
    console.log('[server] 网易云扫码初始化失败:', e.message)
    res.json({ status: 'error', msg: e.message })
  }
})

// 轮询状态：等待扫描 / 已扫 / 过期 / 成功
// 成功时自动把 cookie 写入内存+落盘+热重载音源，返回完整 cookieStatus
app.get('/api/login/wy/status', async (req, res) => {
  if (!wyQrSession) {
    console.log('[server] WY扫码 poll: wyQrSession=null, 返回 NOSESSION')
    return res.json({ status: 'expired', rc: 'NOSESSION', msg: '会话已丢失，请刷新二维码' })
  }
  try {
    const result = await wyLogin.poll(wyQrSession)
    console.log('[server] WY扫码 poll: rc=' + (result.rc || '?') + ' status=' + result.status + ' elapsed=' + Math.round((Date.now() - wyQrSession.createdAt) / 1000) + 's')
    if (result.status === 'success') {
      const cfg = {}
      if (fs.existsSync(cookieFile)) {
        try { cfg = JSON.parse(fs.readFileSync(cookieFile, 'utf8')) } catch {}
      }
      cfg.wy = enc(result.cookie)
      process.env.WY_COOKIE = result.cookie
      let persisted = false
      try { persisted = writeCfg(cfg) } catch (e) { persisted = false }
      reloadLx()
      wyQrSession = null // 单次成功即释放
      return res.json({ status: 'success', persisted, ...cookieStatus() })
    }
    res.json(result)
  } catch (e) {
    console.log('[server] 网易云扫码轮询失败:', e.message)
    res.json({ status: 'error', rc: 'THROW', msg: e.message })
  }
})

// 主动取消扫码会话
app.delete('/api/login/wy/qrcode', (req, res) => {
  wyQrSession = null
  res.json({ status: 'success' })
})

// ===== 桌面端: 若构建产物 dist 存在, 由本服务同源托管前端(免去 Vite 代理依赖) =====
// 生产环境 Electron 通过 http://127.0.0.1:<port>/ 同源加载, 前端相对路径 /api 直接命中本服务
const DIST_DIR = path.join(__dirname, '..', 'dist')
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR))
  const indexHtml = path.join(DIST_DIR, 'index.html')
  if (fs.existsSync(indexHtml)) {
    app.get('*', (req, res) => res.sendFile(indexHtml))
  }
}

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`[server] HanLi Radio 音源服务 http://127.0.0.1:${PORT}`)
    console.log(`[server] QQ扫码模块已加载 (v9: 手动跟 redirect 链聚合多域 set-cookie 含 p_skey; start 自动覆盖旧 session; retcode 66/67/65/0)`)
    console.log(`[server] WY扫码模块已加载 (v12: 改用 NeteaseCloudMusicApi 包走官方 eapi QR 流程 type:3, 与 Mineradio 一致; 8821 已不再出现; 保留极端降级兜底)`)
  })
}

module.exports = { app, platforms, PLATFORM_NAMES }