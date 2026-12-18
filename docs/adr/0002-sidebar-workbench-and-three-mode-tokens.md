# 0002. Customizable macOS Sidebar, Floating Workbench & Three-Mode Semantic Tokens

- **Status**: accepted
- **Supersedes**: `docs/adr/0001-single-row-header-and-composable-tokens.md`

## Context

The previous single-row top bar + top-right `AppearancePopover` + multi-page `/admin/*` settings split still constrained desktop content width (double horizontal padding + `max-w-6xl` + stacked top chrome), scattered configuration across 6 disparate surfaces, relied on capsule/pill UI chrome, and lacked a first-class eye-care Dusk mode (`dusk`). Meanwhile, placing article covers directly on `/` duplicated the article detail view and left `/about` without a dedicated page.

## Decision

1. **Retire the persistent top header bar** in favor of a sleek, flat, hairline-divided **macOS Left Sidebar** (`SidebarNav`) with per-item enable/disable toggles, up/down ordering, and a global collapse/hide toggle, paired with a responsive mobile slide-over drawer.
2. **Introduce a draggable Floating Workbench Orb (`WorkbenchOrb`) and macOS Dual-Column Workbench Modal (`WorkbenchModal`)** as the unified in-situ control center for both visitors (3-mode theme, typography, particles, quick nav) and authenticated admins (WYSIWYG appearance, custom palette with contrast guard, sidebar item config, homepage mode, player dock, and direct content/AI/site management synced to D1).
3. **Adopt a 3-mode macOS Theme Engine (`light` / `dusk` / `dark` + `system`)** backed by Tailwind-registered semantic RGB tokens (`canvas`, `surface`, `elevated`, `sidebar`, `ink`, `ink-muted`, `hairline`, `accent`, `code-bg`, `code-ink`) and custom color overrides with WCAG contrast safety protection.
4. **Redefine `/` as the Star-Bubble Navigation Hub (`HomeHubPage`)** integrating core section spheres and orbiting Starlight Friends, moving the article archive to `/articles` (with a Workbench option to switch `/` back to articles if desired), and establishing a dedicated `/about` page before `/:alias`.
5. **Unify the music player** as an expanded docked glass bar (`top` or `bottom`, configurable) that collapses into a draggable Music-Box floating orb and re-expands on click.

## Consequences

- Front-end pages gain full-height, wide-canvas breathing room (`max-w-[1440px]` for lists/media; editorial measure for reading) with zero double horizontal padding.
- All configuration changes flow through a single canonical `clientConfig` state without stale `sessionStorage` overriding fresh server values on reload.
- Existing admin routes (`/admin/*`) remain accessible for deep workflows while routine site customization happens in-place from the floating Workbench modal.
