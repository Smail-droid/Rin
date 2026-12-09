import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import Popup from "reactjs-popup";
import { useLocation } from "wouter";
import { client } from "../../../app/runtime";
import { ClientConfigContext } from "../../../state/config";
import { type Profile } from "../../../state/profile";
import { removeAuthToken } from "../../../utils/auth";
import { ImageWithFallback } from "../../image-with-fallback";
import { HEADER_POPUP_PANEL_CLASS } from "../shared";
import { AppearancePopover } from "./appearance-popover";

import { getStoredThemeMode, setThemeMode, useColorMode, type ThemeMode } from "../../../utils/darkModeUtils";

export function HeaderActions({
  profile,
  className = "",
  plain = false,
  popoverUp = false,
}: {
  profile?: Profile | null;
  className?: string;
  plain?: boolean;
  popoverUp?: boolean;
}) {
  return (
    <div className={className}>
      <SearchButton plain={plain} />
      <AppearancePopover plain={plain} popoverUp={popoverUp} />
      <ThemeToggle plain={plain} />
      <LanguageSwitch plain={plain} popoverUp={popoverUp} />
      <UserAvatar profile={profile} plain={plain} popoverUp={popoverUp} />
    </div>
  );
}

// 纯净日月日夜切换按钮 (三档循环：系统自动 -> 浅色日间 -> 深色夜间，长久记忆与时间感应)
export function ThemeToggle({ className = "", plain = false }: { className?: string; plain?: boolean }) {
  const colorMode = useColorMode();
  const [storedMode, setStoredMode] = useState<ThemeMode>(() => getStoredThemeMode());

  useEffect(() => {
    const handleSync = () => {
      setStoredMode(getStoredThemeMode());
    };
    window.addEventListener("colorSchemeChange", handleSync);
    return () => window.removeEventListener("colorSchemeChange", handleSync);
  }, []);

  const cycleTheme = () => {
    const current = getStoredThemeMode();
    // 三档循环：系统自动 (根据时间+系统) -> 强制浅色 -> 强制深色 -> 系统自动
    const next: ThemeMode = current === "system" ? "light" : current === "light" ? "dark" : "system";
    setThemeMode(next);
    setStoredMode(next);
  };

  const titleText =
    storedMode === "system"
      ? `日夜模式: 自动 (系统/时间感应，当前: ${colorMode === "dark" ? "深色" : "浅色"})`
      : storedMode === "light"
      ? "日夜模式: 浅色日间 (已手动锁定)"
      : "日夜模式: 深色夜间 (已手动锁定)";

  return (
    <div className={className + " flex flex-row items-center"}>
      <button
        type="button"
        onClick={cycleTheme}
        aria-label="切换日夜模式"
        title={titleText}
        className={
          plain
            ? "flex h-8 w-8 items-center justify-center transition-transform hover:scale-115 active:scale-95 select-none relative"
            : "flex h-8 w-8 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-w hover:border-theme shadow-2xs transition-transform hover:scale-110 active:scale-95 select-none relative"
        }
      >
        {storedMode === "system" ? (
          <i
            className={
              colorMode === "dark"
                ? "ri-contrast-line text-neutral-300 hover:text-theme text-base"
                : "ri-contrast-line text-neutral-600 hover:text-theme text-base"
            }
          />
        ) : storedMode === "dark" ? (
          <i className="ri-moon-line text-neutral-300 hover:text-theme text-base" />
        ) : (
          <i className="ri-sun-line text-amber-500 text-base" />
        )}
      </button>
    </div>
  );
}

export function SearchButton({ className = "", onClose, plain = false }: { className?: string; onClose?: () => void; plain?: boolean }) {
  const { t } = useTranslation();
  const [isOpened, setIsOpened] = useState(false);
  const [, setLocation] = useLocation();
  const [value, setValue] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const label = t("article.search.title");

  useEffect(() => {
    if (isOpened) {
      inputRef.current?.focus();
    } else {
      setValue("");
      setResults([]);
    }
  }, [isOpened]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpened(false);
        onClose?.();
      }
    };
    if (isOpened) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpened, onClose]);

  useEffect(() => {
    const query = value.trim();
    if (!query) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = setTimeout(() => {
      client.search
        .search(query, { limit: 5 })
        .then(({ data }) => {
          if (data && Array.isArray(data.data)) {
            setResults(data.data);
          } else {
            setResults([]);
          }
        })
        .catch(() => {
          setResults([]);
        })
        .finally(() => {
          setLoading(false);
        });
    }, 300);

    return () => clearTimeout(timer);
  }, [value]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const query = value.trim();
    if (query) {
      setIsOpened(false);
      onClose?.();
      setLocation(`/search/${encodeURIComponent(query)}`);
    }
  };

  const handleSelectResult = (id: string | number) => {
    setIsOpened(false);
    onClose?.();
    setLocation(`/feed/${id}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsOpened(false);
      onClose?.();
    }
  };

  return (
    <div ref={containerRef} className={`${className} relative flex items-center`}>
      {!isOpened ? (
        <button
          type="button"
          onClick={() => setIsOpened(true)}
          title={label}
          aria-label={label}
          className={
            plain
              ? "flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-black/5 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-neutral-100"
              : "flex h-8 w-8 rounded-full border dark:border-neutral-600 bg-w items-center justify-center t-primary bg-button"
          }
        >
          <i className="ri-search-line" />
        </button>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="relative flex items-center ani-show"
        >
          <div className="flex items-center rounded-full border border-black/15 bg-w dark:border-white/15 px-3 py-1 shadow-sm transition-all focus-within:ring-2 focus-within:ring-theme/30 focus-within:border-theme max-w-[85vw] sm:max-w-none w-36 sm:w-60 md:w-72">
            <i className="ri-search-line text-neutral-400 mr-2 shrink-0 text-sm" />
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t("article.search.placeholder") || "Search..."}
              className="w-full bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none"
            />
            {value && (
              <button
                type="button"
                onClick={() => setValue("")}
                className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 ml-1 p-0.5"
              >
                <i className="ri-close-line text-xs" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsOpened(false);
                onClose?.();
              }}
              className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 ml-1.5 p-0.5"
              title={t("close") || "Close"}
            >
              <i className="ri-close-circle-line text-sm" />
            </button>
          </div>

          {/* Live Search Results Dropdown */}
          {value.trim().length > 0 && (
            <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 md:w-96 max-w-[90vw] rounded-2xl border border-black/10 bg-w p-2 shadow-xl backdrop-blur-lg dark:border-white/10 dark:bg-neutral-900/95 z-50 ani-show max-h-96 overflow-y-auto">
              {loading ? (
                <div className="flex items-center justify-center py-6 text-sm text-neutral-400">
                  <i className="ri-loader-4-line animate-spin mr-2 text-base text-theme" />
                  <span>{t("searching") || "Searching..."}</span>
                </div>
              ) : results.length > 0 ? (
                <div className="flex flex-col gap-1">
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    {t("article.search.title") || "Results"}
                  </div>
                  {results.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectResult(item.id)}
                      className="group flex flex-col items-start rounded-xl px-3 py-2 text-left transition-colors hover:bg-neutral-100 dark:hover:bg-white/5 w-full"
                    >
                      <span className="font-medium text-sm text-neutral-800 dark:text-neutral-200 group-hover:text-theme line-clamp-1 transition-colors">
                        {item.title}
                      </span>
                      {item.summary && (
                        <span className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-1 mt-0.5">
                          {item.summary}
                        </span>
                      )}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleSubmit}
                    className="mt-1 flex items-center justify-center gap-1.5 rounded-xl border-t border-black/5 dark:border-white/5 pt-2 pb-1 text-xs font-medium text-theme hover:underline w-full"
                  >
                    <span>{t("article.search.view_all") || "View all results"}</span>
                    <i className="ri-arrow-right-line" />
                  </button>
                </div>
              ) : (
                <div className="py-6 text-center text-sm text-neutral-400">
                  <i className="ri-inbox-line text-2xl block mb-1 opacity-50" />
                  <span>{t("search.no_results") || "No articles found"}</span>
                </div>
              )}
            </div>
          )}
        </form>
      )}
    </div>
  );
}

export function LanguageSwitch({ className, plain = false, popoverUp = false }: { className?: string; plain?: boolean; popoverUp?: boolean }) {
  const { i18n } = useTranslation();
  const config = useContext(ClientConfigContext);
  const switchMode = config.get<string>("site.language_switch_mode") || "toggle";

  const languages = [
    { code: "zh-CN", name: "简体中文" },
    { code: "en", name: "English" },
    { code: "zh-TW", name: "繁體中文" },
    { code: "ja", name: "日本語" },
  ];

  const currentLng = i18n.language || "zh-CN";
  const isZh = currentLng.startsWith("zh");

  const toggleLanguage = () => {
    // 一键即时切换中文与英文
    const targetLng = isZh ? "en" : "zh-CN";
    void i18n.changeLanguage(targetLng);
    try {
      localStorage.setItem("i18nextLng", targetLng);
    } catch {}
  };

  // 1. 如果后台设置为【一键即时切换】模式 (默认)
  if (switchMode === "toggle") {
    return (
      <div className={className + " flex flex-row items-center"}>
        <button
          type="button"
          onClick={toggleLanguage}
          title={isZh ? "当前: 简体中文 (点击快速切换为 English)" : "Current: English (Click to switch to 简体中文)"}
          aria-label="Language Toggle"
          className={
            plain
              ? "flex h-8 px-2.5 items-center justify-center gap-1 rounded-full text-xs font-bold text-neutral-600 transition-all hover:text-theme hover:bg-black/5 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-white/10 select-none"
              : "flex h-8 px-2.5 rounded-full border border-black/10 dark:border-white/10 bg-w items-center justify-center gap-1 text-xs font-bold t-primary bg-button hover:border-theme hover:text-theme shadow-2xs active:scale-95 transition-all select-none"
          }
        >
          <i className="ri-translate-2 text-sm text-theme" />
          <span className="font-mono text-[11px] uppercase tracking-wider">{isZh ? "中" : "EN"}</span>
        </button>
      </div>
    );
  }

  // 2. 如果后台设置为【完整多语言面板】模式 (包含简/繁/英/日多语种备用可选)
  return (
    <div className={className + " flex flex-row items-center"}>
      <Popup
        trigger={
          <button
            type="button"
            title="选择语言 (Languages)"
            aria-label="Languages"
            className={
              plain
                ? "flex h-8 px-2 items-center justify-center gap-1 text-neutral-500 hover:text-theme transition dark:text-neutral-400 select-none"
                : "flex h-8 px-2.5 rounded-full border border-black/10 dark:border-white/10 bg-w items-center justify-center gap-1 text-xs font-bold t-primary bg-button hover:border-theme shadow-2xs select-none"
            }
          >
            <i className="ri-translate-2 text-sm text-theme" />
            <span className="font-mono text-[11px] uppercase">
              {currentLng.startsWith("zh-TW") ? "繁" : currentLng.startsWith("zh") ? "中" : currentLng.startsWith("ja") ? "日" : "EN"}
            </span>
          </button>
        }
        position={popoverUp ? "top left" : "bottom right"}
        arrow={false}
        closeOnDocumentClick
      >
        <div className={`${HEADER_POPUP_PANEL_CLASS} min-w-36 p-1.5`}>
          <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
            语言切换 (Languages)
          </p>
          {languages.map(({ code, name }) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                void i18n.changeLanguage(code);
                try {
                  localStorage.setItem("i18nextLng", code);
                } catch {}
              }}
              className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-left transition select-none ${
                currentLng === code
                  ? "bg-theme text-white font-bold"
                  : "t-primary hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              <span>{name}</span>
              {currentLng === code && <i className="ri-check-line text-xs" />}
            </button>
          ))}
        </div>
      </Popup>
    </div>
  );
}

export function UserAvatar({
  className,
  profile,
  plain = false,
  popoverUp = false,
}: {
  className?: string;
  profile?: Profile | null;
  plain?: boolean;
  popoverUp?: boolean;
}) {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const label = t("github_login");
  const config = useContext(ClientConfigContext);
  const [isOpen, setIsOpen] = useState(false);
  const shouldShowEntry = Boolean(profile) || config.getBoolean("login.enabled");

  useEffect(() => {
    if (!isOpen || !profile?.permission) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, profile?.permission]);

  const navigateTo = (path: string) => {
    setIsOpen(false);
    setLocation(path);
  };

  const handleLogout = async () => {
    setIsOpen(false);
    try {
      sessionStorage.removeItem("cached_profile");
    } catch {}
    await client.user.logout();
    removeAuthToken();
    window.location.reload();
  };

  const adminTriggerButton = (
    <button
      type="button"
      onClick={() => setIsOpen((prev) => !prev)}
      title={profile?.permission ? (t("admin.title") || "管理员工作台") : t("profile.title")}
      aria-label={t("profile.title")}
      aria-expanded={isOpen}
      className={
        plain
          ? "group flex h-8 w-8 items-center justify-center overflow-hidden rounded-full text-[rgb(var(--rin-ink-muted-rgb))] transition-colors hover:bg-[rgb(var(--rin-ink-rgb)/0.06)] hover:text-[rgb(var(--rin-ink-rgb))] cursor-pointer"
          : `flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border bg-[rgb(var(--rin-surface-rgb))] transition cursor-pointer ${
              profile?.permission
                ? "border-theme/45 hover:border-theme"
                : "border-[rgb(var(--rin-hairline-rgb))] hover:border-theme"
            }`
      }
    >
      {profile?.avatar ? (
        <ImageWithFallback
          src={profile.avatar}
          alt={profile.name || t("profile.title")}
          className="h-8 w-8 cursor-pointer rounded-full"
          imageClassName="transition duration-200 group-hover:brightness-95"
        />
      ) : (
        <div className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-theme/12 text-theme">
          <i className={profile?.permission ? "ri-layout-grid-line text-sm" : "ri-user-line text-sm"} />
        </div>
      )}
    </button>
  );

  const adminDrawerPortal =
    profile?.permission && isOpen && typeof document !== "undefined"
      ? createPortal(
          <div className="fixed inset-0 z-[9999] flex justify-end">
            <div
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/30 backdrop-blur-[2px] ani-show"
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="管理员工作台抽屉"
              className="relative z-10 h-full w-[min(90vw,340px)] border-l border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-surface-rgb))] text-[rgb(var(--rin-ink-rgb))] shadow-2xl flex flex-col justify-between ani-show"
            >
              <div className="flex flex-col min-h-0 flex-1 overflow-y-auto p-5 space-y-5">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-[rgb(var(--rin-hairline-rgb)/0.75)]">
                  <button
                    type="button"
                    onClick={() => navigateTo("/profile")}
                    className="flex items-center gap-3 min-w-0 text-left group cursor-pointer"
                  >
                    {profile.avatar ? (
                      <ImageWithFallback
                        src={profile.avatar}
                        alt={profile.name || t("profile.title")}
                        className="h-10 w-10 rounded-full border border-[rgb(var(--rin-hairline-rgb))] shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-theme/12 text-theme shrink-0">
                        <i className="ri-user-line text-base" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold group-hover:text-theme transition-colors">
                        {profile.name || t("profile.title")}
                      </p>
                      <span className="inline-flex items-center gap-1 mt-0.5 px-2 py-0.2 rounded-full bg-theme/12 text-theme text-[10px] font-medium">
                        画廊管理员
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="关闭管理抽屉"
                    className="h-8 w-8 rounded-full flex items-center justify-center text-[rgb(var(--rin-ink-muted-rgb))] hover:bg-[rgb(var(--rin-ink-rgb)/0.06)] hover:text-[rgb(var(--rin-ink-rgb))] transition-colors cursor-pointer"
                  >
                    <i className="ri-close-line text-lg" />
                  </button>
                </div>

                {/* 快速创作区 */}
                <div className="space-y-2">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[rgb(var(--rin-ink-muted-rgb))]">
                    快速创作
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => navigateTo("/writing")}
                      className="flex items-center gap-2 rounded-xl border border-theme/30 bg-theme/10 px-3 py-2.5 text-xs font-semibold text-theme hover:bg-theme/15 transition-colors cursor-pointer"
                    >
                      <i className="ri-quill-pen-line text-sm" />
                      <span>撰写工坊</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo("/moments")}
                      className="flex items-center gap-2 rounded-xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-canvas-rgb))] px-3 py-2.5 text-xs font-medium hover:border-theme/45 hover:text-theme transition-colors cursor-pointer"
                    >
                      <i className="ri-chat-heart-line text-sm" />
                      <span>记录动态</span>
                    </button>
                  </div>
                </div>

                {/* 资产与内容工作台 */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[rgb(var(--rin-ink-muted-rgb))]">
                    画廊工作台
                  </div>
                  {[
                    { path: "/admin/dashboard", icon: "ri-dashboard-3-line", label: "概览大盘", desc: "文章与留言审核" },
                    { path: "/gallery", icon: "ri-folder-image-line", label: "云端图床", desc: "R2 相册与直链" },
                    { path: "/music", icon: "ri-disc-line", label: "微光音廊", desc: "曲库与播放队列" },
                    { path: "/hashtags", icon: "ri-price-tag-3-line", label: "标签表格", desc: "聚合索引整理" },
                    { path: "/admin/ai", icon: "ri-sparkling-2-line", label: "AI 助手", desc: "模型与导读预设" },
                    { path: "/admin/settings", icon: "ri-settings-4-line", label: "系统设置", desc: "外观与站点配置" },
                  ].map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => navigateTo(item.path)}
                      className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-[rgb(var(--rin-ink-rgb)/0.04)] transition-colors cursor-pointer group"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <i className={`${item.icon} text-base text-[rgb(var(--rin-ink-muted-rgb))] group-hover:text-theme transition-colors`} />
                        <span className="text-xs font-medium group-hover:text-theme transition-colors">{item.label}</span>
                      </span>
                      <span className="text-[11px] text-[rgb(var(--rin-ink-muted-rgb))] truncate">{item.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 border-t border-[rgb(var(--rin-hairline-rgb)/0.75)] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo("/profile")}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-[rgb(var(--rin-ink-muted-rgb))] hover:bg-[rgb(var(--rin-ink-rgb)/0.05)] hover:text-[rgb(var(--rin-ink-rgb))] transition-colors cursor-pointer"
                >
                  <i className="ri-user-settings-line" />
                  <span>资料设置</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <i className="ri-logout-circle-line" />
                  <span>{t("logout")}</span>
                </button>
              </div>
            </aside>
          </div>,
          document.body,
        )
      : null;

  return shouldShowEntry ? (
    <div className={className + " flex flex-row items-center"}>
      {profile ? (
        profile.permission ? (
          <>
            {adminTriggerButton}
            {adminDrawerPortal}
          </>
        ) : (
          <Popup
            arrow={false}
            position={popoverUp ? "top left" : "bottom right"}
            closeOnDocumentClick
            open={isOpen}
            onOpen={() => setIsOpen(true)}
            onClose={() => setIsOpen(false)}
            trigger={adminTriggerButton}
          >
            <div className="mt-3 flex min-w-44 flex-col rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-elevated-rgb)/0.96)] p-2 text-[rgb(var(--rin-ink-rgb))] shadow-lg backdrop-blur-xl">
              <button
                type="button"
                onClick={() => navigateTo("/profile")}
                className="mb-1 flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors hover:bg-[rgb(var(--rin-ink-rgb)/0.05)]"
              >
                <i className="ri-user-line text-sm" />
                <span>{profile.name || t("profile.title")}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs text-rose-600 dark:text-rose-400 transition-colors hover:bg-rose-500/10"
              >
                <i className="ri-logout-circle-line text-sm" />
                <span>{t("logout")}</span>
              </button>
            </div>
          </Popup>
        )
      ) : (
        <button
          onClick={() => setLocation("/login")}
          title={label}
          aria-label={label}
          className={
            plain
              ? "flex h-8 w-8 items-center justify-center rounded-full text-[rgb(var(--rin-ink-muted-rgb))] transition-colors hover:bg-[rgb(var(--rin-ink-rgb)/0.06)] hover:text-[rgb(var(--rin-ink-rgb))]"
              : "flex rounded-full border border-[rgb(var(--rin-hairline-rgb))] px-2 bg-[rgb(var(--rin-surface-rgb))] aspect-[1] items-center justify-center text-[rgb(var(--rin-ink-rgb))]"
          }
        >
          <i className="ri-user-received-line" />
        </button>
      )}
    </div>
  ) : null;
}
