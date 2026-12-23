import { type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "wouter";
import { client } from "../app/runtime";
import { useSiteConfig, type SidebarNavItemConfig } from "../hooks/useSiteConfig";
import { ProfileContext, type Profile } from "../state/profile";
import { removeAuthToken } from "../utils/auth";
import { setThemeMode, useColorMode, type ResolvedColorMode } from "../utils/darkModeUtils";
import type { NavigationZoneId } from "../utils/theme-color";
import { HairlineIcon, resolveHairlineIconName, type HairlineIconName } from "./hairline-icons";
import { ImageWithFallback } from "./image-with-fallback";
import { useMusicPlayer } from "./music-player/music-player-context";

const SIDEBAR_COLLAPSED_STORAGE_KEY = "rin_sidebar_collapsed";

const THEME_MODES: Array<{ id: ResolvedColorMode; label: string; icon: HairlineIconName }> = [
  { id: "light", label: "素昼", icon: "day" },
  { id: "dusk", label: "暮色", icon: "dusk" },
  { id: "dark", label: "夜阑", icon: "night" },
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

function resolveNavZone(itemId: string): NavigationZoneId {
  switch (itemId) {
    case "home":
    case "articles":
    case "timeline":
      return "browse";
    case "moments":
    case "friends":
      return "social";
    case "gallery":
    case "music":
    case "hashtags":
      return "media";
    case "about":
      return "meta";
    default:
      return "browse";
  }
}

function switchMacThemeMode(mode: ResolvedColorMode) {
  setThemeMode(mode);
}

function readStoredCollapsed(defaultCollapsed: boolean): boolean {
  try {
    const raw = localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
    if (raw === "1" || raw === "true") return true;
    if (raw === "0" || raw === "false") return false;
  } catch (err) {
    console.warn("[SidebarNav] Failed to read collapsed state from localStorage:", err);
  }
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
        .catch((err) => {
          console.warn("[SidebarNav] Quick search request failed:", err);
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
          <HairlineIcon name="search" size={16} strokeWidth={1.45} className="text-ink-muted" />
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
              <HairlineIcon name="close" size={14} strokeWidth={1.5} />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center rounded border border-hairline px-1.5 py-0.5 text-xs font-mono text-ink-muted">
              ESC
            </kbd>
          )}
        </form>

        <div className="max-h-[360px] overflow-y-auto p-2">
          {query.trim().length > 0 ? (
            loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
                <HairlineIcon name="reset" size={15} strokeWidth={1.5} className="animate-spin text-theme" />
                <span>正在检索...</span>
              </div>
            ) : results.length > 0 ? (
              <div className="space-y-0.5">
                <p className="px-2.5 py-1 text-xs font-medium text-ink-muted">匹配文章</p>
                {results.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(`/feed/${item.id}`)}
                    className="w-full flex flex-col items-start rounded-lg px-2.5 py-2 text-left hover:bg-ink/[0.05] transition-colors"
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
                  className="mt-1 w-full flex items-center justify-between rounded-lg border-t border-hairline px-2.5 py-2 text-xs font-medium text-theme hover:bg-theme/[0.08] transition-colors"
                >
                  <span>查看关于 "{query.trim()}" 的全部搜索结果</span>
                  <HairlineIcon name="chevronRight" size={14} strokeWidth={1.5} />
                </button>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-ink-muted">
                <HairlineIcon name="search" size={20} strokeWidth={1.45} className="mx-auto mb-1.5 opacity-60" />
                <span>未找到匹配的文章</span>
              </div>
            )
          ) : (
            <div className="space-y-1">
              <p className="px-2.5 py-1 text-xs font-medium text-ink-muted">页面直达</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.href)}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-muted hover:text-ink hover:bg-ink/[0.05] transition-colors"
                  >
                    <HairlineIcon name={resolveHairlineIconName(item.id)} size={15} strokeWidth={1.45} />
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

function SidebarMusicPlayer({
  isCompact,
  isDrawer = false,
  musicEnabled,
  onNavigate,
}: {
  isCompact: boolean;
  isDrawer?: boolean;
  musicEnabled: boolean;
  onNavigate?: () => void;
}) {
  const [, setLocation] = useLocation();
  const {
    currentTrack,
    playlist,
    isPlaying,
    currentTime,
    duration,
    playMode,
    currentLyricText,
    parsedLyrics = [],
    togglePlay,
    next,
    prev,
    seek,
    setPlayMode,
    play,
    removeTrack,
  } = useMusicPlayer();

  const [showLyrics, setShowLyrics] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ left: number; bottom: number }>({
    left: 238,
    bottom: 16,
  });

  const queueBtnRef = useRef<HTMLButtonElement | null>(null);
  const queuePopoverRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);

  const updatePopoverPosition = useCallback(() => {
    if (typeof window === "undefined") return;
    if (isDrawer) {
      setPopoverPos({ left: 16, bottom: 72 });
      return;
    }
    const popoverWidth = 288;
    const baseLeft = isCompact ? 74 : 238;
    const clampedLeft = Math.max(12, Math.min(window.innerWidth - popoverWidth - 12, baseLeft));
    setPopoverPos({ left: clampedLeft, bottom: 16 });
  }, [isCompact, isDrawer]);

  useEffect(() => {
    if (!showQueue) return;
    updatePopoverPosition();
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        queuePopoverRef.current &&
        !queuePopoverRef.current.contains(target) &&
        queueBtnRef.current &&
        !queueBtnRef.current.contains(target)
      ) {
        setShowQueue(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowQueue(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePopoverPosition);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePopoverPosition);
    };
  }, [showQueue, updatePopoverPosition]);

  const shouldRender = musicEnabled !== false || playlist.length > 0 || Boolean(currentTrack);
  if (!shouldRender) {
    return null;
  }

  const trackTitle = currentTrack?.name || "画廊音廊";
  const trackArtist = currentTrack?.artist || (playlist.length > 0 ? "待播曲目" : "暂无曲目");
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const activeLyricIndex = useMemo(() => {
    if (!Array.isArray(parsedLyrics) || parsedLyrics.length === 0) return -1;
    for (let i = parsedLyrics.length - 1; i >= 0; i--) {
      if (currentTime >= parsedLyrics[i].time) {
        return i;
      }
    }
    return 0;
  }, [parsedLyrics, currentTime]);

  const activeLyricLine =
    activeLyricIndex >= 0
      ? parsedLyrics[activeLyricIndex]?.text || currentLyricText
      : currentLyricText;
  const nextLyricLine =
    activeLyricIndex >= 0 && activeLyricIndex + 1 < parsedLyrics.length
      ? parsedLyrics[activeLyricIndex + 1]?.text || ""
      : "";

  const compactTooltip =
    isPlaying && currentLyricText
      ? `${trackTitle} · ${trackArtist} — ${currentLyricText}（点击暂停）`
      : `${trackTitle} · ${trackArtist}（点击${isPlaying ? "暂停" : "播放"}）`;

  const handleOpenMusicPage = () => {
    setShowQueue(false);
    setLocation("/music");
    onNavigate?.();
  };

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current || duration <= 0) return;
    const rect = progressRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seek(ratio * duration);
  };

  const handleSeekKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      seek(Math.max(0, currentTime - 5));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      seek(Math.min(duration, currentTime + 5));
    }
  };

  const handleCyclePlayMode = () => {
    const nextMode = playMode === "loop" ? "random" : playMode === "random" ? "single" : "loop";
    setPlayMode(nextMode);
  };

  const modeIconName: HairlineIconName =
    playMode === "random" ? "shuffle" : playMode === "single" ? "repeatOne" : "repeat";
  const modeLabel =
    playMode === "random" ? "随机播放" : playMode === "single" ? "单曲循环" : "列表循环";

  const lyricsPortal =
    showLyrics && currentLyricText && typeof document !== "undefined"
      ? createPortal(
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed bottom-5 left-1/2 -translate-x-1/2 z-[9999] max-w-[min(560px,90vw)] rounded-full border border-hairline/80 bg-elevated/90 px-4 py-1.5 backdrop-blur-xl shadow-[0_8px_28px_rgba(0,0,0,0.12)] flex items-center gap-2 ani-show-fast"
          >
            <HairlineIcon name="lyrics" size={13} strokeWidth={1.45} className="text-theme" />
            <span className="truncate text-[12.5px] font-medium text-ink">{currentLyricText}</span>
          </div>,
          document.body
        )
      : null;

  const queuePortal =
    showQueue && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={queuePopoverRef}
            style={{ left: popoverPos.left, bottom: popoverPos.bottom }}
            role="dialog"
            aria-label="曲目播放队列"
            className="fixed z-[9999] w-72 max-w-[calc(100vw-24px)] max-h-80 flex flex-col overflow-hidden rounded-xl border border-hairline bg-elevated/95 backdrop-blur-2xl shadow-[0_18px_50px_rgba(0,0,0,0.2)] text-ink ani-show-fast"
          >
            <div className="flex items-center justify-between border-b border-hairline/80 px-3 py-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <HairlineIcon name="queue" size={14} strokeWidth={1.45} className="text-theme" />
                <span className="text-xs font-semibold text-ink truncate">播放队列</span>
                <span className="font-mono text-xs text-ink-muted">({playlist.length})</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleOpenMusicPage}
                  title="打开音廊"
                  aria-label="打开音廊"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
                >
                  <HairlineIcon name="external" size={13} strokeWidth={1.45} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowQueue(false)}
                  aria-label="关闭播放队列"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
                >
                  <HairlineIcon name="close" size={14} strokeWidth={1.5} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {playlist.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-xs text-ink-muted">暂无待播曲目</p>
                  <button
                    type="button"
                    onClick={handleOpenMusicPage}
                    className="mt-2 inline-flex items-center gap-1 rounded-md border border-hairline px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-theme hover:border-theme/40 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>前往音廊发现曲目</span>
                  </button>
                </div>
              ) : (
                playlist.map((track, idx) => {
                  const isCurrent = currentTrack?.id === track.id;
                  return (
                    <div
                      key={track.id || idx}
                      onClick={() => play(track)}
                      className={`group/qitem flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 cursor-pointer transition-colors ${
                        isCurrent
                          ? "bg-theme/10 text-theme font-medium"
                          : "text-ink hover:bg-ink/[0.05]"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-4 shrink-0 text-center font-mono text-xs text-ink-muted">
                          {isCurrent && isPlaying ? (
                            <HairlineIcon name="music" size={12} strokeWidth={1.5} className="text-theme mx-auto" />
                          ) : (
                            idx + 1
                          )}
                        </span>
                        <div className="min-w-0">
                          <span className="block truncate text-xs leading-snug">{track.name}</span>
                          <span className="block truncate text-xs text-ink-muted leading-snug">
                            {track.artist}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeTrack(track.id);
                        }}
                        aria-label={`移出曲目 ${track.name}`}
                        title="移出队列"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted opacity-0 group-hover/qitem:opacity-100 focus-visible:opacity-100 hover:text-rose-500 hover:bg-rose-500/10 transition-all"
                      >
                        <HairlineIcon name="close" size={12} strokeWidth={1.5} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  if (isCompact) {
    return (
      <>
        <div className="border-t border-hairline/75 px-2 py-3 flex items-center justify-center">
          <button
            type="button"
            onClick={togglePlay}
            title={compactTooltip}
            aria-label={isPlaying ? `暂停播放 ${trackTitle}` : `开始播放 ${trackTitle}`}
            className={`relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-surface transition-all ${
              isPlaying
                ? "ring-1 ring-theme/65 ring-offset-1 ring-offset-sidebar text-theme"
                : "border border-hairline/85 text-ink-muted hover:text-ink hover:border-hairline"
            }`}
          >
            {currentTrack?.pic ? (
              <img src={currentTrack.pic} alt={trackTitle} className="h-full w-full object-cover" />
            ) : (
              <HairlineIcon
                name="music"
                size={16}
                strokeWidth={1.45}
                className={isPlaying ? "text-theme animate-spin" : ""}
                style={isPlaying ? { animationDuration: "14s" } : undefined}
              />
            )}
          </button>
        </div>
        {lyricsPortal}
      </>
    );
  }

  return (
    <>
      <div className="border-t border-hairline/75 px-3 py-3" role="region" aria-label="侧边栏音乐播放器">
        {/* Top row: 36x36 album cover + track title & artist */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleOpenMusicPage}
            title="前往音廊"
            aria-label={`前往音廊：${trackTitle}`}
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-surface transition-colors ${
              isPlaying
                ? "border-theme/45 text-theme"
                : "border-hairline/85 text-ink-muted hover:border-theme/40 hover:text-ink"
            }`}
          >
            {currentTrack?.pic ? (
              <img src={currentTrack.pic} alt={trackTitle} className="h-full w-full object-cover" />
            ) : (
              <HairlineIcon
                name="music"
                size={16}
                strokeWidth={1.45}
                className={isPlaying ? "animate-spin" : ""}
                style={isPlaying ? { animationDuration: "14s" } : undefined}
              />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenMusicPage}
            className="min-w-0 flex-1 text-left group"
            title={`${trackTitle} · ${trackArtist}`}
          >
            <span className="block text-[12.5px] font-medium text-ink truncate leading-snug group-hover:text-theme transition-colors">
              {trackTitle}
            </span>
            <span className="block text-xs text-ink-muted truncate leading-snug mt-0.5">
              {trackArtist}
            </span>
          </button>
        </div>

        {/* Inline live lyric strip (when track has parsed LRC lines) */}
        {parsedLyrics.length > 0 ? (
          <div role="region" aria-label="侧边栏实时歌词" className="mt-2">
            <button
              type="button"
              onClick={() => setShowLyrics((prevState) => !prevState)}
              title={
                nextLyricLine
                  ? `${activeLyricLine} / ${nextLyricLine}（点击${showLyrics ? "关闭" : "开启"}悬浮歌词）`
                  : `${activeLyricLine}（点击${showLyrics ? "关闭" : "开启"}悬浮歌词）`
              }
              className={`w-full rounded-lg border px-2.5 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-theme/60 ${
                showLyrics
                  ? "border-theme/45 bg-theme/[0.06]"
                  : "border-hairline/60 bg-surface/65 hover:border-theme/40 hover:bg-surface/90"
              }`}
            >
              <span className="block truncate text-xs font-medium text-theme leading-tight">
                {activeLyricLine}
              </span>
              {nextLyricLine ? (
                <span className="block truncate text-xs text-ink-muted/80 leading-tight mt-0.5">
                  {nextLyricLine}
                </span>
              ) : null}
            </button>
          </div>
        ) : null}

        {/* Thin 2px interactive progress hairline */}
        <div
          ref={progressRef}
          onClick={handleSeekClick}
          onKeyDown={handleSeekKeyDown}
          tabIndex={0}
          role="slider"
          aria-label="播放进度"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(currentTime || 0)}
          title="点击或使用左右方向键调整播放进度"
          className="group/prog mt-2.5 py-1 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-theme/60"
        >
          <div className="h-[2px] w-full rounded-full bg-hairline group-hover/prog:h-[3px] transition-all overflow-hidden">
            <div
              style={{ width: `${progressPercent}%` }}
              className="h-full rounded-full bg-theme transition-[width] duration-150"
            />
          </div>
        </div>

        {/* Single ultra-clean control row */}
        <div className="mt-1.5 flex items-center justify-between">
          {/* Left group: Prev, Play/Pause, Next */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={prev}
              title="上一曲"
              aria-label="上一曲"
              className="h-7 w-7 flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-ink/[0.05] transition-colors"
            >
              <HairlineIcon name="prev" size={14} strokeWidth={1.45} />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              title={isPlaying ? "暂停" : "播放"}
              aria-label={isPlaying ? "暂停播放" : "开始播放"}
              className="h-7 w-7 flex items-center justify-center rounded-md text-ink hover:bg-ink/[0.06] transition-colors"
            >
              <HairlineIcon name={isPlaying ? "pause" : "play"} size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={next}
              title="下一曲"
              aria-label="下一曲"
              className="h-7 w-7 flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-ink/[0.05] transition-colors"
            >
              <HairlineIcon name="next" size={14} strokeWidth={1.45} />
            </button>
          </div>

          {/* Right group: Play Mode, Lyrics, Queue */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={handleCyclePlayMode}
              title={modeLabel}
              aria-label={`切换播放模式（当前：${modeLabel}）`}
              className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${
                playMode !== "loop"
                  ? "text-theme hover:bg-theme/10"
                  : "text-ink-muted hover:text-ink hover:bg-ink/[0.05]"
              }`}
            >
              <HairlineIcon name={modeIconName} size={14} strokeWidth={1.45} />
            </button>
            <button
              type="button"
              onClick={() => setShowLyrics((prevState) => !prevState)}
              title={showLyrics ? "关闭悬浮歌词" : "开启悬浮歌词"}
              aria-label={showLyrics ? "关闭悬浮歌词" : "开启悬浮歌词"}
              aria-pressed={showLyrics}
              className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${
                showLyrics
                  ? "text-theme hover:bg-theme/10"
                  : "text-ink-muted hover:text-ink hover:bg-ink/[0.05]"
              }`}
            >
              <HairlineIcon name="lyrics" size={14} strokeWidth={1.45} />
            </button>
            <button
              ref={queueBtnRef}
              type="button"
              onClick={() => setShowQueue((prevState) => !prevState)}
              title={`播放队列 (${playlist.length})`}
              aria-label={showQueue ? "关闭播放队列" : "展开播放队列"}
              aria-expanded={showQueue}
              className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${
                showQueue
                  ? "text-theme hover:bg-theme/10"
                  : "text-ink-muted hover:text-ink hover:bg-ink/[0.05]"
              }`}
            >
              <HairlineIcon name="queue" size={14} strokeWidth={1.45} />
            </button>
          </div>
        </div>
      </div>

      {lyricsPortal}
      {queuePortal}
    </>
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
  musicEnabled: boolean;
  navColorCustomEnabled: boolean;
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
  musicEnabled,
  navColorCustomEnabled,
}: SidebarContentProps) {
  const isCompact = collapsed && !isDrawer;

  const handleCycleTheme = () => {
    const idx = THEME_MODES.findIndex((m) => m.id === colorMode);
    const next = THEME_MODES[(idx + 1) % THEME_MODES.length].id;
    switchMacThemeMode(next);
  };

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem("cached_profile");
    } catch (err) {
      console.warn("[SidebarNav] Failed to clear cached profile on logout:", err);
    }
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
        <Link
          href="/"
          onClick={() => onNavigate?.()}
          title={siteName}
          className={`flex items-center gap-2.5 min-w-0 text-left group ${isCompact ? "justify-center" : "flex-1"}`}
        >
          {siteAvatar ? (
            <ImageWithFallback
              src={siteAvatar}
              alt={siteName}
              fallbackText={siteName}
              className="h-7 w-7 rounded-lg shrink-0 ring-1 ring-hairline"
            />
          ) : (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-theme/[0.12] text-theme text-xs font-semibold">
              {siteName.slice(0, 1).toUpperCase()}
            </span>
          )}
          {!isCompact ? (
            <span className="truncate text-[13.5px] font-semibold tracking-tight text-ink group-hover:text-theme transition-colors">
              {siteName}
            </span>
          ) : null}
        </Link>

        {isDrawer ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="关闭侧边栏"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <HairlineIcon name="close" size={16} strokeWidth={1.5} />
          </button>
        ) : !isCompact && onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="折叠侧边栏"
            aria-label="折叠侧边栏"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <HairlineIcon name="sidebarLeft" size={16} strokeWidth={1.45} />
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
            className="flex h-8 w-full items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <HairlineIcon name="sidebarRight" size={16} strokeWidth={1.45} />
          </button>
        </div>
      ) : null}

      {/* Navigation Links */}
      <nav aria-label="主导航" className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-0.5">
        {navItems.map((item) => {
          const active = isNavItemActive(location, item.href);
          const zone = resolveNavZone(item.id);
          const zoneFgVar = `var(--rin-nav-zone-${zone}-fg, rgb(var(--theme-rgb)))`;
          const zoneActiveBg = `color-mix(in srgb, var(--rin-nav-zone-${zone}-bg, rgb(var(--theme-rgb))) 14%, transparent)`;
          const linkStyle =
            navColorCustomEnabled && active
              ? { color: zoneFgVar, backgroundColor: zoneActiveBg }
              : undefined;
          const iconStyle = navColorCustomEnabled ? { color: zoneFgVar } : undefined;
          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => onNavigate?.()}
              title={item.label}
              aria-current={active ? "page" : undefined}
              data-nav-zone={zone}
              style={linkStyle}
              className={`w-full flex items-center rounded-lg text-[14.5px] tracking-[0.01em] transition-colors ${
                isCompact ? "justify-center py-2.5 px-0" : "gap-3 py-2.5 px-3 text-left"
              } ${
                active
                  ? navColorCustomEnabled
                    ? "font-semibold"
                    : "bg-theme/[0.12] text-theme font-semibold"
                  : "text-ink-muted hover:text-ink hover:bg-ink/[0.05] font-medium"
              }`}
            >
              <HairlineIcon
                name={resolveHairlineIconName(item.id)}
                size={18}
                strokeWidth={1.45}
                style={iconStyle}
              />
              {!isCompact ? <span className="truncate whitespace-nowrap">{item.label}</span> : null}
            </Link>
          );
        })}
      </nav>

      {/* Integrated Ultra-Minimal Hairline Music Player */}
      <SidebarMusicPlayer
        isCompact={isCompact}
        isDrawer={isDrawer}
        musicEnabled={musicEnabled}
        onNavigate={onNavigate}
      />

      {/* Footer Utilities */}
      <div className="border-t border-hairline/80 px-2.5 py-2.5 space-y-1.5">
        {/* Quick Search */}
        <button
          type="button"
          onClick={() => {
            if (isDrawer) onNavigate?.();
            onOpenSearch();
          }}
          title="快捷搜索 (Cmd/Ctrl+K)"
          aria-label="快捷搜索"
          className={`w-full flex items-center h-8 rounded-lg text-xs text-ink-muted hover:text-ink transition-colors ${
            isCompact
              ? "justify-center hover:bg-ink/[0.06]"
              : "justify-between px-2.5 bg-surface/70 border border-hairline/80 hover:border-hairline"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <HairlineIcon name="search" size={15} strokeWidth={1.45} />
            {!isCompact ? <span className="truncate whitespace-nowrap">搜索</span> : null}
          </span>
          {!isCompact ? (
            <kbd className="text-xs font-mono text-ink-muted/80 whitespace-nowrap shrink-0">{isMacPlatform ? "Cmd K" : "Ctrl K"}</kbd>
          ) : null}
        </button>

        {/* 3-Mode Theme Segment */}
        {isCompact ? (
          <button
            type="button"
            onClick={handleCycleTheme}
            title={`当前主题：${THEME_MODES.find((m) => m.id === colorMode)?.label || "素昼"}（点击切换）`}
            aria-label="切换主题模式"
            className="flex h-8 w-full items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
          >
            <HairlineIcon
              name={THEME_MODES.find((m) => m.id === colorMode)?.icon || "day"}
              size={16}
              strokeWidth={1.45}
            />
          </button>
        ) : (
          <div
            role="group"
            aria-label="外观主题切换"
            className="grid grid-cols-3 gap-0.5 rounded-lg bg-ink/[0.05] p-0.5 border border-hairline/60"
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
                  className={`flex h-7 items-center justify-center gap-1 rounded-md px-1 text-xs whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? "bg-surface text-theme font-semibold shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <HairlineIcon name={mode.icon} size={13} strokeWidth={1.45} />
                  <span className="whitespace-nowrap">{mode.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Login / User Status */}
        {profile ? (
          <div
            className={`flex items-center rounded-lg ${
              isCompact ? "justify-center" : "justify-between gap-1 px-1.5 py-1 hover:bg-ink/[0.04]"
            } transition-colors`}
          >
            {profile.permission ? (
              <button
                type="button"
                onClick={() => {
                  onNavigate?.();
                  window.dispatchEvent(
                    new CustomEvent("rin:open-workbench", { detail: { section: "dashboard" } })
                  );
                }}
                title={isCompact ? "打开工作台" : `${profile.name || "站长"} · 打开工作台`}
                aria-label="打开统一工作台"
                className={`flex items-center min-w-0 whitespace-nowrap ${
                  isCompact ? "justify-center h-8 w-8 shrink-0" : "gap-2 flex-1 text-left"
                }`}
              >
                {profile.avatar ? (
                  <ImageWithFallback
                    src={profile.avatar}
                    alt={profile.name}
                    fallbackText={profile.name}
                    className="h-6 w-6 rounded-full shrink-0 ring-1 ring-hairline"
                  />
                ) : (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-theme/[0.12] text-theme">
                    <HairlineIcon name="user" size={13} strokeWidth={1.5} />
                  </span>
                )}
                {!isCompact ? (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate whitespace-nowrap text-xs font-medium text-ink">
                      {profile.name || "已登录"}
                    </span>
                    <span className="block truncate whitespace-nowrap text-xs text-theme leading-tight">
                      站点管理
                    </span>
                  </span>
                ) : null}
              </button>
            ) : (
              <Link
                href="/profile"
                onClick={() => onNavigate?.()}
                title={profile.name || "个人中心"}
                className={`flex items-center min-w-0 whitespace-nowrap ${
                  isCompact ? "justify-center h-8 w-8 shrink-0" : "gap-2 flex-1 text-left"
                }`}
              >
                {profile.avatar ? (
                  <ImageWithFallback
                    src={profile.avatar}
                    alt={profile.name}
                    fallbackText={profile.name}
                    className="h-6 w-6 rounded-full shrink-0 ring-1 ring-hairline"
                  />
                ) : (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-theme/[0.12] text-theme">
                    <HairlineIcon name="user" size={13} strokeWidth={1.5} />
                  </span>
                )}
                {!isCompact ? (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate whitespace-nowrap text-xs font-medium text-ink">
                      {profile.name || "已登录"}
                    </span>
                  </span>
                ) : null}
              </Link>
            )}
            {!isCompact ? (
              <button
                type="button"
                onClick={handleLogout}
                title="退出登录"
                aria-label="退出登录"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
              >
                <HairlineIcon name="external" size={13} strokeWidth={1.5} />
              </button>
            ) : null}
          </div>
        ) : (
          <Link
            href="/login"
            onClick={() => onNavigate?.()}
            title="登录"
            aria-label="登录"
            className={`w-full flex items-center h-8 rounded-lg text-[13px] font-medium text-ink-muted hover:text-ink hover:bg-ink/[0.06] whitespace-nowrap transition-colors ${
              isCompact ? "justify-center px-0" : "gap-2.5 px-2.5"
            }`}
          >
            <HairlineIcon name="user" size={16} strokeWidth={1.45} />
            {!isCompact ? <span className="truncate whitespace-nowrap">登录</span> : null}
          </Link>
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
        className={`hidden lg:flex !sticky top-0 h-screen shrink-0 flex-col rin-sidebar-skin border-r border-hairline/70 bg-sidebar/85 backdrop-blur-xl transition-[width] duration-200 ease-out z-30 ${
          collapsed ? "w-[64px]" : "w-[228px]"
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
          musicEnabled={siteConfig.musicEnabled}
          navColorCustomEnabled={siteConfig.navColorCustomEnabled}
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
              <aside className="rin-sidebar-skin w-[264px] max-w-[82vw] h-full border-r border-hairline/70 bg-sidebar/95 backdrop-blur-2xl shadow-2xl">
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
                  musicEnabled={siteConfig.musicEnabled}
                  navColorCustomEnabled={siteConfig.navColorCustomEnabled}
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
        } catch (err) {
          console.warn("[SidebarNav] Failed to persist sidebar collapsed state:", err);
        }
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
      } catch (err) {
        console.warn("[SidebarNav] Failed to persist sidebar collapsed state:", err);
      }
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
            className="fixed top-3 left-3 z-40 lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-hairline/70 bg-surface/85 backdrop-blur-xl text-ink shadow-sm hover:bg-elevated active:scale-95 transition"
          >
            <HairlineIcon name="sidebarRight" size={16} strokeWidth={1.5} />
          </button>
        </>
      ) : null}

      <div className="rin-main-skin flex-1 min-w-0 flex flex-col relative">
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
