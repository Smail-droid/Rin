import { type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { client } from "../app/runtime";
import { useSiteConfig, type SidebarNavItemConfig } from "../hooks/useSiteConfig";
import { ProfileContext, type Profile } from "../state/profile";
import { removeAuthToken } from "../utils/auth";
import { setThemeMode, useColorMode, type ResolvedColorMode } from "../utils/darkModeUtils";
import { applyThemeColor, getMacThemeDefinition } from "../utils/theme-color";
import { ImageWithFallback } from "./image-with-fallback";

const SIDEBAR_COLLAPSED_STORAGE_KEY = "rin_sidebar_collapsed";

const THEME_MODES: Array<{ id: ResolvedColorMode; label: string; icon: string }> = [
  { id: "light", label: "白天", icon: "ri-sun-line" },
  { id: "dusk", label: "黄昏", icon: "ri-haze-line" },
  { id: "dark", label: "暗黑", icon: "ri-moon-line" },
];

function isNavItemActive(location: string, href: string): boolean {
  if (href === "/") {
    return location === "/";
  }
  if (href === "/articles") {
    return location === "/articles" || location.startsWith("/feed/");
  }
  return location === href || location.startsWith(`${href}/`);
}

function switchMacThemeMode(mode: ResolvedColorMode) {
  setThemeMode(mode);
  const def = getMacThemeDefinition(mode);
  applyThemeColor(def.tokens.accent, def.tokens.accentSecondary, "mac_default");
}

function readStoredCollapsed(defaultCollapsed: boolean): boolean {
  try {
    const raw = localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
    if (raw === "1" || raw === "true") return true;
    if (raw === "0" || raw === "false") return false;
  } catch {}
  return defaultCollapsed;
}

interface QuickSearchResult {
  id: number | string;
  title?: string | null;
  summary?: string | null;
}

function QuickSearchModal({
  open,
  onClose,
  navItems,
}: {
  open: boolean;
  onClose: () => void;
  navItems: SidebarNavItemConfig[];
}) {
  const [, setLocation] = useLocation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<QuickSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let cancelled = false;
    const timer = window.setTimeout(() => {
      client.search
        .search(trimmed, { limit: 6 })
        .then(({ data }) => {
          if (cancelled) return;
          if (data && Array.isArray(data.data)) {
            setResults(data.data);
          } else {
            setResults([]);
          }
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const navigateTo = useCallback(
    (href: string) => {
      onClose();
      setLocation(href);
    },
    [onClose, setLocation]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    navigateTo(`/search/${encodeURIComponent(trimmed)}`);
  };

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/35 backdrop-blur-md pt-[12vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="快捷搜索"
    >
      <div className="w-full max-w-[540px] rounded-xl border border-hairline bg-surface shadow-[0_24px_72px_rgba(0,0,0,0.28)] overflow-hidden text-ink ani-show-fast">
        <form onSubmit={handleSubmit} className="flex items-center gap-2.5 border-b border-hairline px-4 py-3">
          <i className="ri-search-line text-base text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索文章、关键词，或回车查看全部结果..."
            className="w-full bg-surface text-sm text-ink placeholder:text-ink-muted/70 outline-none border-0"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
              aria-label="清空搜索"
            >
              <i className="ri-close-line text-sm" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center rounded border border-hairline px-1.5 py-0.5 text-[10px] font-mono text-ink-muted">
              ESC
            </kbd>
          )}
        </form>

        <div className="max-h-[360px] overflow-y-auto p-2">
          {query.trim().length > 0 ? (
            loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
                <i className="ri-loader-4-line animate-spin text-theme text-base" />
                <span>正在检索...</span>
              </div>
            ) : results.length > 0 ? (
              <div className="space-y-0.5">
                <p className="px-2.5 py-1 text-[11px] font-medium text-ink-muted">匹配文章</p>
                {results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(`/feed/${item.id}`)}
                    className="w-full flex flex-col items-start rounded-[7px] px-2.5 py-2 text-left hover:bg-ink/[0.05] transition-colors"
                  >
                    <span className="text-[13px] font-medium text-ink line-clamp-1">
                      {item.title || "未命名文章"}
                    </span>
                    {item.summary ? (
                      <span className="mt-0.5 text-xs text-ink-muted line-clamp-1">{item.summary}</span>
                    ) : null}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => navigateTo(`/search/${encodeURIComponent(query.trim())}`)}
                  className="mt-1 w-full flex items-center justify-between rounded-[7px] border-t border-hairline px-2.5 py-2 text-xs font-medium text-theme hover:bg-theme/8 transition-colors"
                >
                  <span>查看关于 "{query.trim()}" 的全部搜索结果</span>
                  <i className="ri-arrow-right-line" />
                </button>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-ink-muted">
                <i className="ri-inbox-line block text-xl mb-1.5 opacity-60" />
                <span>未找到匹配的文章</span>
              </div>
            )
          ) : (
            <div className="space-y-1">
              <p className="px-2.5 py-1 text-[11px] font-medium text-ink-muted">页面直达</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.href)}
                    className="flex items-center gap-2 rounded-[7px] px-2.5 py-2 text-left text-[13px] text-ink-muted hover:text-ink hover:bg-ink/[0.05] transition-colors"
                  >
                    <i className={`${item.icon || "ri-compass-3-line"} text-sm shrink-0`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

interface SidebarContentProps {
  collapsed: boolean;
  isDrawer?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  onOpenSearch: () => void;
  navItems: SidebarNavItemConfig[];
  location: string;
  colorMode: ResolvedColorMode;
  profile: Profile | undefined | null;
  siteName: string;
  siteAvatar: string;
}

function SidebarContent({
  collapsed,
  isDrawer = false,
  onToggleCollapse,
  onNavigate,
  onOpenSearch,
  navItems,
  location,
  colorMode,
  profile,
  siteName,
  siteAvatar,
}: SidebarContentProps) {
  const [, setLocation] = useLocation();
  const isCompact = collapsed && !isDrawer;

  const handleLink = (href: string) => {
    setLocation(href);
    onNavigate?.();
  };

  const handleOpenWorkbench = () => {
    onNavigate?.();
    window.dispatchEvent(new CustomEvent("rin:open-workbench"));
  };

  const handleCycleTheme = () => {
    const idx = THEME_MODES.findIndex((m) => m.id === colorMode);
    const next = THEME_MODES[(idx + 1) % THEME_MODES.length].id;
    switchMacThemeMode(next);
  };

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem("cached_profile");
    } catch {}
    await client.user.logout();
    removeAuthToken();
    window.location.reload();
  };

  const isMacPlatform =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

  return (
    <div className="flex h-full flex-col select-none">
      {/* Brand Header */}
      <div
        className={`flex items-center border-b border-hairline/70 ${
          isCompact ? "justify-center px-2 py-3.5" : "justify-between px-3.5 py-3.5"
        }`}
      >
        <button
          type="button"
          onClick={() => handleLink("/")}
          title={siteName}
          className={`flex items-center gap-2.5 min-w-0 text-left group ${isCompact ? "justify-center" : "flex-1"}`}
        >
          {siteAvatar ? (
            <ImageWithFallback
              src={siteAvatar}
              alt={siteName}
              fallbackText={siteName}
              className="h-7 w-7 rounded-[7px] shrink-0 ring-1 ring-hairline"
            />
          ) : (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-theme/12 text-theme text-xs font-semibold">
              {siteName.slice(0, 1).toUpperCase()}
            </span>
          )}
          {!isCompact ? (
            <span className="truncate text-[13.5px] font-semibold tracking-tight text-ink group-hover:text-theme transition-colors">
              {siteName}
            </span>
          ) : null}
        </button>

        {isDrawer ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="关闭侧边栏"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <i className="ri-close-line text-base" />
          </button>
        ) : !isCompact && onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="折叠侧边栏"
            aria-label="折叠侧边栏"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <i className="ri-sidebar-fold-line text-[15px]" />
          </button>
        ) : null}
      </div>

      {/* Collapsed expand button */}
      {isCompact && onToggleCollapse ? (
        <div className="px-2 pt-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="展开侧边栏"
            aria-label="展开侧边栏"
            className="flex h-8 w-full items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <i className="ri-sidebar-unfold-line text-[15px]" />
          </button>
        </div>
      ) : null}

      {/* Navigation Links */}
      <nav aria-label="主导航" className="flex-1 overflow-y-auto px-2 py-2.5 space-y-0.5">
        {navItems.map((item) => {
          const active = isNavItemActive(location, item.href);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleLink(item.href)}
              title={item.label}
              aria-current={active ? "page" : undefined}
              className={`w-full flex items-center rounded-[7px] h-[34px] transition-colors ${
                isCompact ? "justify-center px-0" : "gap-2.5 px-2.5 text-left"
              } ${
                active
                  ? "bg-theme/12 text-theme font-semibold"
                  : "text-ink-muted hover:text-ink hover:bg-ink/[0.05] font-medium"
              }`}
            >
              <i className={`${item.icon || "ri-compass-3-line"} text-[16px] shrink-0`} />
              {!isCompact ? <span className="truncate text-[13px]">{item.label}</span> : null}
            </button>
          );
        })}
      </nav>

      {/* Footer Utilities */}
      <div className="mt-auto border-t border-hairline/80 px-2 py-2.5 space-y-1.5">
        {/* Quick Search */}
        <button
          type="button"
          onClick={() => {
            if (isDrawer) onNavigate?.();
            onOpenSearch();
          }}
          title="快捷搜索 (Cmd/Ctrl+K)"
          aria-label="快捷搜索"
          className={`w-full flex items-center h-8 rounded-[7px] text-xs text-ink-muted hover:text-ink transition-colors ${
            isCompact
              ? "justify-center hover:bg-ink/[0.06]"
              : "justify-between px-2.5 bg-surface/70 border border-hairline/80 hover:border-hairline"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <i className="ri-search-line text-[14px] shrink-0" />
            {!isCompact ? <span className="truncate">搜索</span> : null}
          </span>
          {!isCompact ? (
            <kbd className="text-[10px] font-mono text-ink-muted/80">{isMacPlatform ? "Cmd K" : "Ctrl K"}</kbd>
          ) : null}
        </button>

        {/* 3-Mode Theme Segment */}
        {isCompact ? (
          <button
            type="button"
            onClick={handleCycleTheme}
            title={`当前主题：${THEME_MODES.find((m) => m.id === colorMode)?.label || "白天"}（点击切换）`}
            aria-label="切换主题模式"
            className="flex h-8 w-full items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <i className={`${THEME_MODES.find((m) => m.id === colorMode)?.icon || "ri-sun-line"} text-[15px]`} />
          </button>
        ) : (
          <div
            role="group"
            aria-label="外观主题切换"
            className="grid grid-cols-3 gap-0.5 rounded-[7px] bg-ink/[0.05] p-0.5 border border-hairline/60"
          >
            {THEME_MODES.map((mode) => {
              const active = colorMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => switchMacThemeMode(mode.id)}
                  title={mode.label}
                  aria-label={mode.label}
                  aria-pressed={active}
                  className={`flex h-7 items-center justify-center gap-1 rounded-[5px] text-[11px] transition-colors ${
                    active
                      ? "bg-surface text-theme font-semibold shadow-2xs"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <i className={`${mode.icon} text-[13px]`} />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Workbench Trigger */}
        <button
          type="button"
          onClick={handleOpenWorkbench}
          title="打开 macOS 工作台"
          aria-label="打开工作台"
          className={`w-full flex items-center h-8 rounded-[7px] text-[13px] font-medium text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors ${
            isCompact ? "justify-center px-0" : "gap-2.5 px-2.5"
          }`}
        >
          <i className="ri-equalizer-line text-[15px] shrink-0" />
          {!isCompact ? <span className="truncate">工作台</span> : null}
        </button>

        {/* Login / User Status */}
        {profile ? (
          <div
            className={`flex items-center rounded-[7px] ${
              isCompact ? "justify-center" : "justify-between gap-1 px-1.5 py-1 hover:bg-ink/[0.04]"
            } transition-colors`}
          >
            <button
              type="button"
              onClick={() => handleLink(profile.permission ? "/admin/dashboard" : "/profile")}
              title={profile.name || "个人中心"}
              className={`flex items-center min-w-0 ${isCompact ? "justify-center h-8 w-8" : "gap-2 flex-1 text-left"}`}
            >
              {profile.avatar ? (
                <ImageWithFallback
                  src={profile.avatar}
                  alt={profile.name}
                  fallbackText={profile.name}
                  className="h-6 w-6 rounded-full shrink-0 ring-1 ring-hairline"
                />
              ) : (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-theme/12 text-theme text-xs">
                  <i className="ri-user-3-line" />
                </span>
              )}
              {!isCompact ? (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-ink">{profile.name || "已登录"}</span>
                  {profile.permission ? (
                    <span className="block text-[10px] text-theme leading-tight">站点管理</span>
                  ) : null}
                </span>
              ) : null}
            </button>
            {!isCompact ? (
              <button
                type="button"
                onClick={handleLogout}
                title="退出登录"
                aria-label="退出登录"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
              >
                <i className="ri-logout-box-r-line text-[13px]" />
              </button>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handleLink("/login")}
            title="登录"
            aria-label="登录"
            className={`w-full flex items-center h-8 rounded-[7px] text-[13px] font-medium text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors ${
              isCompact ? "justify-center px-0" : "gap-2.5 px-2.5"
            }`}
          >
            <i className="ri-login-circle-line text-[15px] shrink-0" />
            {!isCompact ? <span className="truncate">登录</span> : null}
          </button>
        )}
      </div>
    </div>
  );
}

export interface SidebarNavProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onOpenSearch?: () => void;
}

export function SidebarNav({
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  onOpenSearch,
}: SidebarNavProps) {
  const [location] = useLocation();
  const siteConfig = useSiteConfig();
  const profile = useContext(ProfileContext);
  const colorMode = useColorMode();
  const [internalSearchOpen, setInternalSearchOpen] = useState(false);

  const enabledNavItems = useMemo(
    () => siteConfig.navItemsConfig.filter((item) => item.enabled),
    [siteConfig.navItemsConfig]
  );

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseMobile?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleOpenSearch = useCallback(() => {
    if (onOpenSearch) {
      onOpenSearch();
    } else {
      setInternalSearchOpen(true);
    }
  }, [onOpenSearch]);

  if (!siteConfig.navSidebarEnabled) {
    return null;
  }

  return (
    <>
      {/* Desktop Hairline Sidebar */}
      <aside
        aria-label="站点导航栏"
        data-sidebar-collapsed={collapsed ? "true" : "false"}
        className={`hidden lg:flex sticky top-0 h-screen shrink-0 flex-col border-r border-hairline bg-sidebar/85 backdrop-blur-xl transition-[width] duration-200 ease-out z-30 ${
          collapsed ? "w-[60px]" : "w-[216px]"
        }`}
      >
        <SidebarContent
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
          onOpenSearch={handleOpenSearch}
          navItems={enabledNavItems}
          location={location}
          colorMode={colorMode}
          profile={profile}
          siteName={siteConfig.name}
          siteAvatar={siteConfig.avatar}
        />
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[9990] lg:hidden flex bg-black/35 backdrop-blur-sm"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) {
                  onCloseMobile?.();
                }
              }}
              role="dialog"
              aria-modal="true"
              aria-label="移动端导航抽屉"
            >
              <aside className="w-[264px] max-w-[82vw] h-full border-r border-hairline bg-sidebar/95 backdrop-blur-2xl shadow-2xl">
                <SidebarContent
                  collapsed={false}
                  isDrawer={true}
                  onNavigate={onCloseMobile}
                  onOpenSearch={handleOpenSearch}
                  navItems={enabledNavItems}
                  location={location}
                  colorMode={colorMode}
                  profile={profile}
                  siteName={siteConfig.name}
                  siteAvatar={siteConfig.avatar}
                />
              </aside>
            </div>,
            document.body
          )
        : null}

      {!onOpenSearch ? (
        <QuickSearchModal
          open={internalSearchOpen}
          onClose={() => setInternalSearchOpen(false)}
          navItems={enabledNavItems}
        />
      ) : null}
    </>
  );
}

export function SidebarShell({
  children,
  headerExtra,
}: {
  children: ReactNode;
  headerExtra?: ReactNode;
}) {
  const [location] = useLocation();
  const siteConfig = useSiteConfig();

  const [collapsed, setCollapsed] = useState<boolean>(() =>
    readStoredCollapsed(siteConfig.navSidebarCollapsed)
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const enabledNavItems = useMemo(
    () => siteConfig.navItemsConfig.filter((item) => item.enabled),
    [siteConfig.navItemsConfig]
  );

  // Sync collapse state when workbench updates it explicitly
  useEffect(() => {
    const handleSidebarCollapseEvent = (e: Event) => {
      const next = (e as CustomEvent<{ collapsed?: boolean }>).detail?.collapsed;
      if (typeof next === "boolean") {
        setCollapsed(next);
        try {
          localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? "1" : "0");
        } catch {}
      }
    };
    window.addEventListener("rin:sidebar-collapse-changed", handleSidebarCollapseEvent);
    return () => window.removeEventListener("rin:sidebar-collapse-changed", handleSidebarCollapseEvent);
  }, []);

  // Auto-close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location]);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleToggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  return (
    <div className="min-h-screen w-full flex bg-canvas text-ink">
      {siteConfig.navSidebarEnabled ? (
        <>
          <SidebarNav
            collapsed={collapsed}
            onToggleCollapse={handleToggleCollapse}
            mobileOpen={mobileOpen}
            onCloseMobile={() => setMobileOpen(false)}
            onOpenSearch={() => setSearchOpen(true)}
          />
          {/* Minimal Mobile Menu Button (visible only below lg) */}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="打开导航菜单"
            title="菜单"
            className="fixed top-3 left-3 z-40 lg:hidden flex h-9 w-9 items-center justify-center rounded-[9px] border border-hairline bg-surface/85 backdrop-blur-xl text-ink shadow-xs hover:bg-elevated active:scale-95 transition"
          >
            <i className="ri-menu-2-line text-base" />
          </button>
        </>
      ) : null}

      <div className="flex-1 min-w-0 flex flex-col relative">
        {headerExtra ? (
          <div className="fixed top-3 right-4 z-40 flex items-center gap-1.5">
            {headerExtra}
          </div>
        ) : null}
        {children}
      </div>

      <QuickSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        navItems={enabledNavItems}
      />
    </div>
  );
}
