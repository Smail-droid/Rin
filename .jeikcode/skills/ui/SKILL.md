---
name: ui
description: 前端界面与画廊美学工程：规范语义表面令牌、非阻塞交互、按需异步分包与适材适所的页面密度设计。
---

# 前端 UI 与画廊美学工程指南

## 1. 核心设计原则

1. **语义表面令牌优先（禁止硬编码色值）**：
   - 所有界面底色、卡片表面、墨色文本与强调色统一接入 `--rin-canvas-rgb`、`--rin-surface-rgb`、`--rin-elevated-rgb`、`--rin-ink-rgb`、`--rin-hairline-rgb` 与 `--theme-rgb` 语义令牌，跟随站点实时配置及明暗双模同步响应，**严禁在组件中硬编码特定十六进制主题色**。
   - 表单输入控件（`<input>` / `<textarea>` / `<select>`）保持纯净边界，禁用强阴影与 `backdrop-blur` 容器类。
2. **适材适所的界面密度**：
   - 设置与概览页面优先采用 **Bento Grid 模块化卡片**；
   - 仅在曲目明细、文章巡检、队列监控等批量数据表格场景按需使用高密 **Dense DataGrid**，并支持显式数字调序。
3. **重型依赖按需分包防线**：
   - 严禁把 Monaco Editor、Mermaid、SyntaxHighlighter 等重型库静态打入首屏入口 Chunk，所有重型编辑器与图表渲染必须保持异步 `import()` 按需挂载。
4. **视觉变更必核查**：
   - 详细组件契约与全站消费页面影响面，请先核对 `docs/AESTHETIC_CHARTER.md` 与 `AGENTS.md` §2。
