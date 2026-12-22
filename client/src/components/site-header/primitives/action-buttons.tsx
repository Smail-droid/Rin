import { useContext, useEffect, useRef, useState } from "react";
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
            ? "flex h-8 w-8 items-center justify-center transition-transform hover:scale-110 active:scale-95 select-none relative"
            : "flex h-8 w-8 items-center justify-center rounded-full border border-black/10 dark:border-white/10 bg-w hover:border-theme shadow-sm transition-transform hover:scale-110 active:scale-95 select-none relative"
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
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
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
              : "flex h-8 px-2.5 rounded-full border border-black/10 dark:border-white/10 bg-w items-center justify-center gap-1 text-xs font-bold t-primary bg-button hover:border-theme hover:text-theme shadow-sm active:scale-95 transition-all select-none"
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
                : "flex h-8 px-2.5 rounded-full border border-black/10 dark:border-white/10 bg-w items-center justify-center gap-1 text-xs font-bold t-primary bg-button hover:border-theme shadow-sm select-none"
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
                } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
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

  return shouldShowEntry ? (
    <div className={className + " flex flex-row items-center"}>
      {profile ? (
        <Popup
          arrow={false}
          position={popoverUp ? "top left" : "bottom right"}
          closeOnDocumentClick
          open={isOpen}
          onOpen={() => setIsOpen(true)}
          onClose={() => setIsOpen(false)}
          trigger={
            <button
              type="button"
              title={profile.permission ? (t("admin.title") || "管理员工作台") : t("profile.title")}
              aria-label={t("profile.title")}
              className={
                plain
                  ? "group flex h-8 w-8 items-center justify-center overflow-hidden rounded-full text-neutral-500 transition-all hover:bg-black/5 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-neutral-100"
                  : `flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border bg-w shadow-sm transition ${
                      profile.permission
                        ? "border-theme/40 hover:border-theme ring-2 ring-theme/15"
                        : "border-black/10 dark:border-white/10 hover:border-theme"
                    }`
              }
            >
              {profile.avatar ? (
                <ImageWithFallback
                  src={profile.avatar}
                  alt={profile.name || t("profile.title")}
                  className="h-8 w-8 cursor-pointer rounded-full"
                  imageClassName="transition duration-200 group-hover:brightness-95"
                />
              ) : (
                <div className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-theme/10 text-theme transition-colors">
                  <i className={profile.permission ? "ri-dashboard-line text-sm" : "ri-user-line text-sm"} />
                </div>
              )}
            </button>
          }
        >
          <div className="mt-3 flex min-w-48 flex-col rounded-2xl border border-[rgb(var(--rin-hairline-rgb))] bg-[rgb(var(--rin-elevated-rgb)/0.96)] p-2 text-[rgb(var(--rin-ink-rgb))] shadow-lg shadow-black/5 backdrop-blur-xl dark:shadow-black/30">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setLocation("/profile");
              }}
              className="mb-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            >
              {profile.avatar ? (
                <ImageWithFallback src={profile.avatar} alt={profile.name || t("profile.title")} className="h-9 w-9 rounded-full ring-1 ring-black/5 dark:ring-white/10" />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary">
                  <i className="ri-user-line text-base t-secondary" />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold t-primary">{profile.name || t("profile.title")}</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-bold ${
                    profile.permission ? "bg-theme/10 text-theme border border-theme/20" : "text-neutral-500 dark:text-neutral-400"
                  }`}>
                    {profile.permission ? "画廊博主" : t("profile.title")}
                  </span>
                </div>
              </div>
            </button>
            {profile.permission ? (
              <>
                <div className="my-1 h-px bg-[rgb(var(--rin-hairline-rgb)/0.7)]" />
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setLocation("/writing");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs t-primary transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <i className="ri-quill-pen-line text-theme" />
                  <span className="font-semibold">撰写工坊</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setLocation("/gallery");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs t-primary transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <i className="ri-folder-image-line text-sky-500" />
                  <span>云端图床</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setLocation("/music");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs t-primary transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <i className="ri-disc-line text-pink-500" />
                  <span>微光音廊</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setLocation("/hashtags");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs t-primary transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <i className="ri-price-tag-3-line text-amber-500" />
                  <span>标签表格</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setLocation("/admin/ai");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs t-primary transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <i className="ri-sparkling-2-line text-theme" />
                  <span>AI 助手</span>
                </button>
                <div className="my-1 h-px bg-[rgb(var(--rin-hairline-rgb)/0.7)]" />
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setLocation("/admin/settings");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs t-primary transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <i className="ri-settings-4-line text-neutral-500 dark:text-neutral-400" />
                  <span>系统设置</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setLocation("/admin/dashboard");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs t-primary transition-colors hover:bg-black/5 dark:hover:bg-white/10 pb-1.5"
                >
                  <i className="ri-dashboard-3-line text-neutral-500 dark:text-neutral-400" />
                  <span>概览大盘</span>
                </button>
                <div className="my-1 h-px bg-[rgb(var(--rin-hairline-rgb)/0.7)]" />
              </>
            ) : null}
            <button
              type="button"
              onClick={async () => {
                setIsOpen(false);
                try {
                  sessionStorage.removeItem("cached_profile");
                } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
                await client.user.logout();
                removeAuthToken();
                window.location.reload();
              }}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/30"
            >
              <i className="ri-logout-circle-line" />
              <span>{t("logout")}</span>
            </button>
          </div>
        </Popup>
      ) : (
        <button
          onClick={() => setLocation("/login")}
          title={label}
          aria-label={label}
          className={
            plain
              ? "flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-black/5 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/10 dark:hover:text-neutral-100"
              : "flex rounded-full border dark:border-neutral-600 px-2 bg-w aspect-[1] items-center justify-center t-primary bg-button"
          }
        >
          <i className="ri-user-received-line" />
        </button>
      )}
    </div>
  ) : null;
}
