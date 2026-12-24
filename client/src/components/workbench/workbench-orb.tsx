import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useIsMobileViewport } from "../../hooks/useMobileViewport";
import { useSiteConfig } from "../../hooks/useSiteConfig";
import { ProfileContext } from "../../state/profile";
import { HairlineIcon } from "../hairline-icons";

const ORB_POS_STORAGE_KEY = "rin_workbench_orb_pos";
const ORB_VISIBILITY_STORAGE_KEY = "rin_workbench_orb_visible";
const ORB_SIZE = 44;
const VIEWPORT_MARGIN = 12;
const MOUSE_DRAG_THRESHOLD_PX = 6;
const TOUCH_DRAG_THRESHOLD_PX = 14;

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
  } catch (err) {
    console.warn("[workbench-orb] Failed to read saved position:", err);
  }
  return clampPosition(window.innerWidth - ORB_SIZE - 20, window.innerHeight - ORB_SIZE - 88);
}

function readInitialVisibility(configVisible: boolean): boolean {
  try {
    const stored = localStorage.getItem(ORB_VISIBILITY_STORAGE_KEY);
    if (stored === "0" || stored === "false") return false;
    if (stored === "1" || stored === "true") return true;
  } catch (err) {
    console.warn("[workbench-orb] Failed to read visibility preference:", err);
  }
  return configVisible;
}

export function WorkbenchOrb({ onOpen }: { onOpen: (section?: string) => void }) {
  const profile = useContext(ProfileContext);
  const isAdmin = Boolean(profile?.permission);
  const isMobileViewport = useIsMobileViewport();
  const siteConfig = useSiteConfig();
  const [visible, setVisible] = useState<boolean>(() =>
    readInitialVisibility(siteConfig.workbenchOrbVisible)
  );
  const [position, setPosition] = useState<OrbPosition>(() => readInitialPosition());
  const [dragging, setDragging] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const lastOpenAtRef = useRef<number>(0);
  const lastDragEndAtRef = useRef<number>(0);
  const dragStateRef = useRef<{
    pointerId: number | null;
    pointerType: string;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    captured: boolean;
  }>({
    pointerId: null,
    pointerType: "mouse",
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    moved: false,
    captured: false,
  });

  const triggerOpenOnce = useCallback(() => {
    const now = Date.now();
    if (now - lastDragEndAtRef.current < 320) return;
    if (now - lastOpenAtRef.current < 280) return;
    lastOpenAtRef.current = now;
    onOpen();
  }, [onOpen]);

  const activeImageUrl =
    siteConfig.workbenchOrbIconMode === "custom"
      ? siteConfig.workbenchOrbCustomUrl.trim()
      : siteConfig.workbenchOrbIconMode === "avatar"
      ? siteConfig.avatar.trim()
      : "";

  useEffect(() => {
    setImgFailed(false);
  }, [activeImageUrl, siteConfig.workbenchOrbIconMode]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(ORB_VISIBILITY_STORAGE_KEY);
      if (stored !== null) return;
    } catch (err) {
      console.warn("[workbench-orb] Failed to check stored visibility:", err);
    }
    setVisible(siteConfig.workbenchOrbVisible);
  }, [siteConfig.workbenchOrbVisible]);

  useEffect(() => {
    const handleVisibilityChange = (e: Event) => {
      const next = (e as CustomEvent<{ visible?: boolean }>).detail?.visible;
      if (typeof next === "boolean") {
        setVisible(next);
        try {
          localStorage.setItem(ORB_VISIBILITY_STORAGE_KEY, next ? "1" : "0");
        } catch (err) {
          console.warn("[workbench-orb] Failed to persist visibility:", err);
        }
      }
    };
    window.addEventListener("rin:orb-visibility-changed", handleVisibilityChange);
    return () => window.removeEventListener("rin:orb-visibility-changed", handleVisibilityChange);
  }, []);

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
    } catch (err) {
      console.warn("[workbench-orb] Failed to persist position:", err);
    }
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      dragStateRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType || "mouse",
        startX: e.clientX,
        startY: e.clientY,
        originX: position.x,
        originY: position.y,
        moved: false,
        captured: false,
      };
    },
    [position.x, position.y]
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    const threshold = state.pointerType === "touch" ? TOUCH_DRAG_THRESHOLD_PX : MOUSE_DRAG_THRESHOLD_PX;
    if (!state.moved && Math.hypot(dx, dy) > threshold) {
      state.moved = true;
      setDragging(true);
      if (!state.captured && typeof e.currentTarget.setPointerCapture === "function") {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
          state.captured = true;
        } catch (err) {
          console.warn("[workbench-orb] setPointerCapture skipped:", err);
        }
      }
    }
    if (state.moved) {
      setPosition(clampPosition(state.originX + dx, state.originY + dy));
    }
  }, []);

  const finishPointer = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
      const state = dragStateRef.current;
      if (state.pointerId !== e.pointerId) return;
      if (state.captured && typeof e.currentTarget.hasPointerCapture === "function" && e.currentTarget.hasPointerCapture(e.pointerId)) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch (err) {
          console.warn("[workbench-orb] releasePointerCapture skipped:", err);
        }
      }
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const wasMoved = state.moved;

      dragStateRef.current.pointerId = null;
      dragStateRef.current.captured = false;
      setDragging(false);

      if (wasMoved) {
        lastDragEndAtRef.current = Date.now();
        const clamped = clampPosition(state.originX + dx, state.originY + dy);
        setPosition(clamped);
        persistPosition(clamped);
      } else if (!cancelled) {
        triggerOpenOnce();
      }
    },
    [persistPosition, triggerOpenOnce]
  );

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      triggerOpenOnce();
    },
    [triggerOpenOnce]
  );

  const hiddenForMobileVisitor = !isAdmin && isMobileViewport;

  if (!visible || hiddenForMobileVisitor || typeof document === "undefined") {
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
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          triggerOpenOnce();
        }
      }}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${ORB_SIZE}px`,
        height: `${ORB_SIZE}px`,
      }}
      className={`fixed z-[9380] flex items-center justify-center rounded-full border border-hairline bg-elevated/95 backdrop-blur-xl text-ink shadow-md touch-none select-none overflow-hidden transition-[border-color,box-shadow,transform] ${
        dragging
          ? "cursor-grabbing scale-105 border-theme/60 shadow-lg"
          : "cursor-pointer hover:scale-105 hover:border-theme/50 hover:text-theme active:scale-95"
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
        <HairlineIcon name="workbench" size={18} strokeWidth={1.5} className="pointer-events-none" />
      )}
    </button>,
    document.body
  );
}
