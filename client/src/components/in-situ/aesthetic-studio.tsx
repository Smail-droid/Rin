import { useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { useIsMobileViewport } from "../../hooks/useMobileViewport";
import { useSiteConfig } from "../../hooks/useSiteConfig";
import { ProfileContext } from "../../state/profile";
import {
  AmbientEffectsCanvas,
  normalizeAmbienceIntensity,
  normalizeAmbienceMode,
  type AmbienceIntensity,
  type AmbienceMode,
} from "../ambient-effects-canvas";

/**
 * 全站环境氛围画布宿主：
 * - 支持后台默认配置 (`theme.ambience` / `theme.ambience_intensity`) 与工作台/访客实时调节；
 * - 极简克制渲染，当模式为 none 或密度为 off 时不挂载画布。
 */
export function InSituAestheticStudio() {
  const [location] = useLocation();
  const profile = useContext(ProfileContext);
  const isAdmin = Boolean(profile?.permission);
  const isMobileViewport = useIsMobileViewport();
  const hiddenForMobileVisitor = !isAdmin && isMobileViewport;
  const siteConfig = useSiteConfig();
  const isAdminRoute = location.startsWith("/admin");

  const [ambienceMode, setAmbienceMode] = useState<AmbienceMode>(() => {
    try {
      const visitorSaved = sessionStorage.getItem("rin_visitor_ambience");
      if (visitorSaved !== null) return normalizeAmbienceMode(visitorSaved);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return normalizeAmbienceMode(siteConfig.themeAmbience);
  });

  const [ambienceIntensity, setAmbienceIntensity] = useState<AmbienceIntensity>(() => {
    try {
      const visitorSaved = sessionStorage.getItem("rin_visitor_ambience_intensity");
      if (visitorSaved !== null) return normalizeAmbienceIntensity(visitorSaved);
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    return normalizeAmbienceIntensity(siteConfig.themeAmbienceIntensity);
  });

  useEffect(() => {
    try {
      if (sessionStorage.getItem("rin_visitor_ambience") !== null) return;
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    setAmbienceMode(normalizeAmbienceMode(siteConfig.themeAmbience));
  }, [siteConfig.themeAmbience]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("rin_visitor_ambience_intensity") !== null) return;
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    setAmbienceIntensity(normalizeAmbienceIntensity(siteConfig.themeAmbienceIntensity));
  }, [siteConfig.themeAmbienceIntensity]);

  useEffect(() => {
    const handleAmbienceChange = (e: Event) => {
      const detail = (e as CustomEvent<{ mode?: AmbienceMode; intensity?: AmbienceIntensity }>).detail;
      if (detail?.mode !== undefined) {
        setAmbienceMode(normalizeAmbienceMode(detail.mode));
      }
      if (detail?.intensity !== undefined) {
        setAmbienceIntensity(normalizeAmbienceIntensity(detail.intensity));
      }
    };
    window.addEventListener("rin:ambience-updated", handleAmbienceChange);
    return () => window.removeEventListener("rin:ambience-updated", handleAmbienceChange);
  }, []);

  if (
    isAdminRoute ||
    hiddenForMobileVisitor ||
    ambienceMode === "none" ||
    ambienceIntensity === "off"
  ) {
    return null;
  }

  return createPortal(
    <AmbientEffectsCanvas mode={ambienceMode} intensity={ambienceIntensity} />,
    document.body
  );
}
