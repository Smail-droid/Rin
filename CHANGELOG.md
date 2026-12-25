# 画廊随想 · 更新日志 (Changelog)

记录 `画廊随想 (Gallery Blog)` 的核心功能演进、缺陷修复与架构升级。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

---

## [Unreleased]

### Added
- **影集文件与相册目录重命名**：
  - 后端 [`server/src/services/storage.ts`](server/src/services/storage.ts) 新增 `POST /api/storage/rename`（支持目录不变改名、省略后缀时自动保留原扩展名、危险扩展名与 409 重名冲突拦截）及 `POST /api/storage/directory/rename`（JSON 请求体、嵌套防误操作、`cursor` 全量分页扫描、分批并发复制与仅删已复制旧键的安全语义）。
  - 为 `GET /api/storage/directories` 与 `DELETE /api/storage/directory/:name` 补齐 `cursor` 分页与 1000 条分片删除，统一中英文相册路径清理函数。
  - 前端图床与影集页面（[`AdminFilesPage`](client/src/page/admin-files.tsx)）补充文件重命名按钮/弹窗及相册重命名按钮/弹窗，同步刷新文件列表、选中集、`selectedDir` 与 `uploadTargetDir`。
- **架构文档与 Monorepo 类型校验补全**：
  - 新增 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)，重写 [`README.md`](README.md) 与 [`AGENTS.md`](AGENTS.md)，建立共享边界影响矩阵与防“修 A 坏 B”提交门禁。
  - 为 `packages/api`、`packages/config`、`packages/ui` 补齐 `check` 脚本，使 `bun run check` 真正校验全部 6 个 workspace 包。

### Fixed
- **全站首屏与异步状态文字闪屏治理**：
  - [`client/index.html`](client/index.html) 注入首绘前 `data-color-mode` 检测脚本消除明暗主题闪屏；[`bootstrap.ts`](client/src/app/bootstrap.ts) 与 [`main.tsx`](client/src/main.tsx) 等待 i18n 资源包就绪（600ms 超时兜底），防止首帧闪出原始翻译键。
  - [`use-app-bootstrap.ts`](client/src/app/use-app-bootstrap.ts) 改为同步懒读取 `globalThis.__RIN_CLIENT_CONFIG__` 并用 `useLayoutEffect` 首绘前注入 CSS 变量，纠正异步 D1 配置被陈旧 `sessionStorage` 覆盖的问题。
  - 修复 `login.tsx` / `profile.tsx` 静态引入 `i18next` 导致的翻译不刷新与「无登录方式」红字闪现；修复 `moments.tsx` / `hashtag.tsx` / `search.tsx` / `adjacent_feed.tsx` / `feeds.tsx` / `friends.tsx` / `admin-dashboard.tsx` / `admin-files.tsx` / `admin-music.tsx` / `settings.tsx` 的初始 `loading` 与占位 `0` 闪烁；修复 `feed.tsx` 海报弹幕延时闪现及 `moment_item.tsx` 跑马灯半程跳变；修复 `callback.tsx` 暗黑模式下文字隐形问题。
- **影集只读权限与状态清理**：`/gallery` 只读态物理隐藏勾选框、批量删除栏并门控全局粘贴监听；删除相册时同步重置 `uploadTargetDir` 与待选集；修复定时器泄漏与目录清空残留。
- **单元测试基线修复**：兼容 Happy-DOM 规范化后的 `calc(-240px + 100vh)`，使 `markdown_editor.test.tsx` 恢复绿灯。

---

## [v1.0.13] - 2026-11-27

### Changed
- **海报弹幕开关语义修正**：关闭态文案由误导性的「静音」修正为「开启弹幕」，并补齐 `aria-pressed` 无障碍状态。
- **正文折叠详情 (`<details>`) 简化**：移除外围边框与胶囊背景，保留主题色展开三角形指示符与简洁悬停态。

### Fixed
- **悬浮播放器防误触拖拽**：修复折叠态悬浮播放器在 PC 端未按下鼠标仅悬停经过时误进入拖拽态的问题，并清理后台死代码。

---

## [v1.0.12] - 2026-11-26

### Added
- **文章正文可读性增强**：支持中文标题编号高亮、多色列表标记、轮换分隔线、`cmd`/`powershell` 语法高亮与内联代码主题配色。

### Fixed
- **AI 服务与设置对齐**：切换模型厂商时自动清理过期 API Key，补充 Google Gemini 原生协议兜底。

---

## [v1.0.11] - 2026-11-24

### Added
- **相册目录管理与定向上传**：图床管理台新增自定义相册新建/删除/切换、目标相册快捷选择器、多选文件「移动至相册」弹窗及相册目录徽章。
- **随机图与相册打通**：支持 `/api/storage/random?dir=<相册名>` 按目录抽取图片；后端新增 `/storage/directories`、`/storage/directory` 与 `/storage/move` 接口。

---

## [v1.0.10] - 2026-11-24

### Changed
- **访客外观调控开放与会话隔离**：访客切换版式、色盘、自由取色与 AI 导读走 `sessionStorage` 与 `rin:config-updated` 事件驱动，避免触发未授权写入；管理员登录态保持自动同步 D1。

---

## [v1.0.9] - 2026-11-23

### Changed
- **导航与设置结构重构**：收敛为单行顶栏 + 右上角「外观」气泡面板，设置入口统一整合并优化移动端播放器触控及 Ghost Click 物理隔离、暗黑模式导航视觉与 Finder 风格标签。

---

## [v1.0.8] - 2026-11-19

### Added
- **管理工作台全面前台化**：开放 `/gallery` 与 `/music` 前台直达路由；音乐播放器支持 HTTP 206 Byte Range 断点续播。
- **友链与撰写工坊升级**：补充友链 Favicon 嗅探与 NodeSeek 信息同步，优化便签样式与写作抽屉布局。

---

## [v1.0.7] - 2026-11-19

### Added
- **前端美化章程落地与性能优化**：建立 `docs/AESTHETIC_CHARTER.md`，新增多套语义主题预设与调色盘 `rAF` 预览、`GlobalReadingProgress` GPU `scaleX` 优化与 `useSiteConfig` 缓存；移除阻塞字体 `@import`。

### Fixed
- **Monaco 编辑器高度塌陷修复**：打通 `height="100%"` Flex/Grid 高度链与 `automaticLayout`，并补充 `markdown_editor.test.tsx` 回归测试。

---

## [v1.0.6] - 2026-11-14

### Changed
- **星标友链直连与自愈**：移除第三方图片代理依赖，兼容原生 `<svg>` 与二进制头像抓取；保护用户手填站名与完整简介不被自动覆盖；新增 `sanitizeAvatarUrl` 历史代理链接还原。

---

## [v1.0.5] - 2026-11-07

### Added
- **悬浮音符播放器与云端音廊索引**：实现 SVG 音符迷你播放器、R2 音频元数据独立索引（`music/metadata.json`）、音质徽标识别与 6/8/10 列画册网格。
- **概览工作台升级**：`/admin/dashboard` 对齐封面缩略图、快捷编辑与直接数字排序。

---

## [v1.0.4] - 2026-11-05

### Added
- **文章管理超级数据表格**：支持缩略图预览与灯箱大图查看、标准底部分页器、`top` 置顶排序与队列任务中止控制。

---

## [v1.0.3] - 2026-11-04

### Added
- **友链罗盘重构与智能嗅探**：新增 `/api/friend/inspect` 4 秒超时元数据嗅探、Worker AI 分类与摘要、游客申请待审流程与首字母徽章兜底。

---

## [v1.0.2] - 2026-11-03

### Added
- **SEO 控制中心与海报弹幕**：新增 `/admin/seo`（Sitemap / Robots / IndexNow）、后台模块化卡片设置、提示词多版本工坊与海报三区隔离弹幕。

---

## [v1.0.1] - 2026-11-02

### Added
- **首页便签挂件体系**：新增高密便签配置表格与卡片 (`card`) / 圆盘 (`circle`) / 胶囊 (`capsule`) 三种形态及自由排序。

---

## [v1.0.0] - 2026-11-01

### Added
- **Monorepo 与边缘全栈奠基**：完成 Bun + Turbo + Cloudflare Workers / D1 / R2 架构奠基、Vite 重型组件异步分包与 Zero-Eval CSP 沙盒加固。

[Unreleased]: https://github.com/Smail-droid/Rin/compare/v1.0.13...HEAD
[v1.0.13]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.13
[v1.0.12]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.12
[v1.0.11]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.11
[v1.0.10]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.10
[v1.0.9]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.9
[v1.0.8]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.8
[v1.0.7]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.7
[v1.0.6]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.6
[v1.0.5]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.5
[v1.0.4]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.4
[v1.0.3]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.3
[v1.0.2]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.2
[v1.0.1]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.1
[v1.0.0]: https://github.com/Smail-droid/Rin/releases/tag/v1.0.0
