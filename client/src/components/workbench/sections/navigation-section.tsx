import type { SidebarNavItemConfig } from "../../../hooks/useSiteConfig";
import {
  HairlineIcon,
  resolveHairlineIconName,
  type HairlineIconName,
} from "../../hairline-icons";
import { ToggleSwitch } from "../workbench-shared";

export interface NavigationSectionProps {
  sidebarEnabled: boolean;
  sidebarCollapsed: boolean;
  homepageMode: "bubbles" | "articles";
  musicDockPosition: "top" | "bottom";
  musicDefaultExpanded: boolean;
  navItems: SidebarNavItemConfig[];
  onToggleSidebarEnabled: (next: boolean) => void;
  onToggleSidebarCollapsed: (next: boolean) => void;
  onChangeHomepageMode: (mode: "bubbles" | "articles") => void;
  onChangeMusicDockPosition: (pos: "top" | "bottom") => void;
  onToggleMusicDefaultExpanded: (next: boolean) => void;
  onToggleNavItem: (id: string) => void;
  onMoveNavItem: (index: number, direction: -1 | 1) => void;
  onResetNavOrder: () => void;
}

const HOMEPAGE_MODE_OPTIONS: ReadonlyArray<{
  id: "bubbles" | "articles";
  label: string;
  icon: HairlineIconName;
}> = [
  { id: "bubbles", label: "星廊星系中枢", icon: "home" },
  { id: "articles", label: "手记归档流", icon: "articles" },
];

const MUSIC_DOCK_OPTIONS: ReadonlyArray<{
  id: "bottom" | "top";
  label: string;
  icon: string;
}> = [
  { id: "bottom", label: "底部", icon: "ri-layout-bottom-2-line" },
  { id: "top", label: "顶部", icon: "ri-layout-top-2-line" },
];

export function NavigationSection({
  sidebarEnabled,
  sidebarCollapsed,
  homepageMode,
  musicDockPosition,
  musicDefaultExpanded,
  navItems,
  onToggleSidebarEnabled,
  onToggleSidebarCollapsed,
  onChangeHomepageMode,
  onChangeMusicDockPosition,
  onToggleMusicDefaultExpanded,
  onToggleNavItem,
  onMoveNavItem,
  onResetNavOrder,
}: NavigationSectionProps) {
  return (
    <div className="space-y-4">
      {/* Sidebar Master Switches */}
      <section className="divide-y divide-hairline rounded-xl border border-hairline bg-canvas/40">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">启用左侧边栏</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              关闭后隐藏桌面端侧栏，自动启用悬浮音乐条，仍可通过悬浮球与首页星系中枢畅游全站
            </p>
          </div>
          <ToggleSwitch
            checked={sidebarEnabled}
            onChange={onToggleSidebarEnabled}
            label="启用左侧边栏"
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">默认折叠为窄图标轨</p>
            <p className="mt-0.5 text-xs text-ink-muted">
              以 64px 精简图标栏呈现，为宽幅画布留出最大视野
            </p>
          </div>
          <ToggleSwitch
            checked={sidebarCollapsed}
            onChange={onToggleSidebarCollapsed}
            label="默认折叠侧边栏"
          />
        </div>
      </section>

      {/* Homepage Mode & Fallback Player Dock */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-2.5 rounded-xl border border-hairline bg-canvas/40 p-4">
          <h3 className="text-[13px] font-semibold text-ink">首页默认视图</h3>
          <div className="grid grid-cols-2 gap-2">
            {HOMEPAGE_MODE_OPTIONS.map((opt) => {
              const active = homepageMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeHomepageMode(opt.id)}
                  className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <HairlineIcon name={opt.icon} size={17} strokeWidth={1.45} />
                  <span className="whitespace-nowrap text-xs font-semibold">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
          <div>
            <h3 className="text-[13px] font-semibold text-ink">备用播放器停靠</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              侧边栏隐藏时悬浮播放器的停靠位置
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {MUSIC_DOCK_OPTIONS.map((opt) => {
              const active = musicDockPosition === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMusicDockPosition(opt.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? "border-theme bg-theme/[0.10] text-theme"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  <i className={opt.icon} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between pt-0.5">
            <span className="whitespace-nowrap text-xs text-ink-muted">默认展开播放条</span>
            <ToggleSwitch
              checked={musicDefaultExpanded}
              onChange={onToggleMusicDefaultExpanded}
              label="音乐播放器默认展开"
            />
          </div>
        </div>
      </section>

      {/* Per-Page Independent Toggle & Up/Down Order List */}
      <section className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold text-ink">页面栏目开关与排序</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              调整顺序或开关后，左侧边栏立即实时同步
            </p>
          </div>
          <button
            type="button"
            onClick={onResetNavOrder}
            className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
          >
            <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
            <span>重置顺序</span>
          </button>
        </div>

        <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-surface">
          {navItems.map((item, idx) => (
            <div
              key={item.id}
              className={`flex items-center justify-between gap-3 px-3 py-2 transition-colors ${
                item.enabled ? "" : "opacity-55"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-canvas text-ink-muted">
                  <HairlineIcon
                    name={resolveHairlineIconName(item.id)}
                    size={15}
                    strokeWidth={1.5}
                  />
                </span>
                <div className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-ink">
                    {item.label}
                  </span>
                  <span className="block truncate font-mono text-xs text-ink-muted">
                    {item.href}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onMoveNavItem(idx, -1)}
                  disabled={idx === 0}
                  title="上移"
                  aria-label={`上移 ${item.label}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-30 transition-colors"
                >
                  <HairlineIcon name="chevronUp" size={13} strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveNavItem(idx, 1)}
                  disabled={idx === navItems.length - 1}
                  title="下移"
                  aria-label={`下移 ${item.label}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-30 transition-colors"
                >
                  <HairlineIcon name="chevronDown" size={13} strokeWidth={1.6} />
                </button>
                <div className="pl-1">
                  <ToggleSwitch
                    checked={item.enabled}
                    onChange={() => onToggleNavItem(item.id)}
                    label={`启用 ${item.label}`}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
