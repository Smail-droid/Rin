import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSiteConfig } from "../../hooks/useSiteConfig";

const ORB_POS_STORAGE_KEY = "rin_workbench_orb_pos";
const ORB_VISIBILITY_STORAGE_KEY = "rin_workbench_orb_visible";
const ORB_SIZE = 42;
const VIEWPORT_MARGIN = 12;
const DRAG_THRESHOLD_PX = 6;

interface OrbPosition {
  x: number;
  y: number;
}

function clampPosition(x: number, y: number): OrbPosition {
  if (typeof window === "undefined") {
    return { x: 20, y: 20 };
  }
  const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - ORB_SIZE - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - ORB_SIZE - VIEWPORT_MARGIN);
  return {
    x: Math.min(maxX, Math.max(VIEWPORT_MARGIN, Math.round(x))),
    y: Math.min(maxY, Math.max(VIEWPORT_MARGIN, Math.round(y))),
  };
}

function readInitialPosition(): OrbPosition {
  if (typeof window === "undefined") {
    return { x: 20, y: 20 };
  }
  try {
    const raw = localStorage.getItem(ORB_POS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OrbPosition>;
      if (typeof parsed.x === "number" && typeof parsed.y === "number" && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return clampPosition(parsed.x, parsed.y);
      }
    }
  } catch {}
  return clampPosition(window.innerWidth - ORB_SIZE - 20, window.innerHeight - ORB_SIZE - 88);
}

function readInitialVisibility(configVisible: boolean): boolean {
  try {
    const stored = localStorage.getItem(ORB_VISIBILITY_STORAGE_KEY);
    if (stored === "0" || stored === "false") return false;
    if (stored === "1" || stored === "true") return true;
  } catch {}
  return configVisible;
}

export function WorkbenchOrb({ onOpen }: { onOpen: (section?: string) => void }) {
  const siteConfig = useSiteConfig();
  const [visible, setVisible] = useState<boolean>(() =>
    readInitialVisibility(siteConfig.workbenchOrbVisible)
  );
  const [position, setPosition] = useState<OrbPosition>(() => readInitialPosition());
  const [dragging, setDragging] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const dragStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  const activeImageUrl =
    siteConfig.workbenchOrbIconMode === "custom"
      ? siteConfig.workbenchOrbCustomUrl.trim()
      : siteConfig.workbenchOrbIconMode === "avatar"
      ? siteConfig.avatar.trim()
      : "";

  // Reset image error state whenever source URL or mode changes
  useEffect(() => {
    setImgFailed(false);
  }, [activeImageUrl, siteConfig.workbenchOrbIconMode]);

  // Sync visibility from config if no local override was explicitly forced
  useEffect(() => {
    try {
      const stored = localStorage.getItem(ORB_VISIBILITY_STORAGE_KEY);
      if (stored !== null) return;
    } catch {}
    setVisible(siteConfig.workbenchOrbVisible);
  }, [siteConfig.workbenchOrbVisible]);

  // Listen to workbench visibility toggle events
  useEffect(() => {
    const handleVisibilityChange = (e: Event) => {
      const next = (e as CustomEvent<{ visible?: boolean }>).detail?.visible;
      if (typeof next === "boolean") {
        setVisible(next);
        try {
          localStorage.setItem(ORB_VISIBILITY_STORAGE_KEY, next ? "1" : "0");
        } catch {}
      }
    };
    window.addEventListener("rin:orb-visibility-changed", handleVisibilityChange);
    return () => window.removeEventListener("rin:orb-visibility-changed", handleVisibilityChange);
  }, []);

  // Keep orb inside viewport on resize
  useEffect(() => {
    const handleResize = () => {
      setPosition((prev) => clampPosition(prev.x, prev.y));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const persistPosition = useCallback((pos: OrbPosition) => {
    try {
      localStorage.setItem(ORB_POS_STORAGE_KEY, JSON.stringify(pos));
    } catch {}
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: position.x,
        originY: position.y,
        moved: false,
      };
      setDragging(true);
    },
    [position.x, position.y]
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      state.moved = true;
    }
    if (state.moved) {
      setPosition(clampPosition(state.originX + dx, state.originY + dy));
    }
  }, []);

  const finishPointer = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
      const state = dragStateRef.current;
      if (state.pointerId !== e.pointerId) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const wasMoved = state.moved;

      dragStateRef.current.pointerId = null;
      setDragging(false);

      if (wasMoved) {
        const clamped = clampPosition(state.originX + dx, state.originY + dy);
        setPosition(clamped);
        persistPosition(clamped);
      } else if (!cancelled) {
        onOpen();
      }
    },
    [onOpen, persistPosition]
  );

  if (!visible || typeof document === "undefined") {
    return null;
  }

  const showImage = Boolean(activeImageUrl) && !imgFailed;

  return createPortal(
    <button
      type="button"
      id="rin-workbench-orb"
      aria-label="打开工作台"
      title="打开工作台（拖动可调整位置）"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${ORB_SIZE}px`,
        height: `${ORB_SIZE}px`,
      }}
      className={`fixed z-[9380] flex items-center justify-center rounded-full border border-hairline bg-elevated/92 backdrop-blur-xl text-ink shadow-[0_6px_22px_rgba(0,0,0,0.16)] touch-none select-none overflow-hidden transition-[border-color,box-shadow,transform] ${
        dragging
          ? "cursor-grabbing scale-105 border-theme/60 shadow-[0_10px_28px_rgba(0,0,0,0.24)]"
          : "cursor-grab hover:scale-105 hover:border-theme/50 hover:text-theme active:scale-95"
      }`}
    >
      {showImage ? (
        <img
          src={activeImageUrl}
          alt="工作台"
          draggable={false}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover pointer-events-none"
        />
      ) : (
        <i className="ri-equalizer-line text-[18px] pointer-events-none" />
      )}
    </button>,
    document.body
  );
}
