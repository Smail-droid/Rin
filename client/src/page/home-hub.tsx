import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useLocation } from "wouter";
import { client } from "../app/runtime";
import { HairlineIcon } from "../components/hairline-icons";
import { ImageWithFallback } from "../components/image-with-fallback";
import { useSiteConfig, type SidebarNavItemConfig } from "../hooks/useSiteConfig";
import { useColorMode, type ResolvedColorMode } from "../utils/darkModeUtils";
import { safeHttpUrl } from "../utils/url";
import type { FriendItem } from "./friends";

const ORBIT_BATCH_SIZE = 12;
const ORBIT_AUTO_ROTATE_MS = 12_000;
const ORBIT_RING_DURATION = "96s";
const CELESTIAL_SVG_DURATION = "140s";

interface SectionVisualMeta {
  eyebrow: string;
  subtitle: string;
  tintLight: string;
  tintDusk: string;
  tintDark: string;
  accentLight: string;
  accentDusk: string;
  accentDark: string;
  sizePx: number;
  countKey?: "articles" | "moments" | "tags" | "friends" | "timeline";
}

const SECTION_META: Record<string, SectionVisualMeta> = {
  articles: {
    eyebrow: "ESSAYS",
    subtitle: "长文手记与思想沉淀",
    tintLight: "rgba(96, 154, 214, 0.16)",
    tintDusk: "rgba(184, 118, 62, 0.16)",
    tintDark: "rgba(74, 148, 224, 0.22)",
    accentLight: "#2563a8",
    accentDusk: "#9a5219",
    accentDark: "#8cc4ff",
    sizePx: 112,
    countKey: "articles",
  },
  moments: {
    eyebrow: "MOMENTS",
    subtitle: "日常片刻与微光灵感",
    tintLight: "rgba(212, 126, 158, 0.16)",
    tintDusk: "rgba(196, 112, 102, 0.16)",
    tintDark: "rgba(214, 112, 156, 0.20)",
    accentLight: "#9d3560",
    accentDusk: "#9a463d",
    accentDark: "#f2a9c8",
    sizePx: 106,
    countKey: "moments",
  },
  gallery: {
    eyebrow: "GALLERY",
    subtitle: "光影画册与视觉藏品",
    tintLight: "rgba(208, 150, 104, 0.16)",
    tintDusk: "rgba(192, 134, 72, 0.17)",
    tintDark: "rgba(214, 142, 92, 0.20)",
    accentLight: "#8d4e1e",
    accentDusk: "#8c4e18",
    accentDark: "#f0c09a",
    sizePx: 106,
  },
  music: {
    eyebrow: "LISTENING",
    subtitle: "黑胶音廊与静谧声景",
    tintLight: "rgba(154, 124, 206, 0.16)",
    tintDusk: "rgba(156, 118, 162, 0.16)",
    tintDark: "rgba(164, 124, 224, 0.22)",
    accentLight: "#5b3a99",
    accentDusk: "#6e4678",
    accentDark: "#cbb4f5",
    sizePx: 104,
  },
  timeline: {
    eyebrow: "CHRONICLE",
    subtitle: "以年为尺，漫溯足迹",
    tintLight: "rgba(198, 174, 104, 0.17)",
    tintDusk: "rgba(182, 148, 76, 0.18)",
    tintDark: "rgba(202, 168, 86, 0.20)",
    accentLight: "#7a5e18",
    accentDusk: "#7a5b16",
    accentDark: "#e6cf8e",
    sizePx: 100,
    countKey: "timeline",
  },
  hashtags: {
    eyebrow: "INDEX",
    subtitle: "主题索引与知识脉络",
    tintLight: "rgba(116, 178, 132, 0.16)",
    tintDusk: "rgba(120, 158, 108, 0.16)",
    tintDark: "rgba(96, 184, 124, 0.20)",
    accentLight: "#266b38",
    accentDusk: "#3e6935",
    accentDark: "#9fd9b0",
    sizePx: 98,
    countKey: "tags",
  },
  friends: {
    eyebrow: "CONSTELLATION",
    subtitle: "星邻同好与数字花园",
    tintLight: "rgba(104, 176, 198, 0.16)",
    tintDusk: "rgba(116, 154, 156, 0.16)",
    tintDark: "rgba(92, 182, 204, 0.21)",
    accentLight: "#1e6378",
    accentDusk: "#356366",
    accentDark: "#9cdce8",
    sizePx: 104,
    countKey: "friends",
  },
  about: {
    eyebrow: "PROFILE",
    subtitle: "空间自述与站长名片",
    tintLight: "rgba(134, 146, 166, 0.16)",
    tintDusk: "rgba(154, 134, 114, 0.16)",
    tintDark: "rgba(148, 162, 184, 0.20)",
    accentLight: "#3f4c63",
    accentDusk: "#68523d",
    accentDark: "#c5d0e0",
    sizePx: 98,
  },
};

const FALLBACK_SECTION_META: SectionVisualMeta = {
  eyebrow: "EXPLORE",
  subtitle: "漫步空间与更多内容",
  tintLight: "rgba(128, 154, 192, 0.15)",
  tintDusk: "rgba(176, 134, 92, 0.15)",
  tintDark: "rgba(132, 164, 212, 0.18)",
  accentLight: "#35557c",
  accentDusk: "#7c5228",
  accentDark: "#b2c8e8",
  sizePx: 100,
};

interface OrbitCoord {
  x: number;
  y: number;
  floatVariant: "a" | "b";
  delaySec: number;
}

interface LiveHubStats {
  articles?: number;
  moments?: string;
  tags?: number;
  friends?: number;
  timeline?: number;
}

/**
 * Compute symmetrical inner-orbit coordinates inside the square galaxy canvas.
 * Offset by -112.5deg for 8 items so bubbles frame the center identity without
 * sitting directly on the vertical avatar axis or horizontal title midline.
 */
function getCoreOrbitCoord(index: number, total: number): OrbitCoord {
  const safeTotal = Math.max(1, total);
  const startAngle = safeTotal === 8 ? -Math.PI * 0.625 : -Math.PI * 0.5;
  const angle = startAngle + (index / safeTotal) * Math.PI * 2;
  const radiusPct = 35.8;
  const x = 50 + Math.cos(angle) * radiusPct;
  const y = 50 + Math.sin(angle) * radiusPct;
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    floatVariant: index % 2 === 0 ? "a" : "b",
    delaySec: (index * 0.65) % 3.2,
  };
}

/**
 * Compute evenly spaced outer-orbit coordinates for the current batch of friends.
 * Radius = 50% of the rotating orbital container keeps every satellite riding the
 * outer celestial hairline with balanced spacing for 1..12 nodes.
 */
function getSatelliteOrbitCoord(index: number, total: number) {
  const safeTotal = Math.max(1, total);
  const angle = (index / safeTotal) * Math.PI * 2 - Math.PI / 2;
  const x = 50 + Math.cos(angle) * 50;
  const y = 50 + Math.sin(angle) * 50;
  const sizePx = index % 3 === 0 ? 44 : index % 2 === 0 ? 42 : 40;
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    sizePx,
  };
}

function getBubbleSurfaceStyle(meta: SectionVisualMeta, mode: ResolvedColorMode) {
  const tint =
    mode === "dark" ? meta.tintDark : mode === "dusk" ? meta.tintDusk : meta.tintLight;
  const accent =
    mode === "dark"
      ? meta.accentDark
      : mode === "dusk"
        ? meta.accentDusk
        : meta.accentLight;

  if (mode === "dark") {
    return {
      accent,
      style: {
        background: `radial-gradient(125% 125% at 28% 22%, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.03) 38%, transparent 64%), radial-gradient(95% 95% at 74% 80%, ${tint} 0%, rgba(33, 36, 44, 0.68) 72%)`,
        borderColor: "rgba(255, 255, 255, 0.13)",
        boxShadow:
          "inset 0 1px 1px rgba(255, 255, 255, 0.16), inset 0 -10px 22px rgba(0, 0, 0, 0.24), 0 14px 36px -14px rgba(0, 0, 0, 0.55)",
      },
    };
  }

  if (mode === "dusk") {
    return {
      accent,
      style: {
        background: `radial-gradient(125% 125% at 28% 22%, rgba(255, 253, 248, 0.88) 0%, rgba(255, 250, 240, 0.36) 40%, transparent 66%), radial-gradient(95% 95% at 74% 80%, ${tint} 0%, rgba(250, 244, 232, 0.74) 72%)`,
        borderColor: "rgba(184, 158, 122, 0.38)",
        boxShadow:
          "inset 0 1.5px 1.5px rgba(255, 253, 248, 0.92), inset 0 -8px 18px rgba(132, 92, 48, 0.06), 0 14px 32px -14px rgba(84, 58, 30, 0.16)",
      },
    };
  }

  return {
    accent,
    style: {
      background: `radial-gradient(125% 125% at 28% 22%, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0.38) 42%, transparent 66%), radial-gradient(95% 95% at 74% 80%, ${tint} 0%, rgba(255, 255, 255, 0.72) 72%)`,
      borderColor: "rgba(255, 255, 255, 0.85)",
      boxShadow:
        "inset 0 1.5px 1.5px rgba(255, 255, 255, 0.95), inset 0 -8px 18px rgba(15, 23, 42, 0.04), 0 14px 34px -14px rgba(15, 23, 42, 0.12), 0 0 0 1px rgba(203, 213, 225, 0.42)",
    },
  };
}

function getFriendHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function extractAcceptedFriends(raw: unknown): FriendItem[] {
  const list: FriendItem[] = Array.isArray(raw)
    ? (raw as FriendItem[])
    : raw && typeof raw === "object" && Array.isArray((raw as { friend_list?: unknown }).friend_list)
      ? (raw as { friend_list: FriendItem[] }).friend_list
      : [];

  return list
    .filter((item) => item && (item.accepted === 1 || Boolean(item.accepted)))
    .sort((a, b) => {
      const orderA = typeof a.sort_order === "number" ? a.sort_order : Number.MAX_SAFE_INTEGER;
      const orderB = typeof b.sort_order === "number" ? b.sort_order : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return a.id - b.id;
    });
}

function MiniArrowUpRight({ className = "" }: { className?: string }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <path d="M7 17 17 7" />
      <path d="M9 7h8v8" />
    </svg>
  );
}

function MiniArrowRight({ className = "" }: { className?: string }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function MiniCloseIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function HomeHubPage() {
  const siteConfig = useSiteConfig();
  const colorMode = useColorMode();
  const [, setLocation] = useLocation();

  const [stats, setStats] = useState<LiveHubStats>({});
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hoveredFriendId, setHoveredFriendId] = useState<number | null>(null);
  const [hoveredSectionId, setHoveredSectionId] = useState<string | null>(null);
  const [batchIndex, setBatchIndex] = useState(0);
  const [isManualPaused, setIsManualPaused] = useState(false);
  const [isStageHovered, setIsStageHovered] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      const id = window.setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => window.clearTimeout(id);
    }
  }, [searchOpen]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      client.feed.list({ limit: 1 }),
      client.moments.list({ limit: 20 }),
      client.tag.list(),
      client.friend.list(),
    ]).then(([feedRes, momentsRes, tagRes, friendRes]) => {
      if (!active) return;

      const nextStats: LiveHubStats = {};

      if (feedRes.status === "fulfilled" && feedRes.value.data) {
        const size = feedRes.value.data.size;
        if (typeof size === "number" && Number.isFinite(size)) {
          nextStats.articles = size;
          nextStats.timeline = size;
        }
      }

      if (momentsRes.status === "fulfilled" && momentsRes.value.data) {
        const payload = momentsRes.value.data as {
          data?: unknown[];
          hasNext?: boolean;
          size?: number;
          total?: number;
        };
        if (typeof payload.total === "number") {
          nextStats.moments = String(payload.total);
        } else if (typeof payload.size === "number") {
          nextStats.moments = String(payload.size);
        } else if (Array.isArray(payload.data)) {
          nextStats.moments = payload.hasNext
            ? `${payload.data.length}+`
            : String(payload.data.length);
        }
      }

      if (tagRes.status === "fulfilled" && Array.isArray(tagRes.value.data)) {
        nextStats.tags = tagRes.value.data.length;
      }

      if (friendRes.status === "fulfilled" && friendRes.value.data) {
        const accepted = extractAcceptedFriends(friendRes.value.data);
        nextStats.friends = accepted.length;
        setFriends(accepted);
      }

      setStats(nextStats);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const coreSections = useMemo<SidebarNavItemConfig[]>(() => {
    return siteConfig.navItemsConfig.filter(
      (item) => item.enabled !== false && item.id !== "home"
    );
  }, [siteConfig.navItemsConfig]);

  const totalBatches = Math.max(1, Math.ceil(friends.length / ORBIT_BATCH_SIZE));
  const safeBatchIndex = batchIndex >= totalBatches ? 0 : batchIndex;
  const isOrbitPaused = isManualPaused || isStageHovered || reducedMotion;

  useEffect(() => {
    if (batchIndex >= totalBatches) {
      setBatchIndex(0);
    }
  }, [batchIndex, totalBatches]);

  useEffect(() => {
    if (totalBatches <= 1 || isOrbitPaused) return;
    const timer = window.setInterval(() => {
      setBatchIndex((prev) => (prev + 1) % totalBatches);
    }, ORBIT_AUTO_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [totalBatches, isOrbitPaused]);

  const activeBatchFriends = useMemo(() => {
    const start = safeBatchIndex * ORBIT_BATCH_SIZE;
    return friends.slice(start, start + ORBIT_BATCH_SIZE);
  }, [friends, safeBatchIndex]);

  const handlePrevBatch = useCallback(() => {
    setBatchIndex((prev) => (prev - 1 + totalBatches) % totalBatches);
  }, [totalBatches]);

  const handleNextBatch = useCallback(() => {
    setBatchIndex((prev) => (prev + 1) % totalBatches);
  }, [totalBatches]);

  const handleToggleManualPause = useCallback(() => {
    setIsManualPaused((prev) => !prev);
  }, []);

  const handleStageMouseEnter = useCallback(() => {
    setIsStageHovered(true);
  }, []);

  const handleStageMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (reducedMotion || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      const clampedX = Math.max(-8, Math.min(8, nx * 8));
      const clampedY = Math.max(-8, Math.min(8, ny * 8));

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = requestAnimationFrame(() => {
        if (!stageRef.current) return;
        stageRef.current.style.setProperty("--hub-px", `${clampedX.toFixed(2)}px`);
        stageRef.current.style.setProperty("--hub-py", `${clampedY.toFixed(2)}px`);
      });
    },
    [reducedMotion]
  );

  const handleStageMouseLeave = useCallback(() => {
    setIsStageHovered(false);
    setHoveredFriendId(null);
    if (!stageRef.current) return;
    stageRef.current.style.setProperty("--hub-px", "0px");
    stageRef.current.style.setProperty("--hub-py", "0px");
  }, []);

  const handleSearchSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const q = searchQuery.trim();
      if (!q) {
        setLocation("/search");
        return;
      }
      setLocation(`/search/${encodeURIComponent(q)}`);
    },
    [searchQuery, setLocation]
  );

  const formatSectionCount = useCallback(
    (meta: SectionVisualMeta): string | null => {
      if (!meta.countKey) return null;
      const value = stats[meta.countKey];
      if (value === undefined || value === null) return null;
      return String(value);
    },
    [stats]
  );

  const atmosphericLayerStyle = useMemo(() => {
    if (colorMode === "dark") {
      return {
        backgroundImage:
          "radial-gradient(52% 48% at 22% 24%, rgb(var(--theme-rgb) / 0.14) 0%, transparent 72%), radial-gradient(48% 44% at 80% 74%, rgb(var(--theme-secondary-rgb) / 0.10) 0%, transparent 72%), radial-gradient(42% 38% at 50% 48%, rgba(255, 255, 255, 0.03) 0%, transparent 70%)",
      };
    }
    if (colorMode === "dusk") {
      return {
        backgroundImage:
          "radial-gradient(56% 52% at 24% 22%, rgba(217, 138, 78, 0.16) 0%, transparent 72%), radial-gradient(50% 46% at 80% 76%, rgba(184, 98, 28, 0.11) 0%, transparent 74%), radial-gradient(44% 40% at 50% 48%, rgba(255, 251, 240, 0.55) 0%, transparent 70%)",
      };
    }
    return {
      backgroundImage:
        "radial-gradient(54% 48% at 20% 20%, rgb(var(--theme-rgb) / 0.09) 0%, transparent 72%), radial-gradient(50% 46% at 82% 78%, rgb(var(--theme-secondary-rgb) / 0.10) 0%, transparent 74%), radial-gradient(46% 42% at 50% 48%, rgba(255, 255, 255, 0.72) 0%, transparent 70%)",
    };
  }, [colorMode]);

  const manualPauseStyle: React.CSSProperties | undefined = isManualPaused
    ? { animationPlayState: "paused" }
    : undefined;

  const friendCountDisplay = stats.friends ?? friends.length;

  const orbitalControllerBar = (
    <div className="inline-flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 rounded-full border border-hairline bg-surface/80 backdrop-blur-md px-3.5 py-1.5 text-xs text-ink-muted shadow-xs">
      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
        <HairlineIcon name="friends" size={14} strokeWidth={1.35} className="text-theme" />
        <span className="tabular-nums">星邻 · {friendCountDisplay}</span>
      </span>

      {totalBatches > 1 ? (
        <>
          <span aria-hidden="true" className="h-3 w-px bg-hairline" />

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrevBatch}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-ink-muted hover:text-ink hover:bg-elevated/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
              aria-label="上一组星邻"
            >
              <HairlineIcon name="prev" size={11} strokeWidth={1.4} />
              <span>上一组</span>
            </button>

            <span className="px-1.5 text-[11px] font-medium tabular-nums text-ink">
              {safeBatchIndex + 1} / {totalBatches}
            </span>

            <button
              type="button"
              onClick={handleNextBatch}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-ink-muted hover:text-ink hover:bg-elevated/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/50"
              aria-label="下一组星邻"
            >
              <span>下一组</span>
              <HairlineIcon name="next" size={11} strokeWidth={1.4} />
            </button>
          </div>

          <span aria-hidden="true" className="h-3 w-px bg-hairline" />

          <button
            type="button"
            onClick={handleToggleManualPause}
            aria-pressed={isManualPaused}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/50 ${
              isManualPaused
                ? "text-theme bg-theme/[0.09]"
                : "text-ink-muted hover:text-ink hover:bg-elevated/80"
            }`}
          >
            <HairlineIcon
              name={isManualPaused ? "play" : "pause"}
              size={11}
              strokeWidth={1.45}
            />
            <span>{isManualPaused ? "继续轮转" : "暂停轮转"}</span>
          </button>
        </>
      ) : null}

      <span aria-hidden="true" className="h-3 w-px bg-hairline" />

      <Link
        href="/friends"
        className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-theme transition-colors"
      >
        <span>全部星邻</span>
        <MiniArrowRight className="w-3 h-3" />
      </Link>
    </div>
  );

  const identityFocalBlock = (
    <div className="flex flex-col items-center text-center">
      <div
        className="relative p-1.5 rounded-full border border-hairline bg-surface/75 backdrop-blur-md transition-transform duration-500 hover:scale-[1.03]"
        style={{
          boxShadow:
            colorMode === "dark"
              ? "0 0 0 1px rgba(255,255,255,0.06), 0 18px 40px -16px rgba(0,0,0,0.6)"
              : "0 0 0 1px rgba(255,255,255,0.7), 0 18px 36px -18px rgba(15,23,42,0.16)",
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2.5 rounded-full border border-hairline/55"
        />
        <ImageWithFallback
          src={siteConfig.avatar}
          alt={siteConfig.name}
          fallbackText={siteConfig.name}
          className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full border border-hairline"
        />
      </div>

      <p className="mt-3.5 text-[10px] uppercase tracking-[0.26em] font-medium text-ink-muted">
        CONSTELLATION GALLERY
      </p>

      <h1 className="rin-page-title mt-1 text-2xl sm:text-[1.85rem] leading-tight font-bold tracking-tight text-ink">
        {siteConfig.name}
      </h1>

      <p className="mt-1.5 max-w-[250px] sm:max-w-[280px] text-xs leading-relaxed text-ink-muted">
        {siteConfig.description}
      </p>

      <div className="mt-3.5 flex items-center justify-center gap-2 flex-wrap">
        {searchOpen ? (
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-1.5 rounded-full border border-hairline bg-surface/90 backdrop-blur-md pl-3 pr-1.5 py-1 shadow-xs"
          >
            <HairlineIcon name="search" size={13} strokeWidth={1.45} className="text-ink-muted" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setSearchOpen(false);
                }
              }}
              placeholder="检索手记或关键词..."
              className="w-32 sm:w-40 bg-transparent text-xs text-ink placeholder:text-ink-muted/70 outline-none"
              aria-label="搜索全站内容"
            />
            <button
              type="submit"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-theme text-white hover:bg-theme-hover transition-colors"
              aria-label="执行搜索"
            >
              <MiniArrowRight />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:text-ink transition-colors"
              aria-label="关闭搜索"
            >
              <MiniCloseIcon />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface/75 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:border-theme/40 transition-colors"
          >
            <HairlineIcon name="search" size={13} strokeWidth={1.45} />
            <span>探索检索</span>
          </button>
        )}

        <Link
          href="/articles"
          className="inline-flex items-center gap-1.5 rounded-full border border-theme/25 bg-theme/[0.09] hover:bg-theme/[0.15] px-3.5 py-1.5 text-xs font-medium text-theme transition-colors"
        >
          <span>进入手记</span>
          <MiniArrowUpRight />
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <Helmet>
        <title>{siteConfig.name}</title>
        <meta name="description" content={siteConfig.description} />
      </Helmet>

      <div className="relative min-h-[calc(100vh-4rem)] w-full overflow-x-clip flex flex-col justify-between bg-canvas text-ink">
        {/* Multi-layer Atmospheric Depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={atmosphericLayerStyle}
        />

        {/* Quiet Architectural Framing Hairlines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 860"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <g
            fill="none"
            stroke="rgb(var(--rin-ink-rgb))"
            strokeOpacity={colorMode === "dark" ? 0.065 : 0.055}
            strokeWidth="1"
          >
            <line x1="720" y1="18" x2="720" y2="54" />
            <line x1="720" y1="806" x2="720" y2="842" />
            <line x1="48" y1="430" x2="86" y2="430" />
            <line x1="1354" y1="430" x2="1392" y2="430" />
          </g>
          <g
            fill="none"
            stroke="rgb(var(--theme-rgb))"
            strokeOpacity={colorMode === "dark" ? 0.11 : 0.075}
            strokeWidth="1"
          >
            <path d="M 220 96 Q 720 26 1220 96" strokeDasharray="2 10" />
            <path d="M 220 764 Q 720 834 1220 764" strokeDasharray="2 10" />
          </g>
        </svg>

        {/* ============================================================
            Desktop Living Rotating Star-Galaxy Hub (lg+)
            ============================================================ */}
        <section
          ref={stageRef}
          onMouseEnter={handleStageMouseEnter}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={handleStageMouseLeave}
          aria-label="星廊自转导航空间"
          className="galaxy-orbit-group relative z-10 hidden lg:flex items-center justify-center w-full max-w-[1360px] mx-auto flex-1 min-h-[700px] xl:min-h-[748px] py-6"
          style={
            {
              "--hub-px": "0px",
              "--hub-py": "0px",
            } as React.CSSProperties
          }
        >
          {/* Whole Constellation Parallax Wrapper (±8px clamped) */}
          <div
            className="relative flex items-center justify-center w-[616px] h-[616px] xl:w-[676px] xl:h-[676px]"
            style={{
              transform: reducedMotion
                ? undefined
                : "translate3d(var(--hub-px, 0px), var(--hub-py, 0px), 0)",
              transition: "transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            {/* Slow Celestial Drift Outer Decorative SVG Orbital Rings (140s) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-12 xl:-inset-14"
            >
              <svg
                viewBox="0 0 800 800"
                className={`h-full w-full ${reducedMotion ? "" : "galaxy-orbit-spin"}`}
                style={
                  reducedMotion
                    ? undefined
                    : {
                        animationDuration: CELESTIAL_SVG_DURATION,
                        ...manualPauseStyle,
                      }
                }
              >
                <g
                  fill="none"
                  stroke="rgb(var(--rin-ink-rgb))"
                  strokeOpacity={colorMode === "dark" ? 0.11 : 0.08}
                  strokeWidth="1"
                >
                  {/* Inner core section hairline orbit */}
                  <circle cx="400" cy="400" r="248" strokeDasharray="3 7" />
                  {/* Outer Starlight Friends hairline orbit */}
                  <circle cx="400" cy="400" r="345" />
                  {/* Far celestial astrolabe boundary */}
                  <circle cx="400" cy="400" r="386" strokeDasharray="1.5 11" />
                </g>

                <g
                  fill="none"
                  stroke="rgb(var(--theme-rgb))"
                  strokeOpacity={colorMode === "dark" ? 0.24 : 0.16}
                  strokeWidth="1"
                >
                  <path d="M 400 14 A 386 386 0 0 1 593 66" />
                  <path d="M 400 786 A 386 386 0 0 1 207 734" />
                  <line x1="400" y1="8" x2="400" y2="22" />
                  <line x1="400" y1="778" x2="400" y2="792" />
                  <line x1="8" y1="400" x2="22" y2="400" />
                  <line x1="778" y1="400" x2="792" y2="400" />
                </g>

                <g
                  fill="rgb(var(--theme-rgb))"
                  fillOpacity={colorMode === "dark" ? 0.42 : 0.3}
                >
                  <circle cx="400" cy="55" r="2.2" />
                  <circle cx="745" cy="400" r="1.8" />
                  <circle cx="400" cy="745" r="2.2" />
                  <circle cx="55" cy="400" r="1.8" />
                </g>
              </svg>
            </div>

            {/* Center Identity Focal Point (subtle counter-parallax depth) */}
            <div
              className="relative z-20 px-4"
              style={{
                transform: reducedMotion
                  ? undefined
                  : "translate3d(calc(var(--hub-px, 0px) * -0.35), calc(var(--hub-py, 0px) * -0.35), 0)",
                transition: "transform 0.4s cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {identityFocalBlock}
            </div>

            {/* Core Section Navigation Star-Bubbles (Inner Constellation Ring) */}
            <div
              className={`pointer-events-none absolute inset-0 ${
                hoveredSectionId !== null ? "z-30" : "z-20"
              }`}
            >
              {coreSections.map((item, idx) => {
                const meta = SECTION_META[item.id] || FALLBACK_SECTION_META;
                const coord = getCoreOrbitCoord(idx, coreSections.length);
                const { accent, style } = getBubbleSurfaceStyle(meta, colorMode);
                const countText = formatSectionCount(meta);
                const isHovered = hoveredSectionId === item.id;
                const showTooltipAbove = coord.y > 68;

                return (
                  <div
                    key={item.id}
                    className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 ${
                      isHovered ? "z-40" : "z-20"
                    }`}
                    style={{
                      left: `${coord.x}%`,
                      top: `${coord.y}%`,
                    }}
                  >
                    <div
                      className={
                        reducedMotion
                          ? ""
                          : coord.floatVariant === "a"
                            ? "animate-bubble-float-a"
                            : "animate-bubble-float-b"
                      }
                      style={{
                        animationDelay: reducedMotion ? undefined : `${coord.delaySec}s`,
                      }}
                    >
                      <div
                        className="relative group"
                        onMouseEnter={() => setHoveredSectionId(item.id)}
                        onMouseLeave={() =>
                          setHoveredSectionId((prev) => (prev === item.id ? null : prev))
                        }
                      >
                        <Link
                          href={item.href}
                          onFocus={() => setHoveredSectionId(item.id)}
                          onBlur={() =>
                            setHoveredSectionId((prev) => (prev === item.id ? null : prev))
                          }
                          style={{
                            width: `${meta.sizePx}px`,
                            height: `${meta.sizePx}px`,
                            ...style,
                          }}
                          className="relative flex flex-col items-center justify-center rounded-full border backdrop-blur-xl text-center transition-all duration-300 ease-out hover:scale-[1.07] focus-visible:scale-[1.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60 active:scale-[0.98]"
                        >
                          {/* Top-left refractive specular crescent */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-2.5 left-3.5 h-3.5 w-7 -rotate-[24deg] rounded-full opacity-70"
                            style={{
                              background:
                                colorMode === "dark"
                                  ? "linear-gradient(180deg, rgba(255,255,255,0.28), transparent)"
                                  : "linear-gradient(180deg, rgba(255,255,255,0.88), transparent)",
                            }}
                          />

                          <span
                            style={{ color: accent }}
                            className="transition-transform duration-300 group-hover:-translate-y-0.5"
                          >
                            <HairlineIcon name={item.id} size={22} strokeWidth={1.35} />
                          </span>

                          <span className="mt-1.5 text-[13px] font-semibold tracking-tight text-ink leading-none">
                            {item.label}
                          </span>

                          <span className="mt-1 text-[8.5px] uppercase tracking-[0.16em] font-medium text-ink-muted leading-none">
                            {meta.eyebrow}
                          </span>

                          {countText !== null ? (
                            <span className="mt-1 text-[10px] font-medium tabular-nums text-ink-muted/90 leading-none">
                              {countText}
                            </span>
                          ) : null}
                        </Link>

                        {/* Silky Hover Preview Tooltip */}
                        <div
                          role="tooltip"
                          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl border border-hairline bg-elevated/95 backdrop-blur-md px-3 py-1.5 shadow-lg transition-all duration-200 ${
                            showTooltipAbove ? "bottom-full mb-2.5" : "top-full mt-2.5"
                          } ${
                            isHovered
                              ? "opacity-100 translate-y-0"
                              : showTooltipAbove
                                ? "opacity-0 translate-y-1.5"
                                : "opacity-0 -translate-y-1.5"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-[11px] text-ink">
                            <span>{meta.subtitle}</span>
                            <MiniArrowUpRight className="text-theme" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Rotating Outer Starlight Friends Satellite Ring (96s orbit + upright counter-spin) */}
            {activeBatchFriends.length > 0 ? (
              <div
                className={`pointer-events-none absolute inset-0 ${
                  hoveredFriendId !== null ? "z-30" : "z-10"
                }`}
              >
                <div
                  key={`orbit-ring-${safeBatchIndex}`}
                  className={`relative h-full w-full ${reducedMotion ? "" : "galaxy-orbit-spin"}`}
                  style={
                    reducedMotion
                      ? undefined
                      : {
                          animationDuration: ORBIT_RING_DURATION,
                          ...manualPauseStyle,
                        }
                  }
                >
                  {activeBatchFriends.map((friend, idx) => {
                    const slot = getSatelliteOrbitCoord(idx, activeBatchFriends.length);
                    const safeUrl = safeHttpUrl(friend.url);
                    const host = getFriendHost(friend.url);
                    const isHovered = hoveredFriendId === friend.id;

                    const avatarCircle = (
                      <div
                        style={{
                          width: `${slot.sizePx}px`,
                          height: `${slot.sizePx}px`,
                          boxShadow:
                            colorMode === "dark"
                              ? "inset 0 1px 1px rgba(255,255,255,0.22), 0 8px 20px -8px rgba(0,0,0,0.65)"
                              : "inset 0 1px 1px rgba(255,255,255,0.9), 0 8px 20px -10px rgba(15,23,42,0.18)",
                        }}
                        className="relative rounded-full p-[3px] border border-hairline bg-surface/80 backdrop-blur-md transition-all duration-300 group-hover:scale-[1.15] group-hover:border-theme/55 group-focus-visible:scale-[1.15]"
                      >
                        <ImageWithFallback
                          src={friend.avatar}
                          alt={friend.name}
                          fallbackText={friend.name}
                          className="h-full w-full rounded-full"
                        />
                      </div>
                    );

                    return (
                      <div
                        key={`${safeBatchIndex}-${friend.id}`}
                        className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 ${
                          isHovered ? "z-50" : "z-10"
                        }`}
                        style={{
                          left: `${slot.x}%`,
                          top: `${slot.y}%`,
                        }}
                      >
                        {/* Counter-spinning node keeps avatar and tooltip 100% upright */}
                        <div
                          className={reducedMotion ? "" : "galaxy-orbit-counter-spin"}
                          style={
                            reducedMotion
                              ? undefined
                              : {
                                  animationDuration: ORBIT_RING_DURATION,
                                  ...manualPauseStyle,
                                }
                          }
                        >
                          <div className={reducedMotion ? "" : "ani-show-fast"}>
                            <div
                              className="relative group"
                              onMouseEnter={() => setHoveredFriendId(friend.id)}
                              onMouseLeave={() =>
                                setHoveredFriendId((prev) => (prev === friend.id ? null : prev))
                              }
                            >
                              {safeUrl ? (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`访问星邻：${friend.name}`}
                                  onFocus={() => setHoveredFriendId(friend.id)}
                                  onBlur={() =>
                                    setHoveredFriendId((prev) =>
                                      prev === friend.id ? null : prev
                                    )
                                  }
                                  className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
                                >
                                  {avatarCircle}
                                </a>
                              ) : (
                                <Link
                                  href="/friends"
                                  aria-label={`查看星邻：${friend.name}`}
                                  onFocus={() => setHoveredFriendId(friend.id)}
                                  onBlur={() =>
                                    setHoveredFriendId((prev) =>
                                      prev === friend.id ? null : prev
                                    )
                                  }
                                  className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
                                >
                                  {avatarCircle}
                                </Link>
                              )}

                              {/* Upright Floating Friend Glass Label */}
                              <div
                                role="tooltip"
                                className={`pointer-events-none absolute left-1/2 bottom-full mb-2.5 -translate-x-1/2 w-max max-w-[210px] rounded-xl border border-hairline bg-elevated/95 backdrop-blur-md px-3 py-2 shadow-lg transition-all duration-200 ${
                                  isHovered
                                    ? "opacity-100 translate-y-0"
                                    : "opacity-0 translate-y-1.5"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-ink truncate">
                                    {friend.name}
                                  </span>
                                  <HairlineIcon
                                    name="external"
                                    size={11}
                                    strokeWidth={1.45}
                                    className="text-ink-muted shrink-0"
                                  />
                                </div>
                                {friend.desc ? (
                                  <p className="mt-0.5 text-[11px] text-ink-muted line-clamp-1">
                                    {friend.desc}
                                  </p>
                                ) : host ? (
                                  <p className="mt-0.5 text-[11px] text-ink-muted truncate">
                                    {host}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* ============================================================
            Mobile & Tablet Responsive Constellation (< lg)
            ============================================================ */}
        <section
          aria-label="星廊移动导览"
          className="relative z-10 lg:hidden w-full max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-6 flex-1 flex flex-col gap-9"
        >
          {/* Centered Identity Focal Point */}
          <div className="pt-2">{identityFocalBlock}</div>

          {/* Organic Bubble Constellation Grid with Hairline Icons */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
            {coreSections.map((item, idx) => {
              const meta = SECTION_META[item.id] || FALLBACK_SECTION_META;
              const { accent, style } = getBubbleSurfaceStyle(meta, colorMode);
              const countText = formatSectionCount(meta);
              const staggerOffset = idx % 2 === 1 ? "sm:translate-y-2.5" : "";

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  style={style}
                  className={`relative flex flex-col items-center justify-center min-h-[116px] rounded-[28px] border backdrop-blur-xl px-3 py-4 text-center transition-transform duration-200 active:scale-[0.97] hover:scale-[1.02] ${staggerOffset}`}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2.5 left-4 h-3 w-7 -rotate-[18deg] rounded-full opacity-60"
                    style={{
                      background:
                        colorMode === "dark"
                          ? "linear-gradient(180deg, rgba(255,255,255,0.25), transparent)"
                          : "linear-gradient(180deg, rgba(255,255,255,0.85), transparent)",
                    }}
                  />

                  <span style={{ color: accent }}>
                    <HairlineIcon name={item.id} size={22} strokeWidth={1.35} />
                  </span>

                  <span className="mt-2 text-sm font-semibold tracking-tight text-ink">
                    {item.label}
                  </span>

                  <span className="mt-0.5 text-[9px] uppercase tracking-[0.16em] font-medium text-ink-muted">
                    {meta.eyebrow}
                  </span>

                  {countText !== null ? (
                    <span className="mt-1.5 text-[10px] tabular-nums font-medium text-ink-muted/90">
                      {countText}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>

          {/* Swipeable & Paginated Starlight Friends Avatar Ribbon */}
          {activeBatchFriends.length > 0 ? (
            <div className="pt-4 border-t border-hairline">
              <div
                key={`mobile-batch-${safeBatchIndex}`}
                className={`flex items-start gap-3.5 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 ${
                  reducedMotion ? "" : "ani-show-fast"
                }`}
              >
                {activeBatchFriends.map((friend) => {
                  const safeUrl = safeHttpUrl(friend.url);
                  const inner = (
                    <div className="flex flex-col items-center w-16 shrink-0 group">
                      <div className="w-12 h-12 rounded-full p-[3px] border border-hairline bg-surface/80 backdrop-blur-md transition-transform duration-200 group-active:scale-95">
                        <ImageWithFallback
                          src={friend.avatar}
                          alt={friend.name}
                          fallbackText={friend.name}
                          className="h-full w-full rounded-full"
                        />
                      </div>
                      <span className="mt-1.5 text-[11px] text-ink-muted group-hover:text-ink truncate w-full text-center transition-colors">
                        {friend.name}
                      </span>
                    </div>
                  );

                  return safeUrl ? (
                    <a
                      key={friend.id}
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`访问星邻：${friend.name}`}
                      className="shrink-0"
                    >
                      {inner}
                    </a>
                  ) : (
                    <Link key={friend.id} href="/friends" className="shrink-0">
                      {inner}
                    </Link>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>

        {/* Sleek Hairline Orbital Controller Bar & Quiet Editorial Strip (Desktop & Mobile) */}
        <footer className="relative z-20 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pb-5 pt-2">
          <div className="flex flex-col items-center gap-3">
            {orbitalControllerBar}

            <div className="w-full flex flex-wrap items-center justify-between gap-3 border-t border-hairline/75 pt-3 text-xs text-ink-muted">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-theme/80" aria-hidden="true" />
                  <span className="tabular-nums">{coreSections.length} 个空间星域</span>
                </span>
                {friendCountDisplay > 0 ? (
                  <>
                    <span aria-hidden="true" className="text-hairline">
                      /
                    </span>
                    <span className="tabular-nums">
                      每轨至多 {ORBIT_BATCH_SIZE} 位星邻环绕
                    </span>
                  </>
                ) : null}
              </div>

              <div className="flex items-center gap-4">
                <Link
                  href="/about"
                  className="inline-flex items-center gap-1 hover:text-theme transition-colors"
                >
                  <span>空间自述</span>
                  <MiniArrowUpRight />
                </Link>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
