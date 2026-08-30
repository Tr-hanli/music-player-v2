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

部分歌曲仅返回 60 秒试听片段(RS02), 登录对应平台的 VIP 账号即可解锁完整全曲。提供 **三种登录方式**, 任选其一:

### 方式 A · 扫码登录（最丝滑，QQ音乐 / 网易云 均支持）
1. 点击右上角「登录」, 默认进入扫码 tab, 顶部切到 **QQ音乐** 或 **网易云**
2. 弹出二维码 → 打开对应手机 APP 扫一扫
   - QQ音乐: 用 **QQ音乐 APP** 扫码
   - 网易云: 用 **网易云音乐 APP** 扫码（基于官方 weapi 加密协议）
3. 在手机上点「确认登录」→ 自动保存, 全曲立即生效

> 二维码 180 秒有效, 过期后弹窗内点「刷新」即可重新生成。

### 方式 B · 一键书签（兼容所有平台，零依赖）
1. 登录弹窗切到「一键书签」tab
2. 把 "📥 HanLi Radio 登录助手" 链接 **拖到浏览器收藏栏**（右键添加也行）
3. 去 [y.qq.com](https://y.qq.com) 或 [music.163.com](https://music.163.com) 用 VIP 账号登录
4. 点一下收藏栏里的书签 → 自动识别平台 + 提取 Cookie + 发到本机, 全曲立即生效

Bookmarklet 只发到本机 `127.0.0.1:7002`, 不外传任何 Cookie。

### 方式 C · 手动粘贴 Cookie（兜底）
浏览器开发者工具 → 网络 → 任意请求 → 复制 Cookie 请求头 → 粘贴进登录弹窗 → 保存。

### 退出登录
弹窗底部「清除该平台」按钮, 立即回到试听模式。

### 安全性
- Cookie 仅保存在本机(开发期 `server/lx/conf.json`, 桌面端 `%APPDATA%/HanLi Radio\vip.json`), 不会上传
- 双重 base64 编码存储, 规避文件名扫描锁定
- 内存态立即生效, 即便文件持久化失败, 本次会话也能解锁全曲
- 仅当你自己拥有该平台 VIP 时登录才有意义; 本工具不提供任何破解/盗用服务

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
