import { useEffect, useRef, useState } from "react";
import { ConfigWrapper } from "@rin/config";
import type { Profile } from "../state/profile";
import { defaultClientConfig } from "../state/config";
import {
  applyCustomPalettes,
  applyGalleryTiltDegree,
  applyNavigationZoneColors,
  applyPartitionSkin,
  applyThemeColor,
  applyThemeCustomCursor,
  applyThemeFontFamily,
  applyThemeFontSize,
  applyThemeOpacity,
  applyThemeTitleEffect,
  applyThemeTitleFont,
  applyThemeWallpaper,
  parseNavigationZoneColors,
} from "../utils/theme-color";
import { readBootstrappedClientConfig } from "./bootstrap-config";
import { client } from "./runtime";

function applyViewportScaling() {
  document.documentElement.style.fontSize = "100%";
}

type AppliedDomSnapshot = {
  color?: string;
  secondary?: string;
  preset?: string;
  opacity?: unknown;
  fontFamily?: string;
  fontSize?: unknown;
  titleFont?: string;
  titleEffect?: string;
  wallpaper?: string;
  wallpaperOpacity?: number;
  customCursor?: boolean;
  ambienceIntensity?: string;
  tiltDegree?: number;
  customPalettes?: string;
  customPalettesEnabled?: boolean;
  partitionSkin?: string;
  navColorPreset?: string;
  navColorCustomEnabled?: boolean;
  navColorCustomTokens?: string;
};

/** 增量脏检查应用 DOM/CSS 副作用，避免改一个颜色时重刷全站字体/字号/壁纸引发整页重排 */
function applyDomConfigIncremental(nextConfig: Record<string, unknown>, prev: AppliedDomSnapshot) {
  const customPalettesRaw =
    typeof nextConfig["theme.custom_palettes"] === "string"
      ? nextConfig["theme.custom_palettes"]
      : nextConfig["theme.custom_palettes"]
      ? JSON.stringify(nextConfig["theme.custom_palettes"])
      : "";
  const customPalettesEnabled =
    nextConfig["theme.custom_palettes_enabled"] === true ||
    nextConfig["theme.custom_palettes_enabled"] === "true";

  const color = typeof nextConfig["theme.color"] === "string" ? nextConfig["theme.color"] : undefined;
  const secondary = typeof nextConfig["theme.secondary_color"] === "string" ? nextConfig["theme.secondary_color"] : undefined;
  const preset = typeof nextConfig["theme.preset"] === "string" ? nextConfig["theme.preset"] : "sakura_paper";

  if (
    customPalettesRaw !== prev.customPalettes ||
    customPalettesEnabled !== prev.customPalettesEnabled
  ) {
    prev.customPalettes = customPalettesRaw;
    prev.customPalettesEnabled = customPalettesEnabled;
    applyCustomPalettes(customPalettesRaw, customPalettesEnabled);
  }

  const partitionSkinRaw =
    typeof nextConfig["theme.partition_skin"] === "string"
      ? nextConfig["theme.partition_skin"]
      : nextConfig["theme.partition_skin"]
      ? JSON.stringify(nextConfig["theme.partition_skin"])
      : "";
  if (partitionSkinRaw !== prev.partitionSkin) {
    prev.partitionSkin = partitionSkinRaw;
    applyPartitionSkin(partitionSkinRaw);
  }

  const navColorPreset =
    typeof nextConfig["theme.nav_color_preset"] === "string"
      ? nextConfig["theme.nav_color_preset"]
      : "macos_prism";
  const navColorCustomEnabled =
    nextConfig["theme.nav_color_custom_enabled"] === true ||
    nextConfig["theme.nav_color_custom_enabled"] === "true";
  const navColorCustomTokensRaw =
    typeof nextConfig["theme.nav_color_custom_tokens"] === "string"
      ? nextConfig["theme.nav_color_custom_tokens"]
      : nextConfig["theme.nav_color_custom_tokens"]
      ? JSON.stringify(nextConfig["theme.nav_color_custom_tokens"])
      : "";

  if (
    navColorPreset !== prev.navColorPreset ||
    navColorCustomEnabled !== prev.navColorCustomEnabled ||
    navColorCustomTokensRaw !== prev.navColorCustomTokens
  ) {
    prev.navColorPreset = navColorPreset;
    prev.navColorCustomEnabled = navColorCustomEnabled;
    prev.navColorCustomTokens = navColorCustomTokensRaw;
    applyNavigationZoneColors({
      enabled: navColorCustomEnabled,
      presetId: navColorPreset,
      customTokens: parseNavigationZoneColors(navColorCustomTokensRaw),
    });
  }

  if (color !== prev.color || secondary !== prev.secondary || preset !== prev.preset) {
    applyThemeColor(color, secondary, preset);
    prev.color = color;
    prev.secondary = secondary;
    prev.preset = preset;
  }

  const opacity = nextConfig["theme.opacity"];
  if (opacity !== prev.opacity) {
    applyThemeOpacity(opacity);
    prev.opacity = opacity;
  }

  const fontFamily = typeof nextConfig["theme.font_family"] === "string" ? nextConfig["theme.font_family"] : undefined;
  if (fontFamily !== prev.fontFamily) {
    applyThemeFontFamily(fontFamily);
    prev.fontFamily = fontFamily;
  }

  const fontSize = nextConfig["theme.font_size"];
  if (fontSize !== prev.fontSize) {
    applyThemeFontSize(fontSize);
    prev.fontSize = fontSize;
  }

  const titleFont = typeof nextConfig["theme.title_font"] === "string" ? nextConfig["theme.title_font"] : "serif";
  if (titleFont !== prev.titleFont) {
    applyThemeTitleFont(titleFont);
    prev.titleFont = titleFont;
  }

  const titleEffect =
    typeof nextConfig["theme.title_effect"] === "string"
      ? nextConfig["theme.title_effect"]
      : typeof nextConfig["atelier.title_style"] === "string"
      ? nextConfig["atelier.title_style"]
      : "clean";
  if (titleEffect !== prev.titleEffect) {
    applyThemeTitleEffect(titleEffect);
    prev.titleEffect = titleEffect;
  }

  const wallpaper = typeof nextConfig["theme.wallpaper"] === "string" ? nextConfig["theme.wallpaper"] : undefined;
  const wallpaperOpacity = typeof nextConfig["theme.wallpaper_opacity"] === "number" ? nextConfig["theme.wallpaper_opacity"] : undefined;
  if (wallpaper !== prev.wallpaper || wallpaperOpacity !== prev.wallpaperOpacity) {
    applyThemeWallpaper(wallpaper, wallpaperOpacity);
    prev.wallpaper = wallpaper;
    prev.wallpaperOpacity = wallpaperOpacity;
  }

  const customCursor = nextConfig["theme.custom_cursor"] === true || nextConfig["theme.custom_cursor"] === "true";
  if (customCursor !== prev.customCursor) {
    applyThemeCustomCursor(customCursor);
    prev.customCursor = customCursor;
  }

  const rawAmbienceIntensity = nextConfig["theme.ambience_intensity"];
  const ambienceIntensity =
    rawAmbienceIntensity === "off" || rawAmbienceIntensity === "subtle" || rawAmbienceIntensity === "standard"
      ? rawAmbienceIntensity
      : "subtle";
  if (ambienceIntensity !== prev.ambienceIntensity && typeof document !== "undefined") {
    document.documentElement.setAttribute("data-ambience-intensity", ambienceIntensity);
    prev.ambienceIntensity = ambienceIntensity;
  }

  if (nextConfig["gallery.tilt_degree"] !== undefined) {
    const tilt = Number.parseFloat(String(nextConfig["gallery.tilt_degree"]));
    if (!Number.isNaN(tilt) && tilt !== prev.tiltDegree) {
      applyGalleryTiltDegree(tilt);
      prev.tiltDegree = tilt;
    }
  }
}

function getSafeStorage(kind: "sessionStorage" | "localStorage"): Storage | undefined {
  try {
    if (typeof globalThis === "undefined") return undefined;
    return (globalThis as Record<string, unknown>)[kind] as Storage | undefined;
  } catch {
    return undefined;
  }
}

function readStorageJsonRecord(storage: Storage | undefined, key: string): Record<string, unknown> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function applyFeedCardVariantFallback(record: Record<string, unknown>): Record<string, unknown> {
  const currentVariant = record["feed.card_variant"];
  if (typeof currentVariant === "string" && currentVariant.trim().length > 0) {
    return record;
  }
  const local = getSafeStorage("localStorage");
  if (!local) return record;
  try {
    const savedVariant = local.getItem("rin_feed_card_variant");
    if (savedVariant && savedVariant.trim().length > 0) {
      return { ...record, "feed.card_variant": savedVariant.trim() };
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return record;
}

function readInitialClientConfigRecord(): Record<string, unknown> {
  let merged: Record<string, unknown> = {};
  const bootstrapped = readBootstrappedClientConfig();
  if (bootstrapped && typeof bootstrapped === "object" && !Array.isArray(bootstrapped)) {
    merged = { ...merged, ...bootstrapped };
  }
  const session = getSafeStorage("sessionStorage");
  const sessionConfig = readStorageJsonRecord(session, "config");
  const visitorOverrides = readStorageJsonRecord(session, "rin_visitor_overrides");
  merged = { ...merged, ...sessionConfig, ...visitorOverrides };
  return applyFeedCardVariantFallback(merged);
}

function readInitialClientConfigWrapper(): ConfigWrapper {
  return new ConfigWrapper(readInitialClientConfigRecord(), defaultClientConfig);
}

export function useAppBootstrap() {
  const initializedRef = useRef(false);
  const appliedDomRef = useRef<AppliedDomSnapshot>({});
  const [profile, setProfile] = useState<Profile | undefined | null>(() => {
    try {
      const session = getSafeStorage("sessionStorage");
      const local = getSafeStorage("localStorage");
      const cached = session?.getItem("cached_profile") || local?.getItem("cached_profile");
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return undefined;
  });
  const [config, setConfig] = useState<ConfigWrapper>(() => readInitialClientConfigWrapper());

  useEffect(() => {
    applyViewportScaling();

    if (initializedRef.current) {
      return;
    }

    const updateClientConfig = (nextConfig: Record<string, unknown>, writeSession = true) => {
      if (writeSession) {
        try {
          getSafeStorage("sessionStorage")?.setItem("config", JSON.stringify(nextConfig));
        } catch (err) {
          console.warn("[bootstrap] Failed to cache client config:", err);
        }
      }
      setConfig(new ConfigWrapper(nextConfig, defaultClientConfig));
      applyDomConfigIncremental(nextConfig, appliedDomRef.current);
    };

    client.user.session().then(({ data, error }) => {
      if (data?.authenticated && data.user) {
        const nextProfile: Profile = {
          id: data.user.id,
          avatar: data.user.avatar || "",
          permission: data.user.permission,
          name: data.user.username,
        };
        try {
          getSafeStorage("sessionStorage")?.setItem("cached_profile", JSON.stringify(nextProfile));
        } catch (err) {
          console.warn("[bootstrap] Failed to cache profile:", err);
        }
        setProfile(nextProfile);
      } else if (data || error) {
        try {
          getSafeStorage("sessionStorage")?.removeItem("cached_profile");
          getSafeStorage("localStorage")?.removeItem("cached_profile");
        } catch (err) {
          console.warn("[bootstrap] Failed to clear stale profile cache:", err);
        }
        setProfile(null);
      }
    });

    const bootstrappedConfig = readBootstrappedClientConfig();
    const initialConfig = readInitialClientConfigRecord();
    if (Object.keys(initialConfig).length > 0) {
      updateClientConfig(initialConfig, Boolean(bootstrappedConfig));
    }

    // 异步向边缘服务端同步最新的 D1 真实配置（以服务端权威配置为主，仅叠加显式会话级访客覆盖）
    client.config
      .get("client")
      .then(({ data }) => {
        if (data && typeof data === "object") {
          const visitorOverrides = readStorageJsonRecord(
            getSafeStorage("sessionStorage"),
            "rin_visitor_overrides",
          );
          const merged = applyFeedCardVariantFallback({
            ...(data as Record<string, unknown>),
            ...visitorOverrides,
          });
          updateClientConfig(merged, true);
        }
      })
      .catch(() => {});

    const handleConfigEvent = () => {
      const cached = getSafeStorage("sessionStorage")?.getItem("config");
      if (cached) {
        try {
          const configObject = JSON.parse(cached) as Record<string, unknown>;
          updateClientConfig(configObject, false);
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
      }
    };
    window.addEventListener("rin:config-updated", handleConfigEvent);

    initializedRef.current = true;
    return () => {
      window.removeEventListener("rin:config-updated", handleConfigEvent);
    };
  }, []);

  return { config, profile };
}
