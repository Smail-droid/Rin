import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useLocation } from "wouter";
import { client } from "../app/runtime";
import { ImageWithFallback } from "../components/image-with-fallback";
import { useSiteConfig, type SidebarNavItemConfig } from "../hooks/useSiteConfig";
import { useColorMode, type ResolvedColorMode } from "../utils/darkModeUtils";
import { safeHttpUrl } from "../utils/url";
import type { FriendItem } from "./friends";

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
    subtitle: "长文随想与技术沉淀",
    tintLight: "rgba(96, 154, 214, 0.16)",
    tintDusk: "rgba(184, 118, 62, 0.16)",
    tintDark: "rgba(74, 148, 224, 0.22)",
    accentLight: "#2563a8",
    accentDusk: "#9a5219",
    accentDark: "#8cc4ff",
    sizePx: 124,
    countKey: "articles",
  },
  moments: {
    eyebrow: "MOMENTS",
    subtitle: "日常片羽与灵感微光",
    tintLight: "rgba(212, 126, 158, 0.16)",
    tintDusk: "rgba(196, 112, 102, 0.16)",
    tintDark: "rgba(214, 112, 156, 0.20)",
    accentLight: "#9d3560",
    accentDusk: "#9a463d",
    accentDark: "#f2a9c8",
    sizePx: 114,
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
    sizePx: 114,
  },
  music: {
    eyebrow: "LISTENING",
    subtitle: "黑胶唱片与静谧声景",
    tintLight: "rgba(154, 124, 206, 0.16)",
    tintDusk: "rgba(156, 118, 162, 0.16)",
    tintDark: "rgba(164, 124, 224, 0.22)",
    accentLight: "#5b3a99",
    accentDusk: "#6e4678",
    accentDark: "#cbb4f5",
    sizePx: 112,
  },
  timeline: {
    eyebrow: "CHRONICLE",
    subtitle: "以年为尺，回望足迹",
    tintLight: "rgba(198, 174, 104, 0.17)",
    tintDusk: "rgba(182, 148, 76, 0.18)",
    tintDark: "rgba(202, 168, 86, 0.20)",
    accentLight: "#7a5e18",
    accentDusk: "#7a5b16",
    accentDark: "#e6cf8e",
    sizePx: 106,
    countKey: "timeline",
  },
  hashtags: {
    eyebrow: "INDEX",
    subtitle: "主题星云与知识脉络",
    tintLight: "rgba(116, 178, 132, 0.16)",
    tintDusk: "rgba(120, 158, 108, 0.16)",
    tintDark: "rgba(96, 184, 124, 0.20)",
    accentLight: "#266b38",
    accentDusk: "#3e6935",
    accentDark: "#9fd9b0",
    sizePx: 104,
    countKey: "tags",
  },
  friends: {
    eyebrow: "STARLIGHT",
    subtitle: "同好星轨与数字花园",
    tintLight: "rgba(104, 176, 198, 0.16)",
    tintDusk: "rgba(116, 154, 156, 0.16)",
    tintDark: "rgba(92, 182, 204, 0.21)",
    accentLight: "#1e6378",
    accentDusk: "#356366",
    accentDark: "#9cdce8",
    sizePx: 110,
    countKey: "friends",
  },
  about: {
    eyebrow: "ABOUT",
    subtitle: "关于站长与空间自白",
    tintLight: "rgba(134, 146, 166, 0.16)",
    tintDusk: "rgba(154, 134, 114, 0.16)",
    tintDark: "rgba(148, 162, 184, 0.20)",
    accentLight: "#3f4c63",
    accentDusk: "#68523d",
    accentDark: "#c5d0e0",
    sizePx: 104,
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
  sizePx: 106,
};

interface OrbitCoord {
  x: number;
  y: number;
  depth: number;
  floatVariant: "a" | "b";
  delaySec: number;
}

const DESKTOP_CORE_SLOTS: OrbitCoord[] = [
  { x: 22, y: 23, depth: 0.9, floatVariant: "a", delaySec: 0 },
  { x: 78, y: 23, depth: 0.85, floatVariant: "b", delaySec: 0.9 },
  { x: 15, y: 50, depth: 1.0, floatVariant: "b", delaySec: 1.7 },
  { x: 85, y: 50, depth: 0.95, floatVariant: "a", delaySec: 0.5 },
  { x: 23, y: 77, depth: 0.8, floatVariant: "a", delaySec: 2.2 },
  { x: 41, y: 82, depth: 0.72, floatVariant: "b", delaySec: 1.3 },
  { x: 59, y: 82, depth: 0.75, floatVariant: "a", delaySec: 2.8 },
  { x: 77, y: 77, depth: 0.82, floatVariant: "b", delaySec: 0.3 },
];

interface SatelliteSlot extends OrbitCoord {
  sizePx: number;
}

const DESKTOP_FRIEND_SLOTS: SatelliteSlot[] = [
  { x: 37, y: 11, depth: 0.52, floatVariant: "a", delaySec: 0.4, sizePx: 44 },
  { x: 50, y: 9, depth: 0.45, floatVariant: "b", delaySec: 1.6, sizePx: 42 },
  { x: 63, y: 11, depth: 0.55, floatVariant: "a", delaySec: 2.3, sizePx: 44 },
  { x: 10, y: 15, depth: 0.62, floatVariant: "b", delaySec: 0.8, sizePx: 40 },
  { x: 90, y: 15, depth: 0.6, floatVariant: "a", delaySec: 1.9, sizePx: 40 },
  { x: 7, y: 34, depth: 0.66, floatVariant: "a", delaySec: 2.7, sizePx: 42 },
  { x: 93, y: 34, depth: 0.64, floatVariant: "b", delaySec: 0.2, sizePx: 42 },
  { x: 7, y: 66, depth: 0.58, floatVariant: "b", delaySec: 1.1, sizePx: 40 },
  { x: 93, y: 66, depth: 0.6, floatVariant: "a", delaySec: 2.1, sizePx: 40 },
  { x: 11, y: 86, depth: 0.5, floatVariant: "a", delaySec: 0.6, sizePx: 38 },
  { x: 89, y: 86, depth: 0.5, floatVariant: "b", delaySec: 1.4, sizePx: 38 },
  { x: 31, y: 92, depth: 0.46, floatVariant: "b", delaySec: 2.5, sizePx: 38 },
  { x: 69, y: 92, depth: 0.48, floatVariant: "a", delaySec: 0.9, sizePx: 38 },
  { x: 50, y: 93, depth: 0.42, floatVariant: "b", delaySec: 1.8, sizePx: 40 },
  { x: 29, y: 62, depth: 0.56, floatVariant: "a", delaySec: 1.2, sizePx: 42 },
  { x: 71, y: 62, depth: 0.56, floatVariant: "b", delaySec: 2.4, sizePx: 42 },
];

interface LiveHubStats {
  articles?: number;
  moments?: string;
  tags?: number;
  friends?: number;
  timeline?: number;
}

function getCoreOrbitCoord(index: number, total: number): OrbitCoord {
  if (total <= DESKTOP_CORE_SLOTS.length) {
    return DESKTOP_CORE_SLOTS[index];
  }
  const angle = (index / total) * Math.PI * 2 - Math.PI * 0.75;
  const x = 50 + Math.cos(angle) * 35;
  const y = 50 + Math.sin(angle) * 34;
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    depth: 0.72 + (index % 3) * 0.1,
    floatVariant: index % 2 === 0 ? "a" : "b",
    delaySec: (index * 0.6) % 3,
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
        background: `radial-gradient(125% 125% at 28% 22%, rgba(255, 253, 248, 0.88) 0%, rgba(255, 250, 240, 0.36) 40%, transparent 66%), radial-gradient(95% 95% at 74% 80%, ${tint} 0%, rgba(250, 244, 232, 0.72) 72%)`,
        borderColor: "rgba(184, 158, 122, 0.36)",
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
      ? ((raw as { friend_list: FriendItem[] }).friend_list)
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

  const satelliteFriends = useMemo(() => friends.slice(0, 16), [friends]);

  const handleStageMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (reducedMotion || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      const clampedX = Math.max(-10, Math.min(10, nx * 10));
      const clampedY = Math.max(-10, Math.min(10, ny * 10));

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

  const identityFocalBlock = (
    <div className="flex flex-col items-center text-center">
      <div
        className="relative p-1.5 rounded-full border border-hairline bg-surface/70 backdrop-blur-md transition-transform duration-500 hover:scale-[1.03]"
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
          className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-full border border-hairline"
        />
      </div>

      <p className="mt-4 text-[10px] uppercase tracking-[0.26em] font-medium text-ink-muted">
        CONSTELLATION GALLERY
      </p>

      <h1 className="rin-page-title mt-1.5 text-2xl sm:text-[2rem] leading-tight font-bold tracking-tight text-ink">
        {siteConfig.name}
      </h1>

      <p className="mt-2 max-w-[310px] sm:max-w-[360px] text-xs sm:text-[13px] leading-relaxed text-ink-muted">
        {siteConfig.description}
      </p>

      <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
        {searchOpen ? (
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-1.5 rounded-full border border-hairline bg-surface/90 backdrop-blur-md pl-3 pr-1.5 py-1 shadow-xs"
          >
            <i className="ri-search-line text-xs text-ink-muted" aria-hidden="true" />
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
              placeholder="检索文章或关键词..."
              className="w-36 sm:w-44 bg-transparent text-xs text-ink placeholder:text-ink-muted/70 outline-none"
              aria-label="搜索全站内容"
            />
            <button
              type="submit"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-theme text-white text-xs hover:bg-theme-hover transition-colors"
              aria-label="执行搜索"
            >
              <i className="ri-arrow-right-line" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:text-ink transition-colors"
              aria-label="关闭搜索"
            >
              <i className="ri-close-line text-xs" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface/75 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:border-theme/40 transition-colors"
          >
            <i className="ri-search-line text-xs" aria-hidden="true" />
            <span>探索检索</span>
          </button>
        )}

        <Link
          href="/articles"
          className="inline-flex items-center gap-1.5 rounded-full border border-theme/25 bg-theme/[0.09] hover:bg-theme/[0.15] px-3.5 py-1.5 text-xs font-medium text-theme transition-colors"
        >
          <span>进入文章归档</span>
          <i className="ri-arrow-right-up-line text-xs" aria-hidden="true" />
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

      <div className="relative min-h-[calc(100vh-4rem)] w-full overflow-hidden flex flex-col justify-between bg-canvas text-ink">
        {/* Multi-layer Atmospheric Depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={atmosphericLayerStyle}
        />

        {/* Subtle Geometric Orbital Hairlines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 860"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <g
            fill="none"
            stroke="rgb(var(--rin-ink-rgb))"
            strokeOpacity={colorMode === "dark" ? 0.08 : 0.065}
            strokeWidth="1"
          >
            <ellipse cx="720" cy="415" rx="235" ry="175" />
            <ellipse
              cx="720"
              cy="415"
              rx="430"
              ry="295"
              strokeDasharray="3 7"
            />
            <ellipse cx="720" cy="415" rx="615" ry="382" />
            <line x1="720" y1="16" x2="720" y2="54" />
            <line x1="720" y1="776" x2="720" y2="814" />
            <line x1="56" y1="415" x2="94" y2="415" />
            <line x1="1346" y1="415" x2="1384" y2="415" />
          </g>
          <g
            fill="none"
            stroke="rgb(var(--theme-rgb))"
            strokeOpacity={colorMode === "dark" ? 0.12 : 0.08}
            strokeWidth="1"
          >
            <path d="M 240 120 Q 720 40 1200 120" strokeDasharray="2 9" />
            <path d="M 240 720 Q 720 800 1200 720" strokeDasharray="2 9" />
          </g>
        </svg>

        {/* ============================================================
            Desktop Spatial Star-Bubble Constellation (lg+)
            ============================================================ */}
        <section
          ref={stageRef}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={handleStageMouseLeave}
          aria-label="星廊气泡导航空间"
          className="relative z-10 hidden lg:block w-full max-w-[1360px] mx-auto flex-1 min-h-[640px] h-[calc(100vh-7.5rem)] max-h-[820px]"
          style={
            {
              "--hub-px": "0px",
              "--hub-py": "0px",
            } as React.CSSProperties
          }
        >
          {/* Center Identity Focal Point */}
          <div
            className="absolute left-1/2 top-[47%] -translate-x-1/2 -translate-y-1/2 z-20 px-4"
            style={{
              transform: reducedMotion
                ? "translate(-50%, -50%)"
                : "translate3d(calc(-50% + var(--hub-px, 0px) * -0.22), calc(-50% + var(--hub-py, 0px) * -0.22), 0)",
              transition: "transform 0.38s cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            {identityFocalBlock}
          </div>

          {/* Interactive Core Section Bubbles */}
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
                className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                  isHovered ? "z-30" : "z-20"
                }`}
                style={{
                  left: `${coord.x}%`,
                  top: `${coord.y}%`,
                }}
              >
                <div
                  style={{
                    transform: reducedMotion
                      ? undefined
                      : `translate3d(calc(var(--hub-px, 0px) * ${coord.depth}), calc(var(--hub-py, 0px) * ${coord.depth}), 0)`,
                    transition: "transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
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
                          className="pointer-events-none absolute top-2.5 left-4 h-4 w-8 -rotate-[24deg] rounded-full opacity-70"
                          style={{
                            background:
                              colorMode === "dark"
                                ? "linear-gradient(180deg, rgba(255,255,255,0.28), transparent)"
                                : "linear-gradient(180deg, rgba(255,255,255,0.88), transparent)",
                          }}
                        />

                        <i
                          className={`${item.icon || "ri-compass-3-line"} text-[1.25rem] leading-none transition-transform duration-300 group-hover:-translate-y-0.5`}
                          style={{ color: accent }}
                          aria-hidden="true"
                        />

                        <span className="mt-1.5 text-[14px] font-semibold tracking-tight text-ink leading-none">
                          {item.label}
                        </span>

                        <span className="mt-1 text-[9px] uppercase tracking-[0.18em] font-medium text-ink-muted leading-none">
                          {meta.eyebrow}
                        </span>

                        {countText !== null ? (
                          <span className="mt-1.5 text-[10px] font-medium tabular-nums text-ink-muted/90 leading-none">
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
                        <div className="flex items-center gap-2 text-[11px] text-ink">
                          <span>{meta.subtitle}</span>
                          <i
                            className="ri-arrow-right-up-line text-[11px] text-theme"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Orbiting Starlight Friends Satellite Bubbles */}
          {satelliteFriends.map((friend, idx) => {
            const slot = DESKTOP_FRIEND_SLOTS[idx];
            if (!slot) return null;
            const safeUrl = safeHttpUrl(friend.url);
            const host = getFriendHost(friend.url);
            const isHovered = hoveredFriendId === friend.id;
            const tooltipAbove = slot.y > 68;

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
                className="relative rounded-full p-[3px] border border-hairline bg-surface/75 backdrop-blur-md transition-all duration-300 group-hover:scale-[1.14] group-hover:border-theme/50 group-focus-visible:scale-[1.14]"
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
                key={friend.id}
                className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                  isHovered ? "z-40" : "z-10"
                }`}
                style={{
                  left: `${slot.x}%`,
                  top: `${slot.y}%`,
                }}
              >
                <div
                  style={{
                    transform: reducedMotion
                      ? undefined
                      : `translate3d(calc(var(--hub-px, 0px) * ${slot.depth}), calc(var(--hub-py, 0px) * ${slot.depth}), 0)`,
                    transition: "transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                >
                  <div
                    className={
                      reducedMotion
                        ? ""
                        : slot.floatVariant === "a"
                          ? "animate-bubble-float-a"
                          : "animate-bubble-float-b"
                    }
                    style={{
                      animationDelay: reducedMotion ? undefined : `${slot.delaySec}s`,
                    }}
                  >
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
                          aria-label={`访问星廊友邻：${friend.name}`}
                          onFocus={() => setHoveredFriendId(friend.id)}
                          onBlur={() =>
                            setHoveredFriendId((prev) => (prev === friend.id ? null : prev))
                          }
                          className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
                        >
                          {avatarCircle}
                        </a>
                      ) : (
                        <Link
                          href="/friends"
                          aria-label={`查看星廊友邻：${friend.name}`}
                          className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
                        >
                          {avatarCircle}
                        </Link>
                      )}

                      {/* Floating Friend Glass Label */}
                      <div
                        role="tooltip"
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 w-max max-w-[210px] rounded-xl border border-hairline bg-elevated/95 backdrop-blur-md px-3 py-2 shadow-lg transition-all duration-200 ${
                          tooltipAbove ? "bottom-full mb-2.5" : "top-full mt-2.5"
                        } ${
                          isHovered
                            ? "opacity-100 translate-y-0"
                            : tooltipAbove
                              ? "opacity-0 translate-y-1.5"
                              : "opacity-0 -translate-y-1.5"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink truncate">
                            {friend.name}
                          </span>
                          <i
                            className="ri-external-link-line text-[10px] text-ink-muted shrink-0"
                            aria-hidden="true"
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

          {/* Organic Bubble Constellation Grid */}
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

                  <i
                    className={`${item.icon || "ri-compass-3-line"} text-xl leading-none`}
                    style={{ color: accent }}
                    aria-hidden="true"
                  />

                  <span className="mt-2 text-sm font-semibold tracking-tight text-ink">
                    {item.label}
                  </span>

                  <span className="mt-0.5 text-[9px] uppercase tracking-[0.18em] font-medium text-ink-muted">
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

          {/* Horizontal Swipeable Starlight Friends Bubble Ribbon */}
          {satelliteFriends.length > 0 ? (
            <div className="pt-2 border-t border-hairline">
              <div className="flex items-center justify-between mb-3.5">
                <div className="flex items-center gap-2">
                  <i className="ri-compass-3-line text-sm text-theme" aria-hidden="true" />
                  <span className="text-xs font-semibold tracking-tight text-ink">
                    星廊友邻星轨
                  </span>
                  <span className="text-[11px] tabular-nums text-ink-muted">
                    {stats.friends ?? satelliteFriends.length}
                  </span>
                </div>
                <Link
                  href="/friends"
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-theme transition-colors"
                >
                  <span>全部友邻</span>
                  <i className="ri-arrow-right-line text-xs" aria-hidden="true" />
                </Link>
              </div>

              <div className="flex items-start gap-3.5 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
                {satelliteFriends.map((friend) => {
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
                      aria-label={`访问星廊友邻：${friend.name}`}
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

        {/* Quiet Editorial Constellation Footer Strip */}
        <footer className="relative z-10 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pb-5 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline/75 pt-3.5 text-xs text-ink-muted">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-theme/80" aria-hidden="true" />
                <span>{coreSections.length} 个空间星域</span>
              </span>
              {typeof stats.friends === "number" && stats.friends > 0 ? (
                <>
                  <span aria-hidden="true" className="text-hairline">
                    /
                  </span>
                  <span className="tabular-nums">{stats.friends} 位星廊友邻在线环绕</span>
                </>
              ) : null}
            </div>

            <div className="flex items-center gap-4">
              <Link
                href="/friends"
                className="inline-flex items-center gap-1 hover:text-theme transition-colors"
              >
                <span>全部星廊友邻</span>
                <i className="ri-arrow-right-line text-xs" aria-hidden="true" />
              </Link>
              <Link
                href="/about"
                className="inline-flex items-center gap-1 hover:text-theme transition-colors"
              >
                <span>关于空间</span>
                <i className="ri-arrow-right-up-line text-xs" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
