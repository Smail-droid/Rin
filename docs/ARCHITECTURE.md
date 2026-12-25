# 系统架构与模块边界指南

> 本文档从代码真实现状出发，梳理 `画廊随想 (Gallery Blog)` 的 Monorepo 模块拓扑、四源配置水合生命周期、服务端路由与存储管线，帮助开发者和 AI Agent 快速定位边界、避免跨模块误伤。

---

## 1. Monorepo 全局拓扑

```text
Rin / Gallery Blog (Bun + Turbo Monorepo)
├── packages/
│   ├── api/            # @rin/api      前后端共享 TypeScript 请求/响应契约
│   ├── config/         # @rin/config   CLIENT_CONFIG_DEFAULTS / SERVER_CONFIG_DEFAULTS 与 ConfigWrapper
│   └── ui/             # @rin/ui       通用 React 原语（Modal、Spinner、Icon、Toast 等）
├── client/             # React 18 + Vite 6 + Wouter + Tailwind CSS 单页应用
│   ├── index.html      # 预连人文中文字体 + 首绘前 data-color-mode 同步防闪烁脚本
│   ├── src/app/        # bootstrap.ts（i18n/暗黑监听）、use-app-bootstrap.ts（配置与鉴权水合）、routes.tsx
│   ├── src/hooks/      # useSiteConfig.ts（全站配置单一消费适配器）
│   ├── src/page/       # 前台展厅、写作工坊与后台 Bento 工作台
│   └── src/utils/      # theme-color.ts（CSS 语义变量驱动引擎）、darkModeUtils.ts、toast.ts
├── server/             # Cloudflare Workers + Hono + Drizzle ORM (D1)
│   ├── src/core/       # register-routes.ts、route-boundaries.ts（鉴权/参数边界中间件）
│   ├── src/db/         # schema.ts（D1 表结构与索引）
│   ├── src/services/   # 业务 REST API（feed / storage / music / config / friends / moments 等）
│   └── src/utils/      # storage.ts、s3.ts（aws4fetch）、ai.ts（多协议模型适配）、cache.ts
└── cli/                # 部署与 D1 增量迁移脚本（deploy-cf.ts）
```

---

## 2. 客户端配置与首屏水合链路

全站外观与站点设置存在以下流转顺序，严格保证「**首帧无默认空值闪屏，且 D1 持久化配置不被陈旧浏览器缓存反向覆盖**」：

1. **HTML 首绘前（`<head>` 内联脚本）**：
   - 同步加载 `/api/config/client/bootstrap.js` 注入 `globalThis.__RIN_CLIENT_CONFIG__`；
   - 同步读取 `localStorage.getItem("theme")` 与系统暗黑/夜间时间判定，直接写入 `html[data-color-mode]`。
2. **React 挂载前（`main.tsx` + `bootstrap.ts`）**：
   - 等待 `i18next` 语言资源包加载就绪（附 600ms 超时兜底不阻塞极端弱网），防止首帧闪现原始翻译键（如 `article.title`）。
3. **首帧同步状态（`use-app-bootstrap.ts`）**：
   - `useState` 懒初始化优先读取 `__RIN_CLIENT_CONFIG__`（无则回退 `sessionStorage("config")`）；
   - `useLayoutEffect` 在浏览器首绘前执行 `applyDomConfigIncremental()` 写入 `--rin-*`、`--theme-rgb`、字体、标题质感与倾斜度变量。
4. **远端纠偏与在场实时预览**：
   - 异步请求 `/api/config/client` 后，以服务端 D1 最新数据刷新状态与 `sessionStorage("config")`；仅当用户在当前会话触发 `rin:config-updated`（访客在场外观调试或管理员保存）时才叠加上下文临时覆盖。

---

## 3. 前端路由与容器宽度现状

为防止局部修改误破坏其他页面，下表列出当前所有客户端路由及各自容器契约：

| 路由分组 | 具体路径 | 容器规范 | 页头组件 | 备注 |
| :--- | :--- | :--- | :--- | :--- |
| **画廊主视图** | `/`、`/timeline`、`/moments`、`/hashtags`、`/friends` | `GALLERY_CONTAINER_CLASS`（`max-w-6xl`，首页可切宽幅） | `<PageHeader>` | 需保持与主题令牌完全联动 |
| **图库与音廊** | `/gallery`、`/music` | `GALLERY_CONTAINER_CLASS` | `<AdminFilesPage readOnly />` / `<AdminMusicPage>` | `/gallery` 严格隐藏管理写删勾选框与粘贴上传拦截 |
| **正文与归档视图** | `/feed/:id`、`/:alias`、`/hashtag/:name`、`/search/:keyword` | 沿用 `.wauto` 居中宽度（`base.css`） | 自定义返回条 / 题头 | 改版卡片需核对 `FeedCard` 与 `feeds.tsx` 内 `AtelierPhotoCard` |
| **工作台与鉴权** | `/writing`、`/writing/:id`、`/login`、`/profile`、`/callback` | 独立工作台容器 | — | 登录/个人页统一使用 `useTranslation()` |
| **后台管理中枢** | `/admin`、`/admin/dashboard`、`/admin/settings`、`/admin/ai`、`/admin/files`、`/admin/music`、`/admin/tags`、`/admin/access`、`/admin/tokens`、`/admin/openlist`、`/admin/ops`、`/admin/queue-status` | `<AdminLayout>` | 迷你侧栏 + 顶栏 | 受 `profile?.permission` 守卫 |

---

## 4. 服务端路由与媒体存储管线

### 4.1 API 路由总览 (`server/src/core/register-routes.ts`)

- **内容域**：`/feed`、`/search`、`/wp`、`/tag`、`/comment`、`/moments`、`/friend`
- **认证与配置域**：`/auth`、`/user`、`/config`
- **媒体与扩展域**：`/storage`、`/blob`、`/music`、`/favicon`、`/`（RSS 与 Sitemap）

*(注：`config.ts` 与 `feed.ts` 已全面接入 `route-boundaries.ts`；新增或重构其余服务端路由时推荐逐步统一接入 `adminOnly` / `userOnly` / `withJsonBody`。)*

### 4.2 图床与影集存储流水线 (`server/src/services/storage.ts`)

```text
上传请求 (POST /storage 或 /storage/upload)
  ├── 校验管理员权限 / API Token + 文件大小 (≤ 100MB) + 扩展名安全黑名单
  ├── SHA-1 去重命名 + sanitizeDirName 规范化相册目录前缀 (baseFolder = S3_FOLDER)
  └── putStorageObject(): 优先写入 Worker R2_BUCKET，无绑定时回退 S3 兼容接口 (aws4fetch)

影集管理能力 (需挂载 R2_BUCKET，管理员专属)
  ├── 目录列表/统计: listAllR2Objects() 游标分页全量扫描，规避单页 1000 上限截断
  ├── 相册管理: 新建 (.keep 占位) / 重命名 (/directory/rename, 冲突校验 + 分批迁移 + 仅删已复制旧键) / 全量删除
  └── 文件管理: 移动 (/move) / 重命名 (/rename, 保留原目录、自动沿用扩展名、409 冲突拦截) / 单删与批量删除

公开访问 (GET /blob/*)
  └── 支持 HTTP 206 Byte Range（供音廊断点续播）、365 天不可变缓存与 CORS 头
```
