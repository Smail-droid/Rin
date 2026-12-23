import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import { client } from "../app/runtime";
import { HairlineIcon, resolveHairlineIconName } from "../components/hairline-icons";
import { ImageWithFallback } from "../components/image-with-fallback";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { useColorMode } from "../utils/darkModeUtils";
import { safeHttpUrl } from "../utils/url";
import { parseFriendCategory } from "../utils/friend-meta";
import type { FriendItem } from "./friends";

type ScatterViewportMode = "desktop" | "mobile";

type DriftAnimationClass =
  | "animate-bubble-float-a"
  | "animate-bubble-float-b"
  | "animate-bubble-float-c";

interface ScatteredFriendNode {
  friend: FriendItem;
  /** Horizontal center position in percentage (desktop: 6–94, mobile: 11–89) */
  x: number;
  /** Vertical center position in percentage (desktop: 7–93, mobile: 6–94) */
  y: number;
  /** Circular avatar bubble diameter in pixels */
  diameterPx: number;
  /** Organic floating animation class */
  driftClass: DriftAnimationClass;
  /** Deterministic floating cycle duration in seconds (4.8–8.2s) */
  durationSec: number;
  /** Deterministic negative animation delay in seconds for staggered independent rhythm */
  delaySec: number;
}

interface ScatteredFriendLayout {
  nodes: ScatteredFriendNode[];
  /** Suggested minimum canvas height in px (adapts smoothly when friend count grows) */
  canvasMinHeightPx: number;
}

const DRIFT_CLASSES: readonly DriftAnimationClass[] = [
  "animate-bubble-float-a",
  "animate-bubble-float-b",
  "animate-bubble-float-c",
];

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const RELAXATION_ITERATIONS = 32;

/** Delicate architectural astrolabe compass ticks around the center star core */
const ASTROLABE_RADIAL_TICKS: ReadonlyArray<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isCardinal: boolean;
  isMajor: boolean;
}> = [
  // Outer graduated astrolabe ring (r = 390, 72 ticks every 5 deg)
  ...Array.from({ length: 72 }, (_, idx) => {
    const deg = idx * 5;
    const rad = (deg * Math.PI) / 180;
    const isCardinal = deg % 90 === 0;
    const isMajor = !isCardinal && deg % 30 === 0;
    const rInner = isCardinal ? 375 : isMajor ? 381 : 386.5;
    const rOuter = isCardinal ? 405 : isMajor ? 399 : 393.5;
    return {
      x1: Math.round((720 + Math.cos(rad) * rInner) * 100) / 100,
      y1: Math.round((450 + Math.sin(rad) * rInner) * 100) / 100,
      x2: Math.round((720 + Math.cos(rad) * rOuter) * 100) / 100,
      y2: Math.round((450 + Math.sin(rad) * rOuter) * 100) / 100,
      isCardinal,
      isMajor,
    };
  }),
  // Inner ecliptic bezel ticks (r = 230, 36 ticks every 10 deg)
  ...Array.from({ length: 36 }, (_, idx) => {
    const deg = idx * 10;
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 90 === 0;
    const rInner = isMajor ? 222 : 226.5;
    const rOuter = isMajor ? 238 : 233.5;
    return {
      x1: Math.round((720 + Math.cos(rad) * rInner) * 100) / 100,
      y1: Math.round((450 + Math.sin(rad) * rInner) * 100) / 100,
      x2: Math.round((720 + Math.cos(rad) * rOuter) * 100) / 100,
      y2: Math.round((450 + Math.sin(rad) * rOuter) * 100) / 100,
      isCardinal: false,
      isMajor,
    };
  }),
];

/** Whisper-faint deterministic star-field dots for ambient celestial depth */
const AMBIENT_STAR_DOTS: ReadonlyArray<{
  cx: number;
  cy: number;
  r: number;
  accent: boolean;
  twinkle: boolean;
  durationSec: number;
  delaySec: number;
}> = Array.from({ length: 42 }, (_, idx) => {
  const angle = 0.65 + idx * GOLDEN_ANGLE;
  const radial = 0.24 + Math.sqrt((idx + 0.5) / 42) * 0.72;
  const cx = Math.round((720 + Math.cos(angle) * 660 * radial) * 10) / 10;
  const cy = Math.round((450 + Math.sin(angle) * 410 * radial) * 10) / 10;
  const r = idx % 5 === 0 ? 2.2 : idx % 2 === 0 ? 1.5 : 1.05;
  const accent = idx % 4 === 0;
  const twinkle = idx % 3 === 0 || accent;
  const durationSec = Math.round((3.4 + (idx % 7) * 0.52) * 100) / 100;
  const delaySec = Math.round(-((idx * 0.67) % durationSec) * 100) / 100;
  return { cx, cy, r, accent, twinkle, durationSec, delaySec };
});

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return (min + max) * 0.5;
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function getDiameterSpec(count: number, viewportMode: ScatterViewportMode): {
  base: number;
  jitter: number;
  min: number;
} {
  if (viewportMode === "mobile") {
    if (count <= 16) return { base: 52, jitter: 4, min: 44 };
    if (count <= 36) return { base: 49, jitter: 3, min: 44 };
    return { base: 46, jitter: 2, min: 44 };
  }

  if (count <= 16) return { base: 59, jitter: 5, min: 54 };
  if (count <= 36) return { base: 50, jitter: 4, min: 46 };
  if (count <= 64) return { base: 44, jitter: 4, min: 40 };
  return { base: 38, jitter: 4, min: 34 };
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

interface WorkingScatterNode {
  friend: FriendItem;
  px: number;
  py: number;
  diameterPx: number;
  radiusPx: number;
  seedAngle: number;
  driftClass: DriftAnimationClass;
  durationSec: number;
  delaySec: number;
}

/**
 * Deterministic organic spatial scatter layout algorithm:
 * - Seeded hash + stratified golden-angle / band placement
 * - 32 iterations of aspect-aware pixel-space repulsion relaxation
 * - Strict desktop center safe ellipse exclusion (rx ≈ 22%, ry ≈ 22% around (50%, 50%))
 * - Zero jitter across re-renders, zero collisions, adaptive sizing & height
 */
function computeScatteredFriendPositions(
  friends: FriendItem[],
  viewportMode: ScatterViewportMode
): ScatteredFriendLayout {
  const count = friends.length;
  if (count === 0) {
    return {
      nodes: [],
      canvasMinHeightPx: viewportMode === "desktop" ? 680 : 0,
    };
  }

  const isDesktop = viewportMode === "desktop";
  const diameterSpec = getDiameterSpec(count, viewportMode);

  const refW = isDesktop ? 1200 : 375;
  const colsApprox = 4;
  const rowsApprox = Math.max(1, Math.ceil(count / colsApprox));
  const refH = isDesktop
    ? count > 72
      ? Math.min(1360, 780 + Math.ceil((count - 72) / 6) * 46)
      : 780
    : Math.max(240, rowsApprox * 82 + 64);

  const minBoundX = isDesktop ? refW * 0.06 : refW * 0.11;
  const maxBoundX = isDesktop ? refW * 0.94 : refW * 0.89;
  const minBoundY = isDesktop ? refH * 0.07 : 36;
  const maxBoundY = isDesktop ? refH * 0.93 : refH - 36;

  const cx = refW * 0.5;
  const cy = refH * 0.5;
  const safeBaseRx = refW * 0.205;
  const safeBaseRy = Math.min(refH * 0.205, 168);

  const working: WorkingScatterNode[] = friends.map((friend, index) => {
    const seed = hashString(`${friend.id}|${friend.name}|${friend.url}|${viewportMode}`);
    const rand = createSeededRng(seed);

    const rawDiameter = Math.round(diameterSpec.base + (rand() * 2 - 1) * diameterSpec.jitter);
    const diameterPx = Math.max(diameterSpec.min, rawDiameter);
    const radiusPx = diameterPx * 0.5;

    const driftClass = DRIFT_CLASSES[index % DRIFT_CLASSES.length];
    const durationSec = round2(4.8 + rand() * 3.4);
    const delaySec = round2(-rand() * durationSec);
    const seedAngle = 0.42 + index * GOLDEN_ANGLE + (rand() - 0.5) * 0.36;

    let px = cx;
    let py = cy;

    if (isDesktop) {
      const cos = Math.cos(seedAngle);
      const sin = Math.sin(seedAngle);
      const effRx = safeBaseRx + radiusPx + 14;
      const effRy = safeBaseRy + radiusPx + 14;
      const rMin = 1 / Math.hypot(cos / effRx, sin / effRy);

      const halfW = (maxBoundX - minBoundX) * 0.5 - radiusPx;
      const halfH = (maxBoundY - minBoundY) * 0.5 - radiusPx;
      const tX = Math.abs(cos) > 1e-4 ? halfW / Math.abs(cos) : Number.POSITIVE_INFINITY;
      const tY = Math.abs(sin) > 1e-4 ? halfH / Math.abs(sin) : Number.POSITIVE_INFINITY;
      const rMax = Math.max(rMin + 12, Math.min(tX, tY));

      const u = clamp((index + 0.35 + rand() * 0.3) / count, 0.02, 0.98);
      const radialT = Math.sqrt(u);
      const r = rMin + radialT * (rMax - rMin);

      px = cx + cos * r;
      py = cy + sin * r;
    } else {
      const row = Math.floor(index / colsApprox);
      const col = index % colsApprox;
      const itemsInRow = Math.min(colsApprox, count - row * colsApprox);
      const rowStagger = row % 2 === 1 ? 0.2 : -0.1;
      const colFrac = clamp(
        (col + 0.5 + rowStagger + (rand() - 0.5) * 0.52) / Math.max(1, itemsInRow),
        0.04,
        0.96
      );
      const rowFrac = clamp((row + 0.5 + (rand() - 0.5) * 0.48) / rowsApprox, 0.04, 0.96);

      px = minBoundX + colFrac * (maxBoundX - minBoundX);
      py = minBoundY + rowFrac * (maxBoundY - minBoundY);
    }

    return {
      friend,
      px,
      py,
      diameterPx,
      radiusPx,
      seedAngle,
      driftClass,
      durationSec,
      delaySec,
    };
  });

  const padPx = isDesktop
    ? count <= 16
      ? 26
      : count <= 36
        ? 20
        : count <= 64
          ? 14
          : 10
    : count <= 20
      ? 18
      : 13;

  const softRangeMult = isDesktop
    ? count <= 24
      ? 1.85
      : count <= 48
        ? 1.45
        : 1.2
    : 1.35;

  const enforceBoundsAndSafeZone = (node: WorkingScatterNode) => {
    if (isDesktop) {
      const effRx = safeBaseRx + node.radiusPx + 8;
      const effRy = safeBaseRy + node.radiusPx + 8;
      const ex = (node.px - cx) / effRx;
      const ey = (node.py - cy) / effRy;
      const ed = Math.hypot(ex, ey);
      if (ed < 1) {
        if (ed < 1e-4) {
          node.px = cx + Math.cos(node.seedAngle) * effRx * 1.03;
          node.py = cy + Math.sin(node.seedAngle) * effRy * 1.03;
        } else {
          const pushScale = 1.02 / ed;
          node.px = cx + (node.px - cx) * pushScale;
          node.py = cy + (node.py - cy) * pushScale;
        }
      }
    }

    const leftLimit = Math.max(minBoundX, node.radiusPx + 14);
    const rightLimit = Math.min(maxBoundX, refW - node.radiusPx - 14);
    const topLimit = Math.max(minBoundY, node.radiusPx + 14);
    const bottomLimit = Math.min(maxBoundY, refH - node.radiusPx - 14);

    node.px = clamp(node.px, leftLimit, rightLimit);
    node.py = clamp(node.py, topLimit, bottomLimit);
  };

  const dx = new Float64Array(count);
  const dy = new Float64Array(count);

  for (let iter = 0; iter < RELAXATION_ITERATIONS; iter++) {
    dx.fill(0);
    dy.fill(0);

    const applySoftSpread = iter < 18;
    const stepDamp = iter < 20 ? 0.85 : 0.65;

    for (let i = 0; i < count; i++) {
      const a = working[i];
      for (let j = i + 1; j < count; j++) {
        const b = working[j];
        let vx = b.px - a.px;
        let vy = b.py - a.py;
        let dist = Math.hypot(vx, vy);

        if (dist < 0.001) {
          const fallbackAngle = a.seedAngle + j * 1.618;
          vx = Math.cos(fallbackAngle);
          vy = Math.sin(fallbackAngle);
          dist = 1;
        }

        const nx = vx / dist;
        const ny = vy / dist;
        const minDist = a.radiusPx + b.radiusPx + padPx;

        if (dist < minDist) {
          const push = (minDist - dist) * 0.56 * stepDamp;
          dx[i] -= nx * push;
          dy[i] -= ny * push;
          dx[j] += nx * push;
          dy[j] += ny * push;
        } else if (applySoftSpread) {
          const softDist = minDist * softRangeMult;
          if (dist < softDist) {
            const softPush = ((softDist - dist) / softDist) * 2.2 * stepDamp;
            dx[i] -= nx * softPush;
            dy[i] -= ny * softPush;
            dx[j] += nx * softPush;
            dy[j] += ny * softPush;
          }
        }
      }
    }

    for (let i = 0; i < count; i++) {
      working[i].px += dx[i];
      working[i].py += dy[i];
      enforceBoundsAndSafeZone(working[i]);
    }
  }

  for (let i = 0; i < count; i++) {
    enforceBoundsAndSafeZone(working[i]);
  }

  const minPctY = isDesktop ? 7 : (minBoundY / refH) * 100;
  const maxPctY = isDesktop ? 93 : (maxBoundY / refH) * 100;

  const nodes: ScatteredFriendNode[] = working.map((item) => ({
    friend: item.friend,
    x: round2(clamp((item.px / refW) * 100, isDesktop ? 6 : 11, isDesktop ? 94 : 89)),
    y: round2(clamp((item.py / refH) * 100, minPctY, maxPctY)),
    diameterPx: item.diameterPx,
    driftClass: item.driftClass,
    durationSec: item.durationSec,
    delaySec: item.delaySec,
  }));

  return {
    nodes,
    canvasMinHeightPx: refH,
  };
}

function getTooltipPositionClasses(
  x: number,
  y: number,
  viewportMode: ScatterViewportMode,
  isActive: boolean,
  reducedMotion: boolean = false
): string {
  const placeBelow = y < 22;
  const leftEdge = viewportMode === "desktop" ? 20 : 32;
  const rightEdge = viewportMode === "desktop" ? 80 : 68;

  const verticalClass = placeBelow ? "top-full mt-2.5" : "bottom-full mb-2.5";
  const horizontalClass =
    x < leftEdge
      ? "left-0"
      : x > rightEdge
        ? "right-0"
        : "left-1/2 -translate-x-1/2";

  const motionClass = reducedMotion
    ? isActive
      ? "opacity-100"
      : "opacity-0"
    : isActive
      ? "opacity-100 translate-y-0"
      : placeBelow
        ? "opacity-0 -translate-y-1.5"
        : "opacity-0 translate-y-1.5";

  return `${verticalClass} ${horizontalClass} ${motionClass}`;
}

function AstrolabeNavLink({
  href,
  isCurrent,
  className,
  children,
}: {
  href: string;
  isCurrent: boolean;
  className: string;
  children: React.ReactNode;
}) {
  if (typeof globalThis.location === "undefined") {
    return (
      <a href={href} aria-current={isCurrent ? "page" : undefined} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} aria-current={isCurrent ? "page" : undefined} className={className}>
      {children}
    </Link>
  );
}

export function HomeHubPage() {
  const siteConfig = useSiteConfig();
  const colorMode = useColorMode();

  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return true;
    }
    return window.matchMedia("(min-width: 768px)").matches;
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  const [activeFriendId, setActiveFriendId] = useState<number | null>(null);

  const stageRef = useRef<HTMLElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    return undefined;
  }, []);

  useEffect(() => {
    let active = true;
    client.friend
      .list()
      .then((res) => {
        if (!active || !res?.data) return;
        setFriends(extractAcceptedFriends(res.data));
      })
      .catch((err) => {
        console.warn("[HomeHub] Failed to load accepted friends:", err);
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

  const viewportMode: ScatterViewportMode = isDesktop ? "desktop" : "mobile";

  const scatterLayout = useMemo(
    () => computeScatteredFriendPositions(friends, viewportMode),
    [friends, viewportMode]
  );

  const activeNode = useMemo(
    () => scatterLayout.nodes.find((item) => item.friend.id === activeFriendId) ?? null,
    [scatterLayout.nodes, activeFriendId]
  );

  const navDestinations = useMemo(
    () => siteConfig.navItemsConfig.filter((item) => item.enabled),
    [siteConfig.navItemsConfig]
  );

  const atmosphericLayerStyle = useMemo(() => {
    if (colorMode === "dark") {
      return {
        backgroundImage:
          "radial-gradient(50% 46% at 18% 20%, rgb(var(--theme-rgb) / 0.14) 0%, transparent 72%), radial-gradient(48% 44% at 84% 78%, rgb(var(--theme-secondary-rgb) / 0.1) 0%, transparent 72%), radial-gradient(40% 36% at 50% 50%, rgb(var(--rin-elevated-rgb) / 0.22) 0%, transparent 70%)",
      };
    }
    if (colorMode === "dusk") {
      return {
        backgroundImage:
          "radial-gradient(54% 48% at 20% 20%, rgb(var(--theme-secondary-rgb) / 0.16) 0%, transparent 72%), radial-gradient(48% 44% at 82% 78%, rgb(var(--theme-rgb) / 0.1) 0%, transparent 74%), radial-gradient(42% 38% at 50% 50%, rgb(var(--rin-elevated-rgb) / 0.55) 0%, transparent 70%)",
      };
    }
    return {
      backgroundImage:
        "radial-gradient(52% 48% at 18% 18%, rgb(var(--theme-rgb) / 0.09) 0%, transparent 72%), radial-gradient(50% 46% at 84% 80%, rgb(var(--theme-secondary-rgb) / 0.1) 0%, transparent 74%), radial-gradient(44% 40% at 50% 50%, rgb(var(--rin-elevated-rgb) / 0.72) 0%, transparent 70%)",
    };
  }, [colorMode]);

  const handleStageMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!isDesktop || reducedMotion || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      const clampedX = clamp(nx * 6, -6, 6);
      const clampedY = clamp(ny * 6, -6, 6);

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = requestAnimationFrame(() => {
        if (!stageRef.current) return;
        stageRef.current.style.setProperty("--hub-px", `${clampedX.toFixed(2)}px`);
        stageRef.current.style.setProperty("--hub-py", `${clampedY.toFixed(2)}px`);
      });
    },
    [isDesktop, reducedMotion]
  );

  const handleStageMouseLeave = useCallback(() => {
    setActiveFriendId(null);
    if (!stageRef.current) return;
    stageRef.current.style.setProperty("--hub-px", "0px");
    stageRef.current.style.setProperty("--hub-py", "0px");
  }, []);

  const handleFriendActivate = useCallback((id: number) => {
    setActiveFriendId(id);
  }, []);

  const handleFriendDeactivate = useCallback((id: number) => {
    setActiveFriendId((prev) => (prev === id ? null : prev));
  }, []);

  const ownerAvatarShadow =
    colorMode === "dark"
      ? "0 0 0 1px rgb(var(--rin-ink-rgb) / 0.08), 0 0 36px -6px rgb(var(--theme-rgb) / 0.35), 0 18px 40px -16px rgb(var(--rin-canvas-rgb) / 0.85)"
      : colorMode === "dusk"
        ? "0 0 0 1px rgb(var(--rin-elevated-rgb) / 0.82), 0 0 32px -6px rgb(var(--theme-rgb) / 0.22), 0 18px 36px -18px rgb(var(--rin-ink-rgb) / 0.16)"
        : "0 0 0 1px rgb(var(--rin-elevated-rgb) / 0.9), 0 0 32px -6px rgb(var(--theme-rgb) / 0.2), 0 18px 36px -18px rgb(var(--rin-ink-rgb) / 0.14)";

  const friendBubbleShadow =
    colorMode === "dark"
      ? "inset 0 1px 1.5px rgb(var(--rin-ink-rgb) / 0.24), 0 0 20px -6px rgb(var(--theme-rgb) / 0.28), 0 12px 26px -12px rgb(var(--rin-canvas-rgb) / 0.88)"
      : colorMode === "dusk"
        ? "inset 0 1px 1.5px rgb(var(--rin-elevated-rgb) / 0.92), 0 0 16px -6px rgb(var(--theme-rgb) / 0.18), 0 12px 24px -12px rgb(var(--rin-ink-rgb) / 0.18)"
        : "inset 0 1px 1.5px rgb(var(--rin-elevated-rgb) / 0.96), 0 0 18px -6px rgb(var(--theme-rgb) / 0.16), 0 12px 24px -12px rgb(var(--rin-ink-rgb) / 0.15)";

  const rimReflectionStyle = {
    background:
      colorMode === "dark"
        ? "linear-gradient(135deg, rgb(var(--rin-ink-rgb) / 0.22) 0%, transparent 40%, transparent 72%, rgb(var(--theme-secondary-rgb) / 0.2) 100%)"
        : "linear-gradient(135deg, rgb(var(--rin-elevated-rgb) / 0.45) 0%, transparent 40%, transparent 72%, rgb(var(--theme-secondary-rgb) / 0.18) 100%)",
    boxShadow:
      colorMode === "dark"
        ? "inset 0 1px 1.5px rgb(var(--rin-ink-rgb) / 0.26)"
        : "inset 0 1px 1.5px rgb(var(--rin-elevated-rgb) / 0.72)",
  };

  const centerIdentity = (
    <div className="relative flex flex-col items-center text-center select-none">
      {/* Subtle multi-layered celestial aura behind the center owner star core */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-9 h-44 w-44 rounded-full blur-2xl"
        style={{
          background:
            colorMode === "dark"
              ? "radial-gradient(circle, rgb(var(--theme-rgb) / 0.28) 0%, rgb(var(--theme-secondary-rgb) / 0.12) 48%, transparent 74%)"
              : "radial-gradient(circle, rgb(var(--theme-rgb) / 0.18) 0%, rgb(var(--theme-secondary-rgb) / 0.09) 50%, transparent 74%)",
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-2 h-28 w-28 rounded-full blur-xl"
        style={{
          background:
            colorMode === "dark"
              ? "radial-gradient(circle, rgb(var(--rin-elevated-rgb) / 0.35) 0%, transparent 70%)"
              : "radial-gradient(circle, rgb(var(--rin-elevated-rgb) / 0.72) 0%, transparent 72%)",
        }}
      />

      {/* Tactile architectural astrolabe owner star core */}
      <div
        className={`relative p-1.5 rounded-full border border-surface/80 ring-1 ring-hairline/75 bg-surface/80 backdrop-blur-md ${
          reducedMotion ? "" : "transition-transform duration-500 ease-out hover:scale-[1.03]"
        }`}
        style={{ boxShadow: ownerAvatarShadow }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2.5 rounded-full border border-hairline/55"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-5 rounded-full border border-dashed border-hairline/35"
        />
        {/* Four cardinal astrolabe compass ticks framing the star core */}
        <span aria-hidden="true" className="pointer-events-none absolute left-1/2 -top-7 h-2 w-px -translate-x-1/2 bg-hairline/70" />
        <span aria-hidden="true" className="pointer-events-none absolute left-1/2 -bottom-7 h-2 w-px -translate-x-1/2 bg-hairline/70" />
        <span aria-hidden="true" className="pointer-events-none absolute top-1/2 -left-7 h-px w-2 -translate-y-1/2 bg-hairline/70" />
        <span aria-hidden="true" className="pointer-events-none absolute top-1/2 -right-7 h-px w-2 -translate-y-1/2 bg-hairline/70" />
        <ImageWithFallback
          src={siteConfig.avatar}
          alt={siteConfig.name}
          fallbackText={siteConfig.name}
          surfaceTone="light-badge"
          className="w-20 h-20 sm:w-[84px] sm:h-[84px] rounded-full"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-1.5 rounded-full"
          style={rimReflectionStyle}
        />
      </div>

      <h1 className="rin-page-title mt-5 text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
        {siteConfig.name}
      </h1>

      {siteConfig.description ? (
        <p className="mt-2.5 text-sm text-ink-muted leading-relaxed max-w-[260px] md:max-w-[280px] lg:max-w-sm text-balance">
          {siteConfig.description}
        </p>
      ) : null}
    </div>
  );

  const renderStarlightTetherLayer = (originY: string) => (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
    >
      {activeNode ? (
        <g className={reducedMotion ? undefined : "transition-opacity duration-200"}>
          <line
            x1="50%"
            y1={originY}
            x2={`${activeNode.x}%`}
            y2={`${activeNode.y}%`}
            stroke="rgb(var(--theme-rgb) / 0.14)"
            strokeWidth={4}
            strokeLinecap="round"
          />
          <line
            data-active-tether="true"
            data-friend-id={activeNode.friend.id}
            x1="50%"
            y1={originY}
            x2={`${activeNode.x}%`}
            y2={`${activeNode.y}%`}
            stroke="rgb(var(--theme-rgb) / 0.4)"
            strokeWidth={1.25}
            strokeLinecap="round"
          />
          <circle
            cx={`${activeNode.x}%`}
            cy={`${activeNode.y}%`}
            r={Math.round(activeNode.diameterPx * 0.5 + 8)}
            fill="none"
            stroke="rgb(var(--theme-rgb) / 0.28)"
            strokeWidth={1}
            strokeDasharray="3 4"
          />
          <circle
            cx={`${activeNode.x}%`}
            cy={`${activeNode.y}%`}
            r={2.5}
            fill="rgb(var(--theme-rgb) / 0.55)"
          />
        </g>
      ) : null}
    </svg>
  );

  const renderFriendNode = (node: ScatteredFriendNode) => {
    const { friend, x, y, diameterPx, driftClass, durationSec, delaySec } = node;
    const safeUrl = safeHttpUrl(friend.url);
    const host = getFriendHost(friend.url);
    const parsedMeta = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
    const bioText = parsedMeta.cleanDesc
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/-->/g, "")
      .trim();
    const isActive = activeFriendId === friend.id;
    const tooltipId = `starlight-friend-tip-${friend.id}`;

    const avatarVisual = (
      <div
        style={{
          width: `${diameterPx}px`,
          height: `${diameterPx}px`,
          boxShadow: friendBubbleShadow,
        }}
        className={`relative rounded-full p-[2.5px] border border-surface/85 ring-1 bg-surface/85 backdrop-blur-md shadow-md ${
          reducedMotion
            ? ""
            : "transition-all duration-300 ease-out hover:scale-110 group-hover:scale-110 group-focus-visible:scale-110"
        } hover:ring-theme/60 hover:z-40 group-hover:ring-theme/60 group-focus-visible:ring-theme/60 ${
          isActive
            ? reducedMotion
              ? "ring-theme/60"
              : "scale-110 ring-theme/60"
            : "ring-hairline/70"
        }`}
      >
        {/* Subtle theme hover aura */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-1.5 rounded-full transition-opacity duration-300 ${
            isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
          }`}
          style={{
            background:
              colorMode === "dark"
                ? "radial-gradient(circle, rgb(var(--theme-rgb) / 0.36) 0%, transparent 72%)"
                : "radial-gradient(circle, rgb(var(--theme-rgb) / 0.24) 0%, transparent 72%)",
          }}
        />
        <ImageWithFallback
          src={friend.avatar}
          alt={friend.name}
          fallbackText={friend.name}
          surfaceTone="light-badge"
          loading="lazy"
          decoding="async"
          className="relative h-full w-full rounded-full"
        />
        {/* Luminous glass rim reflection */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[2.5px] rounded-full"
          style={rimReflectionStyle}
        />
      </div>
    );

    const tooltipClasses = getTooltipPositionClasses(x, y, viewportMode, isActive, reducedMotion);

    return (
      <div
        key={friend.id}
        className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 ${
          isActive ? "z-50" : "z-10"
        }`}
        style={{
          left: `${x}%`,
          top: `${y}%`,
        }}
      >
        <div
          data-friend-drift="true"
          className={reducedMotion ? undefined : driftClass}
          style={
            reducedMotion
              ? undefined
              : {
                  animationDuration: `${durationSec}s`,
                  animationDelay: `${delaySec}s`,
                  animationPlayState: isActive ? "paused" : "running",
                }
          }
        >
          <div
            className="relative group"
            onMouseEnter={() => handleFriendActivate(friend.id)}
            onMouseLeave={() => handleFriendDeactivate(friend.id)}
          >
            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`访问星邻：${friend.name}`}
                aria-describedby={isActive ? tooltipId : undefined}
                onFocus={() => handleFriendActivate(friend.id)}
                onBlur={() => handleFriendDeactivate(friend.id)}
                className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
              >
                {avatarVisual}
              </a>
            ) : (
              <div
                role="group"
                tabIndex={0}
                aria-label={friend.name}
                aria-describedby={isActive ? tooltipId : undefined}
                onFocus={() => handleFriendActivate(friend.id)}
                onBlur={() => handleFriendDeactivate(friend.id)}
                className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme/60"
              >
                {avatarVisual}
              </div>
            )}

            {/* Edge-aware upright frosted glass tooltip */}
            <div
              id={tooltipId}
              role="tooltip"
              aria-hidden={!isActive}
              className={`pointer-events-none absolute w-max max-w-[224px] rounded-xl border border-hairline/80 bg-elevated/95 backdrop-blur-md px-3 py-2 shadow-xl ring-1 ring-inset ring-surface/40 transition-all duration-200 ${tooltipClasses}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink whitespace-nowrap max-w-[180px] truncate">
                  {friend.name}
                </span>
                {safeUrl ? (
                  <HairlineIcon
                    name="external"
                    size={11}
                    strokeWidth={1.45}
                    className="text-ink-muted shrink-0"
                  />
                ) : null}
              </div>
              {bioText ? (
                <p className="mt-0.5 text-xs leading-snug text-ink-muted max-w-[200px] line-clamp-2 break-words">
                  {bioText}
                </p>
              ) : host ? (
                <p className="mt-0.5 text-xs leading-snug text-ink-muted max-w-[200px] truncate">
                  {host}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <Helmet>
        <title>{siteConfig.name}</title>
        <meta name="description" content={siteConfig.description} />
      </Helmet>

      <section
        ref={stageRef}
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
        aria-label="星廊星邻空间"
        className="relative min-h-screen w-full overflow-x-clip bg-canvas text-ink flex flex-col"
        style={
          {
            "--hub-px": "0px",
            "--hub-py": "0px",
          } as React.CSSProperties
        }
      >
        {/* Delicate radial theme tint wash */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={atmosphericLayerStyle}
        />

        {/* Whisper-faint concentric star-field dots & celestial orbital rings */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{
            transform:
              isDesktop && !reducedMotion
                ? "translate3d(var(--hub-px, 0px), var(--hub-py, 0px), 0)"
                : undefined,
            transition: reducedMotion ? undefined : "transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          <svg
            viewBox="0 0 1440 900"
            preserveAspectRatio="xMidYMid slice"
            className="h-full w-full"
          >
            {/* Concentric astrolabe orbital paths */}
            <g
              fill="none"
              stroke="rgb(var(--rin-ink-rgb))"
              strokeWidth="1"
              strokeOpacity={colorMode === "dark" ? 0.11 : 0.07}
            >
              <circle cx="720" cy="450" r="148" strokeOpacity={colorMode === "dark" ? 0.08 : 0.05} />
              <circle cx="720" cy="450" r="230" strokeDasharray="2 10" />
              <circle cx="720" cy="450" r="236" strokeOpacity={colorMode === "dark" ? 0.06 : 0.04} />
              <circle cx="720" cy="450" r="390" strokeOpacity={colorMode === "dark" ? 0.09 : 0.06} />
              <circle cx="720" cy="450" r="560" strokeDasharray="2 18" />
              <ellipse
                cx="720"
                cy="450"
                rx="490"
                ry="255"
                transform="rotate(-14 720 450)"
                stroke="rgb(var(--theme-rgb))"
                strokeOpacity={colorMode === "dark" ? 0.15 : 0.1}
                strokeDasharray="3 16"
              />
              <ellipse
                cx="720"
                cy="450"
                rx="440"
                ry="205"
                transform="rotate(16 720 450)"
                stroke="rgb(var(--theme-secondary-rgb))"
                strokeOpacity={colorMode === "dark" ? 0.1 : 0.07}
                strokeDasharray="1.5 14"
              />
            </g>

            {/* Meridian & horizon architectural axes with open center clearance */}
            <g
              stroke="rgb(var(--rin-ink-rgb))"
              strokeWidth="0.85"
              strokeOpacity={colorMode === "dark" ? 0.09 : 0.06}
            >
              <line x1="720" y1="36" x2="720" y2="296" />
              <line x1="720" y1="604" x2="720" y2="864" />
              <line x1="116" y1="450" x2="566" y2="450" />
              <line x1="874" y1="450" x2="1324" y2="450" />
            </g>

            {/* Faint astrolabe compass radial ticks */}
            <g data-astrolabe-ticks="true">
              {ASTROLABE_RADIAL_TICKS.map((tick, idx) => (
                <line
                  key={idx}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                  stroke={tick.isCardinal ? "rgb(var(--theme-rgb))" : "rgb(var(--rin-ink-rgb))"}
                  strokeWidth={tick.isCardinal ? 1.2 : tick.isMajor ? 0.95 : 0.7}
                  strokeOpacity={
                    tick.isCardinal
                      ? colorMode === "dark"
                        ? 0.28
                        : 0.2
                      : tick.isMajor
                        ? colorMode === "dark"
                          ? 0.16
                          : 0.11
                        : colorMode === "dark"
                          ? 0.1
                          : 0.07
                  }
                />
              ))}
            </g>
            <g
              className={reducedMotion ? undefined : "galaxy-orbit-spin"}
              style={reducedMotion ? undefined : { transformOrigin: "720px 450px" }}
            >
              <circle
                cx="720"
                cy="60"
                r="2.4"
                fill="rgb(var(--theme-rgb))"
                fillOpacity={colorMode === "dark" ? 0.35 : 0.25}
              />
              <circle
                cx="1110"
                cy="450"
                r="2"
                fill="rgb(var(--theme-secondary-rgb))"
                fillOpacity={colorMode === "dark" ? 0.32 : 0.22}
              />
              <circle
                cx="490"
                cy="740"
                r="1.8"
                fill="rgb(var(--rin-ink-rgb))"
                fillOpacity={colorMode === "dark" ? 0.26 : 0.16}
              />
            </g>
            {AMBIENT_STAR_DOTS.map((dot, idx) => (
              <g key={idx}>
                {idx % 8 === 0 ? (
                  <circle
                    cx={dot.cx}
                    cy={dot.cy}
                    r={dot.r * 3.1}
                    fill="rgb(var(--theme-rgb))"
                    fillOpacity={colorMode === "dark" ? 0.08 : 0.05}
                  />
                ) : null}
                <circle
                  cx={dot.cx}
                  cy={dot.cy}
                  r={dot.r}
                  fill={dot.accent ? "rgb(var(--theme-rgb))" : "rgb(var(--rin-ink-rgb))"}
                  fillOpacity={
                    dot.accent
                      ? colorMode === "dark"
                        ? 0.34
                        : 0.22
                      : colorMode === "dark"
                        ? 0.2
                        : 0.12
                  }
                  className={dot.twinkle && !reducedMotion ? "animate-pulse" : undefined}
                  style={
                    dot.twinkle && !reducedMotion
                      ? {
                          animationDuration: `${dot.durationSec}s`,
                          animationDelay: `${dot.delaySec}s`,
                        }
                      : undefined
                  }
                />
              </g>
            ))}
          </svg>
        </div>

        {isDesktop ? (
          /* Full-viewport desktop scattered starlight friends canvas */
          <div
            className="relative z-10 flex-1 w-full flex items-center justify-center"
            style={{
              minHeight:
                scatterLayout.canvasMinHeightPx > 780
                  ? `${scatterLayout.canvasMinHeightPx}px`
                  : undefined,
            }}
          >
            {/* Interactive Starlight Tether from center star core to active satellite */}
            {renderStarlightTetherLayer("50%")}

            {/* All accepted friends organically scattered across full canvas */}
            <div className="pointer-events-none absolute inset-0">
              {scatterLayout.nodes.map(renderFriendNode)}
            </div>

            {/* Protected Center Identity Focal Point */}
            <div
              className="relative z-20 px-6 py-4"
              style={{
                transform: reducedMotion
                  ? undefined
                  : "translate3d(calc(var(--hub-px, 0px) * -0.4), calc(var(--hub-py, 0px) * -0.4), 0)",
                transition: "transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {centerIdentity}
            </div>
          </div>
        ) : (
          /* Mobile responsive layout: serene top-center identity + full organic scattered field below */
          <div className="relative z-10 flex-1 w-full flex flex-col items-center pt-16 pb-6">
            <div className="px-6">{centerIdentity}</div>

            {scatterLayout.nodes.length > 0 ? (
              <div
                className="relative w-full mt-6"
                style={{
                  height: `${scatterLayout.canvasMinHeightPx}px`,
                }}
              >
                {renderStarlightTetherLayer("0%")}
                {scatterLayout.nodes.map(renderFriendNode)}
              </div>
            ) : null}
          </div>
        )}

        {/* Ultra-quiet glass astrolabe control bar */}
        {navDestinations.length > 0 ? (
          <div className="pointer-events-none sticky bottom-4 z-30 w-full px-4 pb-2 flex justify-center">
            <nav
              aria-label="星廊空间切换"
              data-astrolabe-bar="true"
              className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-hairline/70 bg-surface/75 px-2 py-1 backdrop-blur-md shadow-sm"
            >
              {navDestinations.map((item) => {
                const isHome = item.href === "/";
                return (
                  <AstrolabeNavLink
                    key={item.id}
                    href={item.href}
                    isCurrent={isHome}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs whitespace-nowrap shrink-0 transition-colors ${
                      isHome
                        ? "bg-theme/[0.1] text-theme font-medium"
                        : "text-ink-muted hover:text-ink hover:bg-ink/[0.05]"
                    }`}
                  >
                    <HairlineIcon
                      name={resolveHairlineIconName(item.id)}
                      size={13}
                      strokeWidth={1.45}
                    />
                    <span>{item.label}</span>
                  </AstrolabeNavLink>
                );
              })}
            </nav>
          </div>
        ) : null}
      </section>
    </>
  );
}
