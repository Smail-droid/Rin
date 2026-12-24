import { useEffect, useState } from "react";

export const MOBILE_VIEWPORT_BREAKPOINT_PX = 1024;

/**
 * Returns whether the current viewport is narrower than the desktop `lg` breakpoint (< 1024px).
 */
export function isMobileViewportNow(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.innerWidth === "number" && window.innerWidth > 0) {
    return window.innerWidth < MOBILE_VIEWPORT_BREAKPOINT_PX;
  }
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(`(max-width: ${MOBILE_VIEWPORT_BREAKPOINT_PX - 1}px)`).matches;
  }
  return false;
}

/**
 * React hook subscribing cleanly to mobile viewport transitions below 1024px.
 */
export function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => isMobileViewportNow());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      setIsMobile(isMobileViewportNow());
    };
    sync();
    window.addEventListener("resize", sync);
    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia(`(max-width: ${MOBILE_VIEWPORT_BREAKPOINT_PX - 1}px)`)
        : null;
    if (mq && typeof mq.addEventListener === "function") {
      mq.addEventListener("change", sync);
    }
    return () => {
      window.removeEventListener("resize", sync);
      if (mq && typeof mq.removeEventListener === "function") {
        mq.removeEventListener("change", sync);
      }
    };
  }, []);

  return isMobile;
}
