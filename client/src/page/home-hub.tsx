import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import { client } from "../app/runtime";
import { HairlineIcon, resolveHairlineIconName } from "../components/hairline-icons";
import { ImageWithFallback } from "../components/image-with-fallback";
import { useSiteConfig, type SidebarNavItemConfig } from "../hooks/useSiteConfig";
import { useColorMode, type ResolvedColorMode } from "../utils/darkModeUtils";
import { safeHttpUrl } from "../utils/url";
import type { FriendItem } from "./friends";

const INNER_ORBIT_SIZE = 8;
const OUTER_ORBIT_SIZE = 16;
const ORBIT_BATCH_SIZE = INNER_ORBIT_SIZE + OUTER_ORBIT_SIZE;
const ORBIT_AUTO_ROTATE_MS = 14_000;
const INNER_ORBIT_DURATION = "108s";
const OUTER_ORBIT_DURATION = "148s";
const CELESTIAL_SVG_DURATION = "180s";

const INNER_FRIEND_AVATAR_PX = 34;
const OUTER_FRIEND_AVATAR_PX = 26;

type BubbleWashTone = "primary" | "secondary" | "blend" | "neutral";

interface SectionVisualMeta {
  washTone: BubbleWashTone;
  sizePx: number;
  countKey?: "articles" | "moments" | "tags" | "friends" | "timeline";
}

const SECTION_META: Record<string, SectionVisualMeta> = {
  articles: {
    washTone: "primary",
    sizePx: 94,
    countKey: "articles",
  },
  moments: {
    washTone: "secondary",
    sizePx: 90,
    countKey: "moments",
  },
  gallery: {
    washTone: "blend",
    sizePx: 90,
  },
  music: {
    washTone: "primary",
    sizePx: 88,
  },
  timeline: {
    washTone: "neutral",
    sizePx: 86,
    countKey: "timeline",
  },
  hashtags: {
    washTone: "secondary",
    sizePx: 86,
    countKey: "tags",
  },
  friends: {
    washTone: "blend",
    sizePx: 90,
    countKey: "friends",
  },
  about: {
    washTone: "neutral",
    sizePx: 86,
  },
};

const FALLBACK_SECTION_META: SectionVisualMeta = {
  washTone: "neutral",
  sizePx: 88,
};

interface OrbitCoord {
  x: number;
  y: number;
  floatVariant: "a" | "b";
  delaySec: number;
}

interface RingCoord {
  x: number;
  y: number;
}

interface HoveredFriendState {
  id: number;
  ring: "inner" | "outer";
}

interface LiveHubStats {
  articles?: number;
  moments?: string;
  tags?: number;
  friends?: number;
  timeline?: number;
}

/**
 * Compute symmetrical inner-constellation coordinates for core navigation bubbles.
 * Offset by -112.5deg for 8 items so bubbles frame the center identity without
 * sitting directly on the vertical avatar axis or horizontal title midline.
 */
function getCoreOrbitCoord(index: number, total: number): OrbitCoord {
  const safeTotal = Math.max(1, total);
  const startAngle = safeTotal === 8 ? -Math.PI * 0.625 : -Math.PI * 0.5;
  const angle = startAngle + (index / safeTotal) * Math.PI * 2;
  const radiusPct = 28.5;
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
 * Compute evenly spaced satellite coordinates along a circular orbital track.
 * Radius = 50% keeps each node dead-center on its orbital container circumference.
 */
function getRingOrbitCoord(index: number, total: number, angleOffset = 0): RingCoord {
  const safeTotal = Math.max(1, total);
  const angle = (index / safeTotal) * Math.PI * 2 - Math.PI / 2 + angleOffset;
  const x = 50 + Math.cos(angle) * 50;
  const y = 50 + Math.sin(angle) * 50;
  return {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
  };
}

function getBubbleSurfaceStyle(meta: SectionVisualMeta, mode: ResolvedColorMode) {
  const isDark = mode === "dark";
  const isDusk = mode === "dusk";

  const accentMap: Record<BubbleWashTone, string> = {
    primary: "rgb(var(--theme-rgb))",
    secondary: "rgb(var(--theme-hover-rgb))",
    blend: "rgb(var(--theme-active-rgb))",
    neutral: isDark ? "rgb(var(--rin-ink-rgb) / 0.86)" : "rgb(var(--rin-ink-rgb) / 0.78)",
  };

  const washMap: Record<BubbleWashTone, string> = {
    primary: isDark
      ? "rgb(var(--theme-rgb) / 0.22)"
      : isDusk
        ? "rgb(var(--theme-rgb) / 0.14)"
        : "rgb(var(--theme-rgb) / 0.12)",
    secondary: isDark
      ? "rgb(var(--theme-secondary-rgb) / 0.2)"
      : isDusk
        ? "rgb(var(--theme-secondary-rgb) / 0.18)"
        : "rgb(var(--theme-secondary-rgb) / 0.15)",
    blend: isDark
      ? "rgb(var(--theme-rgb) / 0.16)"
      : isDusk
        ? "rgb(var(--theme-secondary-rgb) / 0.15)"
        : "rgb(var(--theme-rgb) / 0.1)",
    neutral: isDark
      ? "rgb(var(--rin-ink-rgb) / 0.1)"
      : isDusk
        ? "rgb(var(--rin-ink-rgb) / 0.06)"
        : "rgb(var(--rin-ink-rgb) / 0.05)",
  };

  const wash = washMap[meta.washTone];
  const accent = accentMap[meta.washTone];

  if (isDark) {
    return {
      accent,
      style: {
        background: `radial-gradient(125% 125% at 28% 22%, rgb(var(--rin-ink-rgb) / 0.12) 0%, rgb(var(--rin-ink-rgb) / 0.03) 38%, transparent 64%), radial-gradient(95% 95% at 74% 80%, ${wash} 0%, rgb(var(--rin-surface-rgb) / 0.72) 72%)`,
        borderColor: "rgb(var(--rin-hairline-rgb) / 0.85)",
        boxShadow:
          "inset 0 1px 1px rgb(var(--rin-ink-rgb) / 0.12), inset 0 -10px 20px rgb(var(--rin-canvas-rgb) / 0.5), 0 14px 34px -16px rgb(var(--rin-canvas-rgb) / 0.85)",
      },
    };
  }

  if (isDusk) {
    return {
      accent,
      style: {
        background: `radial-gradient(125% 125% at 28% 22%, rgb(var(--rin-elevated-rgb) / 0.88) 0%, rgb(var(--rin-elevated-rgb) / 0.36) 40%, transparent 66%), radial-gradient(95% 95% at 74% 80%, ${wash} 0%, rgb(var(--rin-surface-rgb) / 0.76) 72%)`,
        borderColor: "rgb(var(--rin-hairline-rgb) / 0.9)",
        boxShadow:
          "inset 0 1.5px 1.5px rgb(var(--rin-elevated-rgb) / 0.92), inset 0 -8px 18px rgb(var(--rin-ink-rgb) / 0.04), 0 14px 30px -16px rgb(var(--rin-ink-rgb) / 0.16)",
      },
    };
  }

  return {
    accent,
    style: {
      background: `radial-gradient(125% 125% at 28% 22%, rgb(var(--rin-elevated-rgb) / 0.94) 0%, rgb(var(--rin-elevated-rgb) / 0.42) 42%, transparent 66%), radial-gradient(95% 95% at 74% 80%, ${wash} 0%, rgb(var(--rin-surface-rgb) / 0.76) 72%)`,
      borderColor: "rgb(var(--rin-hairline-rgb) / 0.85)",
      boxShadow:
        "inset 0 1.5px 1.5px rgb(var(--rin-elevated-rgb) / 0.96), inset 0 -8px 18px rgb(var(--rin-ink-rgb) / 0.03), 0 14px 32px -16px rgb(var(--rin-ink-rgb) / 0.12)",
    },
  };
}

function getFriendHost(url: string): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch (err) {
    void err;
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

export function HomeHubPage() {
  const siteConfig = useSiteConfig();
  const colorMode = useColorMode();

  const [stats, setStats] = useState<LiveHubStats>({});
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hoveredFriend, setHoveredFriend] = useState<HoveredFriendState | null>(null);
  const [batchIndex, setBatchIndex] = useState(0);
  const [isStageHovered, setIsStageHovered] = useState(false);
  const [isFocusPaused, setIsFocusPaused] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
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
  const isOrbitAutoPaused = isStageHovered || isFocusPaused || reducedMotion;

  useEffect(() => {
    if (batchIndex >= totalBatches) {
      setBatchIndex(0);
    }
  }, [batchIndex, totalBatches]);

  useEffect(() => {
    if (totalBatches <= 1 || isOrbitAutoPaused) return;
    const timer = window.setInterval(() => {
      setBatchIndex((prev) => (prev + 1) % totalBatches);
    }, ORBIT_AUTO_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [totalBatches, isOrbitAutoPaused]);

  const activeBatchFriends = useMemo(() => {
    const start = safeBatchIndex * ORBIT_BATCH_SIZE;
    return friends.slice(start, start + ORBIT_BATCH_SIZE);
  }, [friends, safeBatchIndex]);

  const innerRingFriends = useMemo(
    () => activeBatchFriends.slice(0, INNER_ORBIT_SIZE),
    [activeBatchFriends]
  );

  const outerRingFriends = useMemo(
    () => activeBatchFriends.slice(INNER_ORBIT_SIZE, ORBIT_BATCH_SIZE),
    [activeBatchFriends]
  );

  const handlePrevBatch = useCallback(() => {
    setBatchIndex((prev) => (prev - 1 + totalBatches) % totalBatches);
  }, [totalBatches]);

  const handleNextBatch = useCallback(() => {
    setBatchIndex((prev) => (prev + 1) % totalBatches);
  }, [totalBatches]);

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
    setHoveredFriend(null);
    if (!stageRef.current) return;
    stageRef.current.style.setProperty("--hub-px", "0px");
    stageRef.current.style.setProperty("--hub-py", "0px");
  }, []);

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
          "radial-gradient(52% 48% at 22% 24%, rgb(var(--theme-rgb) / 0.14) 0%, transparent 72%), radial-gradient(48% 44% at 80% 74%, rgb(var(--theme-secondary-rgb) / 0.1) 0%, transparent 72%), radial-gradient(42% 38% at 50% 48%, rgb(var(--rin-elevated-rgb) / 0.18) 0%, transparent 70%)",
      };
    }
    if (colorMode === "dusk") {
      return {
        backgroundImage:
          "radial-gradient(56% 52% at 24% 22%, rgb(var(--theme-secondary-rgb) / 0.16) 0%, transparent 72%), radial-gradient(50% 46% at 80% 76%, rgb(var(--theme-rgb) / 0.1) 0%, transparent 74%), radial-gradient(44% 40% at 50% 48%, rgb(var(--rin-elevated-rgb) / 0.55) 0%, transparent 70%)",
      };
    }
    return {
      backgroundImage:
        "radial-gradient(54% 48% at 20% 20%, rgb(var(--theme-rgb) / 0.09) 0%, transparent 72%), radial-gradient(50% 46% at 82% 78%, rgb(var(--theme-secondary-rgb) / 0.1) 0%, transparent 74%), radial-gradient(46% 42% at 50% 48%, rgb(var(--rin-elevated-rgb) / 0.72) 0%, transparent 70%)",
    };
  }, [colorMode]);

  const focusPauseStyle: React.CSSProperties | undefined = isFocusPaused
    ? { animationPlayState: "paused" }
    : undefined;

  const renderFriendSatellite = (
    friend: FriendItem,
    idx: number,
    total: number,
    ring: "inner" | "outer"
  ) => {
    const isInner = ring === "inner";
    const avatarPx = isInner ? INNER_FRIEND_AVATAR_PX : OUTER_FRIEND_AVATAR_PX;
    const duration = isInner ? INNER_ORBIT_DURATION : OUTER_ORBIT_DURATION;
    const counterClass = isInner ? "galaxy-orbit-counter-spin" : "galaxy-orbit-spin";
    const angleOffset = isInner ? 0 : Math.PI / Math.max(4, total);
    const slot = getRingOrbitCoord(idx, total, angleOffset);
    const safeUrl = safeHttpUrl(friend.url);
    const host = getFriendHost(friend.url);
    const isHovered = hoveredFriend?.id === friend.id && hoveredFriend.ring === ring;

    const avatarCircle = (
      <div
        style={{
          width: `${avatarPx}px`,
          height: `${avatarPx}px`,
          boxShadow:
            colorMode === "dark"
              ? "inset 0 1px 1px rgb(var(--rin-ink-rgb) / 0.16), 0 8px 20px -8px rgb(var(--rin-canvas-rgb) / 0.85)"
              : "inset 0 1px 1px rgb(var(--rin-elevated-rgb) / 0.9), 0 8px 18px -10px rgb(var(--rin-ink-rgb) / 0.18)",
        }}
        className="relative rounded-full p-[2px] border border-hairline bg-surface/80 backdrop-blur-md transition-all duration-300 group-hover:scale-[1.18] group-hover:border-theme/60 group-focus-visible:scale-[1.18]"
      >
        <ImageWithFallback
          src={friend.avatar}
          alt={friend.name}
          fallbackText={friend.name}
          className="h-full w-full rounded-full"
        />
      </div>
    );

    const handleEnter = () => setHoveredFriend({ id: friend.id, ring });
    const handleLeave = () =>
      setHoveredFriend((prev) => (prev?.id === friend.id && prev.ring === ring ? null : prev));
    const handleFocus = () => {
      setIsFocusPaused(true);
      setHoveredFriend({ id: friend.id, ring });
    };
    const handleBlur = () => {
      setIsFocusPaused(false);
      setHoveredFriend((prev) => (prev?.id === friend.id && prev.ring === ring ? null : prev));
    };

    return (
      <div
        key={`${safeBatchIndex}-${ring}-${friend.id}`}
        className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 ${
          isHovered ? "z-50" : "z-10"
        }`}
        style={{
          left: `${slot.x}%`,
          top: `${slot.y}%`,
        }}
      >
        {/* Counter-spinning wrapper keeps satellite avatar and hover card upright */}
        <div
          className={reducedMotion ? "" : counterClass}
          style={
            reducedMotion
              ? undefined
              : {
                  animationDuration: duration,
                  ...focusPauseStyle,
                }
          }
        >
          <div className={reducedMotion ? "" : "ani-show-fast"}>
            <div
              className="relative group"
              onMouseEnter={handleEnter}
              onMouseLeave={handleLeave}
            >
              {safeUrl ? (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`访问星邻：${friend.name}`}
                  onFocus={handleFocus}
                  onBlur={handleBlur}
                  className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
                >
                  {avatarCircle}
                </a>
              ) : (
                <Link
                  href="/friends"
                  aria-label={`查看星邻：${friend.name}`}
                  onFocus={handleFocus}
                  onBlur={handleBlur}
                  className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
                >
                  {avatarCircle}
                </Link>
              )}

              {/* Upright Floating Friend Glass Label */}
              <div
                role="tooltip"
                className={`pointer-events-none absolute left-1/2 bottom-full mb-2.5 -translate-x-1/2 w-max max-w-[200px] rounded-xl border border-hairline bg-elevated/95 backdrop-blur-md px-3 py-2 shadow-lg transition-all duration-200 ${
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
  };

  const identityFocalBlock = (
    <div className="flex flex-col items-center text-center">
      <div
        className="relative p-1.5 rounded-full border border-hairline bg-surface/75 backdrop-blur-md transition-transform duration-500 hover:scale-[1.03]"
        style={{
          boxShadow:
            colorMode === "dark"
              ? "0 0 0 1px rgb(var(--rin-ink-rgb) / 0.06), 0 18px 40px -16px rgb(var(--rin-canvas-rgb) / 0.85)"
              : "0 0 0 1px rgb(var(--rin-elevated-rgb) / 0.75), 0 18px 36px -18px rgb(var(--rin-ink-rgb) / 0.16)",
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2.5 rounded-full border border-hairline/60"
        />
        <ImageWithFallback
          src={siteConfig.avatar}
          alt={siteConfig.name}
          fallbackText={siteConfig.name}
          className="w-16 h-16 sm:w-[68px] sm:h-[68px] rounded-full border border-hairline"
        />
      </div>

      <h1 className="rin-page-title mt-3.5 text-xl sm:text-[1.65rem] leading-tight font-bold tracking-tight text-ink">
        {siteConfig.name}
      </h1>

      {siteConfig.description ? (
        <p className="mt-1.5 max-w-[200px] sm:max-w-[230px] text-xs leading-relaxed text-ink-muted line-clamp-2">
          {siteConfig.description}
        </p>
      ) : null}
    </div>
  );

  const quietBatchPager =
    totalBatches > 1 ? (
      <nav
        aria-label="星邻轮换"
        className="inline-flex items-center justify-center gap-3 text-[11px] text-ink-muted/60 select-none"
      >
        <button
          type="button"
          onClick={handlePrevBatch}
          aria-label="上一组星邻"
          className="p-1 text-ink-muted/60 hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-theme/50 rounded"
        >
          <HairlineIcon name="chevronLeft" size={14} strokeWidth={1.35} />
        </button>

        <span className="tabular-nums tracking-wider">
          {safeBatchIndex + 1} / {totalBatches}
        </span>

        <button
          type="button"
          onClick={handleNextBatch}
          aria-label="下一组星邻"
          className="p-1 text-ink-muted/60 hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-theme/50 rounded"
        >
          <HairlineIcon name="chevronRight" size={14} strokeWidth={1.35} />
        </button>
      </nav>
    ) : null;

  return (
    <>
      <Helmet>
        <title>{siteConfig.name}</title>
        <meta name="description" content={siteConfig.description} />
      </Helmet>

      <div className="relative min-h-[calc(100vh-4rem)] w-full overflow-x-clip flex flex-col justify-center bg-canvas text-ink">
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
            strokeOpacity={colorMode === "dark" ? 0.1 : 0.07}
            strokeWidth="1"
          >
            <path d="M 220 96 Q 720 26 1220 96" strokeDasharray="2 10" />
            <path d="M 220 764 Q 720 834 1220 764" strokeDasharray="2 10" />
          </g>
        </svg>

        {/* ============================================================
            Desktop Living Dual-Ring Rotating Star-Galaxy Hub (lg+)
            ============================================================ */}
        <section
          ref={stageRef}
          onMouseEnter={handleStageMouseEnter}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={handleStageMouseLeave}
          aria-label="星廊双圈自转星系"
          className="galaxy-orbit-group relative z-10 hidden lg:flex flex-col items-center justify-center w-full max-w-[1360px] mx-auto flex-1 min-h-[700px] xl:min-h-[780px] py-10"
          style={
            {
              "--hub-px": "0px",
              "--hub-py": "0px",
            } as React.CSSProperties
          }
        >
          {/* Whole Constellation Parallax Wrapper (±8px clamped) */}
          <div
            className="relative flex items-center justify-center w-[620px] h-[620px] xl:w-[700px] xl:h-[700px]"
            style={{
              transform: reducedMotion
                ? undefined
                : "translate3d(var(--hub-px, 0px), var(--hub-py, 0px), 0)",
              transition: "transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            {/* Concentric Celestial Hairline Tracks (aligned to 28.5%, 41%, 50% radii) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <svg
                viewBox="0 0 800 800"
                className={`h-full w-full overflow-visible ${
                  reducedMotion ? "" : "galaxy-orbit-spin"
                }`}
                style={
                  reducedMotion
                    ? undefined
                    : {
                        animationDuration: CELESTIAL_SVG_DURATION,
                        ...focusPauseStyle,
                      }
                }
              >
                <g
                  fill="none"
                  stroke="rgb(var(--rin-ink-rgb))"
                  strokeOpacity={colorMode === "dark" ? 0.11 : 0.08}
                  strokeWidth="1"
                >
                  {/* Core navigation orbit (28.5% -> r=228) */}
                  <circle cx="400" cy="400" r="228" strokeDasharray="2 7" />
                  {/* Inner friends ring orbit (41% -> r=328) */}
                  <circle cx="400" cy="400" r="328" />
                  {/* Outer friends ring orbit (50% -> r=400) */}
                  <circle cx="400" cy="400" r="400" strokeDasharray="2 9" />
                </g>

                <g
                  fill="none"
                  stroke="rgb(var(--theme-rgb))"
                  strokeOpacity={colorMode === "dark" ? 0.22 : 0.15}
                  strokeWidth="1"
                >
                  <path d="M 400 -24 A 424 424 0 0 1 612 33" />
                  <path d="M 400 824 A 424 424 0 0 1 188 767" />
                  <line x1="400" y1="-30" x2="400" y2="-16" />
                  <line x1="400" y1="816" x2="400" y2="830" />
                  <line x1="-30" y1="400" x2="-16" y2="400" />
                  <line x1="816" y1="400" x2="830" y2="400" />
                </g>

                <g
                  fill="rgb(var(--theme-rgb))"
                  fillOpacity={colorMode === "dark" ? 0.4 : 0.28}
                >
                  <circle cx="400" cy="72" r="2" />
                  <circle cx="728" cy="400" r="1.8" />
                  <circle cx="400" cy="728" r="2" />
                  <circle cx="72" cy="400" r="1.8" />
                </g>
              </svg>
            </div>

            {/* Center Pure Identity Focal Point (subtle counter-parallax depth) */}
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

            {/* Core Navigation Star-Bubbles (Inner Constellation Ring) */}
            <div className="pointer-events-none absolute inset-0 z-20">
              {coreSections.map((item, idx) => {
                const meta = SECTION_META[item.id] || FALLBACK_SECTION_META;
                const coord = getCoreOrbitCoord(idx, coreSections.length);
                const { accent, style } = getBubbleSurfaceStyle(meta, colorMode);
                const countText = formatSectionCount(meta);
                const iconName = resolveHairlineIconName(item.id);

                return (
                  <div
                    key={item.id}
                    className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 z-20 hover:z-30"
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
                      <Link
                        href={item.href}
                        style={{
                          width: `${meta.sizePx}px`,
                          height: `${meta.sizePx}px`,
                          ...style,
                        }}
                        className="group relative flex flex-col items-center justify-center rounded-full border backdrop-blur-xl text-center transition-all duration-300 ease-out hover:scale-[1.08] focus-visible:scale-[1.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60 active:scale-[0.98]"
                      >
                        {/* Top-left refractive specular crescent */}
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute top-2 left-3 h-3 w-6 -rotate-[24deg] rounded-full opacity-70"
                          style={{
                            background:
                              colorMode === "dark"
                                ? "linear-gradient(180deg, rgb(var(--rin-ink-rgb) / 0.2), transparent)"
                                : "linear-gradient(180deg, rgb(var(--rin-elevated-rgb) / 0.9), transparent)",
                          }}
                        />

                        <span
                          style={{ color: accent }}
                          className="transition-transform duration-300 group-hover:-translate-y-0.5"
                        >
                          <HairlineIcon name={iconName} size={20} strokeWidth={1.35} />
                        </span>

                        <span className="mt-1.5 text-[13px] font-semibold tracking-tight text-ink leading-none">
                          {item.label}
                        </span>

                        {countText !== null ? (
                          <span className="mt-1 text-[10px] font-medium tabular-nums text-ink-muted/70 group-hover:text-ink-muted leading-none transition-colors">
                            {countText}
                          </span>
                        ) : null}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Inner Friends Satellite Ring: 8 satellites, 34px, clockwise 108s */}
            {innerRingFriends.length > 0 ? (
              <div
                className={`pointer-events-none absolute inset-[9%] ${
                  hoveredFriend?.ring === "inner" ? "z-40" : "z-10"
                }`}
              >
                <div
                  key={`inner-orbit-${safeBatchIndex}`}
                  className={`relative h-full w-full ${
                    reducedMotion ? "" : "galaxy-orbit-spin"
                  }`}
                  style={
                    reducedMotion
                      ? undefined
                      : {
                          animationDuration: INNER_ORBIT_DURATION,
                          ...focusPauseStyle,
                        }
                  }
                >
                  {innerRingFriends.map((friend, idx) =>
                    renderFriendSatellite(friend, idx, innerRingFriends.length, "inner")
                  )}
                </div>
              </div>
            ) : null}

            {/* Outer Friends Satellite Ring: 16 satellites, 26px, counter-clockwise 148s */}
            {outerRingFriends.length > 0 ? (
              <div
                className={`pointer-events-none absolute inset-0 ${
                  hoveredFriend?.ring === "outer" ? "z-40" : "z-10"
                }`}
              >
                <div
                  key={`outer-orbit-${safeBatchIndex}`}
                  className={`relative h-full w-full ${
                    reducedMotion ? "" : "galaxy-orbit-counter-spin"
                  }`}
                  style={
                    reducedMotion
                      ? undefined
                      : {
                          animationDuration: OUTER_ORBIT_DURATION,
                          ...focusPauseStyle,
                        }
                  }
                >
                  {outerRingFriends.map((friend, idx) =>
                    renderFriendSatellite(friend, idx, outerRingFriends.length, "outer")
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {quietBatchPager ? <div className="mt-8">{quietBatchPager}</div> : null}
        </section>

        {/* ============================================================
            Mobile & Tablet Responsive Constellation (< lg)
            ============================================================ */}
        <section
          aria-label="星廊移动导览"
          className="relative z-10 lg:hidden w-full max-w-3xl mx-auto px-4 sm:px-6 py-10 flex-1 flex flex-col justify-center gap-9"
        >
          {/* Centered Pure Identity Focal Point */}
          <div>{identityFocalBlock}</div>

          {/* Organic Bubble Constellation Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
            {coreSections.map((item, idx) => {
              const meta = SECTION_META[item.id] || FALLBACK_SECTION_META;
              const { accent, style } = getBubbleSurfaceStyle(meta, colorMode);
              const countText = formatSectionCount(meta);
              const iconName = resolveHairlineIconName(item.id);
              const staggerOffset = idx % 2 === 1 ? "sm:translate-y-2.5" : "";

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  style={style}
                  className={`group relative flex flex-col items-center justify-center min-h-[104px] rounded-[28px] border backdrop-blur-xl px-3 py-4 text-center transition-transform duration-200 active:scale-[0.97] hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60 ${staggerOffset}`}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2.5 left-4 h-3 w-7 -rotate-[18deg] rounded-full opacity-60"
                    style={{
                      background:
                        colorMode === "dark"
                          ? "linear-gradient(180deg, rgb(var(--rin-ink-rgb) / 0.18), transparent)"
                          : "linear-gradient(180deg, rgb(var(--rin-elevated-rgb) / 0.85), transparent)",
                    }}
                  />

                  <span style={{ color: accent }}>
                    <HairlineIcon name={iconName} size={21} strokeWidth={1.35} />
                  </span>

                  <span className="mt-2 text-sm font-semibold tracking-tight text-ink">
                    {item.label}
                  </span>

                  {countText !== null ? (
                    <span className="mt-1 text-[10px] tabular-nums font-medium text-ink-muted/75">
                      {countText}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>

          {/* Clean Horizontal Starlight Friends Avatar Dots */}
          {activeBatchFriends.length > 0 ? (
            <div className="pt-5 border-t border-hairline/70 flex flex-col items-center gap-3">
              <div
                key={`mobile-batch-${safeBatchIndex}`}
                className={`w-full flex items-start gap-3.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 ${
                  reducedMotion ? "" : "ani-show-fast"
                }`}
              >
                {activeBatchFriends.map((friend) => {
                  const safeUrl = safeHttpUrl(friend.url);
                  const inner = (
                    <div className="flex flex-col items-center w-14 shrink-0 group">
                      <div className="w-10 h-10 rounded-full p-[2px] border border-hairline bg-surface/80 backdrop-blur-md transition-transform duration-200 group-active:scale-95">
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

              {quietBatchPager}
            </div>
          ) : null}
        </section>
      </div>
    </>
  );
}
