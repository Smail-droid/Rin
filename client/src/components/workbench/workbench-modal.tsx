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
import { ClientConfigContext } from "../../state/config";
import { ProfileContext } from "../../state/profile";
import { setThemeMode, useColorMode, type ResolvedColorMode } from "../../utils/darkModeUtils";
import {
  MAC_THEMES,
  MULTI_COLOR_PALETTES,
  TITLE_EFFECT_OPTIONS,
  TITLE_FONT_OPTIONS,
  applyCustomPalettes,
  applyPartitionSkin,
  applyThemeColor,
  applyThemeFontFamily,
  applyThemeFontSize,
  applyThemePalette,
  applyThemeTitleEffect,
  applyThemeTitleFont,
  evaluatePaletteContrast,
  getMacThemeDefinition,
  parseCustomPalettes,
  parsePartitionSkin,
  type CustomBasePalette,
  type CustomPalettesByScheme,
  type MacThemeId,
  type MultiColorPalette,
  type PartitionSkinConfig,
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
import {
  HairlineIcon,
  resolveHairlineIconName,
  type HairlineIconName,
} from "../hairline-icons";

export type WorkbenchSectionId =
  | "appearance"
  | "skin"
  | "navigation"
  | "reading"
  | "site"
  | "ai"
  | "security"
  | "openlist"
  | "ops";

type WorkbenchSectionGroup = "personal" | "admin";

interface WorkbenchSectionMeta {
  id: WorkbenchSectionId;
  label: string;
  subtitle: string;
  icon: HairlineIconName;
  group: WorkbenchSectionGroup;
  adminOnly?: boolean;
}

const WORKBENCH_SECTIONS: WorkbenchSectionMeta[] = [
  {
    id: "appearance",
    label: "外观主题",
    subtitle: "素昼 / 暮色 / 夜阑三态基调、画廊色盘、悬浮球样式与对比度保护",
    icon: "palette",
    group: "personal",
  },
  {
    id: "skin",
    label: "分区皮肤",
    subtitle: "独立定制侧边栏与主画布背景纹理、透明度、磨砂模糊及强调色微调",
    icon: "skin",
    group: "personal",
  },
  {
    id: "navigation",
    label: "布局侧栏",
    subtitle: "侧边栏显隐与折叠、首页默认视图、页面栏目排序与播放器停靠",
    icon: "layout",
    group: "personal",
  },
  {
    id: "reading",
    label: "阅读氛围",
    subtitle: "克制环境粒子、正文字体、标题排版、阅读字号与顶部进度条",
    icon: "reading",
    group: "personal",
  },
  {
    id: "site",
    label: "站点配置",
    subtitle: "站点名称、简介、头像、分页数、页脚署名与基础开关",
    icon: "site",
    group: "admin",
    adminOnly: true,
  },
  {
    id: "ai",
    label: "智能助手",
    subtitle: "AI 导读总开关与模型提示词工坊快捷入口",
    icon: "ai",
    group: "admin",
    adminOnly: true,
  },
  {
    id: "security",
    label: "安全访问",
    subtitle: "公共图床上传权限、内容加锁与图床口令管理入口",
    icon: "shield",
    group: "admin",
    adminOnly: true,
  },
  {
    id: "openlist",
    label: "网盘挂载",
    subtitle: "配置 OpenList Worker 挂载地址与前台导航展示策略",
    icon: "cloud",
    group: "admin",
    adminOnly: true,
  },
  {
    id: "ops",
    label: "系统运维",
    subtitle: "全站内容管理、系统健康诊断、异步队列与撰写工坊直达",
    icon: "ops",
    group: "admin",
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

const SIDEBAR_ACCENT_PRESETS: Array<{ label: string; hex: string }> = [
  { label: "访达蓝", hex: "#0066D6" },
  { label: "莫兰迪玫瑰", hex: "#A94B63" },
  { label: "暖棕琥珀", hex: "#9A4E12" },
  { label: "青瓷松石", hex: "#0F766E" },
  { label: "紫罗兰", hex: "#7C3AED" },
  { label: "跟随主题", hex: "" },
];

const OPS_QUICK_ENTRIES: Array<{
  label: string;
  desc: string;
  href: string;
  icon: HairlineIconName;
}> = [
  { label: "内容总览", desc: "全站资产统计与运行指标", href: "/admin/dashboard", icon: "home" },
  { label: "影集图床", desc: "管理 R2 视觉资产与画廊", href: "/gallery", icon: "gallery" },
  { label: "音廊电台", desc: "管理曲库与沉浸式播放队列", href: "/music", icon: "music" },
  { label: "标签整理", desc: "查看并整理全站标签索引", href: "/hashtags", icon: "hashtags" },
  { label: "系统诊断", desc: "健康巡检、SEO 与离线回填", href: "/admin/ops", icon: "ops" },
  { label: "任务队列", desc: "边缘分布式异步队列状态", href: "/admin/queue-status", icon: "queue" },
  { label: "撰写手记", desc: "进入沉浸式文章创作工坊", href: "/writing", icon: "moments" },
];

const SECURITY_QUICK_ENTRIES: Array<{
  label: string;
  desc: string;
  href: string;
  icon: HairlineIconName;
}> = [
  { label: "内容加锁", desc: "管理隐私文章保护与授权验证规则", href: "/admin/access", icon: "shield" },
  { label: "图床口令", desc: "配置外部图床上传凭证与接入密钥", href: "/admin/tokens", icon: "pin" },
];

function isValidSection(value: string | undefined, isAdmin: boolean): WorkbenchSectionId {
  if (!value) return "appearance";
  if (value === "quicknav") {
    return isAdmin ? "ops" : "navigation";
  }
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
  } catch (err) {
    console.warn(`[workbench-modal] Failed to read sessionStorage key "${key}":`, err);
    return {};
  }
}

function writeLocalConfigPatch(patch: Record<string, unknown>, writeVisitorOverrides = true) {
  try {
    const currentConfig = readSessionJson("config");
    sessionStorage.setItem("config", JSON.stringify({ ...currentConfig, ...patch }));
    if (writeVisitorOverrides) {
      const currentOverrides = readSessionJson("rin_visitor_overrides");
      sessionStorage.setItem(
        "rin_visitor_overrides",
        JSON.stringify({ ...currentOverrides, ...patch })
      );
    }
  } catch (err) {
    console.warn("[workbench-modal] Failed to write local config patch:", err);
  }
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
  } catch (err) {
    console.warn("[workbench-modal] Failed to clear visitor override keys:", err);
  }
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
        checked ? "border-theme bg-theme" : "border-hairline bg-ink/[0.12]"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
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
  const rawClientConfig = useContext(ClientConfigContext);
  const profile = useContext(ProfileContext);
  const colorMode = useColorMode();
  const isAdmin = Boolean(profile?.permission);

  const [activeSection, setActiveSection] = useState<WorkbenchSectionId>(() =>
    isValidSection(initialSection, isAdmin)
  );
  const [editingScheme, setEditingScheme] = useState<MacThemeId>(colorMode);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [pendingAdminChanges, setPendingAdminChanges] = useState<Record<string, unknown>>({});

  // Section 1: Appearance
  const [themePreset, setThemePreset] = useState<string>(siteConfig.themePreset);
  const [orbVisible, setOrbVisible] = useState<boolean>(siteConfig.workbenchOrbVisible);
  const [orbIconMode, setOrbIconMode] = useState<"default" | "avatar" | "custom">(
    siteConfig.workbenchOrbIconMode
  );
  const [orbCustomUrl, setOrbCustomUrl] = useState<string>(siteConfig.workbenchOrbCustomUrl);
  const [customPalettesEnabled, setCustomPalettesEnabled] = useState<boolean>(
    siteConfig.themeCustomPalettesEnabled
  );
  const [customPalettes, setCustomPalettes] = useState<CustomPalettesByScheme>(() =>
    parseCustomPalettes(siteConfig.themeCustomPalettes)
  );

  // Section 2: Partition Skin
  const [partitionSkin, setPartitionSkin] = useState<PartitionSkinConfig>(() =>
    parsePartitionSkin(siteConfig.themePartitionSkin)
  );

  // Section 3: Layout & Sidebar
  const [sidebarEnabled, setSidebarEnabled] = useState<boolean>(siteConfig.navSidebarEnabled);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(siteConfig.navSidebarCollapsed);
  const [homepageMode, setHomepageMode] = useState<"bubbles" | "articles">(siteConfig.homepageMode);
  const [musicDockPosition, setMusicDockPosition] = useState<"top" | "bottom">(
    siteConfig.musicDockPosition
  );
  const [musicDefaultExpanded, setMusicDefaultExpanded] = useState<boolean>(
    siteConfig.musicDefaultExpanded
  );
  const [navItems, setNavItems] = useState<SidebarNavItemConfig[]>(siteConfig.navItemsConfig);

  // Section 4: Reading & Ambience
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
  const [readingProgress, setReadingProgress] = useState<boolean>(siteConfig.themeReadingProgress);

  // Section 5: Site Config (Admin)
  const [siteName, setSiteName] = useState<string>(siteConfig.name);
  const [siteDescription, setSiteDescription] = useState<string>(siteConfig.description);
  const [siteAvatar, setSiteAvatar] = useState<string>(siteConfig.avatar);
  const [sitePageSize, setSitePageSize] = useState<number>(siteConfig.pageSize || 5);
  const [footerByText, setFooterByText] = useState<string>(
    String(rawClientConfig.get("footer.by_text") ?? "")
  );
  const [footerByUrl, setFooterByUrl] = useState<string>(
    String(rawClientConfig.get("footer.by_url") ?? "")
  );
  const [rssEnabled, setRssEnabled] = useState<boolean>(rawClientConfig.getBoolean("rss"));
  const [loginEnabled, setLoginEnabled] = useState<boolean>(
    rawClientConfig.get("login.enabled") !== false &&
      rawClientConfig.get("login.enabled") !== "false"
  );

  // Section 6: AI Assistant (Admin)
  const [aiSummaryEnabled, setAiSummaryEnabled] = useState<boolean>(siteConfig.aiSummaryEnabled);

  // Section 7: Security & Access (Admin)
  const [allowPublicUpload, setAllowPublicUpload] = useState<boolean>(
    siteConfig.storageAllowPublicUpload
  );

  // Section 8: OpenList Mount (Admin)
  const [openlistWorkerUrl, setOpenlistWorkerUrl] = useState<string>(siteConfig.openlistWorkerUrl);
  const [openlistShowInNav, setOpenlistShowInNav] = useState<boolean>(siteConfig.openlistShowInNav);
  const [openlistNavTitle, setOpenlistNavTitle] = useState<string>(siteConfig.openlistNavTitle);

  // Sync draft state snapshot when modal opens
  useEffect(() => {
    if (!open) return;
    setActiveSection(isValidSection(initialSection, isAdmin));
    setEditingScheme(colorMode);
    setSaveState("idle");
    setPendingAdminChanges({});

    setThemePreset(siteConfig.themePreset);

    let localOrbVisible = siteConfig.workbenchOrbVisible;
    try {
      const stored = localStorage.getItem("rin_workbench_orb_visible");
      if (stored === "0" || stored === "false") localOrbVisible = false;
      if (stored === "1" || stored === "true") localOrbVisible = true;
    } catch (err) {
      console.warn("[workbench-modal] Failed to read orb visibility:", err);
    }
    setOrbVisible(localOrbVisible);
    setOrbIconMode(siteConfig.workbenchOrbIconMode);
    setOrbCustomUrl(siteConfig.workbenchOrbCustomUrl);

    setCustomPalettesEnabled(siteConfig.themeCustomPalettesEnabled);
    setCustomPalettes(parseCustomPalettes(siteConfig.themeCustomPalettes));
    setPartitionSkin(parsePartitionSkin(siteConfig.themePartitionSkin));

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
    } catch (err) {
      console.warn("[workbench-modal] Failed to read visitor ambience preference:", err);
    }
    setAmbienceMode(activeAmbience);
    setAmbienceIntensity(activeIntensity);
    setBodyFont((siteConfig.themeFontFamily as ThemeFontFamily) || "sans");
    setTitleFont((siteConfig.themeTitleFont as TitleFont) || "serif");
    setTitleEffect((siteConfig.themeTitleEffect as TitleEffect) || "clean");
    setFontSize(siteConfig.themeFontSize || 16);
    setReadingProgress(siteConfig.themeReadingProgress);

    setSiteName(siteConfig.name);
    setSiteDescription(siteConfig.description);
    setSiteAvatar(siteConfig.avatar);
    setSitePageSize(siteConfig.pageSize || 5);
    setFooterByText(String(rawClientConfig.get("footer.by_text") ?? ""));
    setFooterByUrl(String(rawClientConfig.get("footer.by_url") ?? ""));
    setRssEnabled(rawClientConfig.getBoolean("rss"));
    setLoginEnabled(
      rawClientConfig.get("login.enabled") !== false &&
        rawClientConfig.get("login.enabled") !== "false"
    );

    setAiSummaryEnabled(siteConfig.aiSummaryEnabled);
    setAllowPublicUpload(siteConfig.storageAllowPublicUpload);
    setOpenlistWorkerUrl(siteConfig.openlistWorkerUrl);
    setOpenlistShowInNav(siteConfig.openlistShowInNav);
    setOpenlistNavTitle(siteConfig.openlistNavTitle);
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

  const personalSections = useMemo(
    () => WORKBENCH_SECTIONS.filter((sec) => sec.group === "personal"),
    []
  );

  const adminSections = useMemo(
    () => (isAdmin ? WORKBENCH_SECTIONS.filter((sec) => sec.group === "admin") : []),
    [isAdmin]
  );

  const visibleSections = useMemo(
    () => [...personalSections, ...adminSections],
    [personalSections, adminSections]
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

  // Clean 3-state macOS theme switch WITHOUT clobbering custom palette or curated palette
  const handleSelectMacTheme = useCallback(
    (mode: ResolvedColorMode) => {
      setThemeMode(mode);
      setEditingScheme(mode);
      stageChange({ [SITE_CONFIG_KEYS.themeColorMode]: mode });
    },
    [stageChange]
  );

  const handleSelectCuratedPalette = useCallback(
    (palette: MultiColorPalette) => {
      setThemePreset(palette.id);
      applyThemePalette(palette);
      stageChange({
        [SITE_CONFIG_KEYS.themePreset]: palette.id,
        [SITE_CONFIG_KEYS.themeColor]: palette.primary,
        [SITE_CONFIG_KEYS.themeSecondaryColor]: palette.secondary,
      });
    },
    [stageChange]
  );

  const handleSelectMacNativePalette = useCallback(() => {
    const def = getMacThemeDefinition(colorMode);
    setThemePreset("mac_default");
    applyThemeColor(def.tokens.accent, def.tokens.accentSecondary, "mac_default");
    stageChange({
      [SITE_CONFIG_KEYS.themePreset]: "mac_default",
      [SITE_CONFIG_KEYS.themeColor]: def.tokens.accent,
      [SITE_CONFIG_KEYS.themeSecondaryColor]: def.tokens.accentSecondary,
    });
  }, [colorMode, stageChange]);

  const handleToggleOrbVisible = useCallback(
    (next: boolean) => {
      setOrbVisible(next);
      try {
        localStorage.setItem("rin_workbench_orb_visible", next ? "1" : "0");
      } catch (err) {
        console.warn("[workbench-modal] Failed to persist orb visibility:", err);
      }
      window.dispatchEvent(
        new CustomEvent("rin:orb-visibility-changed", { detail: { visible: next } })
      );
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

  const handleUpdatePartitionSkin = useCallback(
    (patch: Partial<PartitionSkinConfig>) => {
      setPartitionSkin((prev) => {
        const next: PartitionSkinConfig = { ...prev, ...patch };
        applyPartitionSkin(next);
        stageChange({
          [SITE_CONFIG_KEYS.themePartitionSkin]: JSON.stringify(next),
        });
        return next;
      });
    },
    [stageChange]
  );

  const handleResetPartitionSkin = useCallback(() => {
    const empty: PartitionSkinConfig = {};
    setPartitionSkin(empty);
    applyPartitionSkin(empty);
    stageChange({
      [SITE_CONFIG_KEYS.themePartitionSkin]: JSON.stringify(empty),
    });
    emitToast("已还原默认磨砂皮肤", "info");
  }, [stageChange]);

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
      window.dispatchEvent(
        new CustomEvent("rin:sidebar-collapse-changed", { detail: { collapsed: next } })
      );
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
      const nextIntensity =
        mode !== "none" && ambienceIntensity === "off" ? "subtle" : ambienceIntensity;
      if (nextIntensity !== ambienceIntensity) {
        setAmbienceIntensity(nextIntensity);
      }
      try {
        sessionStorage.setItem("rin_visitor_ambience", mode);
        sessionStorage.setItem("rin_visitor_ambience_intensity", nextIntensity);
      } catch (err) {
        console.warn("[workbench-modal] Failed to persist ambience mode:", err);
      }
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
      } catch (err) {
        console.warn("[workbench-modal] Failed to persist ambience intensity:", err);
      }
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

  const handleReadingProgress = useCallback(
    (next: boolean) => {
      setReadingProgress(next);
      stageChange({ [SITE_CONFIG_KEYS.themeReadingProgress]: next });
    },
    [stageChange]
  );

  const handleSitePageSize = useCallback(
    (rawValue: string) => {
      const parsed = Number.parseInt(rawValue, 10);
      const clamped = Number.isNaN(parsed) ? 5 : Math.min(50, Math.max(1, parsed));
      setSitePageSize(clamped);
      stageChange({ [SITE_CONFIG_KEYS.pageSize]: clamped });
    },
    [stageChange]
  );

  const handleSaveGlobal = useCallback(async () => {
    if (!isAdmin || saveState === "saving") return;

    const payload: Record<string, unknown> = {
      [SITE_CONFIG_KEYS.themeColorMode]: colorMode,
      [SITE_CONFIG_KEYS.themePreset]: themePreset,
      [SITE_CONFIG_KEYS.themeCustomPalettesEnabled]: customPalettesEnabled,
      [SITE_CONFIG_KEYS.themeCustomPalettes]: JSON.stringify(customPalettes),
      [SITE_CONFIG_KEYS.themePartitionSkin]: JSON.stringify(partitionSkin),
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
      [SITE_CONFIG_KEYS.themeReadingProgress]: readingProgress,
      [SITE_CONFIG_KEYS.name]: siteName.trim(),
      [SITE_CONFIG_KEYS.description]: siteDescription.trim(),
      [SITE_CONFIG_KEYS.avatar]: siteAvatar.trim(),
      [SITE_CONFIG_KEYS.pageSize]: sitePageSize,
      "footer.by_text": footerByText.trim(),
      "footer.by_url": footerByUrl.trim(),
      rss: rssEnabled,
      "login.enabled": loginEnabled,
      [SITE_CONFIG_KEYS.aiSummaryEnabled]: aiSummaryEnabled,
      [SITE_CONFIG_KEYS.storageAllowPublicUpload]: allowPublicUpload,
      [SITE_CONFIG_KEYS.openlistWorkerUrl]: openlistWorkerUrl.trim(),
      [SITE_CONFIG_KEYS.openlistShowInNav]: openlistShowInNav,
      [SITE_CONFIG_KEYS.openlistNavTitle]: openlistNavTitle.trim() || "资源列表",
      ...pendingAdminChanges,
    };

    setSaveState("saving");
    try {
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
    } catch (err) {
      console.warn("[workbench-modal] Failed to save global config:", err);
      setSaveState("idle");
      const message = err instanceof Error ? err.message : "网络请求异常";
      emitToast(`保存失败：${message}`, "error");
    }
  }, [
    isAdmin,
    saveState,
    colorMode,
    themePreset,
    customPalettesEnabled,
    customPalettes,
    partitionSkin,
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
    readingProgress,
    siteName,
    siteDescription,
    siteAvatar,
    sitePageSize,
    footerByText,
    footerByUrl,
    rssEnabled,
    loginEnabled,
    aiSummaryEnabled,
    allowPublicUpload,
    openlistWorkerUrl,
    openlistShowInNav,
    openlistNavTitle,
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

  const hasUnsavedAdminChanges = Object.keys(pendingAdminChanges).length > 0;
  const activeSidebarAccent = (
    partitionSkin.activeAccent ||
    partitionSkin.sidebarAccent ||
    ""
  ).toUpperCase();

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
      <div className="w-[min(960px,94vw)] h-[min(84vh,720px)] flex flex-col md:flex-row rounded-2xl border border-hairline bg-surface/95 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.3)] overflow-hidden text-ink ani-show-fast">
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
                <span
                  className="h-3 w-3 rounded-full bg-[#FFBD2E] border border-black/10"
                  aria-hidden="true"
                />
                <span
                  className="h-3 w-3 rounded-full bg-[#27C93F] border border-black/10"
                  aria-hidden="true"
                />
              </div>
              <span className="text-[13px] font-semibold tracking-tight text-ink">工作台</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭窗口"
              className="md:hidden flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06]"
            >
              <HairlineIcon name="close" size={16} strokeWidth={1.5} />
            </button>
          </div>

          {/* Section Navigation (Grouped into 个人偏好 + 站点管理) */}
          <nav
            aria-label="工作台分类"
            className="flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto px-2.5 py-2 md:py-2.5 md:flex-1"
          >
            <div className="hidden md:block px-2.5 pt-0.5 pb-1 text-[10px] font-semibold tracking-wider text-ink-muted/80">
              个人偏好
            </div>
            {personalSections.map((section) => {
              const active = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  className={`flex items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 md:h-[34px] text-[13px] whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? "bg-theme/[0.12] text-theme font-semibold"
                      : "text-ink-muted hover:text-ink hover:bg-ink/[0.05] font-medium"
                  }`}
                >
                  <HairlineIcon name={section.icon} size={16} strokeWidth={1.45} />
                  <span>{section.label}</span>
                </button>
              );
            })}

            {isAdmin ? (
              <>
                <div className="hidden md:block mt-2.5 pt-2.5 border-t border-hairline/70 px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-ink-muted/80">
                  站点管理
                </div>
                <span
                  aria-hidden="true"
                  className="md:hidden mx-1 my-1 w-px shrink-0 bg-hairline"
                />
                {adminSections.map((section) => {
                  const active = activeSection === section.id;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setActiveSection(section.id)}
                      className={`flex items-center gap-2.5 rounded-[7px] px-2.5 py-1.5 md:h-[34px] text-[13px] whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? "bg-theme/[0.12] text-theme font-semibold"
                          : "text-ink-muted hover:text-ink hover:bg-ink/[0.05] font-medium"
                      }`}
                    >
                      <HairlineIcon name={section.icon} size={16} strokeWidth={1.45} />
                      <span>{section.label}</span>
                    </button>
                  );
                })}
              </>
            ) : null}
          </nav>

          {/* Bottom Orb Visibility Toggle & Version (Desktop) */}
          <div className="hidden md:flex flex-col gap-2.5 border-t border-hairline/70 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">悬浮球显示</span>
              <ToggleSwitch
                checked={orbVisible}
                onChange={handleToggleOrbVisible}
                label="切换悬浮球显示"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-muted/80">
              <span>macOS Gallery</span>
              <span className="font-mono">v2.1</span>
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
              <p className="text-xs text-ink-muted truncate mt-0.5">
                {currentSectionMeta.subtitle}
              </p>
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
                      <HairlineIcon name="check" size={14} strokeWidth={1.8} />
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
                <HairlineIcon name="close" size={16} strokeWidth={1.5} />
              </button>
            </div>
          </header>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
            {/* SECTION 1: APPEARANCE (外观主题) */}
            {activeSection === "appearance" ? (
              <>
                {/* 3 macOS Themes */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      macOS 三态主题
                    </h3>
                    <span className="text-[11px] text-ink-muted">切换模式不覆盖自定义色板</span>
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
                              ? "border-theme bg-theme/[0.08]"
                              : "border-hairline bg-canvas/40 hover:border-ink-muted/40 hover:bg-canvas/80"
                          }`}
                        >
                          <div className="w-full flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                              <HairlineIcon
                                name={
                                  theme.id === "light"
                                    ? "day"
                                    : theme.id === "dusk"
                                    ? "dusk"
                                    : "night"
                                }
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

                {/* Curated Gallery Palettes */}
                <section className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">画廊精选色盘</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        内置语义协调多色系方案，或切回 macOS 原生默认色阶
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSelectMacNativePalette}
                      className={`inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-xs font-medium transition-colors shrink-0 ${
                        themePreset === "mac_default"
                          ? "border-theme bg-theme/[0.12] text-theme"
                          : "border-hairline bg-surface text-ink-muted hover:text-ink"
                      }`}
                    >
                      <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
                      <span>macOS 原生</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {MULTI_COLOR_PALETTES.map((palette) => {
                      const active = themePreset === palette.id;
                      const dotColor =
                        colorMode === "dark" ? palette.primaryDark : palette.primary;
                      return (
                        <button
                          key={palette.id}
                          type="button"
                          onClick={() => handleSelectCuratedPalette(palette)}
                          title={palette.description}
                          className={`flex items-center gap-2 rounded-[9px] border px-2.5 py-2 text-left transition-colors ${
                            active
                              ? "border-theme bg-theme/[0.08] text-theme"
                              : "border-hairline bg-surface text-ink hover:border-ink-muted/40"
                          }`}
                        >
                          <span
                            className="h-4 w-4 shrink-0 rounded-full border border-black/15 dark:border-white/20"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate text-xs font-medium">{palette.name}</span>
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
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        自定义可拖动工作台悬浮球的显示图标
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex md:hidden items-center gap-2">
                        <span className="text-xs text-ink-muted">显示</span>
                        <ToggleSwitch
                          checked={orbVisible}
                          onChange={handleToggleOrbVisible}
                          label="悬浮球显示"
                        />
                      </div>
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-elevated overflow-hidden shrink-0">
                        {orbIconMode === "custom" && orbCustomUrl.trim() ? (
                          <img
                            src={orbCustomUrl.trim()}
                            alt="自定义预览"
                            className="h-full w-full object-cover"
                          />
                        ) : orbIconMode === "avatar" && siteConfig.avatar ? (
                          <img
                            src={siteConfig.avatar}
                            alt="头像预览"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <HairlineIcon
                            name="workbench"
                            size={16}
                            strokeWidth={1.45}
                            className="text-theme"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "default", label: "默认图标", icon: "workbench" as HairlineIconName },
                        { id: "avatar", label: "站长头像", icon: "user" as HairlineIconName },
                        { id: "custom", label: "自定义图", icon: "gallery" as HairlineIconName },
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
                              ? "border-theme bg-theme/[0.10] text-theme"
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
                      <label
                        htmlFor="workbench-orb-url"
                        className="block text-[11px] font-medium text-ink-muted"
                      >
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
                        按基底独立微调语义色值，实时校验正文、代码块与强调色的 WCAG AA 对比度
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={customPalettesEnabled}
                      onChange={handleToggleCustomPalettes}
                      label="启用自定义配色组合"
                    />
                  </div>

                  {/* Base Scheme Switcher + Contrast Status Pills */}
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
                            : "border-amber-500/35 bg-amber-500/[0.12] text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <i
                          className={
                            contrastReport.bodySafe
                              ? "ri-shield-check-line"
                              : "ri-error-warning-line"
                          }
                        />
                        <span>正文 {contrastReport.bodyRatio}:1</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          contrastReport.codeSafe
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/35 bg-amber-500/[0.12] text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <i
                          className={
                            contrastReport.codeSafe
                              ? "ri-code-s-slash-line"
                              : "ri-error-warning-line"
                          }
                        />
                        <span>代码 {contrastReport.codeRatio}:1</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                          contrastReport.accentSafe
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/35 bg-amber-500/[0.12] text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        <i
                          className={
                            contrastReport.accentSafe
                              ? "ri-contrast-2-line"
                              : "ri-error-warning-line"
                          }
                        />
                        <span>强调 {contrastReport.accentRatio}:1</span>
                      </span>
                    </div>
                  </div>

                  {/* Color Pickers Grid */}
                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${
                      customPalettesEnabled ? "" : "opacity-65"
                    }`}
                  >
                    {PALETTE_FIELDS.map((field) => {
                      const fallbackHex = editingBaseTokens[field.key];
                      const currentHex = editingPalette[field.key] || fallbackHex;
                      return (
                        <div
                          key={field.key}
                          className="flex items-center justify-between gap-2.5 rounded-[9px] border border-hairline bg-surface px-3 py-2"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs font-medium text-ink">
                              {field.label}
                            </span>
                            <span className="block text-[10px] font-mono text-ink-muted">
                              {field.hint}
                            </span>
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
                      WCAG AA 推荐正文、代码块与强调色对比度均不低于 4.5:1
                    </span>
                    <button
                      type="button"
                      onClick={handleResetSchemePalette}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
                    >
                      <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
                      <span>一键重置基底</span>
                    </button>
                  </div>
                </section>
              </>
            ) : null}

            {/* SECTION 2: PARTITION SKIN (分区皮肤) */}
            {activeSection === "skin" ? (
              <>
                {/* Sidebar Skin */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">侧边栏皮肤</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        为左侧导航栏叠加独立背景图像、不透明度与毛玻璃模糊层
                      </p>
                    </div>
                    {partitionSkin.sidebarBgUrl ? (
                      <button
                        type="button"
                        onClick={() => handleUpdatePartitionSkin({ sidebarBgUrl: "" })}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors shrink-0"
                      >
                        <HairlineIcon name="close" size={12} strokeWidth={1.5} />
                        <span>清除图片</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="wb-skin-sidebar-url"
                      className="block text-xs font-medium text-ink"
                    >
                      侧边栏背景图 URL
                    </label>
                    <input
                      id="wb-skin-sidebar-url"
                      type="url"
                      value={partitionSkin.sidebarBgUrl || ""}
                      onChange={(e) =>
                        handleUpdatePartitionSkin({ sidebarBgUrl: e.target.value })
                      }
                      placeholder="https://example.com/sidebar-texture.webp"
                      className="rin-field"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="wb-skin-sidebar-opacity" className="font-medium text-ink">
                          侧栏贴图透明度
                        </label>
                        <span className="font-mono text-theme font-semibold">
                          {partitionSkin.sidebarOpacity ?? 35}%
                        </span>
                      </div>
                      <input
                        id="wb-skin-sidebar-opacity"
                        type="range"
                        min={0}
                        max={80}
                        step={1}
                        value={Math.min(80, Math.max(0, partitionSkin.sidebarOpacity ?? 35))}
                        onChange={(e) =>
                          handleUpdatePartitionSkin({ sidebarOpacity: Number(e.target.value) })
                        }
                        className="w-full accent-theme cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                        <span>0%</span>
                        <span>40%</span>
                        <span>80%</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="wb-skin-sidebar-blur" className="font-medium text-ink">
                          侧栏磨砂模糊
                        </label>
                        <span className="font-mono text-theme font-semibold">
                          {partitionSkin.sidebarBlur ?? 0}px
                        </span>
                      </div>
                      <input
                        id="wb-skin-sidebar-blur"
                        type="range"
                        min={0}
                        max={20}
                        step={1}
                        value={Math.min(20, Math.max(0, partitionSkin.sidebarBlur ?? 0))}
                        onChange={(e) =>
                          handleUpdatePartitionSkin({ sidebarBlur: Number(e.target.value) })
                        }
                        className="w-full accent-theme cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                        <span>0px</span>
                        <span>10px</span>
                        <span>20px</span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Main Canvas Skin */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">主画布皮肤</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        为主阅读画布叠加轻透背景层，自动限制透明度以守护文字可读性
                      </p>
                    </div>
                    {partitionSkin.mainBgUrl ? (
                      <button
                        type="button"
                        onClick={() => handleUpdatePartitionSkin({ mainBgUrl: "" })}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors shrink-0"
                      >
                        <HairlineIcon name="close" size={12} strokeWidth={1.5} />
                        <span>清除图片</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="wb-skin-main-url"
                      className="block text-xs font-medium text-ink"
                    >
                      主画布背景图 URL
                    </label>
                    <input
                      id="wb-skin-main-url"
                      type="url"
                      value={partitionSkin.mainBgUrl || ""}
                      onChange={(e) => handleUpdatePartitionSkin({ mainBgUrl: e.target.value })}
                      placeholder="https://example.com/canvas-backdrop.webp"
                      className="rin-field"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="wb-skin-main-opacity" className="font-medium text-ink">
                          主画布贴图透明度
                        </label>
                        <span className="font-mono text-theme font-semibold">
                          {partitionSkin.mainOpacity ?? 25}%
                        </span>
                      </div>
                      <input
                        id="wb-skin-main-opacity"
                        type="range"
                        min={0}
                        max={60}
                        step={1}
                        value={Math.min(60, Math.max(0, partitionSkin.mainOpacity ?? 25))}
                        onChange={(e) =>
                          handleUpdatePartitionSkin({ mainOpacity: Number(e.target.value) })
                        }
                        className="w-full accent-theme cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                        <span>0%</span>
                        <span>30%</span>
                        <span>60%</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="wb-skin-main-blur" className="font-medium text-ink">
                          主画布磨砂模糊
                        </label>
                        <span className="font-mono text-theme font-semibold">
                          {partitionSkin.mainBlur ?? 0}px
                        </span>
                      </div>
                      <input
                        id="wb-skin-main-blur"
                        type="range"
                        min={0}
                        max={20}
                        step={1}
                        value={Math.min(20, Math.max(0, partitionSkin.mainBlur ?? 0))}
                        onChange={(e) =>
                          handleUpdatePartitionSkin({ mainBlur: Number(e.target.value) })
                        }
                        className="w-full accent-theme cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] font-mono text-ink-muted">
                        <span>0px</span>
                        <span>10px</span>
                        <span>20px</span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Sidebar Accent Fine-Tuning */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">侧栏强调微调</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        独立控制左侧导航激活指示色，与正文主题色互不干扰
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetPartitionSkin}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors shrink-0"
                    >
                      <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
                      <span>还原默认磨砂</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {SIDEBAR_ACCENT_PRESETS.map((preset) => {
                      const active = preset.hex
                        ? activeSidebarAccent === preset.hex.toUpperCase()
                        : !activeSidebarAccent;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            handleUpdatePartitionSkin({
                              activeAccent: preset.hex,
                              sidebarAccent: preset.hex,
                            })
                          }
                          className={`flex items-center gap-2 rounded-[9px] border px-3 py-2 text-xs font-medium transition-colors ${
                            active
                              ? "border-theme bg-theme/[0.10] text-theme"
                              : "border-hairline bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          {preset.hex ? (
                            <span
                              className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/20"
                              style={{ backgroundColor: preset.hex }}
                            />
                          ) : (
                            <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-dashed border-theme bg-theme/[0.15]" />
                          )}
                          <span className="truncate">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              </>
            ) : null}

            {/* SECTION 3: NAVIGATION & LAYOUT (布局侧栏) */}
            {activeSection === "navigation" ? (
              <>
                {/* Sidebar Master Switches */}
                <section className="rounded-xl border border-hairline bg-canvas/40 divide-y divide-hairline">
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="text-[13px] font-semibold text-ink">启用左侧边栏</p>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        关闭后隐藏桌面端侧栏，自动启用悬浮音乐条，仍可通过悬浮球与首页星系中枢畅游全站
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

                {/* Homepage Mode & Fallback Player Dock */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-2.5">
                    <h3 className="text-[13px] font-semibold text-ink">首页默认视图</h3>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "bubbles", label: "星廊星系中枢", icon: "home" as HairlineIconName },
                          {
                            id: "articles",
                            label: "手记归档流",
                            icon: "articles" as HairlineIconName,
                          },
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
                                ? "border-theme bg-theme/[0.10] text-theme"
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
                    <div>
                      <h3 className="text-[13px] font-semibold text-ink">备用播放器停靠</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        侧边栏隐藏时悬浮播放器的停靠位置
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: "bottom", label: "底部", icon: "ri-layout-bottom-2-line" },
                          { id: "top", label: "顶部", icon: "ri-layout-top-2-line" },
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
                                ? "border-theme bg-theme/[0.10] text-theme"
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
                      <HairlineIcon name="reset" size={12} strokeWidth={1.5} />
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
                            <HairlineIcon
                              name={resolveHairlineIconName(item.id)}
                              size={15}
                              strokeWidth={1.5}
                            />
                          </span>
                          <div className="min-w-0">
                            <span className="block truncate text-[13px] font-medium text-ink">
                              {item.label}
                            </span>
                            <span className="block truncate text-[10px] font-mono text-ink-muted">
                              {item.href}
                            </span>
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
                            <HairlineIcon name="chevronUp" size={13} strokeWidth={1.6} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveNavItem(idx, 1)}
                            disabled={idx === navItems.length - 1}
                            title="下移"
                            aria-label={`下移 ${item.label}`}
                            className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-hairline text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-30 transition-colors"
                          >
                            <HairlineIcon name="chevronDown" size={13} strokeWidth={1.6} />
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

            {/* SECTION 4: READING & AMBIENCE (阅读氛围) */}
            {activeSection === "reading" ? (
              <>
                {/* Restrained Ambient Particles */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-3.5">
                  <div>
                    <h3 className="text-[13px] font-semibold text-ink">环境氛围粒子</h3>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      自动避开阅读正文区，默认采用低密度极简柔和模式
                    </p>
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
                              ? "border-theme bg-theme/[0.10] text-theme"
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

                {/* Body Font, Font Size & Reading Progress Bar */}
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
                                ? "border-theme bg-theme/[0.10] text-theme"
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
                  <div className="space-y-2 pt-2 border-t border-hairline/70">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="workbench-font-size"
                        className="text-[13px] font-semibold text-ink"
                      >
                        阅读基准字号
                      </label>
                      <span className="font-mono text-xs font-semibold text-theme">
                        {fontSize}px
                      </span>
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

                  {/* Reading Progress Bar Toggle */}
                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-hairline/70">
                    <div>
                      <p className="text-[13px] font-semibold text-ink">顶部阅读进度条</p>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        浏览长文手记时在视口顶端以极细线条指示阅读进度
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={readingProgress}
                      onChange={handleReadingProgress}
                      label="开启顶部阅读进度条"
                    />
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
                                ? "border-theme bg-theme/[0.10] text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <span className="text-xs font-semibold">{opt.label}</span>
                            <span className="text-[10px] opacity-75 mt-0.5 line-clamp-1">
                              {opt.description}
                            </span>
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
                                ? "border-theme bg-theme/[0.10] text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <span className="text-xs font-semibold">{opt.label}</span>
                            <span className="text-[10px] opacity-75 mt-0.5 line-clamp-1">
                              {opt.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              </>
            ) : null}

            {/* SECTION 5: SITE CONFIG (站点配置 — ADMIN ONLY) */}
            {activeSection === "site" && isAdmin ? (
              <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                <div className="flex items-center gap-3.5 pb-3 border-b border-hairline">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface overflow-hidden">
                    {siteAvatar.trim() ? (
                      <img
                        src={siteAvatar.trim()}
                        alt={siteName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <HairlineIcon
                        name="user"
                        size={20}
                        strokeWidth={1.45}
                        className="text-ink-muted"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate">
                      {siteName || "未命名站点"}
                    </p>
                    <p className="text-xs text-ink-muted truncate mt-0.5">
                      {siteDescription || "暂无站点简介"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="wb-site-name" className="block text-xs font-medium text-ink">
                      站点名称
                    </label>
                    <input
                      id="wb-site-name"
                      type="text"
                      value={siteName}
                      onChange={(e) => {
                        setSiteName(e.target.value);
                        stageChange({ [SITE_CONFIG_KEYS.name]: e.target.value });
                      }}
                      placeholder="输入站点名称"
                      className="rin-field"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="wb-site-page-size"
                      className="block text-xs font-medium text-ink"
                    >
                      每页文章数量
                    </label>
                    <input
                      id="wb-site-page-size"
                      type="number"
                      min={1}
                      max={50}
                      value={sitePageSize}
                      onChange={(e) => handleSitePageSize(e.target.value)}
                      className="rin-field font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wb-site-desc" className="block text-xs font-medium text-ink">
                    站点简介
                  </label>
                  <textarea
                    id="wb-site-desc"
                    rows={2}
                    value={siteDescription}
                    onChange={(e) => {
                      setSiteDescription(e.target.value);
                      stageChange({ [SITE_CONFIG_KEYS.description]: e.target.value });
                    }}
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
                    onChange={(e) => {
                      setSiteAvatar(e.target.value);
                      stageChange({ [SITE_CONFIG_KEYS.avatar]: e.target.value });
                    }}
                    placeholder="https://example.com/avatar.webp"
                    className="rin-field"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-hairline/70">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="wb-footer-by-text"
                      className="block text-xs font-medium text-ink"
                    >
                      页脚署名文字
                    </label>
                    <input
                      id="wb-footer-by-text"
                      type="text"
                      value={footerByText}
                      onChange={(e) => {
                        setFooterByText(e.target.value);
                        stageChange({ "footer.by_text": e.target.value });
                      }}
                      placeholder="例如 80hou"
                      className="rin-field"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="wb-footer-by-url"
                      className="block text-xs font-medium text-ink"
                    >
                      页脚署名链接
                    </label>
                    <input
                      id="wb-footer-by-url"
                      type="url"
                      value={footerByUrl}
                      onChange={(e) => {
                        setFooterByUrl(e.target.value);
                        stageChange({ "footer.by_url": e.target.value });
                      }}
                      placeholder="https://example.com"
                      className="rin-field font-mono"
                    />
                  </div>
                </div>

                <div className="divide-y divide-hairline rounded-[10px] border border-hairline bg-surface">
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div>
                      <p className="text-xs font-semibold text-ink">原生 RSS 订阅源</p>
                      <p className="text-[11px] text-ink-muted">
                        对外提供 /feed 与 /rss.xml 订阅入口
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={rssEnabled}
                      onChange={(next) => {
                        setRssEnabled(next);
                        stageChange({ rss: next });
                      }}
                      label="开启原生 RSS 订阅源"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div>
                      <p className="text-xs font-semibold text-ink">开放访客登录</p>
                      <p className="text-[11px] text-ink-muted">
                        控制前台登录入口是否对普通访客开放
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={loginEnabled}
                      onChange={(next) => {
                        setLoginEnabled(next);
                        stageChange({ "login.enabled": next });
                      }}
                      label="开放访客登录"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-hairline">
                  <button
                    type="button"
                    onClick={() => handleNavigate("/admin/settings")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-theme transition-colors"
                  >
                    <HairlineIcon name="external" size={13} strokeWidth={1.5} />
                    <span>打开完整高级设置</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveGlobal}
                    disabled={saveState === "saving"}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-theme px-4 py-2 text-xs font-semibold text-white hover:bg-theme-hover disabled:opacity-60 transition-colors"
                  >
                    <i
                      className={
                        saveState === "saving" ? "ri-loader-4-line animate-spin" : "ri-save-3-line"
                      }
                    />
                    <span>{saveState === "saving" ? "保存中..." : "保存站点配置"}</span>
                  </button>
                </div>
              </section>
            ) : null}

            {/* SECTION 6: AI ASSISTANT (智能助手 — ADMIN ONLY) */}
            {activeSection === "ai" && isAdmin ? (
              <section className="space-y-3.5">
                <div className="rounded-xl border border-hairline bg-canvas/40 p-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-[13px] font-semibold text-ink">发布时自动生成文章导读</h3>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      新文章发布或触发离线队列回填时，自动调用大模型生成导读摘要
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={aiSummaryEnabled}
                    onChange={(next) => {
                      setAiSummaryEnabled(next);
                      stageChange({ [SITE_CONFIG_KEYS.aiSummaryEnabled]: next });
                    }}
                    label="发布时自动生成文章导读"
                  />
                </div>

                <div className="rounded-xl border border-hairline bg-canvas/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-theme/[0.10] text-theme">
                      <HairlineIcon name="ai" size={18} strokeWidth={1.45} />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">
                        AI 服务商、模型与提示词工坊
                      </h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        配置 OpenAI / Claude / Gemini 端点密钥、拉取模型列表并管理提示词预设
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNavigate("/admin/ai")}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-hairline bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-theme/50 hover:text-theme transition-colors shrink-0 self-start sm:self-auto"
                  >
                    <span>进入 AI 助手工坊</span>
                    <HairlineIcon name="chevronRight" size={13} strokeWidth={1.6} />
                  </button>
                </div>
              </section>
            ) : null}

            {/* SECTION 7: SECURITY & ACCESS (安全访问 — ADMIN ONLY) */}
            {activeSection === "security" && isAdmin ? (
              <section className="space-y-3.5">
                <div className="rounded-xl border border-hairline bg-canvas/40 p-4 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-[13px] font-semibold text-ink">开放公共图床上传</h3>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      关闭时仅管理员或持有效图床口令的客户端允许写入 R2 存储桶
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={allowPublicUpload}
                    onChange={(next) => {
                      setAllowPublicUpload(next);
                      stageChange({ [SITE_CONFIG_KEYS.storageAllowPublicUpload]: next });
                    }}
                    label="开放公共图床上传"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SECURITY_QUICK_ENTRIES.map((entry) => (
                    <button
                      key={entry.href}
                      type="button"
                      onClick={() => handleNavigate(entry.href)}
                      className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-4 py-3.5 text-left hover:border-theme/50 hover:bg-theme/[0.06] transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-theme/[0.10] text-theme">
                          <HairlineIcon name={entry.icon} size={16} strokeWidth={1.5} />
                        </span>
                        <div className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-ink group-hover:text-theme transition-colors">
                            {entry.label}
                          </span>
                          <span className="block truncate text-[11px] text-ink-muted mt-0.5">
                            {entry.desc}
                          </span>
                        </div>
                      </div>
                      <HairlineIcon
                        name="chevronRight"
                        size={14}
                        strokeWidth={1.6}
                        className="text-ink-muted group-hover:text-theme shrink-0"
                      />
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {/* SECTION 8: OPENLIST MOUNT (网盘挂载 — ADMIN ONLY) */}
            {activeSection === "openlist" && isAdmin ? (
              <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="wb-openlist-url"
                    className="block text-xs font-medium text-ink"
                  >
                    OpenList Worker 地址
                  </label>
                  <input
                    id="wb-openlist-url"
                    type="url"
                    value={openlistWorkerUrl}
                    onChange={(e) => {
                      setOpenlistWorkerUrl(e.target.value);
                      stageChange({ [SITE_CONFIG_KEYS.openlistWorkerUrl]: e.target.value });
                    }}
                    placeholder="https://openlist.example.com"
                    className="rin-field font-mono"
                  />
                  <p className="text-[11px] text-ink-muted">
                    填写边缘代理或 OpenList 实例根地址，用于聚合目录索引与文件直链浏览
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="wb-openlist-title"
                    className="block text-xs font-medium text-ink"
                  >
                    导航展示名称
                  </label>
                  <input
                    id="wb-openlist-title"
                    type="text"
                    value={openlistNavTitle}
                    onChange={(e) => {
                      setOpenlistNavTitle(e.target.value);
                      stageChange({ [SITE_CONFIG_KEYS.openlistNavTitle]: e.target.value });
                    }}
                    placeholder="资源列表"
                    className="rin-field"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5">
                  <div>
                    <p className="text-xs font-semibold text-ink">在导航栏展示网盘入口</p>
                    <p className="text-[11px] text-ink-muted">
                      开启后将在站点导航区显示 OpenList 挂载目录链接
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={openlistShowInNav}
                    onChange={(next) => {
                      setOpenlistShowInNav(next);
                      stageChange({ [SITE_CONFIG_KEYS.openlistShowInNav]: next });
                    }}
                    label="在导航栏展示网盘入口"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-hairline">
                  <button
                    type="button"
                    onClick={() => handleNavigate("/admin/openlist")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-theme transition-colors"
                  >
                    <HairlineIcon name="external" size={13} strokeWidth={1.5} />
                    <span>打开网盘目录视图</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveGlobal}
                    disabled={saveState === "saving"}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-theme px-4 py-2 text-xs font-semibold text-white hover:bg-theme-hover disabled:opacity-60 transition-colors"
                  >
                    <i
                      className={
                        saveState === "saving" ? "ri-loader-4-line animate-spin" : "ri-save-3-line"
                      }
                    />
                    <span>{saveState === "saving" ? "保存中..." : "保存网盘配置"}</span>
                  </button>
                </div>
              </section>
            ) : null}

            {/* SECTION 9: SYSTEM OPS (系统运维 — ADMIN ONLY) */}
            {activeSection === "ops" && isAdmin ? (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    管理与运维直达
                  </h3>
                  <span className="text-[11px] text-theme font-medium">管理员专属</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {OPS_QUICK_ENTRIES.map((action) => (
                    <button
                      key={action.href}
                      type="button"
                      onClick={() => handleNavigate(action.href)}
                      className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-canvas/40 px-3.5 py-3 text-left hover:border-theme/50 hover:bg-theme/[0.06] transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-theme/[0.10] text-theme">
                          <HairlineIcon name={action.icon} size={15} strokeWidth={1.5} />
                        </span>
                        <div className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-ink group-hover:text-theme transition-colors">
                            {action.label}
                          </span>
                          <span className="block truncate text-[11px] text-ink-muted">
                            {action.desc}
                          </span>
                        </div>
                      </div>
                      <HairlineIcon
                        name="chevronRight"
                        size={14}
                        strokeWidth={1.6}
                        className="text-ink-muted group-hover:text-theme shrink-0"
                      />
                    </button>
                  ))}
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
