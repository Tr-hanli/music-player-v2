# HanLi Radio

Vue 3 + Vite + Electron 聚合音乐播放器。免登录，支持网易云/QQ/酷狗/酷我/咪咕 + 洛雪 LX 魔兰聚合音源 (78 后端)，付费歌曲通过 LX 解析兜底。

## 启动

```bash
# 1. 仅 Web (浏览器打开)
npm run dev

# 2. 桌面端 (Electron)
npm run dev:electron

# 3. 打包桌面端
npm run package
```

## 端口

- Vite: 5173
- 音源服务: 7002 (开发期 Vite 代理 /api; 打包后由本服务同源托管前端, 无需代理)

## 登录（解锁付费歌曲全曲）

部分歌曲仅返回 60 秒试听片段(RS02), 登录对应平台的 VIP 账号即可解锁完整全曲:

1. 点击右上角「登录」, 粘贴 QQ音乐 / 网易云的 Cookie(浏览器开发者工具 → 网络 → 任意请求 → 复制 Cookie 请求头)。
2. 保存后**立即热生效**, 无需重启; 退出登录即回到试听模式。
3. Cookie 仅保存在本地(开发期 `server/lx/conf.json`, 桌面端 `%APPDATA%/HanLi Radio\vip.json`), 不会上传, 并已做编码处理。

> 提示: 仅当你自己拥有该平台 VIP 时, 登录才有意义; 本工具不提供任何破解/盗用服务。
> 详细图文步骤见 **[安装与构建说明.md · 二、获取 Cookie](安装与构建说明.md)**。

## 打包 Windows 安装包

```bash
npm install        # 安装依赖(含 electron / electron-builder), 已配国内镜像(.npmrc)
npm run package    # vite build + electron-builder, 产物在 release/HanLiRadio-*-setup.exe
```

安装包为 NSIS 格式, 支持自定义安装目录、桌面与开始菜单快捷方式。
国内网络若下载慢/被限, 见 **[安装与构建说明.md · 三、从源码构建](安装与构建说明.md)** 的镜像配置。

## 目录结构

```
music-player-v2/
├── server/             # 音源聚合服务 (Express, CommonJS)
│   ├── index.cjs       # 入口
│   ├── platforms/      # 5 平台直连模块 (netease/qq/kugou/kuwo/migu)
│   └── lx/             # 洛雪 LX 加载器 + 魔兰聚合音源
├── src/
│   ├── api/            # fetch 封装
│   ├── stores/         # Pinia (player / library)
│   ├── components/     # GlassCard / VinylDisc / TopNav / PlayBar / ...
│   ├── views/          # Discover / Library / Album / Artist / Search
│   ├── styles/         # global.scss (云栖风 token)
│   ├── App.vue
│   └── main.js
├── electron/           # Electron 主进程 (主入口 main.cjs + preload.cjs)
├── vite.config.js
└── package.json
```

## UI 风格

云栖音乐风 — 蓝紫粉大渐变 + 双柔光光晕 + 玻璃拟态 + 黑胶唱片装饰。详细 token 见 `~/.workbuddy/MEMORY.md`。
