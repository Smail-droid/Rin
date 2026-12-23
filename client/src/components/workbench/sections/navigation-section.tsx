import type { SidebarNavItemConfig } from "../../../hooks/useSiteConfig";
import {
  HairlineIcon,
  resolveHairlineIconName,
  type HairlineIconName,
} from "../../hairline-icons";
import { SegmentedTabs, type SegmentedTabItem } from "../../segmented-tabs";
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
  desc: string;
  icon: HairlineIconName;
}> = [
  { id: "bubbles", label: "星廊星系中枢", desc: "互动气泡与友邻卫星环绕", icon: "home" },
  { id: "articles", label: "手记归档流", desc: "直入刊物文章与摘要列表", icon: "articles" },
];

const MUSIC_DOCK_TABS: ReadonlyArray<SegmentedTabItem<"bottom" | "top">> = [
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
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-theme">
              <HairlineIcon name="sidebarLeft" size={16} strokeWidth={1.5} />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink">启用左侧边栏</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                关闭后隐藏桌面端侧栏，自动启用悬浮音乐条，仍可通过悬浮球与首页星系中枢畅游全站
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={sidebarEnabled}
            onChange={onToggleSidebarEnabled}
            label="启用左侧边栏"
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted">
              <HairlineIcon name="sidebarRight" size={16} strokeWidth={1.5} />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink">默认折叠为窄图标轨</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                以 64px 精简图标栏呈现，为宽幅画布留出最大视野
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={sidebarCollapsed}
            onChange={onToggleSidebarCollapsed}
            label="默认折叠侧边栏"
          />
        </div>
      </section>

      {/* Homepage Mode & Fallback Player Dock */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="flex flex-col justify-between space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
          <div>
            <h3 className="text-[13px] font-semibold text-ink">首页默认视图</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              决定访问站点根路径时展示的空间形态
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {HOMEPAGE_MODE_OPTIONS.map((opt) => {
              const active = homepageMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeHomepageMode(opt.id)}
                  className={`flex flex-col items-start justify-between gap-2 rounded-xl border p-3 text-left transition-all ${
                    active
                      ? "border-theme bg-theme/[0.08] text-theme ring-1 ring-theme/25 shadow-sm"
                      : "border-hairline bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  {/* Mini Layout Specimen */}
                  <div
                    aria-hidden="true"
                    className="flex h-11 w-full items-center justify-center rounded-lg border border-hairline/80 bg-canvas/70 p-1.5"
                  >
                    {opt.id === "bubbles" ? (
                      <div className="relative flex h-8 w-8 items-center justify-center">
                        <span className="h-7 w-7 rounded-full border border-dashed border-current opacity-40" />
                        <span className="absolute h-3 w-3 rounded-full bg-current opacity-85" />
                        <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-current opacity-60" />
                        <span className="absolute bottom-0.5 left-0.5 h-1.5 w-1.5 rounded-full bg-current opacity-60" />
                      </div>
                    ) : (
                      <div className="w-full space-y-1">
                        <div className="h-2 w-4/5 rounded-sm bg-current opacity-70" />
                        <div className="h-1.5 w-full rounded-sm bg-current opacity-30" />
                        <div className="h-1.5 w-3/4 rounded-sm bg-current opacity-30" />
                      </div>
                    )}
                  </div>

                  <div className="w-full">
                    <div className="flex items-center gap-1.5">
                      <HairlineIcon name={opt.icon} size={14} strokeWidth={1.5} />
                      <span className="truncate whitespace-nowrap text-xs font-semibold">
                        {opt.label}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs opacity-75">{opt.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-[13px] font-semibold text-ink">备用播放器停靠</h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                侧边栏隐藏时悬浮播放器的停靠位置
              </p>
            </div>
            <SegmentedTabs
              items={MUSIC_DOCK_TABS}
              value={musicDockPosition}
              onChange={onChangeMusicDockPosition}
              ariaLabel="备用播放器停靠位置"
              tone="theme"
              size="md"
            />
          </div>

          {/* Mini Dock Position Preview */}
          <div
            aria-hidden="true"
            className="flex h-12 flex-col justify-between rounded-xl border border-hairline bg-surface p-2"
          >
            <div
              className={`h-2 w-2/5 self-center rounded-full transition-colors ${
                musicDockPosition === "top" ? "bg-theme" : "bg-hairline/70"
              }`}
            />
            <div className="mx-auto h-1 w-3/4 rounded-full bg-hairline/50" />
            <div
              className={`h-2 w-2/5 self-center rounded-full transition-colors ${
                musicDockPosition === "bottom" ? "bg-theme" : "bg-hairline/70"
              }`}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-hairline bg-surface px-3 py-2">
            <span className="whitespace-nowrap text-xs font-medium text-ink">默认展开播放条</span>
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
              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-canvas/40 ${
                item.enabled ? "" : "opacity-55"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="hidden w-5 shrink-0 text-center font-mono text-xs text-ink-muted/70 sm:inline-block">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline/70 bg-canvas/70 text-ink-muted">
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
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-canvas/40 text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-30 transition-colors"
                >
                  <HairlineIcon name="chevronUp" size={13} strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveNavItem(idx, 1)}
                  disabled={idx === navItems.length - 1}
                  title="下移"
                  aria-label={`下移 ${item.label}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline bg-canvas/40 text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-30 transition-colors"
                >
                  <HairlineIcon name="chevronDown" size={13} strokeWidth={1.6} />
                </button>
                <div className="pl-1.5">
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
