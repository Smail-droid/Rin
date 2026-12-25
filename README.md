<div align="center">

# 画廊随想 · Gallery Blog

基于 **Cloudflare Workers · D1 · R2** 与 **React 18 · TypeScript · Tailwind CSS** 构建的边缘原生画廊博客与个人媒体工作台。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/Smail-droid/Rin/ci.yml?branch=main&label=CI&style=flat-square)](.github/workflows/ci.yml)
[![Tests](https://img.shields.io/github/actions/workflow/status/Smail-droid/Rin/test.yml?branch=main&label=Tests&style=flat-square)](.github/workflows/test.yml)
[![Release](https://img.shields.io/github/v/tag/Smail-droid/Rin?label=Version&style=flat-square)](CHANGELOG.md)
[![Deploy: Cloudflare Workers](https://img.shields.io/badge/Deploy-Cloudflare_Workers-f38020.svg?style=flat-square&logo=cloudflare)](.github/workflows/deploy.yml)

[架构概览](docs/ARCHITECTURE.md) · [美学与令牌契约](docs/AESTHETIC_CHARTER.md) · [领域词汇表](GLOSSARY.md) · [更新日志](CHANGELOG.md)

</div>

---

## 核心特性

- **单层主导航与在场外观调控**：顶部单行导航（`classic` / `compact` / `dock` 三种形态）配合右上角轻量「外观」气泡面板，向访客开放氛围粒子（樱花 / 细雨 / 萤火）、20 套语义主题方案及阅读字族字阶切换（访客态走会话隔离，管理员登录态持久写入 D1）。
- **多版式文章画廊与便签流**：支持拍立得瀑布流（`default`）、全幅画册（`poster`）、图文杂志（`editorial`）与高密列表（`compact`）4 种版式，正交组合标题字族（`sans` / `serif` / `kai` / `mono`）与字效，支持便签挂件与文章访问加锁。
- **云端图床影集 (`/gallery` · `/admin/files`)**：基于 R2 / S3 的媒体管理台，支持相册目录新建、**相册与文件原地重命名**、批量移动/删除、全屏缩放灯箱、四格式链接一键复制，以及 Typora / PicGo 上传与指定目录随机图 API（`/api/storage/random?dir=wallpapers`）。
- **云端音廊与悬浮播控 (`/music` · `/admin/music`)**：R2 音频与封面独立元数据索引（`music/metadata.json`）、HTTP 206 Range 断点续播、播放队列与实体资产物理隔离、桌面/移动端悬浮微卡片播放器。
- **星廊友链、动态与 AI 助手**：支持星标友链元数据嗅探与分类浏览、日常随想及海报弹幕、Markdown + Monaco 写作工坊，以及统一兼容 OpenAI / Anthropic / Google Gemini / Cloudflare Workers AI 的写作与摘要管道。
- **重型依赖按需分包**：Monaco Editor、Mermaid、SyntaxHighlighter 等重型组件全部异步懒加载，严守 Zero-Eval CSP 沙盒底线。

---

## 工程结构

项目采用 **Bun + Turbo** Monorepo 管理：

| 工作区 | 路径 | 职责说明 |
| :--- | :--- | :--- |
| **前端应用** | [`client/`](client) | React 18 + Vite 6 + Wouter + Tailwind CSS 单页应用 |
| **边缘服务端** | [`server/`](server) | Cloudflare Workers + Hono 路由 + Drizzle ORM (D1) + R2/S3 存储 |
| **部署工具链** | [`cli/`](cli) | Cloudflare Workers / D1 自动化迁移与发布脚本 |
| **共享接口契约** | [`packages/api/`](packages/api) | 前后端共享请求/响应 TypeScript 类型定义 |
| **共享配置默认键** | [`packages/config/`](packages/config) | 客户端与服务端配置键默认值及 `ConfigWrapper` |
| **基础 UI 原语** | [`packages/ui/`](packages/ui) | 跨应用复用的通用 React 原语（Modal、Spinner、Toast、Icon 等） |

更多模块边界与四源配置水合生命周期见 [架构概览 (docs/ARCHITECTURE.md)](docs/ARCHITECTURE.md)。

---

## 本地开发与验证

依赖运行时：**[Bun](https://bun.sh/)**（1.3+）与 **Node.js**（22+，用于部分 Cloudflare/Wrangler 工具链）。

```bash
# 1. 安装依赖
bun install

# 2. 复制本地环境变量并按需修改
cp .env.example .env.local

# 3. 启动全栈开发服务（前端 Vite + 后端 Wrangler，默认端口 11498）
bun dev
```

提交或发版前需全部通过以下门禁：

```bash
bun run check          # 全局 6 个 workspace 包 TypeScript 严格校验
bun run format:check   # 代码格式一致性检查
bun run test           # 服务端 + 客户端 + 脚本全量自动化测试
bun run build          # 生产构建（检查前端懒加载分包与后端打包）
```

---

## GitHub Actions 自动部署（Cloudflare Workers + D1 + R2）

仓库采用 **Build → Deploy** 两段式流水线（见 [`.github/workflows/build.yml`](.github/workflows/build.yml) 与 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)）：推送代码或合并 PR 时由 `Build` 生成构建产物并自动触发 `Deploy` 完成 D1 迁移与 Workers 发布。

### 1. 准备工作

1. Fork 本仓库至个人 GitHub 账号。
2. 在 Cloudflare 控制台创建 **D1 数据库**（默认推荐命名为 `rin`）与 **R2 存储桶**。
3. 创建具备 **Workers Scripts、Workers KV/D1、R2 Storage** 编辑权限的 Cloudflare API Token，并记录 **Account ID**。

### 2. 配置 Repository Secrets（机密凭证）

进入仓库 **Settings → Secrets and variables → Actions → Secrets**：

| Secret 名称 | 必填 | 说明 |
| :--- | :---: | :--- |
| `CLOUDFLARE_API_TOKEN` | **是** | Cloudflare API Token（Workers / D1 / R2 部署权限） |
| `CLOUDFLARE_ACCOUNT_ID` | **是** | Cloudflare 32 位 Account ID |
| `ADMIN_USERNAME` | **是** | 首次初始化管理员用户名 |
| `ADMIN_PASSWORD` | **是** | 首次初始化管理员密码 |
| `JWT_SECRET` | 建议 | 会话签名密钥（32 位以上随机字符串；留空将自动生成） |
| `RIN_GITHUB_CLIENT_ID` | 可选 | GitHub OAuth App Client ID（仅开启 GitHub 登录时需要） |
| `RIN_GITHUB_CLIENT_SECRET` | 可选 | GitHub OAuth App Client Secret |
| `S3_ACCESS_KEY_ID` | 可选 | 外部 S3 兼容存储 Access Key（未绑定 R2 时必填） |
| `S3_SECRET_ACCESS_KEY` | 可选 | 外部 S3 兼容存储 Secret Key |

### 3. 配置 Repository Variables（常规环境变量）

进入仓库 **Settings → Secrets and variables → Actions → Variables**：

| Variable 名称 | 默认值 / 示例 | 说明 |
| :--- | :--- | :--- |
| `WORKER_NAME` | `rin-server` | 部署目标 Worker 名称（PR 预览环境自动附加 `-pr-<id>` / `-preview`） |
| `DB_NAME` | `rin` | D1 数据库名称 |
| `R2_BUCKET_NAME` | 你的 R2 桶名 | Cloudflare 原生 R2 桶名称（推荐） |
| `S3_ACCESS_HOST` | `https://img.example.com` | R2/S3 自定义公开访问域名（留空则走内置 `/api/blob/*`） |
| `S3_FOLDER` | `images/` | 媒体文件前缀目录 |
| `CACHE_STORAGE_MODE` | `s3`（或 `database`） | 页面/Feed 缓存持久化后端（与 R2/D1 匹配） |
| `FRONTEND_URL` | `https://blog.example.com` | 站点公开域名（用于 Canonical、Sitemap、OAuth 回调白名单） |
| `NAME` / `DESCRIPTION` / `AVATAR` | `Rin` / `...` | 站点首次初始化默认展示信息（部署后可在 `/admin/settings` 覆盖） |
| `PAGE_SIZE` / `RSS_ENABLE` / `WEBHOOK_URL` | `5` / `false` | 分页条数、RSS 开关与通知 Webhook |

*(若需在 `Deploy` 面板手动触发 `workflow_dispatch`，需传入由 `Build` 工作流生成的 `artifact_url` 及目标环境 `production` / `preview`。)*

---

## 文档导航

| 文档 | 受众与用途 |
| :--- | :--- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Monorepo 拓扑、四源配置水合、后端服务与存储链路 |
| [docs/AESTHETIC_CHARTER.md](docs/AESTHETIC_CHARTER.md) | 前端视觉体系边界、语义令牌契约与组件规范 |
| [GLOSSARY.md](GLOSSARY.md) | 核心领域词汇表与禁用别名对照 |
| [AGENTS.md](AGENTS.md) | AI / 开发者工程契约、共享边界影响矩阵与防“修 A 坏 B”门禁 |
| [docs/adr/](docs/adr/) | 重大不可逆架构决策记录（ADR） |
| [CHANGELOG.md](CHANGELOG.md) | 版本演进与变更历史 |

---

## 开源许可

本项目基于 [MIT License](LICENSE) 开源。
