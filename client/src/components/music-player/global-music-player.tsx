import React, { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useSiteConfig } from "../../hooks/useSiteConfig";
import { useMusicPlayer } from "./music-player-context";
import { MarqueeText } from "./marquee-text";

const COLLAPSED_STORAGE_KEY = "rin_player_collapsed";
const ORB_POS_STORAGE_KEY = "rin_music_orb_pos";

function formatTime(seconds: number): string {
  if (Number.isNaN(seconds) || seconds < 0) return "00:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

/**
 * Miniature matte metallic vinyl disc fallback for the Music-Box Orb & dock artwork.
 * Uses fine concentric grooves and the active theme accent for the center jewel.
 */
function MusicBoxDiscSvg({
  className = "h-full w-full",
  isPlaying = false,
}: {
  className?: string;
  isPlaying?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{
        animation: "spin 14s linear infinite",
        animationPlayState: isPlaying ? "running" : "paused",
      }}
    >
      <defs>
        <radialGradient id="musicbox-vinyl-base" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#323640" />
          <stop offset="55%" stopColor="#1c1f26" />
          <stop offset="100%" stopColor="#12141a" />
        </radialGradient>
        <linearGradient id="musicbox-vinyl-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="48%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="23" fill="url(#musicbox-vinyl-base)" />
      <circle cx="24" cy="24" r="19.5" stroke="#ffffff" strokeOpacity="0.08" strokeWidth="0.6" />
      <circle cx="24" cy="24" r="16.5" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="0.5" />
      <circle cx="24" cy="24" r="13.5" stroke="#ffffff" strokeOpacity="0.08" strokeWidth="0.6" />
      <circle cx="24" cy="24" r="23" fill="url(#musicbox-vinyl-sheen)" />
      <circle
        cx="24"
        cy="24"
        r="7.5"
        fill="rgb(var(--theme-rgb))"
        fillOpacity="0.88"
        stroke="#ffffff"
        strokeOpacity="0.35"
        strokeWidth="0.75"
      />
      <circle cx="24" cy="24" r="2.2" fill="#f5f6f8" />
    </svg>
  );
}

export function GlobalMusicPlayer() {
  const [location, setLocation] = useLocation();
  const siteConfig = useSiteConfig();
  const { t } = useTranslation();
  const {
    currentTrack,
    playlist,
    isPlaying,
    currentTime,
    duration,
    playMode,
    volume,
    isMuted,
    currentLyricText,
    loadError,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    setPlayMode,
    play,
    removeTrack,
  } = useMusicPlayer();

  const dockPosition = siteConfig.musicDockPosition === "top" ? "top" : "bottom";
  const defaultExpanded = siteConfig.musicDefaultExpanded !== false;

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(COLLAPSED_STORAGE_KEY);
      if (stored === "true") return true;
      if (stored === "false") return false;
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return !defaultExpanded;
  });

  const [showLyrics, setShowLyrics] = useState(false);
  const [showPlaylistPopover, setShowPlaylistPopover] = useState(false);
  const [showOrbTooltip, setShowOrbTooltip] = useState(false);

  // Detached floating dock coordinates (null = cleanly docked at top or bottom)
  const [detachedPos, setDetachedPos] = useState<{ x: number; y: number } | null>(null);

  // Collapsed Music-Box Orb coordinates (persisted in localStorage rin_music_orb_pos)
  const [orbPos, setOrbPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = localStorage.getItem(ORB_POS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
          return parsed;
        }
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return null;
  });

  const [isDraggingOrb, setIsDraggingOrb] = useState(false);
  const [isDraggingDock, setIsDraggingDock] = useState(false);
  const [isDraggingProgress, setIsDraggingProgress] = useState(false);
  const [dragRatio, setDragRatio] = useState<number | null>(null);

  const playlistPopoverRef = useRef<HTMLDivElement>(null);
  const playlistToggleBtnRef = useRef<HTMLButtonElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);

  const orbPointerIdRef = useRef<number | null>(null);
  const orbDragStartRef = useRef({ startX: 0, startY: 0, initX: 0, initY: 0 });
  const orbHasMovedRef = useRef(false);
  const orbLatestPosRef = useRef<{ x: number; y: number } | null>(orbPos);

  const dockPointerIdRef = useRef<number | null>(null);
  const dockDragStartRef = useRef({ startX: 0, startY: 0, initX: 0, initY: 0 });
  const dockHasMovedRef = useRef(false);

  const justExpandedAtRef = useRef(0);
  const collapseTriggerArmRef = useRef(false);

  useEffect(() => {
    orbLatestPosRef.current = orbPos;
  }, [orbPos]);

  const getDefaultOrbPos = () => {
    if (typeof window === "undefined") return { x: 20, y: 620 };
    const winH = window.innerHeight;
    return {
      x: 18,
      y: Math.max(72, winH - 72),
    };
  };

  const clampOrbPos = (x: number, y: number) => {
    if (typeof window === "undefined") return { x, y };
    const orbSize = 46;
    const safeX = Math.max(12, Math.min(window.innerWidth - orbSize - 12, x));
    const safeY = Math.max(16, Math.min(window.innerHeight - orbSize - 16, y));
    return { x: safeX, y: safeY };
  };

  const clampDockPos = (x: number, y: number) => {
    if (typeof window === "undefined") return { x, y };
    const dockW = dockRef.current?.offsetWidth || Math.min(720, window.innerWidth - 24);
    const dockH = 54;
    const safeX = Math.max(12, Math.min(window.innerWidth - dockW - 12, x));
    const safeY = Math.max(12, Math.min(window.innerHeight - dockH - 12, y));
    return { x: safeX, y: safeY };
  };

  // Keep orb & detached dock inside viewport on mount and resize
  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncBounds = () => {
      setOrbPos((prev) => {
        if (!prev) return clampOrbPos(getDefaultOrbPos().x, getDefaultOrbPos().y);
        return clampOrbPos(prev.x, prev.y);
      });
      setDetachedPos((prev) => (prev ? clampDockPos(prev.x, prev.y) : null));
    };

    if (orbPos === null) {
      syncBounds();
    }
    window.addEventListener("resize", syncBounds);
    return () => window.removeEventListener("resize", syncBounds);
  }, [orbPos]);

  // Clear stale pointer drags if pointer is released outside window
  useEffect(() => {
    if (typeof window === "undefined") return;
    const clearStalePointer = (event?: Event) => {
      const pid = event && "pointerId" in event ? (event as PointerEvent).pointerId : null;
      if (orbPointerIdRef.current !== null && (pid === null || pid === orbPointerIdRef.current)) {
        orbPointerIdRef.current = null;
        setIsDraggingOrb(false);
        orbHasMovedRef.current = false;
      }
      if (dockPointerIdRef.current !== null && (pid === null || pid === dockPointerIdRef.current)) {
        dockPointerIdRef.current = null;
        setIsDraggingDock(false);
        dockHasMovedRef.current = false;
      }
    };
    window.addEventListener("pointerup", clearStalePointer);
    window.addEventListener("pointercancel", clearStalePointer);
    window.addEventListener("blur", clearStalePointer);
    return () => {
      window.removeEventListener("pointerup", clearStalePointer);
      window.removeEventListener("pointercancel", clearStalePointer);
      window.removeEventListener("blur", clearStalePointer);
    };
  }, []);

  // Close playlist popover on outside click / Escape
  useEffect(() => {
    if (!showPlaylistPopover) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        playlistPopoverRef.current &&
        !playlistPopoverRef.current.contains(target) &&
        playlistToggleBtnRef.current &&
        !playlistToggleBtnRef.current.contains(target)
      ) {
        setShowPlaylistPopover(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowPlaylistPopover(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [showPlaylistPopover]);

  // When sidebar is active on public routes, the integrated sidebar player handles playback cleanly;
  // keep the root hidden via Tailwind `hidden` so desktop/mobile never shows a duplicate dock,
  // while falling back immediately if the sidebar is disabled in Workbench.
  const isAdminRoute = location.startsWith("/admin");
  const sidebarActive = siteConfig.navSidebarEnabled === true && !isAdminRoute;

  const isMusicRoute = location.startsWith("/music") || location.startsWith("/admin/music");
  if (!siteConfig.musicEnabled && playlist.length === 0 && !currentTrack && !isMusicRoute) {
    return null;
  }
  if (isMusicRoute && !siteConfig.musicEnabled && playlist.length === 0 && !currentTrack) {
    return null;
  }

  const resolvedOrbPos = orbPos || getDefaultOrbPos();
  const progressPercent = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const effectivePercent = isDraggingProgress && dragRatio !== null ? dragRatio * 100 : progressPercent;

  const trackTitle = currentTrack?.name || t("music.radio_title", { defaultValue: "画廊音廊" });
  const trackArtist = currentTrack?.artist || t("music.radio_artist", { defaultValue: "待播曲目" });
  const subtitleText = showLyrics && currentLyricText ? currentLyricText : trackArtist;

  const expandPlayer = () => {
    collapseTriggerArmRef.current = false;
    justExpandedAtRef.current = Date.now();
    setIsCollapsed(false);
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, "false");
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
  };

  const collapsePlayer = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const isKeyboardActivation = !!e && (e.detail === 0 || (e.nativeEvent as PointerEvent)?.pointerType === "");
    if (!collapseTriggerArmRef.current && !isKeyboardActivation) {
      return;
    }
    if (Date.now() - justExpandedAtRef.current < 320) {
      return;
    }
    collapseTriggerArmRef.current = false;
    setIsCollapsed(true);
    setShowPlaylistPopover(false);
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, "true");
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
  };

  // Orb pointer handlers (distinguishes drag > 6px from click/tap)
  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    orbPointerIdRef.current = e.pointerId;
    const cx = Number.isFinite(e.clientX) ? e.clientX : 0;
    const cy = Number.isFinite(e.clientY) ? e.clientY : 0;
    orbDragStartRef.current = {
      startX: cx,
      startY: cy,
      initX: resolvedOrbPos.x,
      initY: resolvedOrbPos.y,
    };
    orbHasMovedRef.current = false;
  };

  const handleOrbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (orbPointerIdRef.current !== e.pointerId) return;
    if (e.pointerType === "mouse" && e.isTrusted && e.buttons === 0) {
      orbPointerIdRef.current = null;
      setIsDraggingOrb(false);
      orbHasMovedRef.current = false;
      return;
    }
    const cx = Number.isFinite(e.clientX) ? e.clientX : 0;
    const cy = Number.isFinite(e.clientY) ? e.clientY : 0;
    const deltaX = cx - orbDragStartRef.current.startX;
    const deltaY = cy - orbDragStartRef.current.startY;
    const dist = Math.hypot(deltaX, deltaY);

    if (dist > 6) {
      if (!orbHasMovedRef.current) {
        orbHasMovedRef.current = true;
        setIsDraggingOrb(true);
        setShowOrbTooltip(false);
        try {
          if (typeof e.currentTarget.setPointerCapture === "function") {
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
      }
      const nextPos = clampOrbPos(orbDragStartRef.current.initX + deltaX, orbDragStartRef.current.initY + deltaY);
      orbLatestPosRef.current = nextPos;
      setOrbPos(nextPos);
    }
  };

  const handleOrbPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (orbPointerIdRef.current !== e.pointerId) return;
    orbPointerIdRef.current = null;
    try {
      if (
        typeof e.currentTarget.hasPointerCapture === "function" &&
        e.currentTarget.hasPointerCapture(e.pointerId) &&
        typeof e.currentTarget.releasePointerCapture === "function"
      ) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }

    const wasDragging = orbHasMovedRef.current;
    setIsDraggingOrb(false);

    if (wasDragging) {
      if (orbLatestPosRef.current) {
        try {
          localStorage.setItem(ORB_POS_STORAGE_KEY, JSON.stringify(orbLatestPosRef.current));
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
      }
    } else {
      expandPlayer();
    }
  };

  const handleOrbPointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (orbPointerIdRef.current !== e.pointerId) return;
    orbPointerIdRef.current = null;
    try {
      if (
        typeof e.currentTarget.hasPointerCapture === "function" &&
        e.currentTarget.hasPointerCapture(e.pointerId) &&
        typeof e.currentTarget.releasePointerCapture === "function"
      ) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    setIsDraggingOrb(false);
    orbHasMovedRef.current = false;
  };

  const handleOrbClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (orbHasMovedRef.current) {
      e.preventDefault();
      orbHasMovedRef.current = false;
      return;
    }
    expandPlayer();
  };

  // Dock drag handle handlers (detach dock freely on desktop/tablet)
  const handleDockHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    dockPointerIdRef.current = e.pointerId;
    const rect = dockRef.current?.getBoundingClientRect();
    const startRectX = detachedPos?.x ?? (rect ? Math.max(12, (window.innerWidth - Math.min(720, window.innerWidth - 24)) / 2) : 24);
    const startRectY = detachedPos?.y ?? (rect ? rect.top : dockPosition === "top" ? 12 : window.innerHeight - 66);

    dockDragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initX: startRectX,
      initY: startRectY,
    };
    dockHasMovedRef.current = false;
    setIsDraggingDock(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
  };

  const handleDockHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingDock || dockPointerIdRef.current !== e.pointerId) return;
    if (e.pointerType === "mouse" && e.isTrusted && e.buttons === 0) {
      dockPointerIdRef.current = null;
      setIsDraggingDock(false);
      return;
    }
    const deltaX = e.clientX - dockDragStartRef.current.startX;
    const deltaY = e.clientY - dockDragStartRef.current.startY;
    if (Math.hypot(deltaX, deltaY) > 6) {
      dockHasMovedRef.current = true;
      setDetachedPos(clampDockPos(dockDragStartRef.current.initX + deltaX, dockDragStartRef.current.initY + deltaY));
    }
  };

  const handleDockHandlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dockPointerIdRef.current !== e.pointerId) return;
    dockPointerIdRef.current = null;
    setIsDraggingDock(false);
    try {
      if (
        typeof e.currentTarget.hasPointerCapture === "function" &&
        e.currentTarget.hasPointerCapture(e.pointerId) &&
        typeof e.currentTarget.releasePointerCapture === "function"
      ) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
  };

  // Interactive thin hairline progress seek bar
  const computeProgressRatio = (clientX: number) => {
    const el = progressBarRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const el = progressBarRef.current;
    if (!el) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    setIsDraggingProgress(true);
    setDragRatio(computeProgressRatio(e.clientX));
  };

  const handleProgressPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingProgress) return;
    e.stopPropagation();
    setDragRatio(computeProgressRatio(e.clientX));
  };

  const handleProgressPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingProgress) return;
    e.stopPropagation();
    const el = progressBarRef.current;
    if (el) {
      try {
        if (el.hasPointerCapture(e.pointerId)) {
          el.releasePointerCapture(e.pointerId);
        }
      } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    }
    setIsDraggingProgress(false);
    if (dragRatio !== null && duration > 0) {
      seek(dragRatio * duration);
    }
    setDragRatio(null);
  };

  const orbRadius = 21;
  const orbCircumference = 2 * Math.PI * orbRadius;
  const orbDashOffset = orbCircumference * (1 - effectivePercent / 100);

  // Collapsed State: Exquisite Draggable 46×46 Music-Box Orb
  if (isCollapsed) {
    return (
      <div
        style={{
          transform: `translate3d(${resolvedOrbPos.x}px, ${resolvedOrbPos.y}px, 0)`,
          touchAction: "none",
        }}
        className={`fixed top-0 left-0 z-50 select-none ${
          isDraggingOrb ? "cursor-grabbing transition-none" : "transition-transform duration-75"
        } ${sidebarActive ? "hidden" : ""}`}
      >
        <div
          className="relative flex items-center justify-center"
          onMouseEnter={() => {
            if (!isDraggingOrb) setShowOrbTooltip(true);
          }}
          onMouseLeave={() => setShowOrbTooltip(false)}
        >
          {showOrbTooltip && !isDraggingOrb && (
            <div
              role="tooltip"
              className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 max-w-[220px] truncate whitespace-nowrap rounded-full border border-hairline bg-elevated/95 px-2.5 py-1 text-xs font-medium text-ink shadow-md backdrop-blur-xl ani-show"
            >
              {trackTitle} · {trackArtist}
            </div>
          )}

          <button
            type="button"
            onClick={handleOrbClick}
            onPointerDown={handleOrbPointerDown}
            onPointerMove={handleOrbPointerMove}
            onPointerUp={handleOrbPointerUp}
            onPointerCancel={handleOrbPointerCancel}
            aria-label="展开音乐播放器"
            title="点击展开音乐播放器（按住可拖动）"
            style={{ touchAction: "none" }}
            className={`group relative flex h-[46px] w-[46px] items-center justify-center rounded-full border border-hairline bg-elevated/92 p-0 shadow-[0_6px_20px_rgba(0,0,0,0.14)] backdrop-blur-xl outline-none transition-transform duration-200 focus-visible:ring-2 focus-visible:ring-theme/60 ${
              isDraggingOrb ? "scale-105 cursor-grabbing" : "cursor-grab hover:scale-105 active:scale-95"
            }`}
          >
            {/* Outer subtle SVG circular progress ring */}
            <svg
              viewBox="0 0 46 46"
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="23"
                cy="23"
                r={orbRadius}
                fill="none"
                stroke="rgb(var(--rin-hairline-rgb))"
                strokeWidth="1.5"
                strokeOpacity="0.8"
              />
              <circle
                cx="23"
                cy="23"
                r={orbRadius}
                fill="none"
                stroke="rgb(var(--theme-rgb))"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={orbCircumference}
                strokeDashoffset={orbDashOffset}
                className="transition-[stroke-dashoffset] duration-150"
              />
            </svg>

            {/* Inner rotating vinyl / album cover disc */}
            <div className="pointer-events-none relative h-[36px] w-[36px] overflow-hidden rounded-full border border-hairline/70 bg-surface shadow-inner">
              {currentTrack?.pic ? (
                <>
                  <img
                    src={currentTrack.pic}
                    alt=""
                    className="h-full w-full object-cover"
                    style={{
                      animation: "spin 14s linear infinite",
                      animationPlayState: isPlaying ? "running" : "paused",
                    }}
                  />
                  <span className="absolute inset-0 m-auto flex h-3 w-3 items-center justify-center rounded-full border border-hairline bg-elevated/95 shadow-sm">
                    <span className="h-1 w-1 rounded-full bg-theme" />
                  </span>
                </>
              ) : (
                <MusicBoxDiscSvg isPlaying={isPlaying} className="h-full w-full" />
              )}
            </div>
          </button>
        </div>
      </div>
    );
  }

  // Expanded State: Sleek macOS Frosted-Glass Docked (or Detached) Bar
  const isDetached = detachedPos !== null;
  const openPopoverUpward = isDetached
    ? typeof window !== "undefined"
      ? detachedPos.y > window.innerHeight * 0.45
      : true
    : dockPosition === "bottom";

  const progressEdgeClass =
    !isDetached && dockPosition === "top"
      ? "bottom-0"
      : "top-0";

  return (
    <div
      ref={dockRef}
      style={
        isDetached
          ? { transform: `translate3d(${detachedPos.x}px, ${detachedPos.y}px, 0)` }
          : undefined
      }
      className={`${
        isDetached
          ? `fixed top-0 left-0 z-50 w-[min(740px,calc(100vw-24px))] rounded-2xl border border-hairline bg-elevated/92 backdrop-blur-2xl shadow-[0_12px_36px_rgba(0,0,0,0.14)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.45)] select-none ${
              isDraggingDock ? "transition-none ring-1 ring-theme/40" : "transition-shadow"
            }`
          : `fixed inset-x-0 z-40 ${
              dockPosition === "top"
                ? "top-0 border-b shadow-[0_4px_20px_rgba(0,0,0,0.05)] dark:shadow-[0_4px_24px_rgba(0,0,0,0.3)]"
                : "bottom-0 border-t shadow-[0_-4px_20px_rgba(0,0,0,0.05)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.3)]"
            } border-hairline bg-elevated/90 backdrop-blur-2xl select-none`
      } ${sidebarActive ? "hidden" : ""}`}
      role="region"
      aria-label="全局音乐播放器"
    >
      {/* Interactive thin edge progress bar */}
      <div
        ref={progressBarRef}
        onPointerDown={handleProgressPointerDown}
        onPointerMove={handleProgressPointerMove}
        onPointerUp={handleProgressPointerUp}
        onPointerCancel={handleProgressPointerUp}
        role="slider"
        aria-label="播放进度"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration || 0)}
        aria-valuenow={Math.round(currentTime || 0)}
        title="点击或拖拽调整播放进度"
        className={`group/progress absolute inset-x-0 ${progressEdgeClass} z-20 flex h-2 cursor-pointer ${
          !isDetached && dockPosition === "top" ? "items-end" : "items-start"
        } ${isDetached ? "overflow-hidden rounded-t-2xl" : ""}`}
      >
        <div className="h-[2px] w-full bg-hairline/70 transition-[height] duration-150 group-hover/progress:h-[3.5px]">
          <div
            style={{ width: `${effectivePercent}%` }}
            className="h-full bg-theme transition-[width] duration-75"
          />
        </div>
      </div>

      {/* Main Dock Strip (52px height) */}
      <div
        className={`${
          isDetached ? "px-3.5" : "mx-auto max-w-[1440px] px-3 sm:px-6"
        } flex h-[52px] w-full min-w-0 items-center justify-between gap-2 sm:gap-4`}
      >
        {/* Left: 36×36 Album Cover + Title & Artist / Lyrics */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:flex-none sm:w-[220px] md:w-[260px] lg:w-[300px]">
          <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-hairline bg-surface shadow-sm">
            {currentTrack?.pic ? (
              <img
                src={currentTrack.pic}
                alt={trackTitle}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full p-1">
                <MusicBoxDiscSvg isPlaying={isPlaying} className="h-full w-full" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 leading-tight">
            <MarqueeText
              text={trackTitle}
              isPlaying={isPlaying}
              className="text-xs font-semibold text-ink"
            />
            <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
              {showLyrics && currentLyricText ? (
                <i className="ri-music-2-line shrink-0 text-xs text-theme" aria-hidden="true" />
              ) : null}
              <MarqueeText
                text={subtitleText}
                isPlaying={isPlaying}
                className={`text-xs ${
                  showLyrics && currentLyricText ? "text-theme font-medium" : "text-ink-muted"
                }`}
              />
            </div>
          </div>
        </div>

        {/* Center: Transport Controls + Monospace Time */}
        <div className="flex shrink-0 items-center justify-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={prev}
            aria-label="上一曲"
            title="上一曲"
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/5 hover:text-ink active:scale-95 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
          >
            <i className="ri-skip-back-fill text-sm" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? "暂停播放" : "开始播放"}
            title={isPlaying ? "暂停" : "播放"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-theme text-white shadow-sm hover:bg-theme-hover active:scale-95 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
          >
            <i
              className={
                isPlaying
                  ? "ri-pause-fill text-sm leading-none"
                  : "ri-play-fill text-sm leading-none translate-x-[0.5px]"
              }
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={next}
            aria-label="下一曲"
            title="下一曲"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/5 hover:text-ink active:scale-95 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
          >
            <i className="ri-skip-forward-fill text-sm" aria-hidden="true" />
          </button>

          <span className="hidden md:inline-block ml-1.5 font-mono text-xs tabular-nums text-ink-muted">
            {formatTime(currentTime)} <span className="opacity-45">/</span> {formatTime(duration)}
          </span>
        </div>

        {/* Right: Mode, Lyrics, Volume, Playlist, /music Link, Drag/Re-dock, Collapse */}
        <div className="flex shrink-0 items-center justify-end gap-0.5 sm:gap-1 sm:w-[220px] md:w-[260px] lg:w-[300px]">
          <button
            type="button"
            onClick={() => {
              const nextMode = playMode === "loop" ? "single" : playMode === "single" ? "random" : "loop";
              setPlayMode(nextMode);
            }}
            aria-label={`切换循环模式 (当前: ${playMode})`}
            title={playMode === "loop" ? "列表循环" : playMode === "single" ? "单曲循环" : "随机播放"}
            className={`hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50 ${
              playMode !== "loop"
                ? "bg-theme/10 text-theme"
                : "text-ink-muted hover:bg-ink/5 hover:text-ink"
            }`}
          >
            {playMode === "loop" && <i className="ri-repeat-2-line text-sm" aria-hidden="true" />}
            {playMode === "single" && <i className="ri-repeat-one-line text-sm" aria-hidden="true" />}
            {playMode === "random" && <i className="ri-shuffle-line text-sm" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={() => setShowLyrics((p) => !p)}
            aria-label={showLyrics ? "关闭歌词显示" : "开启歌词显示"}
            title={showLyrics ? "显示歌手名" : "显示实时歌词"}
            className={`hidden sm:inline-flex h-7 items-center justify-center rounded-lg px-1.5 font-mono text-xs font-semibold tracking-wide transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50 ${
              showLyrics
                ? "bg-theme/[0.12] text-theme"
                : "text-ink-muted hover:bg-ink/5 hover:text-ink"
            }`}
          >
            LRC
          </button>

          {/* Volume control (desktop) */}
          <div className="hidden lg:flex items-center gap-1 px-1">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? "取消静音" : "静音"}
              title={isMuted ? "取消静音" : `音量 ${Math.round(volume * 100)}%`}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/5 hover:text-ink transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
            >
              <i
                className={
                  isMuted
                    ? "ri-volume-mute-line text-sm text-rose-500"
                    : volume > 0.5
                    ? "ri-volume-up-line text-sm"
                    : "ri-volume-down-line text-sm"
                }
                aria-hidden="true"
              />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="调节音量"
              className="h-1 w-14 accent-theme cursor-pointer opacity-80 hover:opacity-100 transition"
            />
          </div>

          {/* Playlist Popover Trigger */}
          <button
            ref={playlistToggleBtnRef}
            type="button"
            onClick={() => setShowPlaylistPopover((prev) => !prev)}
            aria-label={showPlaylistPopover ? "关闭曲目队列" : "展开曲目队列"}
            title={`曲目队列 (${playlist.length})`}
            className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg px-1.5 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50 ${
              showPlaylistPopover
                ? "bg-theme/[0.12] text-theme"
                : "text-ink-muted hover:bg-ink/5 hover:text-ink"
            }`}
          >
            <i className="ri-play-list-line text-sm" aria-hidden="true" />
            <span className="hidden sm:inline font-mono text-xs tabular-nums">{playlist.length}</span>
          </button>

          {/* Direct /music Link */}
          <button
            type="button"
            onClick={() => setLocation("/music")}
            aria-label="前往音廊"
            title="前往音廊"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50 ${
              isMusicRoute
                ? "bg-theme/[0.12] text-theme"
                : "text-ink-muted hover:bg-ink/5 hover:text-ink"
            }`}
          >
            <i className="ri-disc-line text-sm" aria-hidden="true" />
          </button>

          {/* Re-dock button when detached */}
          {isDetached ? (
            <button
              type="button"
              onClick={() => setDetachedPos(null)}
              aria-label="重新停靠播放器"
              title={dockPosition === "top" ? "重新停靠至顶部" : "重新停靠至底部"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-theme bg-theme/10 hover:bg-theme/20 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
            >
              <i
                className={dockPosition === "top" ? "ri-layout-top-2-line text-sm" : "ri-layout-bottom-2-line text-sm"}
                aria-hidden="true"
              />
            </button>
          ) : null}

          {/* Free Drag Handle (desktop / tablet) */}
          <button
            type="button"
            onPointerDown={handleDockHandlePointerDown}
            onPointerMove={handleDockHandlePointerMove}
            onPointerUp={handleDockHandlePointerUp}
            onPointerCancel={handleDockHandlePointerUp}
            aria-label="拖动播放器位置"
            title="按住拖动播放器为悬浮条"
            style={{ touchAction: "none" }}
            className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/5 hover:text-ink transition cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
          >
            <i className="ri-draggable text-sm" aria-hidden="true" />
          </button>

          {/* Collapse to Music-Box Orb */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              collapseTriggerArmRef.current = true;
            }}
            onClick={collapsePlayer}
            aria-label="收起为音乐盒悬浮球"
            title="收起为音乐盒悬浮球"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-ink/5 hover:text-theme transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
          >
            <i className="ri-contract-left-right-line text-sm" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Playlist Popover */}
      {showPlaylistPopover && (
        <div
          ref={playlistPopoverRef}
          className={`absolute right-3 sm:right-6 z-50 w-80 max-w-[calc(100vw-24px)] max-h-72 overflow-hidden rounded-2xl border border-hairline bg-elevated/96 backdrop-blur-2xl shadow-xl ani-show flex flex-col text-xs ${
            openPopoverUpward ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          <div className="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              <i className="ri-play-list-line text-theme" aria-hidden="true" />
              <span>曲目队列</span>
              <span className="font-mono text-xs text-ink-muted">({playlist.length})</span>
            </span>
            <button
              type="button"
              onClick={() => setShowPlaylistPopover(false)}
              aria-label="关闭曲目队列"
              className="rounded-md p-1 text-ink-muted hover:bg-ink/5 hover:text-ink transition cursor-pointer"
            >
              <i className="ri-close-line text-sm" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {playlist.length === 0 ? (
              <p className="py-8 text-center text-ink-muted">暂无曲目</p>
            ) : (
              playlist.map((track, i) => {
                const isCur = currentTrack?.id === track.id;
                return (
                  <div
                    key={track.id || i}
                    onClick={() => play(track)}
                    className={`group/item flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 cursor-pointer transition ${
                      isCur
                        ? "bg-theme/10 text-theme font-semibold"
                        : "text-ink hover:bg-ink/5"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-5 shrink-0 text-center font-mono text-xs text-ink-muted">
                        {isCur && isPlaying ? (
                          <i className="ri-volume-up-line text-theme" aria-hidden="true" />
                        ) : (
                          `${i + 1}`
                        )}
                      </span>
                      <div className="min-w-0 truncate">
                        <span className="truncate text-xs">{track.name}</span>
                        <span className="ml-1.5 text-xs text-ink-muted">{track.artist}</span>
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
                      className="rounded-md p-1 text-ink-muted opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 hover:bg-ink/5 hover:text-rose-500 transition cursor-pointer"
                    >
                      <i className="ri-close-line text-xs" aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Non-blocking error status badge */}
      {loadError && (
        <div
          role="alert"
          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-rose-500/25 bg-elevated/95 px-3 py-1 text-xs text-rose-500 shadow-sm backdrop-blur-md ani-show ${
            openPopoverUpward ? "-top-9" : "-bottom-9"
          }`}
        >
          {loadError}
        </div>
      )}
    </div>
  );
}
