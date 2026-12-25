# AGENTS.md · 工程开发与防回归契约

> **核心目标**：保持代码结构严谨、文档与实现零漂移，**杜绝“修 A 坏 B”与巨型混杂提交回滚**。  
> **文档分工**：本文件规定**硬性命令门禁、共享边界影响矩阵、防回归纪律与安全底线**；系统架构见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)，前端视觉契约见 [`docs/AESTHETIC_CHARTER.md`](docs/AESTHETIC_CHARTER.md)，领域词汇见 [`GLOSSARY.md`](GLOSSARY.md)，不可逆决策见 [`docs/adr/`](docs/adr/)。

---

## 1. 权威验证门禁 (Verification Gates)

统一使用 **Bun**（测试一律用 `bun:test`，绝不引入 Vitest/Jest）。任何代码提交前**必须**全部通过：

```bash
bun run check          # Turbo 覆盖全部 6 个 workspace 包的 tsc 校验（0 报错）
bun run format:check   # 与 CI 对齐的代码格式检查
bun run test           # 全量自动化测试（server + client + scripts）
bun run build          # 生产构建，确认重型依赖保持按需异步分包
```

---

## 2. 共享边界影响面矩阵 (Shared-Boundary Impact Matrix)

**"修 A 坏 B" 最主要来自改动共享原语却遗漏了下游消费者。** 修改左列任一边界时，**必须**同步检查中列所有消费方并运行右列对应回归动作：

| 共享边界 / 原语 | 全部下游消费方与耦合点 | 必检回归动作 |
| :--- | :--- | :--- |
| **配置默认值与水合链**<br>[`packages/config/src/index.ts`](packages/config/src/index.ts)<br>[`client/src/hooks/useSiteConfig.ts`](client/src/hooks/useSiteConfig.ts)<br>[`client/src/app/use-app-bootstrap.ts`](client/src/app/use-app-bootstrap.ts) | 全站页面、顶栏、外观气泡、`/admin/settings` | 1. **严禁静默翻转默认布尔值或 `!== "false"` 回退语义**（例如把默认开启的功能改成默认关闭）。<br>2. 确认服务端 D1 `/config/client` 优先于陈旧 `sessionStorage`，访客本页即时预览仅在当前会话修改后生效。 |
| **主题令牌与全局样式**<br>[`client/src/utils/theme-color.ts`](client/src/utils/theme-color.ts)<br>[`client/src/index.css`](client/src/index.css)<br>[`client/src/components.css`](client/src/components.css) | 所有路由（含暗黑模式切换、字体/字阶、弹幕动画 `danmaku-*`、`.ani-show`、自定义光标、滚动条） | 1. 禁止删除被其他页面或设置项引用的公共 CSS 类或关键帧（如 `danmaku-collide-*`、`.ani-show`、`.bg-w`、`.t-primary`）。<br>2. 表单控件 `<input>`/`<textarea>`/`<select>` 禁用重阴影与 `backdrop-blur` 容器类。 |
| **导航与页头版心**<br>[`client/src/components/header.tsx`](client/src/components/header.tsx)<br>[`client/src/components/site-header/`](client/src/components/site-header/)<br>[`client/src/components/page-header.tsx`](client/src/components/page-header.tsx) | 主路由：`/`、`/timeline`、`/moments`、`/hashtags`、`/friends`、`/gallery`、`/music`<br>传统 `.wauto` 路由：`/feed/:id`、`/:alias`、`/hashtag/:name`、`/search/:keyword` | 1. 维持单层顶栏与视口唯一日夜切换开关，不重新引入多层顶栏或悬浮胶囊。<br>2. 修改 `GALLERY_CONTAINER_CLASS` 或 `PageHeader` 时逐一核对上述所有主路由与管理路由。 |
| **卡片与交互反馈**<br>[`client/src/components/feed_card.tsx`](client/src/components/feed_card.tsx)<br>[`client/src/page/feeds.tsx`](client/src/page/feeds.tsx)<br>[`client/src/utils/toast.ts`](client/src/utils/toast.ts) | 首页（`feeds.tsx` 内置 `AtelierPhotoCard`）、`/hashtag/:name`（`FeedCard`）、`/search/:keyword`（`FeedCard`） | 1. 改版文章卡片形态/元数据展示时，同步检查 `AtelierPhotoCard` 与 `FeedCard`。<br>2. 常规保存/复制使用原地状态或 `emitToast`；`showAlert`/`showConfirm` 仅留给报错或不可逆删除确认。 |
| **首屏与文字无闪烁 (No-Flash)**<br>[`client/index.html`](client/index.html)<br>[`client/src/main.tsx`](client/src/main.tsx)<br>[`client/src/app/bootstrap.ts`](client/src/app/bootstrap.ts) | 所有路由组件 | 1. 异步请求页面（`/moments`、`/hashtag/:name`、`/search/:keyword`、`/login`、`/admin/*`）初始加载态必须为 `true` / `'loading'`，加载未完成前禁止闪现 `"0"`、`null`、`undefined` 或“无可用登录方式”。<br>2. React 组件一律使用 `useTranslation()` 获取 `t`，严禁静态 `import { t } from "i18next"`。<br>3. 避免在 `<Waiting>` 揭示或骨架屏替换节点内重复嵌套 `.ani-show`。 |
| **后端路由边界与存储**<br>[`server/src/core/route-boundaries.ts`](server/src/core/route-boundaries.ts)<br>[`server/src/services/storage.ts`](server/src/services/storage.ts) | 全部 15+ 服务端模块、`/admin/files`、`/gallery`、`/admin/music` | 1. 写操作统一校验 `admin`/`uid` 与路径防穿越（拦截 `.`、`..`、危险扩展名）。<br>2. R2 列举与批量删除必须走 `cursor` 全量分页与 1000 条分片，严禁单次 `limit: 1000` 静默截断。 |

---

## 3. 原子化提交与防回滚纪律

> **血泪教训**：单一超大提交一旦混入样式改版、SQL 迁移、锁文件变更与无关测试修复，回滚时会连带破坏正常功能（参考历史 `f456e56` / `a1c6477` 事件）。

1. **单一关注点切片**：每次提交只承载一个清晰关注点（如「存储重命名能力」与「全站闪屏修复」与「文档重整」分清边界），绝不顺手重构无关全局默认值。
2. **先立测试缝（Seams）再改共享逻辑**：修改 `theme-color.ts`、`useSiteConfig.ts`、`storage.ts` 或 `admin-files.tsx` 权限控制时，必须补充/更新针对行为接缝的自动化测试，禁止仅凭肉眼看页面宣称无回归。
3. **代码与文档同批同步**：改动入口路由、配置键名、CI 部署变量或架构边界时，在同一批次更新 [`README.md`](README.md)、[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) 与 [`CHANGELOG.md`](CHANGELOG.md)（`Unreleased` 段）。
4. **验证克制原则**：日常以 `bun run check && bun run format:check && bun run test && bun run build` 为第一道强门禁；避免无节制对全站路由做盲目截图，仅在排查特定渲染缺陷时定点核验。

---

## 4. 不可逾越的安全与编码底线

1. **严格 Zero-Eval CSP**：全站禁用 `'unsafe-eval'`，严禁 `eval()`、`new Function()` 及字符串参数 `setTimeout`/`setInterval`。
2. **密码学随机源**：Token、随机密钥与安全校验统一使用 `crypto.getRandomValues()`，严禁 `Math.random()`。
3. **React Hooks 置顶**：Hooks 无条件写在组件顶部，严禁置于任何提前 `return`、条件判断或循环之后（严防 React Error #310）。
4. **整型布尔显式转换**：SQLite 返回的 `0`/`1` 字段（`top`、`accepted`、`approved`、`permission`）在 JSX 中必须写成 `{Boolean(val) ? ... : null}`，杜绝数字 `0` 泄露到界面。
5. **媒体队列与实体资产解耦**：音廊播放列表仅存展示队列，清库/移出队列绝不误删 R2 物理文件；物理删除与重命名仅限管理员视图并校验碰撞。
6. **界面图标统一线性矢量**：前后台按钮、菜单、提示文案一律使用 RemixIcon (`ri-*`) 或纯文本，**严禁在界面或仓库正文文档中滥用 Emoji 符号**。
7. **机密隔离**：严禁把真实 API Key、Cookie、JWT Secret、`.env.local` 提交到仓库。

---

## 5. 本地工程辅助目录说明

- 仓库内置精简工作流提示位于 [`.jeikcode/skills/`](.jeikcode/skills/)（包含 `api`、`clean`、`debug`、`plan`、`review`、`ui`）；任何界面色号与排版原则均以 [`docs/AESTHETIC_CHARTER.md`](docs/AESTHETIC_CHARTER.md) 与站点实时配置为准，不以硬编码色值约束演进。
- 涉及不可逆架构调整（如变更存储后端契约、全局配置来源或导航层级）时，先在 [`docs/adr/`](docs/adr/) 补充顺序编号 ADR 记录上下文与权衡。
