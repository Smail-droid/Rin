import { useState, useEffect } from "react";
import { clearColorSchemeSyncSuppression, syncThemeTokensForColorMode } from "./theme-color";

export type ResolvedColorMode = "light" | "dusk" | "dark";
export type ThemeMode = ResolvedColorMode | "system";

export function getStoredThemeMode(): ThemeMode {
  if (typeof localStorage === "undefined") return "light";
  const stored = localStorage.getItem("theme");
  if (stored === "light" || stored === "dusk" || stored === "dark" || stored === "system") {
    return stored;
  }
  return "light";
}

let transitionTimer: ReturnType<typeof setTimeout> | null = null;

export function resolveColorMode(mode: ThemeMode): ResolvedColorMode {
  if (mode === "light" || mode === "dusk" || mode === "dark") {
    return mode;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function setThemeMode(mode: ThemeMode) {
  if (typeof window === "undefined") return;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem("theme", mode);
    } catch (err) {
      console.warn("[darkModeUtils] Failed to persist theme preference:", err);
    }
  }

  const root = document.documentElement;
  root.classList.add("theme-transitioning");

  const resolved = resolveColorMode(mode);
  root.setAttribute("data-color-mode", resolved);
  root.setAttribute("data-theme-pref", mode);
  root.style.colorScheme = resolved === "dark" ? "dark" : "light";
  syncThemeTokensForColorMode(true);

  try {
    window.dispatchEvent(new Event("colorSchemeChange"));
  } finally {
    clearColorSchemeSyncSuppression();
  }

  if (transitionTimer !== null) {
    clearTimeout(transitionTimer);
  }
  transitionTimer = setTimeout(() => {
    root.classList.remove("theme-transitioning");
    transitionTimer = null;
  }, 160);
}

export function listenSystemMode() {
  if (typeof window === "undefined") return;
  const mediaQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

  function applyCurrentMode() {
    const stored = getStoredThemeMode();
    const target = resolveColorMode(stored);
    const root = document.documentElement;
    if (root.getAttribute("data-color-mode") !== target) {
      root.setAttribute("data-color-mode", target);
      root.setAttribute("data-theme-pref", stored);
      root.style.colorScheme = target === "dark" ? "dark" : "light";
      syncThemeTokensForColorMode(true);
      try {
        window.dispatchEvent(new Event("colorSchemeChange"));
      } finally {
        clearColorSchemeSyncSuppression();
      }
    }
  }

  applyCurrentMode();
  mediaQuery?.addEventListener("change", () => {
    if (getStoredThemeMode() === "system") {
      applyCurrentMode();
    }
  });
}

export function getCurrentColorMode(): ResolvedColorMode {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.getAttribute("data-color-mode");
  if (attr === "dark" || attr === "dusk" || attr === "light") {
    return attr;
  }
  return "light";
}

export function useColorMode(): ResolvedColorMode {
  const [colorMode, setColorMode] = useState<ResolvedColorMode>(getCurrentColorMode);

  useEffect(() => {
    const updateColorMode = () => {
      setColorMode(getCurrentColorMode());
    };

    updateColorMode();
    window.addEventListener("colorSchemeChange", updateColorMode);

    return () => {
      window.removeEventListener("colorSchemeChange", updateColorMode);
    };
  }, []);

  return colorMode;
}
