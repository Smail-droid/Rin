import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { client } from "../../app/runtime";
import {
  DEFAULT_SIDEBAR_NAV_ITEMS,
  SITE_CONFIG_KEYS,
  useSiteConfig,
  type SidebarNavItemConfig,
} from "../../hooks/useSiteConfig";
import { ProfileContext } from "../../state/profile";
import { setThemeMode, useColorMode, type ResolvedColorMode } from "../../utils/darkModeUtils";
import {
  MAC_THEMES,
  TITLE_EFFECT_OPTIONS,
  TITLE_FONT_OPTIONS,
  applyCustomPalettes,
  applyThemeColor,
  applyThemeFontFamily,
  applyThemeFontSize,
  applyThemeTitleEffect,
  applyThemeTitleFont,
  evaluatePaletteContrast,
  getMacThemeDefinition,
  parseCustomPalettes,
  type CustomBasePalette,
  type CustomPalettesByScheme,
  type MacThemeId,
  type ThemeFontFamily,
  type TitleEffect,
  type TitleFont,
} from "../../utils/theme-color";
import { emitToast } from "../../utils/toast";
import {
  normalizeAmbienceIntensity,
  normalizeAmbienceMode,
  type AmbienceIntensity,
  type AmbienceMode,
} from "../ambient-effects-canvas";
import { HairlineIcon, type HairlineIconName } from "../hairline-icons";

export type WorkbenchSectionId = "appearance" | "navigation" | "reading" | "quicknav" | "site";

interface WorkbenchSectionMeta {
  id: WorkbenchSectionId;
  label: string;
  subtitle: string;
  icon: HairlineIconName;
  adminOnly?: boolean;
}

const WORKBENCH_SECTIONS: WorkbenchSectionMeta[] = [
  {
    id: "appearance",
    label: "外观主题",
    subtitle: "素昼 / 暮色 / 夜阑三态主题基调、悬浮球样式与自定义色板保护",
    icon: "day",
  },
  {
    id: "navigation",
    label: "侧边栏与布局",
    subtitle: "侧边栏开关与顺序、首页视图模式与音乐播放器停靠",
    icon: "sidebarLeft",
  },
  {
    id: "reading",
    label: "氛围与阅读",
    subtitle: "克制环境粒子、正文字体、标题排版与阅读字号",
    icon: "articles",
  },
  {
    id: "quicknav",
    label: "快捷直达",
    subtitle: "全站页面与内容管理入口一键跳转",
    icon: "home",
  },
  {
    id: "site",
    label: "站点配置",
    subtitle: "编辑站点名称、简介与站长头像并同步全站",
    icon: "workbench",
    adminOnly: true,
  },
];

const BODY_FONT_OPTIONS: Array<{ id: ThemeFontFamily; label: string; sample: string }> = [
  { id: "sans", label: "无衬线", sample: "Aa 现代清晰" },
  { id: "serif", label: "思源宋体", sample: "Aa 刊物衬线" },
  { id: "kai", label: "霞鹜文楷", sample: "Aa 温润手账" },
  { id: "mono", label: "等宽", sample: "Aa 索引等宽" },
];

const AMBIENCE_MODE_OPTIONS: Array<{ id: AmbienceMode; label: string; icon: string }> = [
  { id: "none", label: "关闭", icon: "ri-prohibited-line" },
  { id: "sakura", label: "微樱", icon: "ri-flower-line" },
  { id: "rain", label: "细雨", icon: "ri-drizzle-line" },
  { id: "fireflies", label: "流萤", icon: "ri-sparkling-line" },
];

const AMBIENCE_INTENSITY_OPTIONS: Array<{ id: AmbienceIntensity; label: string }> = [
  { id: "off", label: "停用" },
  { id: "subtle", label: "极简" },
  { id: "standard", label: "标准" },
];

const PALETTE_FIELDS: Array<{ key: keyof CustomBasePalette; label: string; hint: string }> = [
  { key: "canvas", label: "页面背景", hint: "canvas" },
  { key: "surface", label: "卡片表面", hint: "surface" },
  { key: "sidebar", label: "侧边栏", hint: "sidebar" },
  { key: "ink", label: "正文文字", hint: "ink" },
  { key: "accent", label: "主题强调色", hint: "accent" },
  { key: "codeBg", label: "代码块背景", hint: "codeBg" },
  { key: "codeInk", label: "代码块文字", hint: "codeInk" },
];

const ADMIN_QUICK_ACTIONS: Array<{ label: string; desc: string; href: string; icon: HairlineIconName }> = [
  { label: "撰写新文章", desc: "进入创作工作台", href: "/writing", icon: "moments" },
  { label: "影集画廊", desc: "管理 R2 视觉资产", href: "/gallery", icon: "gallery" },
  { label: "音廊管理", desc: "曲库与播放队列", href: "/music", icon: "music" },
  { label: "索引管理", desc: "整理全站标签索引", href: "/hashtags", icon: "hashtags" },
  { label: "星邻管理", desc: "审核与维护友链", href: "/friends", icon: "friends" },
  { label: "AI 助手", desc: "模型与提示词配置", href: "/admin/ai", icon: "workbench" },
  { label: "完整后台", desc: "全站概览与系统运维", href: "/admin/dashboard", icon: "home" },
];

function isValidSection(value: string | undefined, isAdmin: boolean): WorkbenchSectionId {
  if (!value) return "appearance";
  const found = WORKBENCH_SECTIONS.find((s) => s.id === value);
  if (!found) return "appearance";
  if (found.adminOnly && !isAdmin) return "appearance";
  return found.id;
}

function readSessionJson(key: string): Record<string, unknown> {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeLocalConfigPatch(patch: Record<string, unknown>, writeVisitorOverrides = true) {
  try {
    const currentConfig = readSessionJson("config");
    sessionStorage.setItem("config", JSON.stringify({ ...currentConfig, ...patch }));
    if (writeVisitorOverrides) {
      const currentOverrides = readSessionJson("rin_visitor_overrides");
      sessionStorage.setItem("rin_visitor_overrides", JSON.stringify({ ...currentOverrides, ...patch }));
    }
  } catch {}
  window.dispatchEvent(new Event("rin:config-updated"));
}

function clearVisitorOverrideKeys(keys: string[]) {
  try {
    const current = readSessionJson("rin_visitor_overrides");
    let changed = false;
    for (const k of keys) {
      if (k in current) {
        delete current[k];
        changed = true;
      }
    }
    if (changed) {
      if (Object.keys(current).length === 0) {
        sessionStorage.removeItem("rin_visitor_overrides");
      } else {
        sessionStorage.setItem("rin_visitor_overrides", JSON.stringify(current));
      }
    }
  } catch {}
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
        checked ? "border-theme bg-theme" : "border-hairline bg-ink/12"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
}

export function WorkbenchModal({
  open,
  initialSection,
  onClose,
}: {
  open: boolean;
  initialSection?: string;
  onClose: () => void;
}) {
  const [, setLocation] = useLocation();
  const siteConfig = useSiteConfig();
  const profile = useContext(ProfileContext);
  const colorMode = useColorMode();
  const isAdmin = Boolean(profile?.permission);

  const [activeSection, setActiveSection] = useState<WorkbenchSectionId>(() =>
    isValidSection(initialSection, isAdmin)
  );
  const [editingScheme, setEditingScheme] = useState<MacThemeId>(colorMode);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [pendingAdminChanges, setPendingAdminChanges] = useState<Record<string, unknown>>({});

  // Draft states synced from siteConfig when modal opens
  const [orbVisible, setOrbVisible] = useState<boolean>(siteConfig.workbenchOrbVisible);
  const [orbIconMode, setOrbIconMode] = useState<"default" | "avatar" | "custom">(siteConfig.workbenchOrbIconMode);
  const [orbCustomUrl, setOrbCustomUrl] = useState<string>(siteConfig.workbenchOrbCustomUrl);

  const [customPalettesEnabled, setCustomPalettesEnabled] = useState<boolean>(siteConfig.themeCustomPalettesEnabled);
  const [customPalettes, setCustomPalettes] = useState<CustomPalettesByScheme>(() =>
    parseCustomPalettes(siteConfig.themeCustomPalettes)
  );

  const [sidebarEnabled, setSidebarEnabled] = useState<boolean>(siteConfig.navSidebarEnabled);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(siteConfig.navSidebarCollapsed);
  const [homepageMode, setHomepageMode] = useState<"bubbles" | "articles">(siteConfig.homepageMode);
  const [musicDockPosition, setMusicDockPosition] = useState<"top" | "bottom">(siteConfig.musicDockPosition);
  const [musicDefaultExpanded, setMusicDefaultExpanded] = useState<boolean>(siteConfig.musicDefaultExpanded);
  const [navItems, setNavItems] = useState<SidebarNavItemConfig[]>(siteConfig.navItemsConfig);

  const [ambienceMode, setAmbienceMode] = useState<AmbienceMode>(() =>
    normalizeAmbienceMode(siteConfig.themeAmbience)
  );
  const [ambienceIntensity, setAmbienceIntensity] = useState<AmbienceIntensity>(() =>
    normalizeAmbienceIntensity(siteConfig.themeAmbienceIntensity)
  );
  const [bodyFont, setBodyFont] = useState<ThemeFontFamily>(
    (siteConfig.themeFontFamily as ThemeFontFamily) || "sans"
  );
  const [titleFont, setTitleFont] = useState<TitleFont>(
    (siteConfig.themeTitleFont as TitleFont) || "serif"
  );
  const [titleEffect, setTitleEffect] = useState<TitleEffect>(
    (siteConfig.themeTitleEffect as TitleEffect) || "clean"
  );
  const [fontSize, setFontSize] = useState<number>(siteConfig.themeFontSize || 16);

  const [siteName, setSiteName] = useState<string>(siteConfig.name);
  const [siteDescription, setSiteDescription] = useState<string>(siteConfig.description);
  const [siteAvatar, setSiteAvatar] = useState<string>(siteConfig.avatar);

  // Sync section & snapshots when modal opens
  useEffect(() => {
    if (!open) return;
    setActiveSection(isValidSection(initialSection, isAdmin));
    setEditingScheme(colorMode);
    setSaveState("idle");
    setPendingAdminChanges({});

    let localOrbVisible = siteConfig.workbenchOrbVisible;
    try {
      const stored = localStorage.getItem("rin_workbench_orb_visible");
      if (stored === "0" || stored === "false") localOrbVisible = false;
      if (stored === "1" || stored === "true") localOrbVisible = true;
    } catch {}
    setOrbVisible(localOrbVisible);
    setOrbIconMode(siteConfig.workbenchOrbIconMode);
    setOrbCustomUrl(siteConfig.workbenchOrbCustomUrl);

    setCustomPalettesEnabled(siteConfig.themeCustomPalettesEnabled);
    setCustomPalettes(parseCustomPalettes(siteConfig.themeCustomPalettes));

    setSidebarEnabled(siteConfig.navSidebarEnabled);
    setSidebarCollapsed(siteConfig.navSidebarCollapsed);
    setHomepageMode(siteConfig.homepageMode);
    setMusicDockPosition(siteConfig.musicDockPosition);
    setMusicDefaultExpanded(siteConfig.musicDefaultExpanded);
    setNavItems(siteConfig.navItemsConfig);

    let activeAmbience = normalizeAmbienceMode(siteConfig.themeAmbience);
    let activeIntensity = normalizeAmbienceIntensity(siteConfig.themeAmbienceIntensity);
    try {
      const savedMode = sessionStorage.getItem("rin_visitor_ambience");
      if (savedMode !== null) activeAmbience = normalizeAmbienceMode(savedMode);
      const savedIntensity = sessionStorage.getItem("rin_visitor_ambience_intensity");
      if (savedIntensity !== null) activeIntensity = normalizeAmbienceIntensity(savedIntensity);
    } catch {}
    setAmbienceMode(activeAmbience);
    setAmbienceIntensity(activeIntensity);
    setBodyFont((siteConfig.themeFontFamily as ThemeFontFamily) || "sans");
    setTitleFont((siteConfig.themeTitleFont as TitleFont) || "serif");
    setTitleEffect((siteConfig.themeTitleEffect as TitleEffect) || "clean");
    setFontSize(siteConfig.themeFontSize || 16);

    setSiteName(siteConfig.name);
    setSiteDescription(siteConfig.description);
    setSiteAvatar(siteConfig.avatar);
  }, [open, initialSection, isAdmin]);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const visibleSections = useMemo(
    () => WORKBENCH_SECTIONS.filter((sec) => !sec.adminOnly || isAdmin),
    [isAdmin]
  );

  const currentSectionMeta = useMemo(
    () => visibleSections.find((sec) => sec.id === activeSection) || visibleSections[0],
    [visibleSections, activeSection]
  );

  const stageChange = useCallback(
    (patch: Record<string, unknown>) => {
      writeLocalConfigPatch(patch, true);
      if (isAdmin) {
        setPendingAdminChanges((prev) => ({ ...prev, ...patch }));
        setSaveState("idle");
      }
    },
    [isAdmin]
  );

  const handleSelectMacTheme = useCallback(
    (mode: ResolvedColorMode) => {
      const def = getMacThemeDefinition(mode);
      setThemeMode(mode);
      applyThemeColor(def.tokens.accent, def.tokens.accentSecondary, "mac_default");
      setEditingScheme(mode);
      stageChange({
        [SITE_CONFIG_KEYS.themeColorMode]: mode,
        [SITE_CONFIG_KEYS.themePreset]: "mac_default",
        [SITE_CONFIG_KEYS.themeColor]: def.tokens.accent,
        [SITE_CONFIG_KEYS.themeSecondaryColor]: def.tokens.accentSecondary,
      });
    },
    [stageChange]
  );

  const handleToggleOrbVisible = useCallback(
    (next: boolean) => {
      setOrbVisible(next);
      try {
        localStorage.setItem("rin_workbench_orb_visible", next ? "1" : "0");
      } catch {}
      window.dispatchEvent(new CustomEvent("rin:orb-visibility-changed", { detail: { visible: next } }));
      stageChange({ [SITE_CONFIG_KEYS.workbenchOrbVisible]: next });
    },
    [stageChange]
  );

  const handleOrbIconMode = useCallback(
    (mode: "default" | "avatar" | "custom") => {
      setOrbIconMode(mode);
      stageChange({ [SITE_CONFIG_KEYS.workbenchOrbIconMode]: mode });
    },
    [stageChange]
  );

  const handleOrbCustomUrl = useCallback(
    (url: string) => {
      setOrbCustomUrl(url);
      stageChange({ [SITE_CONFIG_KEYS.workbenchOrbCustomUrl]: url });
    },
    [stageChange]
  );

  const handleToggleCustomPalettes = useCallback(
    (enabled: boolean) => {
      setCustomPalettesEnabled(enabled);
      applyCustomPalettes(customPalettes, enabled);
      stageChange({
        [SITE_CONFIG_KEYS.themeCustomPalettesEnabled]: enabled,
        [SITE_CONFIG_KEYS.themeCustomPalettes]: JSON.stringify(customPalettes),
      });
    },
    [customPalettes, stageChange]
  );

  const handleUpdatePaletteColor = useCallback(
    (field: keyof CustomBasePalette, value: string) => {
      setCustomPalettes((prev) => {
        const next: CustomPalettesByScheme = {
          ...prev,
          [editingScheme]: {
            ...(prev[editingScheme] || {}),
            [field]: value,
          },
        };
        applyCustomPalettes(next, customPalettesEnabled);
        stageChange({
          [SITE_CONFIG_KEYS.themeCustomPalettes]: JSON.stringify(next),
          [SITE_CONFIG_KEYS.themeCustomPalettesEnabled]: customPalettesEnabled,
        });
        return next;
      });
    },
    [editingScheme, customPalettesEnabled, stageChange]
  );

  const handleResetSchemePalette = useCallback(() => {
    setCustomPalettes((prev) => {
      const next: CustomPalettesByScheme = { ...prev };
      delete next[editingScheme];
      applyCustomPalettes(next, customPalettesEnabled);
      stageChange({
        [SITE_CONFIG_KEYS.themeCustomPalettes]: JSON.stringify(next),
      });
      return next;
    });
    emitToast("已重置当前基底配色", "info");
  }, [editingScheme, customPalettesEnabled, stageChange]);

  const handleToggleSidebarEnabled = useCallback(
    (next: boolean) => {
      setSidebarEnabled(next);
      stageChange({ [SITE_CONFIG_KEYS.navSidebarEnabled]: next });
    },
    [stageChange]
  );

  const handleToggleSidebarCollapsed = useCallback(
    (next: boolean) => {
      setSidebarCollapsed(next);
      window.dispatchEvent(new CustomEvent("rin:sidebar-collapse-changed", { detail: { collapsed: next } }));
      stageChange({ [SITE_CONFIG_KEYS.navSidebarCollapsed]: next });
    },
    [stageChange]
  );

  const handleHomepageMode = useCallback(
    (mode: "bubbles" | "articles") => {
      setHomepageMode(mode);
      stageChange({ [SITE_CONFIG_KEYS.homepageMode]: mode });
    },
    [stageChange]
  );

  const handleMusicDockPosition = useCallback(
    (pos: "top" | "bottom") => {
      setMusicDockPosition(pos);
      stageChange({ [SITE_CONFIG_KEYS.musicDockPosition]: pos });
    },
    [stageChange]
  );

  const handleMusicDefaultExpanded = useCallback(
    (next: boolean) => {
      setMusicDefaultExpanded(next);
      stageChange({ [SITE_CONFIG_KEYS.musicDefaultExpanded]: next });
    },
    [stageChange]
  );

  const commitNavItems = useCallback(
    (nextItems: SidebarNavItemConfig[]) => {
      setNavItems(nextItems);
      stageChange({ [SITE_CONFIG_KEYS.navItemsConfig]: JSON.stringify(nextItems) });
    },
    [stageChange]
  );

  const handleToggleNavItem = useCallback(
    (id: string) => {
      const next = navItems.map((item) =>
        item.id === id ? { ...item, enabled: !item.enabled } : item
      );
      commitNavItems(next);
    },
    [navItems, commitNavItems]
  );

  const handleMoveNavItem = useCallback(
    (index: number, direction: -1 | 1) => {
      const target = index + direction;
      if (target < 0 || target >= navItems.length) return;
      const next = [...navItems];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      commitNavItems(next);
    },
    [navItems, commitNavItems]
  );

  const handleResetNavOrder = useCallback(() => {
    commitNavItems(DEFAULT_SIDEBAR_NAV_ITEMS.map((item) => ({ ...item })));
    emitToast("已恢复默认导航顺序", "info");
  }, [commitNavItems]);

  const handleAmbienceMode = useCallback(
    (mode: AmbienceMode) => {
      setAmbienceMode(mode);
      const nextIntensity = mode !== "none" && ambienceIntensity === "off" ? "subtle" : ambienceIntensity;
      if (nextIntensity !== ambienceIntensity) {
        setAmbienceIntensity(nextIntensity);
      }
      try {
        sessionStorage.setItem("rin_visitor_ambience", mode);
        sessionStorage.setItem("rin_visitor_ambience_intensity", nextIntensity);
      } catch {}
      window.dispatchEvent(
        new CustomEvent("rin:ambience-updated", { detail: { mode, intensity: nextIntensity } })
      );
      stageChange({
        [SITE_CONFIG_KEYS.themeAmbience]: mode,
        [SITE_CONFIG_KEYS.themeAmbienceIntensity]: nextIntensity,
      });
    },
    [ambienceIntensity, stageChange]
  );

  const handleAmbienceIntensity = useCallback(
    (intensity: AmbienceIntensity) => {
      setAmbienceIntensity(intensity);
      try {
        sessionStorage.setItem("rin_visitor_ambience_intensity", intensity);
      } catch {}
      window.dispatchEvent(
        new CustomEvent("rin:ambience-updated", { detail: { intensity } })
      );
      stageChange({ [SITE_CONFIG_KEYS.themeAmbienceIntensity]: intensity });
    },
    [stageChange]
  );

  const handleBodyFont = useCallback(
    (font: ThemeFontFamily) => {
      setBodyFont(font);
      applyThemeFontFamily(font);
      stageChange({ [SITE_CONFIG_KEYS.themeFontFamily]: font });
    },
    [stageChange]
  );

  const handleTitleFont = useCallback(
    (font: TitleFont) => {
      setTitleFont(font);
      applyThemeTitleFont(font);
      stageChange({ [SITE_CONFIG_KEYS.themeTitleFont]: font });
    },
    [stageChange]
  );

  const handleTitleEffect = useCallback(
    (effect: TitleEffect) => {
      setTitleEffect(effect);
      applyThemeTitleEffect(effect);
      stageChange({
        [SITE_CONFIG_KEYS.themeTitleEffect]: effect,
        [SITE_CONFIG_KEYS.atelierTitleStyle]: effect,
      });
    },
    [stageChange]
  );

  const handleFontSize = useCallback(
    (nextSize: number) => {
      const clamped = Math.min(20, Math.max(14, nextSize));
      setFontSize(clamped);
      applyThemeFontSize(clamped);
      stageChange({ [SITE_CONFIG_KEYS.themeFontSize]: clamped });
    },
    [stageChange]
  );

  const handleSiteFieldChange = useCallback(
    (key: string, value: string) => {
      if (key === SITE_CONFIG_KEYS.name) setSiteName(value);
      if (key === SITE_CONFIG_KEYS.description) setSiteDescription(value);
      if (key === SITE_CONFIG_KEYS.avatar) setSiteAvatar(value);
      stageChange({ [key]: value });
    },
    [stageChange]
  );

  const handleSaveGlobal = useCallback(async () => {
    if (!isAdmin || saveState === "saving") return;

    const payload: Record<string, unknown> = {
      [SITE_CONFIG_KEYS.themeColorMode]: colorMode,
      [SITE_CONFIG_KEYS.themeCustomPalettesEnabled]: customPalettesEnabled,
      [SITE_CONFIG_KEYS.themeCustomPalettes]: JSON.stringify(customPalettes),
      [SITE_CONFIG_KEYS.workbenchOrbVisible]: orbVisible,
      [SITE_CONFIG_KEYS.workbenchOrbIconMode]: orbIconMode,
      [SITE_CONFIG_KEYS.workbenchOrbCustomUrl]: orbCustomUrl.trim(),
      [SITE_CONFIG_KEYS.navSidebarEnabled]: sidebarEnabled,
      [SITE_CONFIG_KEYS.navSidebarCollapsed]: sidebarCollapsed,
      [SITE_CONFIG_KEYS.navItemsConfig]: JSON.stringify(navItems),
      [SITE_CONFIG_KEYS.homepageMode]: homepageMode,
      [SITE_CONFIG_KEYS.musicDockPosition]: musicDockPosition,
      [SITE_CONFIG_KEYS.musicDefaultExpanded]: musicDefaultExpanded,
      [SITE_CONFIG_KEYS.themeAmbience]: ambienceMode,
      [SITE_CONFIG_KEYS.themeAmbienceIntensity]: ambienceIntensity,
      [SITE_CONFIG_KEYS.themeFontFamily]: bodyFont,
      [SITE_CONFIG_KEYS.themeTitleFont]: titleFont,
      [SITE_CONFIG_KEYS.themeTitleEffect]: titleEffect,
      [SITE_CONFIG_KEYS.themeFontSize]: fontSize,
      [SITE_CONFIG_KEYS.name]: siteName.trim(),
      [SITE_CONFIG_KEYS.description]: siteDescription.trim(),
      [SITE_CONFIG_KEYS.avatar]: siteAvatar.trim(),
      ...pendingAdminChanges,
    };

    setSaveState("saving");
    const { error } = await client.config.update("client", payload);
    if (error) {
      setSaveState("idle");
      emitToast(`保存失败：${error.value}`, "error");
      return;
    }

    clearVisitorOverrideKeys(Object.keys(payload));
    writeLocalConfigPatch(payload, false);
    setPendingAdminChanges({});
    setSaveState("saved");
    emitToast("已同步保存至全站配置", "success");

    window.setTimeout(() => {
      setSaveState((prev) => (prev === "saved" ? "idle" : prev));
    }, 2200);
  }, [
    isAdmin,
    saveState,
    colorMode,
    customPalettesEnabled,
    customPalettes,
    orbVisible,
    orbIconMode,
    orbCustomUrl,
    sidebarEnabled,
    sidebarCollapsed,
    navItems,
    homepageMode,
    musicDockPosition,
    musicDefaultExpanded,
    ambienceMode,
    ambienceIntensity,
    bodyFont,
    titleFont,
    titleEffect,
    fontSize,
    siteName,
    siteDescription,
    siteAvatar,
    pendingAdminChanges,
  ]);

  const handleNavigate = useCallback(
    (href: string) => {
      onClose();
      setLocation(href);
    },
    [onClose, setLocation]
  );

  const editingBaseTokens = useMemo(
    () => getMacThemeDefinition(editingScheme).tokens,
    [editingScheme]
  );

  const editingPalette = customPalettes[editingScheme] || {};
  const contrastReport = useMemo(
    () => evaluatePaletteContrast(editingScheme, editingPalette),
    [editingScheme, editingPalette]
  );

  const enabledQuickPages = useMemo(
    () => navItems.filter((item) => item.enabled),
    [navItems]
  );

  const hasUnsavedAdminChanges = Object.keys(pendingAdminChanges).length > 0;

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/35 backdrop-blur-md p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="macOS 工作台"
    >
      <div className="w-[min(920px,94vw)] h-[min(82vh,700px)] flex flex-col md:flex-row rounded-2xl border border-hairline bg-surface/95 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.3)] overflow-hidden text-ink ani-show-fast">
        {/* Left Column: macOS Sidebar (desktop) / Top Tab Strip (mobile) */}
        <aside className="w-full md:w-[216px] shrink-0 border-b md:border-b-0 md:border-r border-hairline bg-sidebar/90 flex flex-col select-none">
          {/* Window Traffic Light Header */}
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-hairline/70">
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭工作台"
                  title="关闭"
                  className="h-3 w-3 rounded-full bg-[#FF5F56] border border-black/10 hover:brightness-90 transition"
                />
                <span className="h-3 w-3 rounded-full bg-[#FFBD2E] border border-black/10" aria-hidden="true" />
                <span className="h-3 w-3 rounded-full bg-[#27C93F] border border-black/10" aria-hidden="true" />
              </div>
              <span className="text-[13px] font-semibold tracking-tight text-ink">工作台</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭窗口"
              className="md:hidden flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06]"
            >
              <i className="ri-close-line text-base" />
            </button>
          </div>

          {/* Section Navigation */}
          <nav
            aria-label="工作台分类"
            className="flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto px-2.5 py-2 md:py-2.5 md:flex-1"
          >
            {visibleSections.map((section) => {
              const active = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  className={`flex items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 md:h-[34px] text-[13px] whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? "bg-theme/12 text-theme font-semibold"
                      : "text-ink-muted hover:text-ink hover:bg-ink/[0.05] font-medium"
                  }`}
                >
                  <HairlineIcon name={section.icon} size={16} strokeWidth={1.45} />
                  <span>{section.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Bottom Orb Visibility Toggle & Version (Desktop) */}
          <div className="hidden md:flex flex-col gap-2.5 border-t border-hairline/70 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">悬浮球显示</span>
              <ToggleSwitch checked={orbVisible} onChange={handleToggleOrbVisible} label="切换悬浮球显示" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-muted/80">
              <span>macOS Gallery</span>
              <span className="font-mono">v2.0</span>
            </div>
          </div>
        </aside>

        {/* Right Column: Main Content Pane */}
        <div className="flex-1 min-w-0 flex flex-col bg-surface">
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-3.5 shrink-0">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-ink truncate">
                {currentSectionMeta.label}
              </h2>
              <p className="text-xs text-ink-muted truncate mt-0.5">{currentSectionMeta.subtitle}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={handleSaveGlobal}
                  disabled={saveState === "saving"}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                    saveState === "saved"
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                      : "bg-theme text-white hover:bg-theme-hover disabled:opacity-60"
                  }`}
                >
                  {saveState === "saving" ? (
                    <>
                      <i className="ri-loader-4-line animate-spin text-sm" />
                      <span>保存中...</span>
                    </>
                  ) : saveState === "saved" ? (
                    <>
                      <i className="ri-check-line text-sm" />
                      <span>已同步全站</span>
                    </>
                  ) : (
                    <>
                      <i className="ri-save-3-line text-sm" />
                      <span>{hasUnsavedAdminChanges ? "保存到全站 *" : "保存到全站"}</span>
                    </>
                  )}
                </button>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-canvas/70 px-2.5 py-1 text-[11px] text-ink-muted">
                  <i className="ri-eye-line text-xs" />
                  <span>实时本地生效</span>
                </span>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="关闭工作台"
                className="hidden md:flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
              >
                <i className="ri-close-line text-base" />
              </button>
            </div>
          </header>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
            {/* SECTION 1: APPEARANCE */}
            {activeSection === "appearance" ? (
              <>
                {/* 3 macOS Themes */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      macOS 三态主题
                    </h3>
                    <span className="text-[11px] text-ink-muted">点击立即切换</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {MAC_THEMES.map((theme) => {
                      const active = colorMode === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => handleSelectMacTheme(theme.id)}
                          className={`group flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                            active
                              ? "border-theme bg-theme/[0.06]"
                              : "border-hairline bg-canvas/40 hover:border-ink-muted/40 hover:bg-canvas/80"
                          }`}
                        >
                          <div className="w-full flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                              <HairlineIcon
                                name={theme.id === "light" ? "day" : theme.id === "dusk" ? "dusk" : "night"}
                                size={15}
                                strokeWidth={1.45}
                                className={active ? "text-theme" : "text-ink-muted"}
                              />
                              <span>{theme.name}</span>
                            </span>
                            {active ? (
                              <i className="ri-checkbox-circle-fill text-theme text-sm" />
                            ) : (
                              <span className="text-[10px] text-ink-muted">{theme.badge}</span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-ink-muted line-clamp-2">
                            {theme.description}
                          </p>
                          <div className="mt-3 flex items-center gap-1.5">
                            {theme.swatches.map((hex, i) => (
                              <span
                                key={`${theme.id}-swatch-${i}`}
                                style={{ backgroundColor: hex }}
                                className="h-4 w-4 rounded-full border border-black/15 dark:border-white/15"
                                title={hex}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Floating Orb Icon Customization */}
                <section className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">悬浮球图标定制</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">自定义可拖动工作台悬浮球的显示图标</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex md:hidden items-center gap-2">
                        <span className="text-xs text-ink-muted">显示</span>
                        <ToggleSwitch checked={orbVisible} onChange={handleToggleOrbVisible} label="悬浮球显示" />
                      </div>
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-elevated overflow-hidden shrink-0">
                        {orbIconMode === "custom" && orbCustomUrl.trim() ? (
                          <img src={orbCustomUrl.trim()} alt="自定义预览" className="h-full w-full object-cover" />
                        ) : orbIconMode === "avatar" && siteConfig.avatar ? (
                          <img src={siteConfig.avatar} alt="头像预览" className="h-full w-full object-cover" />
                        ) : (
                          <HairlineIcon name="workbench" size={16} strokeWidth={1.45} className="text-theme" />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "default", label: "默认图标", icon: "workbench" as HairlineIconName },
                        { id: "avatar", label: "站长头像", icon: "user" as HairlineIconName },
                        { id: "custom", label: "自定义 URL", icon: "gallery" as HairlineIconName },
                      ] as const
                    ).map((opt) => {
                      const active = orbIconMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleOrbIconMode(opt.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 px-2 text-xs font-medium transition-colors ${
                            active
                              ? "border-theme bg-theme/10 text-theme"
                              : "border-hairline bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          <HairlineIcon name={opt.icon} size={14} strokeWidth={1.45} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {orbIconMode === "custom" ? (
                    <div className="space-y-1.5">
                      <label htmlFor="workbench-orb-url" className="block text-[11px] font-medium text-ink-muted">
                        自定义图片 URL
                      </label>
                      <input
                        id="workbench-orb-url"
                        type="url"
                        value={orbCustomUrl}
                        onChange={(e) => handleOrbCustomUrl(e.target.value)}
                        placeholder="https://example.com/icon.png"
                        className="rin-field"
                      />
                    </div>
                  ) : null}
                </section>

                {/* Custom Color Overrides with WCAG Contrast Guard */}
                <section className="space-y-3.5 rounded-xl border border-hairline bg-canvas/40 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">
                        自定义配色组合（含阅读区代码块安全保护）
                      </h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        按基底独立微调语义色值，实时校验正文与代码块的 WCAG AA 对比度
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={customPalettesEnabled}
                      onChange={handleToggleCustomPalettes}
                      label="启用自定义配色组合"
                    />
                  </div>

                  {/* Base Scheme Switcher + Contrast Status Pill */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-[8px] border border-hairline bg-surface p-0.5">
                      {(
                        [
                          { id: "light", label: "素昼基底" },
                          { id: "dusk", label: "暮色基底" },
                          { id: "dark", label: "夜阑基底" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setEditingScheme(tab.id)}
                          className={`rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
                            editingScheme === tab.id
                              ? "bg-theme text-white"
                              : "text-ink-muted hover:text-ink"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          contrastReport.bodySafe
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <i className={contrastReport.bodySafe ? "ri-shield-check-line" : "ri-error-warning-line"} />
                        <span>正文 {contrastReport.bodyRatio}:1</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          contrastReport.codeSafe
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <i className={contrastReport.codeSafe ? "ri-code-s-slash-line" : "ri-error-warning-line"} />
                        <span>代码 {contrastReport.codeRatio}:1</span>
                      </span>
                    </div>
                  </div>

                  {/* Color Pickers Grid */}
                  <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${customPalettesEnabled ? "" : "opacity-65"}`}>
                    {PALETTE_FIELDS.map((field) => {
                      const fallbackHex = editingBaseTokens[field.key];
                      const currentHex = editingPalette[field.key] || fallbackHex;
                      return (
                        <div
                          key={field.key}
                          className="flex items-center justify-between gap-2.5 rounded-[9px] border border-hairline bg-surface px-3 py-2"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-medium text-ink">{field.label}</span>
                            <span className="block text-[10px] font-mono text-ink-muted">{field.hint}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="color"
                              value={/^#[0-9a-f]{6}$/i.test(currentHex) ? currentHex : fallbackHex}
                              onChange={(e) => handleUpdatePaletteColor(field.key, e.target.value)}
                              aria-label={`${field.label}色值选择`}
                              className="h-7 w-7 cursor-pointer rounded border border-hairline bg-transparent p-0.5"
                            />
                            <input
                              type="text"
                              value={currentHex}
                              onChange={(e) => handleUpdatePaletteColor(field.key, e.target.value)}
                              aria-label={`${field.label}十六进制色值`}
                              className="w-[82px] rounded-md border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-ink outline-none focus:border-theme"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-ink-muted">
                      WCAG AA 推荐正文与代码块对比度均不低于 4.5:1
                    </span>
                    <button
                      type="button"
                      onClick={handleResetSchemePalette}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
                    >
                      <i className="ri-refresh-line text-xs" />
                      <span>一键重置基底</span>
                    </button>
                  </div>
                </section>
              </>
            ) : null}

            {/* SECTION 2: NAVIGATION & LAYOUT */}
            {activeSection === "navigation" ? (
              <>
                {/* Sidebar Master Switches */}
                <section className="rounded-xl border border-hairline bg-canvas/40 divide-y divide-hairline">
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-[13px] font-semibold text-ink">启用左侧边栏</p>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        关闭后隐藏桌面端侧栏，自动启用底部悬浮音乐条，仍可通过悬浮球与首页星系中枢畅游全站
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={sidebarEnabled}
                      onChange={handleToggleSidebarEnabled}
                      label="启用左侧边栏"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-[13px] font-semibold text-ink">默认折叠为窄图标轨</p>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        以 64px 精简图标栏呈现，为宽幅画布留出最大视野
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={sidebarCollapsed}
                      onChange={handleToggleSidebarCollapsed}
                      label="默认折叠侧边栏"
                    />
                  </div>
                </section>

                {/* Homepage Mode & Music Dock */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-2.5">
                    <h3 className="text-[13px] font-semibold text-ink">首页默认视图</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "bubbles", label: "星廊星系中枢", icon: "home" as HairlineIconName },
                          { id: "articles", label: "手记归档流", icon: "articles" as HairlineIconName },
                        ] as const
                      ).map((opt) => {
                        const active = homepageMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleHomepageMode(opt.id)}
                            className={`flex flex-col items-start gap-1.5 rounded-[9px] border p-3 text-left transition-colors ${
                              active
                                ? "border-theme bg-theme/10 text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <HairlineIcon name={opt.icon} size={17} strokeWidth={1.45} />
                            <span className="text-xs font-semibold">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-3">
                    <h3 className="text-[13px] font-semibold text-ink">音乐播放器停靠</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "bottom", label: "底部停靠", icon: "ri-layout-bottom-2-line" },
                          { id: "top", label: "顶部停靠", icon: "ri-layout-top-2-line" },
                        ] as const
                      ).map((opt) => {
                        const active = musicDockPosition === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleMusicDockPosition(opt.id)}
                            className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-xs font-medium transition-colors ${
                              active
                                ? "border-theme bg-theme/10 text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <i className={opt.icon} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-xs text-ink-muted">默认展开播放条</span>
                      <ToggleSwitch
                        checked={musicDefaultExpanded}
                        onChange={handleMusicDefaultExpanded}
                        label="音乐播放器默认展开"
                      />
                    </div>
                  </div>
                </section>

                {/* Per-Page Independent Toggle & Up/Down Order List */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">页面栏目开关与排序</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        调整顺序或开关后，左侧边栏立即实时同步
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetNavOrder}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
                    >
                      <i className="ri-refresh-line text-xs" />
                      <span>重置顺序</span>
                    </button>
                  </div>

                  <div className="divide-y divide-hairline rounded-[10px] border border-hairline bg-surface overflow-hidden">
                    {navItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-3 px-3 py-2 transition-colors ${
                          item.enabled ? "" : "opacity-55"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-canvas text-ink-muted">
                            <HairlineIcon name={item.id} size={15} strokeWidth={1.5} />
                          </span>
                          <div className="min-w-0">
                            <span className="block truncate text-[13px] font-medium text-ink">{item.label}</span>
                            <span className="block truncate text-[10px] font-mono text-ink-muted">{item.href}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveNavItem(idx, -1)}
                            disabled={idx === 0}
                            title="上移"
                            aria-label={`上移 ${item.label}`}
                            className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-hairline text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-30 transition-colors"
                          >
                            <i className="ri-arrow-up-line text-xs" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveNavItem(idx, 1)}
                            disabled={idx === navItems.length - 1}
                            title="下移"
                            aria-label={`下移 ${item.label}`}
                            className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-hairline text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-30 transition-colors"
                          >
                            <i className="ri-arrow-down-line text-xs" />
                          </button>
                          <div className="pl-1">
                            <ToggleSwitch
                              checked={item.enabled}
                              onChange={() => handleToggleNavItem(item.id)}
                              label={`启用 ${item.label}`}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            ) : null}

            {/* SECTION 3: AMBIENCE & READING */}
            {activeSection === "reading" ? (
              <>
                {/* Restrained Ambient Particles */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">环境氛围粒子</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        自动避开阅读正文区，默认采用低密度极简柔和模式
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {AMBIENCE_MODE_OPTIONS.map((opt) => {
                      const active = ambienceMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleAmbienceMode(opt.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-xs font-medium transition-colors ${
                            active
                              ? "border-theme bg-theme/10 text-theme"
                              : "border-hairline bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          <i className={`${opt.icon} text-sm`} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs font-medium text-ink-muted">粒子密度</span>
                    <div className="inline-flex rounded-[8px] border border-hairline bg-surface p-0.5">
                      {AMBIENCE_INTENSITY_OPTIONS.map((opt) => {
                        const active = ambienceIntensity === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleAmbienceIntensity(opt.id)}
                            className={`rounded-[6px] px-3 py-1 text-xs font-medium transition-colors ${
                              active ? "bg-theme text-white" : "text-ink-muted hover:text-ink"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Body Font & Font Size */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                  <div className="space-y-2.5">
                    <h3 className="text-[13px] font-semibold text-ink">正文字体</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {BODY_FONT_OPTIONS.map((opt) => {
                        const active = bodyFont === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleBodyFont(opt.id)}
                            className={`flex flex-col items-start rounded-[9px] border p-2.5 text-left transition-colors ${
                              active
                                ? "border-theme bg-theme/10 text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <span className="text-xs font-semibold">{opt.label}</span>
                            <span className="text-[11px] opacity-80 mt-0.5">{opt.sample}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Font Size Slider */}
                  <div className="space-y-2 pt-1 border-t border-hairline/70">
                    <div className="flex items-center justify-between">
                      <label htmlFor="workbench-font-size" className="text-[13px] font-semibold text-ink">
                        阅读基准字号
                      </label>
                      <span className="font-mono text-xs font-semibold text-theme">{fontSize}px</span>
                    </div>
                    <input
                      id="workbench-font-size"
                      type="range"
                      min={14}
                      max={20}
                      step={1}
                      value={fontSize}
                      onChange={(e) => handleFontSize(Number(e.target.value))}
                      className="w-full accent-theme cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                      <span>14px 紧凑</span>
                      <span>16px 标准</span>
                      <span>20px 舒展</span>
                    </div>
                  </div>
                </section>

                {/* Title Font & Title Effect */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                  <div className="space-y-2.5">
                    <h3 className="text-[13px] font-semibold text-ink">标题字体</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {TITLE_FONT_OPTIONS.map((opt) => {
                        const active = titleFont === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleTitleFont(opt.id)}
                            className={`flex flex-col items-start rounded-[9px] border p-2.5 text-left transition-colors ${
                              active
                                ? "border-theme bg-theme/10 text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <span className="text-xs font-semibold">{opt.label}</span>
                            <span className="text-[10px] opacity-75 mt-0.5 line-clamp-1">{opt.description}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                    <h3 className="text-[13px] font-semibold text-ink">标题质感效果</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {TITLE_EFFECT_OPTIONS.map((opt) => {
                        const active = titleEffect === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleTitleEffect(opt.id)}
                            className={`flex flex-col items-start rounded-[9px] border p-2.5 text-left transition-colors ${
                              active
                                ? "border-theme bg-theme/10 text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <span className="text-xs font-semibold">{opt.label}</span>
                            <span className="text-[10px] opacity-75 mt-0.5 line-clamp-1">{opt.description}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              </>
            ) : null}

            {/* SECTION 4: QUICK NAV */}
            {activeSection === "quicknav" ? (
              <>
                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    空间导航
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {enabledQuickPages.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigate(item.href)}
                        className="flex items-center gap-2.5 rounded-[10px] border border-hairline bg-canvas/40 px-3.5 py-2.5 text-left hover:border-theme/50 hover:bg-theme/[0.05] transition-colors group"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-surface border border-hairline/70 text-ink-muted group-hover:text-theme transition-colors">
                          <HairlineIcon name={item.id} size={15} strokeWidth={1.5} />
                        </span>
                        <div className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-ink group-hover:text-theme transition-colors">
                            {item.label}
                          </span>
                          <span className="block truncate text-[10px] font-mono text-ink-muted">{item.href}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                {isAdmin ? (
                  <section className="space-y-2.5 pt-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        博主管理直达
                      </h3>
                      <span className="text-[11px] text-theme font-medium">管理员专属</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ADMIN_QUICK_ACTIONS.map((action) => (
                        <button
                          key={action.href}
                          type="button"
                          onClick={() => handleNavigate(action.href)}
                          className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-canvas/40 px-3.5 py-2.5 text-left hover:border-theme/50 hover:bg-theme/[0.05] transition-colors group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-theme/10 text-theme">
                              <HairlineIcon name={action.icon} size={15} strokeWidth={1.5} />
                            </span>
                            <div className="min-w-0">
                              <span className="block truncate text-[13px] font-semibold text-ink group-hover:text-theme transition-colors">
                                {action.label}
                              </span>
                              <span className="block truncate text-[11px] text-ink-muted">{action.desc}</span>
                            </div>
                          </div>
                          <i className="ri-arrow-right-s-line text-ink-muted group-hover:text-theme shrink-0" />
                        </button>
                      ))}
                    </div>
                  </section>
                ) : null}
              </>
            ) : null}

            {/* SECTION 5: SITE CONFIG (ADMIN ONLY) */}
            {activeSection === "site" && isAdmin ? (
              <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                <div className="flex items-center gap-3.5 pb-3 border-b border-hairline">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface overflow-hidden">
                    {siteAvatar.trim() ? (
                      <img src={siteAvatar.trim()} alt={siteName} className="h-full w-full object-cover" />
                    ) : (
                      <HairlineIcon name="user" size={20} strokeWidth={1.45} className="text-ink-muted" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">{siteName || "未命名站点"}</p>
                    <p className="text-xs text-ink-muted truncate mt-0.5">{siteDescription || "暂无站点简介"}</p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="wb-site-name" className="block text-xs font-medium text-ink">
                      站点名称
                    </label>
                    <input
                      id="wb-site-name"
                      type="text"
                      value={siteName}
                      onChange={(e) => handleSiteFieldChange(SITE_CONFIG_KEYS.name, e.target.value)}
                      placeholder="输入站点名称"
                      className="rin-field"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="wb-site-desc" className="block text-xs font-medium text-ink">
                      站点简介
                    </label>
                    <textarea
                      id="wb-site-desc"
                      rows={3}
                      value={siteDescription}
                      onChange={(e) => handleSiteFieldChange(SITE_CONFIG_KEYS.description, e.target.value)}
                      placeholder="输入站点一句话简介"
                      className="rin-field resize-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="wb-site-avatar" className="block text-xs font-medium text-ink">
                      站长头像 URL
                    </label>
                    <input
                      id="wb-site-avatar"
                      type="url"
                      value={siteAvatar}
                      onChange={(e) => handleSiteFieldChange(SITE_CONFIG_KEYS.avatar, e.target.value)}
                      placeholder="https://example.com/avatar.webp"
                      className="rin-field"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end pt-2 border-t border-hairline">
                  <button
                    type="button"
                    onClick={handleSaveGlobal}
                    disabled={saveState === "saving"}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-theme px-4 py-2 text-xs font-semibold text-white hover:bg-theme-hover disabled:opacity-60 transition-colors"
                  >
                    <i className={saveState === "saving" ? "ri-loader-4-line animate-spin" : "ri-save-3-line"} />
                    <span>{saveState === "saving" ? "保存中..." : "保存站点配置"}</span>
                  </button>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
