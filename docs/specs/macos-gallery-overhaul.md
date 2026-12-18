# macOS Gallery Blog Overhaul Spec

## 1. Visual System & Three-Mode Tokens (`light` | `dusk` | `dark`)

- **Base Modes**:
  - `light` (**macOS 浅色**): Canvas `#F5F6F8`, Surface `#FFFFFF`, Elevated `#FFFFFF`, Sidebar `#EEF0F4`, Ink `#1D1D1F`, Muted `#6E6E73`, Hairline `#E2E5EA`, Accent `#007AFF`, CodeBg `#F1F5F9`, CodeInk `#1E293B`.
  - `dusk` (**黄昏护眼**): Canvas `#EFE6D6`, Surface `#FAF4E8`, Elevated `#FFFDF8`, Sidebar `#E7DCC9`, Ink `#3A3025`, Muted `#6E5E4D`, Hairline `#D8C9B2`, Accent `#B8621C`, CodeBg `#E8DEC9`, CodeInk `#2D261F`.
  - `dark` (**macOS 暗黑**): Canvas `#16181D`, Surface `#21242C`, Elevated `#2A2E38`, Sidebar `#1B1E25`, Ink `#F2F2F7`, Muted `#9FA4B0`, Hairline `#323744`, Accent `#0A84FF`, CodeBg `#1C2028`, CodeInk `#E2E8F0`.
- **Custom Palette Overrides**: Per-base-scheme overrides (`canvas`, `surface`, `ink`, `accent`, `codeBg`, `codeInk`) stored in client config (`theme.custom_palettes`) with real-time WCAG AA contrast checking for reading & code blocks.
- **No-Conflict Cleanup**: Remove forced 18:00 dark switch in `system` mode; default custom cursor to `false`; remove candy scrollbar, rainbow `<ol>` markers, bouncing nav stars, and hardcoded `#0c0e14`/`#12161f` leaks.

## 2. Navigation & Layout Architecture

- **No Top Navigation Bar**: Root `AppRoute` renders `<AppShell>` with a sleek macOS hairline `<SidebarNav>` on the left (flat items, NO pill/capsule borders), collapsible via toggle button or Workbench setting, plus responsive mobile slide-over drawer.
- **Per-Item Nav Config (`nav.items_config`)**: JSON array of `{ id, label, href, icon, enabled, order }` for `/`, `/articles`, `/moments`, `/timeline`, `/hashtags`, `/gallery`, `/music`, `/friends`, `/about`. Admin can toggle visibility and move items up/down in the Workbench.
- **Wide Canvas**: `Padding` drops excess `xl:px-16 2xl:px-24` clamping; `GALLERY_CONTAINER_CLASS` expands to `w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8`.

## 3. Draggable Floating Orb & macOS Dual-Column Workbench

- **WorkbenchOrb**: Fixed draggable 42×42 circular button (persists position in `localStorage`, supports default icon / site avatar / custom image URL, toggleable visibility).
- **WorkbenchModal**: macOS 3-dot traffic-light dual-column window (`min(900px, 94vw) × min(82vh, 720px)` on desktop, responsive full-sheet on mobile).
  - Left sidebar sections:
    - Visitor + Admin: `外观主题` (3 themes + custom palette with contrast guard), `氛围与阅读` (restrained particles + font/size), `导航与布局` (visitor quick jump; admin sidebar toggle + item switches/reorder + homepage mode + player dock position).
    - Admin-only: `内容直达` (new article, quick moment, gallery, music, tags, friends), `站点与服务` (site title/desc/avatar, AI assistant shortcut, full admin portal link).

## 4. Signature Pages & Components

- **Homepage `/` (`HomeHubPage`)**: Interactive Star-Bubble Universe — refractive translucent bubbles for core sections + orbiting live Starlight Friends avatars, subtle mouse parallax, touch-optimized mobile constellation grid, live counts, and quick switch to `/articles`.
- **Matte Tags (`me.niubi.online/servers/` aesthetic)**: Zero Finder icons, zero tilts, compact `rounded-full` solid pastel pills with deep matching ink in Light/Dusk and 20% tinted translucent background + bright pastel ink in Dark mode (6 deterministic Morandi hues).
- **Docked-to-Orb Music Player (`GlobalMusicPlayer`)**: Expanded by default as a slim macOS frosted glass bar docked at `top` or `bottom` (configurable), with collapse button transforming it into a draggable Music-Box floating orb; clicking orb re-expands smoothly; works on desktop & mobile.
- **Listening Room (`/music`)**: Refined editorial music space with clean copy (`唱片墙` / `播放队列` / `探索` / `资产库`), vinyl ambient stage, hairline dividers, zero bulky `rounded-3xl` boxes, admin upload/management controls cleanly tucked into an inline toolbar.
- **Moments (`/moments`)**: Each moment defaults to collapsed compact preview (timestamp + 2-line excerpt + media thumbnail preview + comment badge); clicking card smoothly expands full Markdown, media, and comments. No marquee overlay, no fake unpersisted likes.
- **Timeline (`/timeline`)**: Clean editorial Year-Month ledger with no pulsing vertical beam and no rigid fixed rotation angles; supports Expand All / Collapse All and Article/Moment filters.
- **About (`/about`)**: Dedicated editorial macOS profile page with hero identity, live site telemetry, matte interest/stack tags, contact links, optional Markdown extension from `alias="about"`, and inline admin quick-edit.
- **Writing Studio (`/writing`)**: Single sleek studio bar + Nodesek-inspired 5-step height presets (`xs`/`sm`/`md`/`lg`/`xl` + viewport lock) + 4 width modes (`narrow`/`medium`/`wide`/`full`) + zero UI emojis.
