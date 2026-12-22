import {
  Suspense,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { client } from "../../app/runtime";
import {
  DEFAULT_SIDEBAR_NAV_ITEMS,
  SITE_CONFIG_KEYS,
  useSiteConfig,
  type SidebarNavItemConfig,
} from "../../hooks/useSiteConfig";
import { importWordPressFile, uploadFavicon } from "../../page/settings-helpers";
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

// Lazy-loaded real admin views (kept out of visitor initial bundle)
const LazyAdminDashboardPage = lazy(() =>
  import("../../page/admin-dashboard").then((m) => ({ default: m.AdminDashboardPage }))
);
const LazyAdminAIPage = lazy(() =>
  import("../../page/admin-ai").then((m) => ({ default: m.AdminAIPage }))
);
const LazyAdminAccessPage = lazy(() =>
  import("../../page/admin-access").then((m) => ({ default: m.AdminAccessPage }))
);
const LazyAdminTokensPage = lazy(() =>
  import("../../page/admin-tokens").then((m) => ({ default: m.AdminTokensPage }))
);
const LazyAdminOpsHubPage = lazy(() =>
  import("../../page/admin-ops").then((m) => ({ default: m.AdminOpsHubPage }))
);
const LazyQueueStatusPage = lazy(() =>
  import("../../page/queue-status").then((m) => ({ default: m.QueueStatusPage }))
);

export type WorkbenchSectionId =
  | "appearance"
  | "skin"
  | "navigation"
  | "reading"
  | "dashboard"
  | "site"
  | "ai"
  | "security"
  | "openlist"
  | "ops";

type WorkbenchSectionGroup = "personal" | "admin";
type PageHeaderModeOption = "clean" | "banner" | "hidden";
type SecuritySubTab = "access" | "tokens";
type OpsSubTab = "health" | "queue";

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
    id: "dashboard",
    label: "内容总览",
    subtitle: "全站资产统计、文章巡检管理、置顶草稿切换与就地快速编辑",
    icon: "articles",
    group: "admin",
    adminOnly: true,
  },
  {
    id: "site",
    label: "站点配置",
    subtitle: "站点信息、页眉形态、页脚署名、Favicon、Webhook 推送与数据迁移",
    icon: "site",
    group: "admin",
    adminOnly: true,
  },
  {
    id: "ai",
    label: "智能助手",
    subtitle: "大模型服务商接入、端点连通性测试与提示词预设工作台",
    icon: "ai",
    group: "admin",
    adminOnly: true,
  },
  {
    id: "security",
    label: "安全访问",
    subtitle: "文章内容加锁、外部图床上传口令凭证与访客上传开关",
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
    subtitle: "系统健康巡检、SEO 收录广播、离线回填与边缘异步任务队列",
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

const PAGE_HEADER_MODE_OPTIONS: Array<{
  id: PageHeaderModeOption;
  label: string;
  desc: string;
  icon: string;
}> = [
  { id: "clean", label: "极简文字", desc: "干净分隔线页眉", icon: "ri-text" },
  { id: "banner", label: "微光横幅", desc: "圆角柔光横幅", icon: "ri-landscape-line" },
  { id: "hidden", label: "彻底隐藏", desc: "仅保留右侧操作键", icon: "ri-eye-off-line" },
];

const WEBHOOK_METHODS = ["POST", "GET", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
const WEBHOOK_TEMPLATE_VARS = ["${event}", "${title}", "${message}", "${url}", "${username}"] as const;

const EMBEDDED_ADMIN_SECTIONS = new Set<WorkbenchSectionId>(["dashboard", "ai", "security", "ops"]);

function isValidSection(value: string | undefined, isAdmin: boolean): WorkbenchSectionId {
  if (!value) return "appearance";
  if (value === "quicknav") {
    return isAdmin ? "dashboard" : "navigation";
  }
  const found = WORKBENCH_SECTIONS.find((s) => s.id === value);
  if (!found) return "appearance";
  if (found.adminOnly && !isAdmin) return "appearance";
  return found.id;
}

function normalizePageHeaderMode(value: unknown): PageHeaderModeOption {
  const raw = String(value ?? "clean");
  if (raw === "banner" || raw === "hidden") return raw;
  return "clean";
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
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${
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

function EmbeddedPanelFallback({ label }: { label: string }) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-2.5 py-20 text-xs text-ink-muted"
      role="status"
      aria-label={label}
    >
      <i className="ri-loader-4-line animate-spin text-2xl text-theme" />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  );
}

export function WorkbenchModal({
  open,
  initialSection,
  initialSubTab,
  openNonce = 0,
  onClose,
}: {
  open: boolean;
  initialSection?: string;
  initialSubTab?: string;
  openNonce?: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [location] = useLocation();
  const siteConfig = useSiteConfig();
  const rawClientConfig = useContext(ClientConfigContext);
  const profile = useContext(ProfileContext);
  const colorMode = useColorMode();
  const isAdmin = Boolean(profile?.permission);

  const [activeSection, setActiveSection] = useState<WorkbenchSectionId>(() =>
    isValidSection(initialSection, isAdmin)
  );
  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [securitySubTab, setSecuritySubTab] = useState<SecuritySubTab>("access");
  const [opsSubTab, setOpsSubTab] = useState<OpsSubTab>("health");
  const [editingScheme, setEditingScheme] = useState<MacThemeId>(colorMode);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [pendingAdminChanges, setPendingAdminChanges] = useState<Record<string, unknown>>({});
  const [pendingServerChanges, setPendingServerChanges] = useState<Record<string, unknown>>({});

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

  // Section 6: Site Config (Admin — full replacement for legacy /admin/settings)
  const [siteName, setSiteName] = useState<string>(siteConfig.name);
  const [siteDescription, setSiteDescription] = useState<string>(siteConfig.description);
  const [siteAvatar, setSiteAvatar] = useState<string>(siteConfig.avatar);
  const [sitePageSize, setSitePageSize] = useState<number>(siteConfig.pageSize || 5);
  const [pageHeaderMode, setPageHeaderMode] = useState<PageHeaderModeOption>(() =>
    normalizePageHeaderMode(siteConfig.pageHeaderMode)
  );
  const [pageHeaderBannerUrl, setPageHeaderBannerUrl] = useState<string>(
    siteConfig.pageHeaderBannerUrl
  );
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
  const [aiSummaryEnabled, setAiSummaryEnabled] = useState<boolean>(siteConfig.aiSummaryEnabled);
  const [cacheEnabled, setCacheEnabled] = useState<boolean>(
    rawClientConfig.getBoolean("cache.enabled")
  );
  const [clearingCache, setClearingCache] = useState<boolean>(false);

  // Server-backed webhook fields (loaded lazily when admin opens Site tab)
  const [serverConfigLoading, setServerConfigLoading] = useState<boolean>(false);
  const [serverConfigLoaded, setServerConfigLoaded] = useState<boolean>(false);
  const [webhookUrl, setWebhookUrl] = useState<string>("");
  const [webhookMethod, setWebhookMethod] = useState<string>("POST");
  const [webhookContentType, setWebhookContentType] = useState<string>("");
  const [webhookHeaders, setWebhookHeaders] = useState<string>("");
  const [webhookBodyTemplate, setWebhookBodyTemplate] = useState<string>("");
  const [webhookTestMessage, setWebhookTestMessage] = useState<string>("");
  const [testingWebhook, setTestingWebhook] = useState<boolean>(false);

  // Favicon upload & WordPress migration
  const [faviconKey, setFaviconKey] = useState<number>(() => Date.now());
  const [uploadingFavicon, setUploadingFavicon] = useState<boolean>(false);
  const [faviconSaved, setFaviconSaved] = useState<boolean>(false);
  const [importingWp, setImportingWp] = useState<boolean>(false);
  const [wpImportNotice, setWpImportNotice] = useState<string>("");

  // Section 8: Security & Access (Admin)
  const [allowPublicUpload, setAllowPublicUpload] = useState<boolean>(
    siteConfig.storageAllowPublicUpload
  );
  const [savingPublicUpload, setSavingPublicUpload] = useState<boolean>(false);

  // Section 9: OpenList Mount (Admin)
  const [openlistWorkerUrl, setOpenlistWorkerUrl] = useState<string>(siteConfig.openlistWorkerUrl);
  const [openlistShowInNav, setOpenlistShowInNav] = useState<boolean>(siteConfig.openlistShowInNav);
  const [openlistNavTitle, setOpenlistNavTitle] = useState<string>(siteConfig.openlistNavTitle);

  const faviconInputRef = useRef<HTMLInputElement | null>(null);
  const wpInputRef = useRef<HTMLInputElement | null>(null);
  const prevOpenRef = useRef<boolean>(false);
  const prevLocationRef = useRef<string>(location);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const faviconTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (faviconTimerRef.current) clearTimeout(faviconTimerRef.current);
    };
  }, []);

  // Sync section & subTab whenever opened or targeted by an open-workbench event
  useEffect(() => {
    if (!open) return;
    setActiveSection(isValidSection(initialSection, isAdmin));
    if (initialSubTab === "tokens" || initialSubTab === "access") {
      setSecuritySubTab(initialSubTab);
    }
    if (initialSubTab === "queue" || initialSubTab === "health") {
      setOpsSubTab(initialSubTab);
    }
  }, [open, initialSection, initialSubTab, openNonce, isAdmin]);

  // Sync draft state snapshot when modal transitions from closed -> open
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;

    setEditingScheme(colorMode);
    setSaveState("idle");
    setPendingAdminChanges({});
    setPendingServerChanges({});
    setServerConfigLoaded(false);
    setWpImportNotice("");
    setFaviconSaved(false);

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
    setPageHeaderMode(normalizePageHeaderMode(siteConfig.pageHeaderMode));
    setPageHeaderBannerUrl(siteConfig.pageHeaderBannerUrl);
    setFooterByText(String(rawClientConfig.get("footer.by_text") ?? ""));
    setFooterByUrl(String(rawClientConfig.get("footer.by_url") ?? ""));
    setRssEnabled(rawClientConfig.getBoolean("rss"));
    setLoginEnabled(
      rawClientConfig.get("login.enabled") !== false &&
        rawClientConfig.get("login.enabled") !== "false"
    );
    setAiSummaryEnabled(siteConfig.aiSummaryEnabled);
    setCacheEnabled(rawClientConfig.getBoolean("cache.enabled"));

    setAllowPublicUpload(siteConfig.storageAllowPublicUpload);
    setOpenlistWorkerUrl(siteConfig.openlistWorkerUrl);
    setOpenlistShowInNav(siteConfig.openlistShowInNav);
    setOpenlistNavTitle(siteConfig.openlistNavTitle);
  }, [open, colorMode, siteConfig, rawClientConfig]);

  // Lazily fetch server config when admin opens the Site tab (webhook + ai_summary.enabled)
  useEffect(() => {
    if (!open || !isAdmin || activeSection !== "site" || serverConfigLoaded) return;
    let cancelled = false;
    setServerConfigLoading(true);
    client.config
      .get("server")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          console.warn("[workbench-modal] Failed to load server config:", error);
          return;
        }
        setWebhookUrl(String(data["webhook_url"] ?? ""));
        setWebhookMethod(String(data["webhook.method"] || "POST"));
        setWebhookContentType(String(data["webhook.content_type"] ?? ""));
        setWebhookHeaders(String(data["webhook.headers"] ?? ""));
        setWebhookBodyTemplate(String(data["webhook.body_template"] ?? ""));
        if (data["ai_summary.enabled"] !== undefined) {
          setAiSummaryEnabled(
            data["ai_summary.enabled"] === true || data["ai_summary.enabled"] === "true"
          );
        }
        setServerConfigLoaded(true);
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn("[workbench-modal] Error while loading server config:", err);
        }
      })
      .finally(() => {
        if (!cancelled) setServerConfigLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, isAdmin, activeSection, serverConfigLoaded]);

  // Auto-close workbench when embedded links navigate to dedicated non-admin routes (e.g. /writing, /gallery, /music)
  useEffect(() => {
    if (!open) {
      prevLocationRef.current = location;
      return;
    }
    const prev = prevLocationRef.current;
    prevLocationRef.current = location;
    if (prev === location) return;
    if (location.startsWith("/admin")) return;
    if (location === "/" && prev.startsWith("/admin")) return;
    onClose();
  }, [location, open, onClose]);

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

  const stageServerChange = useCallback(
    (patch: Record<string, unknown>) => {
      if (!isAdmin) return;
      setPendingServerChanges((prev) => ({ ...prev, ...patch }));
      setSaveState("idle");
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
      const clamped = Number.isNaN(parsed) ? 5 : Math.min(100, Math.max(1, parsed));
      setSitePageSize(clamped);
      stageChange({ [SITE_CONFIG_KEYS.pageSize]: clamped });
    },
    [stageChange]
  );

  const handleFaviconChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setUploadingFavicon(true);
      try {
        const ok = await uploadFavicon(file, t, (msg) => emitToast(msg, "error"));
        if (ok) {
          setFaviconKey(Date.now());
          setFaviconSaved(true);
          if (faviconTimerRef.current) clearTimeout(faviconTimerRef.current);
          faviconTimerRef.current = setTimeout(() => setFaviconSaved(false), 2400);
        }
      } catch (err) {
        console.warn("[workbench-modal] Failed to upload favicon:", err);
        emitToast("Favicon 上传失败，请重试", "error");
      } finally {
        setUploadingFavicon(false);
        if (faviconInputRef.current) faviconInputRef.current.value = "";
      }
    },
    [t]
  );

  const handleWordPressImport = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingWp(true);
    setWpImportNotice("");
    try {
      const { data, error } = await importWordPressFile(file);
      if (data) {
        const summary = `成功导入 ${data.imported} 篇文章`;
        setWpImportNotice(summary);
        emitToast(summary, "success");
      } else if (error) {
        const errMsg = `导入失败：${error.value}`;
        setWpImportNotice(errMsg);
        emitToast(errMsg, "error");
      }
    } catch (err) {
      console.warn("[workbench-modal] WordPress XML import failed:", err);
      const message = err instanceof Error ? err.message : "解析 XML 文件失败";
      setWpImportNotice(`导入失败：${message}`);
      emitToast(`导入失败：${message}`, "error");
    } finally {
      setImportingWp(false);
      if (wpInputRef.current) wpInputRef.current.value = "";
    }
  }, []);

  const handleClearEdgeCache = useCallback(async () => {
    if (!isAdmin || clearingCache) return;
    setClearingCache(true);
    try {
      const { error } = await client.config.clearCache();
      if (error) {
        emitToast(`清空缓存失败：${error.value}`, "error");
      } else {
        emitToast("边缘缓存已清空", "success");
      }
    } catch (err) {
      console.warn("[workbench-modal] Failed to clear edge cache:", err);
      emitToast("清空缓存失败，请检查网络", "error");
    } finally {
      setClearingCache(false);
    }
  }, [isAdmin, clearingCache]);

  const handleTestWebhook = useCallback(async () => {
    if (!isAdmin || testingWebhook) return;
    if (!webhookUrl.trim()) {
      emitToast("请先填写 Webhook URL", "error");
      return;
    }
    setTestingWebhook(true);
    try {
      const { data, error } = await client.config.testWebhook({
        webhook_url: webhookUrl.trim(),
        "webhook.method": webhookMethod,
        "webhook.content_type": webhookContentType.trim(),
        "webhook.headers": webhookHeaders.trim(),
        "webhook.body_template": webhookBodyTemplate,
        test_message: webhookTestMessage.trim(),
      });
      if (error || !data?.success) {
        const msg = error?.value || data?.error || "Webhook 测试推送失败";
        const details = data?.details ? `（${data.details.slice(0, 120)}）` : "";
        emitToast(`${msg}${details}`, "error");
        return;
      }
      emitToast("Webhook 测试推送成功", "success");
    } catch (err) {
      console.warn("[workbench-modal] Webhook test request failed:", err);
      emitToast("Webhook 测试推送异常", "error");
    } finally {
      setTestingWebhook(false);
    }
  }, [
    isAdmin,
    testingWebhook,
    webhookUrl,
    webhookMethod,
    webhookContentType,
    webhookHeaders,
    webhookBodyTemplate,
    webhookTestMessage,
  ]);

  const handleToggleAllowPublicUpload = useCallback(
    async (next: boolean) => {
      if (!isAdmin || savingPublicUpload) return;
      setAllowPublicUpload(next);
      writeLocalConfigPatch({ [SITE_CONFIG_KEYS.storageAllowPublicUpload]: next }, false);
      setSavingPublicUpload(true);
      try {
        const { error } = await client.config.update("client", {
          [SITE_CONFIG_KEYS.storageAllowPublicUpload]: next,
        });
        if (error) {
          setAllowPublicUpload(!next);
          writeLocalConfigPatch({ [SITE_CONFIG_KEYS.storageAllowPublicUpload]: !next }, false);
          emitToast(`更新失败：${error.value}`, "error");
        } else {
          clearVisitorOverrideKeys([SITE_CONFIG_KEYS.storageAllowPublicUpload]);
          emitToast(next ? "已允许访客上传图床" : "已关闭访客图床上传", "success");
        }
      } catch (err) {
        console.warn("[workbench-modal] Failed to update allow_public_upload:", err);
        setAllowPublicUpload(!next);
        writeLocalConfigPatch({ [SITE_CONFIG_KEYS.storageAllowPublicUpload]: !next }, false);
        emitToast("更新上传权限失败", "error");
      } finally {
        setSavingPublicUpload(false);
      }
    },
    [isAdmin, savingPublicUpload]
  );

  const handleSaveGlobal = useCallback(async () => {
    if (!isAdmin || saveState === "saving") return;

    const clientPayload: Record<string, unknown> = {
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
      [SITE_CONFIG_KEYS.pageHeaderMode]: pageHeaderMode,
      [SITE_CONFIG_KEYS.pageHeaderBannerUrl]: pageHeaderBannerUrl.trim(),
      "footer.by_text": footerByText.trim(),
      "footer.by_url": footerByUrl.trim(),
      rss: rssEnabled,
      "login.enabled": loginEnabled,
      "cache.enabled": cacheEnabled,
      [SITE_CONFIG_KEYS.aiSummaryEnabled]: aiSummaryEnabled,
      [SITE_CONFIG_KEYS.storageAllowPublicUpload]: allowPublicUpload,
      [SITE_CONFIG_KEYS.openlistWorkerUrl]: openlistWorkerUrl.trim(),
      [SITE_CONFIG_KEYS.openlistShowInNav]: openlistShowInNav,
      [SITE_CONFIG_KEYS.openlistNavTitle]: openlistNavTitle.trim() || "资源列表",
      ...pendingAdminChanges,
    };

    const shouldUpdateServer =
      serverConfigLoaded || Object.keys(pendingServerChanges).length > 0;
    const serverPayload: Record<string, unknown> = serverConfigLoaded
      ? {
          webhook_url: webhookUrl.trim(),
          "webhook.method": webhookMethod,
          "webhook.content_type": webhookContentType.trim(),
          "webhook.headers": webhookHeaders.trim(),
          "webhook.body_template": webhookBodyTemplate,
          "ai_summary.enabled": String(aiSummaryEnabled),
          ...pendingServerChanges,
        }
      : { ...pendingServerChanges };

    setSaveState("saving");
    try {
      const clientRes = await client.config.update("client", clientPayload);
      if (clientRes.error) {
        setSaveState("idle");
        emitToast(`保存失败：${clientRes.error.value}`, "error");
        return;
      }

      if (shouldUpdateServer && Object.keys(serverPayload).length > 0) {
        const serverRes = await client.config.update("server", serverPayload);
        if (serverRes.error) {
          setSaveState("idle");
          emitToast(`服务端配置保存失败：${serverRes.error.value}`, "error");
          return;
        }
      }

      clearVisitorOverrideKeys(Object.keys(clientPayload));
      writeLocalConfigPatch(clientPayload, false);
      setPendingAdminChanges({});
      setPendingServerChanges({});
      setSaveState("saved");
      emitToast("已同步保存至全站配置", "success");

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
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
    pageHeaderMode,
    pageHeaderBannerUrl,
    footerByText,
    footerByUrl,
    rssEnabled,
    loginEnabled,
    cacheEnabled,
    aiSummaryEnabled,
    allowPublicUpload,
    openlistWorkerUrl,
    openlistShowInNav,
    openlistNavTitle,
    pendingAdminChanges,
    serverConfigLoaded,
    pendingServerChanges,
    webhookUrl,
    webhookMethod,
    webhookContentType,
    webhookHeaders,
    webhookBodyTemplate,
  ]);

  const editingBaseTokens = useMemo(
    () => getMacThemeDefinition(editingScheme).tokens,
    [editingScheme]
  );

  const editingPalette = customPalettes[editingScheme] || {};
  const contrastReport = useMemo(
    () => evaluatePaletteContrast(editingScheme, editingPalette),
    [editingScheme, editingPalette]
  );

  const hasUnsavedAdminChanges =
    Object.keys(pendingAdminChanges).length > 0 || Object.keys(pendingServerChanges).length > 0;
  const showHeaderSaveButton =
    isAdmin && (!EMBEDDED_ADMIN_SECTIONS.has(activeSection) || hasUnsavedAdminChanges);
  const activeSidebarAccent = (
    partitionSkin.activeAccent ||
    partitionSkin.sidebarAccent ||
    ""
  ).toUpperCase();
  const isValidOpenlistExternalUrl = /^https?:\/\//i.test(openlistWorkerUrl.trim());

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9500] flex items-center justify-center bg-black/35 backdrop-blur-md p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="macOS 统一工作台"
    >
      {/* Keep nested @rin/ui dialogs above WorkbenchModal & snap embedded sticky headers */}
      <style>{`
        .rin-modal-overlay { z-index: 9995 !important; }
        .rin-workbench-embedded .sticky.top-16 { top: 0 !important; }
      `}</style>

      <div
        className={`${
          isMaximized
            ? "w-[98vw] h-[94vh]"
            : "w-[96vw] h-[92dvh] md:w-[min(1160px,96vw)] md:h-[min(88vh,800px)]"
        } flex flex-col md:flex-row rounded-2xl border border-hairline bg-surface/95 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.3)] overflow-hidden text-ink transition-[width,height] duration-200 ease-out ani-show-fast`}
      >
        {/* Left Column: macOS Sidebar (desktop) / Horizontally Scrollable Tab Strip (mobile) */}
        <aside className="w-full md:w-[208px] shrink-0 border-b md:border-b-0 md:border-r border-hairline bg-sidebar/90 flex flex-col select-none">
          {/* Window Traffic Light Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-hairline/70">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭工作台"
                  title="关闭"
                  className="h-3 w-3 rounded-full bg-[#FF5F56] border border-black/10 hover:brightness-90 transition shrink-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (isMaximized) setIsMaximized(false);
                  }}
                  aria-label="还原窗口"
                  title="还原"
                  className="h-3 w-3 rounded-full bg-[#FFBD2E] border border-black/10 hover:brightness-90 transition shrink-0"
                />
                <button
                  type="button"
                  onClick={() => setIsMaximized((prev) => !prev)}
                  aria-label={isMaximized ? "还原窗口大小" : "最大化工作台"}
                  title={isMaximized ? "还原窗口" : "最大化"}
                  className="hidden md:inline-block h-3 w-3 rounded-full bg-[#27C93F] border border-black/10 hover:brightness-90 transition shrink-0"
                />
              </div>
              <span className="text-[13px] font-semibold tracking-tight text-ink whitespace-nowrap">
                工作台
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭窗口"
              className="md:hidden flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06]"
            >
              <HairlineIcon name="close" size={16} strokeWidth={1.5} />
            </button>
          </div>

          {/* Section Navigation (Grouped into 个人偏好 + 站点管理) */}
          <nav
            aria-label="工作台分类"
            className="flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto px-2.5 py-2 md:py-2.5 md:flex-1 scrollbar-none"
          >
            <div className="hidden md:block px-2.5 pt-0.5 pb-1 text-[10px] font-semibold tracking-wider text-ink-muted/80 whitespace-nowrap">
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
                  <span className="whitespace-nowrap">{section.label}</span>
                </button>
              );
            })}

            {isAdmin ? (
              <>
                <div className="hidden md:block mt-2.5 pt-2.5 border-t border-hairline/70 px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-ink-muted/80 whitespace-nowrap">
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
                      <span className="whitespace-nowrap">{section.label}</span>
                    </button>
                  );
                })}
              </>
            ) : null}
          </nav>

          {/* Bottom Orb Visibility Toggle & Version (Desktop) */}
          <div className="hidden md:flex flex-col gap-2.5 border-t border-hairline/70 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                悬浮球显示
              </span>
              <ToggleSwitch
                checked={orbVisible}
                onChange={handleToggleOrbVisible}
                label="切换悬浮球显示"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-muted/80">
              <span className="whitespace-nowrap">macOS Studio</span>
              <span className="font-mono whitespace-nowrap">v2.2</span>
            </div>
          </div>
        </aside>

        {/* Right Column: Main Content Pane */}
        <div className="flex-1 min-w-0 flex flex-col bg-surface">
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-3 border-b border-hairline px-4 sm:px-5 py-3 shrink-0">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-ink truncate">
                {currentSectionMeta.label}
              </h2>
              <p className="text-xs text-ink-muted truncate mt-0.5">
                {currentSectionMeta.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {showHeaderSaveButton ? (
                <button
                  type="button"
                  onClick={handleSaveGlobal}
                  disabled={saveState === "saving"}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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
              ) : !isAdmin ? (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-canvas/70 px-2.5 py-1 text-[11px] text-ink-muted whitespace-nowrap shrink-0">
                  <i className="ri-eye-line text-xs" />
                  <span>实时本地生效</span>
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => setIsMaximized((prev) => !prev)}
                aria-label={isMaximized ? "还原窗口大小" : "最大化工作台"}
                title={isMaximized ? "还原窗口" : "最大化"}
                className="hidden md:flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
              >
                <i
                  className={
                    isMaximized
                      ? "ri-fullscreen-exit-line text-[15px]"
                      : "ri-fullscreen-line text-[15px]"
                  }
                />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="关闭工作台"
                title="关闭"
                className="hidden md:flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-muted hover:text-ink hover:bg-ink/[0.06] transition-colors"
              >
                <HairlineIcon name="close" size={16} strokeWidth={1.5} />
              </button>
            </div>
          </header>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
            {/* SECTION 1: APPEARANCE (外观主题) */}
            {activeSection === "appearance" ? (
              <>
                {/* 3 macOS Themes */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted whitespace-nowrap">
                      macOS 三态主题
                    </h3>
                    <span className="text-[11px] text-ink-muted truncate">
                      切换模式不覆盖自定义色板
                    </span>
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
                            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink whitespace-nowrap">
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
                              <i className="ri-checkbox-circle-fill text-theme text-sm shrink-0" />
                            ) : (
                              <span className="text-[10px] text-ink-muted whitespace-nowrap shrink-0">
                                {theme.badge}
                              </span>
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
                                className="h-4 w-4 rounded-full border border-black/15 dark:border-white/15 shrink-0"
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
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">画廊精选色盘</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        内置语义协调多色系方案，或切回 macOS 原生默认色阶
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSelectMacNativePalette}
                      className={`inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                          <span className="truncate text-xs font-medium whitespace-nowrap">
                            {palette.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Floating Orb Icon Customization */}
                <section className="space-y-3 rounded-xl border border-hairline bg-canvas/40 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">悬浮球图标定制</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        自定义可拖动工作台悬浮球的显示图标
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex md:hidden items-center gap-2">
                        <span className="text-xs text-ink-muted whitespace-nowrap">显示</span>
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
                          className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 px-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                    <div className="min-w-0">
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
                    <div className="inline-flex rounded-[8px] border border-hairline bg-surface p-0.5 overflow-x-auto max-w-full">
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
                          className={`rounded-[6px] px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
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
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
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
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-ink-muted">
                      WCAG AA 推荐正文、代码块与强调色对比度均不低于 4.5:1
                    </span>
                    <button
                      type="button"
                      onClick={handleResetSchemePalette}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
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
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">侧边栏皮肤</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        为左侧导航栏叠加独立背景图像、不透明度与毛玻璃模糊层
                      </p>
                    </div>
                    {partitionSkin.sidebarBgUrl ? (
                      <button
                        type="button"
                        onClick={() => handleUpdatePartitionSkin({ sidebarBgUrl: "" })}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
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
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">主画布皮肤</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        为主阅读画布叠加轻透背景层，自动限制透明度以守护文字可读性
                      </p>
                    </div>
                    {partitionSkin.mainBgUrl ? (
                      <button
                        type="button"
                        onClick={() => handleUpdatePartitionSkin({ mainBgUrl: "" })}
                        className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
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
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">侧栏强调微调</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        独立控制左侧导航激活指示色，与正文主题色互不干扰
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetPartitionSkin}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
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
                          className={`flex items-center gap-2 rounded-[9px] border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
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
                    <div className="min-w-0">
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
                    <div className="min-w-0">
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
                            <span className="text-xs font-semibold whitespace-nowrap">
                              {opt.label}
                            </span>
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
                            className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                      <span className="text-xs text-ink-muted whitespace-nowrap">默认展开播放条</span>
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
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">页面栏目开关与排序</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        调整顺序或开关后，左侧边栏立即实时同步
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetNavOrder}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink whitespace-nowrap shrink-0 transition-colors"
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
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-hairline text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-30 transition-colors"
                          >
                            <HairlineIcon name="chevronUp" size={13} strokeWidth={1.6} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveNavItem(idx, 1)}
                            disabled={idx === navItems.length - 1}
                            title="下移"
                            aria-label={`下移 ${item.label}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-hairline text-ink-muted hover:text-ink hover:bg-canvas disabled:opacity-30 transition-colors"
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
                          className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                    <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                      粒子密度
                    </span>
                    <div className="inline-flex rounded-[8px] border border-hairline bg-surface p-0.5">
                      {AMBIENCE_INTENSITY_OPTIONS.map((opt) => {
                        const active = ambienceIntensity === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleAmbienceIntensity(opt.id)}
                            className={`rounded-[6px] px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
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
                            <span className="text-xs font-semibold whitespace-nowrap">
                              {opt.label}
                            </span>
                            <span className="text-[11px] opacity-80 mt-0.5 whitespace-nowrap">
                              {opt.sample}
                            </span>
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
                    <div className="min-w-0">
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
                            <span className="text-xs font-semibold whitespace-nowrap">
                              {opt.label}
                            </span>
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
                            <span className="text-xs font-semibold whitespace-nowrap">
                              {opt.label}
                            </span>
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

            {/* SECTION 5: CONTENT DASHBOARD (内容总览 — REAL EMBEDDED ADMIN VIEW) */}
            {activeSection === "dashboard" && isAdmin ? (
              <div className="rin-workbench-embedded">
                <Suspense fallback={<EmbeddedPanelFallback label="正在加载内容总览..." />}>
                  <LazyAdminDashboardPage />
                </Suspense>
              </div>
            ) : null}

            {/* SECTION 6: SITE CONFIG (站点配置 — COMPLETE INLINE MANAGEMENT) */}
            {activeSection === "site" && isAdmin ? (
              <div className="space-y-4">
                {/* Hidden file inputs for Favicon upload & WordPress WXR XML migration */}
                <input
                  ref={faviconInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/svg+xml,image/x-icon,image/webp"
                  onChange={handleFaviconChange}
                  className="hidden"
                />
                <input
                  ref={wpInputRef}
                  type="file"
                  accept=".xml,application/xml,text/xml"
                  onChange={handleWordPressImport}
                  className="hidden"
                />

                {/* Card 1: 基本信息与页眉形态 */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-hairline">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface overflow-hidden">
                        {siteAvatar.trim() ? (
                          <img
                            src={siteAvatar.trim()}
                            alt={siteName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <HairlineIcon
                            name="user"
                            size={18}
                            strokeWidth={1.45}
                            className="text-ink-muted"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[13px] font-semibold text-ink truncate">
                          {siteName || "未命名站点"}
                        </h3>
                        <p className="text-[11px] text-ink-muted truncate mt-0.5">
                          {siteDescription || "基本信息、站点身份与页面页眉展示形态"}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-ink-muted whitespace-nowrap shrink-0">
                      基本信息
                    </span>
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
                        max={100}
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

                  {/* Page Header Mode */}
                  <div className="space-y-2.5 pt-2 border-t border-hairline/70">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">子页面页眉形态</span>
                      <span className="font-mono text-[10px] text-theme whitespace-nowrap">
                        page.header_mode: {pageHeaderMode}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {PAGE_HEADER_MODE_OPTIONS.map((modeOpt) => {
                        const selected = pageHeaderMode === modeOpt.id;
                        return (
                          <button
                            key={modeOpt.id}
                            type="button"
                            onClick={() => {
                              setPageHeaderMode(modeOpt.id);
                              stageChange({ [SITE_CONFIG_KEYS.pageHeaderMode]: modeOpt.id });
                            }}
                            className={`flex items-center gap-2.5 rounded-[9px] border p-2.5 text-left transition-colors ${
                              selected
                                ? "border-theme bg-theme/[0.10] text-theme"
                                : "border-hairline bg-surface text-ink-muted hover:text-ink"
                            }`}
                          >
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-sm ${
                                selected ? "bg-theme text-white" : "bg-canvas text-ink-muted"
                              }`}
                            >
                              <i className={modeOpt.icon} />
                            </span>
                            <div className="min-w-0">
                              <span className="block text-xs font-semibold whitespace-nowrap">
                                {modeOpt.label}
                              </span>
                              <span className="block text-[10px] opacity-75 truncate">
                                {modeOpt.desc}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {pageHeaderMode === "banner" ? (
                      <div className="space-y-1.5 pt-1">
                        <label
                          htmlFor="wb-page-header-banner"
                          className="block text-[11px] font-medium text-ink-muted"
                        >
                          页眉横幅背景图 URL（留空则显示主题渐变微光）
                        </label>
                        <input
                          id="wb-page-header-banner"
                          type="url"
                          value={pageHeaderBannerUrl}
                          onChange={(e) => {
                            setPageHeaderBannerUrl(e.target.value);
                            stageChange({
                              [SITE_CONFIG_KEYS.pageHeaderBannerUrl]: e.target.value,
                            });
                          }}
                          placeholder="https://example.com/banner.webp"
                          className="rin-field font-mono"
                        />
                      </div>
                    ) : null}
                  </div>
                </section>

                {/* Card 2: 页脚署名与核心功能开关 */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                    <h3 className="text-[13px] font-semibold text-ink">页脚署名与核心开关</h3>
                    <span className="text-[10px] font-mono text-ink-muted whitespace-nowrap">
                      Footer & Features
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                      <div className="min-w-0">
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
                      <div className="min-w-0">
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

                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink">发布时自动生成 AI 导读</p>
                        <p className="text-[11px] text-ink-muted">
                          文章发布或触发队列回填时自动调用大模型提炼导读摘要
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={aiSummaryEnabled}
                        onChange={(next) => {
                          setAiSummaryEnabled(next);
                          stageChange({ [SITE_CONFIG_KEYS.aiSummaryEnabled]: next });
                          stageServerChange({ "ai_summary.enabled": String(next) });
                        }}
                        label="发布时自动生成 AI 导读"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink">边缘页面渲染缓存</p>
                        <p className="text-[11px] text-ink-muted">
                          开启后加速文章与首页响应，或随时手动清空节点缓存
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleClearEdgeCache}
                          disabled={clearingCache}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-rose-500 hover:border-rose-500/40 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                        >
                          <i
                            className={
                              clearingCache
                                ? "ri-loader-4-line animate-spin"
                                : "ri-delete-bin-line"
                            }
                          />
                          <span>{clearingCache ? "清理中..." : "清空缓存"}</span>
                        </button>
                        <ToggleSwitch
                          checked={cacheEnabled}
                          onChange={(next) => {
                            setCacheEnabled(next);
                            stageChange({ "cache.enabled": next });
                          }}
                          label="开启边缘页面渲染缓存"
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* Card 3: Favicon 上传与 WordPress 数据迁移 */}
                <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Favicon Upload */}
                  <div className="rounded-xl border border-hairline bg-canvas/40 p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => faviconInputRef.current?.click()}
                        title="点击上传更换站点图标"
                        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface overflow-hidden group"
                      >
                        <img
                          key={faviconKey}
                          src={`/favicon?t=${faviconKey}`}
                          alt="Favicon"
                          className="h-7 w-7 object-contain"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                        <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs">
                          <i className="ri-upload-cloud-2-line" />
                        </span>
                      </button>
                      <div className="min-w-0">
                        <h3 className="text-[13px] font-semibold text-ink">站点图标 (Favicon)</h3>
                        <p className="text-[11px] text-ink-muted mt-0.5">
                          推荐 512x512 透明底 PNG 或 SVG，自动生成多规格适配
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        disabled={uploadingFavicon}
                        onClick={() => faviconInputRef.current?.click()}
                        className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
                          faviconSaved ? "bg-emerald-600" : "bg-theme hover:bg-theme-hover"
                        }`}
                      >
                        <i
                          className={
                            uploadingFavicon
                              ? "ri-loader-4-line animate-spin"
                              : faviconSaved
                              ? "ri-check-line"
                              : "ri-upload-cloud-2-line"
                          }
                        />
                        <span>
                          {uploadingFavicon ? "上传中..." : faviconSaved ? "已更新" : "上传图标"}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* WordPress XML Import */}
                  <div className="rounded-xl border border-hairline bg-canvas/40 p-4 flex flex-col justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink">WordPress 数据迁移</h3>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        选择 WordPress WXR (.xml) 导出文件一键导入文章与标签
                      </p>
                      {wpImportNotice ? (
                        <p className="text-[11px] text-theme font-medium mt-1.5 truncate">
                          {wpImportNotice}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        disabled={importingWp}
                        onClick={() => wpInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-hairline bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-theme/60 hover:text-theme whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
                      >
                        <i
                          className={
                            importingWp ? "ri-loader-4-line animate-spin" : "ri-file-upload-line"
                          }
                        />
                        <span>{importingWp ? "正在导入..." : "导入 WordPress XML"}</span>
                      </button>
                    </div>
                  </div>
                </section>

                {/* Card 4: Webhook 通知与实时测试 */}
                <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-hairline">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-[13px] font-semibold text-ink whitespace-nowrap">
                        Webhook 通知推送
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                          webhookUrl.trim()
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-ink/[0.06] text-ink-muted"
                        }`}
                      >
                        {webhookUrl.trim() ? "已配置" : "未启用"}
                      </span>
                    </div>
                    {serverConfigLoading ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted whitespace-nowrap">
                        <i className="ri-loader-4-line animate-spin text-theme" />
                        <span>读取服务端配置...</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-ink-muted">
                        文章发布、友链申请与评论实时推送
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-9 space-y-1.5">
                      <label
                        htmlFor="wb-webhook-url"
                        className="block text-xs font-medium text-ink"
                      >
                        Webhook URL
                      </label>
                      <input
                        id="wb-webhook-url"
                        type="url"
                        value={webhookUrl}
                        onChange={(e) => {
                          setWebhookUrl(e.target.value);
                          stageServerChange({ webhook_url: e.target.value });
                        }}
                        placeholder="https://example.com/webhook"
                        className="rin-field font-mono"
                      />
                    </div>

                    <div className="sm:col-span-3 space-y-1.5">
                      <label
                        htmlFor="wb-webhook-method"
                        className="block text-xs font-medium text-ink"
                      >
                        HTTP 方法
                      </label>
                      <select
                        id="wb-webhook-method"
                        value={webhookMethod}
                        onChange={(e) => {
                          setWebhookMethod(e.target.value);
                          stageServerChange({ "webhook.method": e.target.value });
                        }}
                        className="rin-field font-mono font-semibold cursor-pointer"
                      >
                        {WEBHOOK_METHODS.map((method) => (
                          <option key={method} value={method}>
                            {method}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="wb-webhook-content-type"
                        className="block text-xs font-medium text-ink"
                      >
                        Content-Type（可选）
                      </label>
                      <input
                        id="wb-webhook-content-type"
                        type="text"
                        value={webhookContentType}
                        onChange={(e) => {
                          setWebhookContentType(e.target.value);
                          stageServerChange({ "webhook.content_type": e.target.value });
                        }}
                        placeholder="application/json"
                        className="rin-field font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="wb-webhook-headers"
                        className="block text-xs font-medium text-ink"
                      >
                        自定义请求头 JSON（可选）
                      </label>
                      <input
                        id="wb-webhook-headers"
                        type="text"
                        value={webhookHeaders}
                        onChange={(e) => {
                          setWebhookHeaders(e.target.value);
                          stageServerChange({ "webhook.headers": e.target.value });
                        }}
                        placeholder='{"Authorization": "Bearer ..."}'
                        className="rin-field font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="wb-webhook-body"
                        className="block text-xs font-medium text-ink"
                      >
                        Body 模板
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        {WEBHOOK_TEMPLATE_VARS.map((variable) => (
                          <button
                            key={variable}
                            type="button"
                            onClick={() => {
                              const next =
                                webhookBodyTemplate + (webhookBodyTemplate ? " " : "") + variable;
                              setWebhookBodyTemplate(next);
                              stageServerChange({ "webhook.body_template": next });
                            }}
                            className="rounded-md bg-theme/10 hover:bg-theme/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-theme whitespace-nowrap shrink-0 transition-colors"
                          >
                            {variable}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      id="wb-webhook-body"
                      rows={3}
                      value={webhookBodyTemplate}
                      onChange={(e) => {
                        setWebhookBodyTemplate(e.target.value);
                        stageServerChange({ "webhook.body_template": e.target.value });
                      }}
                      placeholder='{"content": "${message}"}'
                      className="rin-field font-mono"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-hairline/70">
                    <input
                      type="text"
                      value={webhookTestMessage}
                      onChange={(e) => setWebhookTestMessage(e.target.value)}
                      placeholder="输入可选测试消息，点击右侧实时验证推送..."
                      className="rin-field flex-1"
                    />
                    <button
                      type="button"
                      onClick={handleTestWebhook}
                      disabled={testingWebhook || !webhookUrl.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-theme/40 bg-theme/[0.10] px-3.5 py-2 text-xs font-semibold text-theme hover:bg-theme hover:text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                    >
                      <i
                        className={
                          testingWebhook
                            ? "ri-loader-4-line animate-spin"
                            : "ri-send-plane-line"
                        }
                      />
                      <span>{testingWebhook ? "发送中..." : "测试推送"}</span>
                    </button>
                  </div>
                </section>

                {/* Inline Save Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-4 py-3">
                  <span className="text-xs text-ink-muted">
                    保存后将同时同步客户端展示配置与服务端 Webhook / AI 开关至云端 D1
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveGlobal}
                    disabled={saveState === "saving"}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-theme px-4 py-2 text-xs font-semibold text-white hover:bg-theme-hover whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
                  >
                    <i
                      className={
                        saveState === "saving"
                          ? "ri-loader-4-line animate-spin"
                          : saveState === "saved"
                          ? "ri-check-line"
                          : "ri-save-3-line"
                      }
                    />
                    <span>
                      {saveState === "saving"
                        ? "保存中..."
                        : saveState === "saved"
                        ? "已保存站点配置"
                        : "保存站点配置"}
                    </span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* SECTION 7: AI ASSISTANT (智能助手 — REAL EMBEDDED ADMIN VIEW) */}
            {activeSection === "ai" && isAdmin ? (
              <div className="rin-workbench-embedded">
                <Suspense fallback={<EmbeddedPanelFallback label="正在加载智能助手工作台..." />}>
                  <LazyAdminAIPage />
                </Suspense>
              </div>
            ) : null}

            {/* SECTION 8: SECURITY & ACCESS (安全访问 — REAL SEGMENTED SUB-TABS) */}
            {activeSection === "security" && isAdmin ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/50 px-3.5 py-2.5">
                  <div
                    role="tablist"
                    aria-label="安全访问模块"
                    className="inline-flex rounded-[9px] border border-hairline bg-surface p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={securitySubTab === "access"}
                      onClick={() => setSecuritySubTab("access")}
                      className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        securitySubTab === "access"
                          ? "bg-theme text-white shadow-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <i className="ri-lock-2-line text-xs" />
                      <span>内容加锁</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={securitySubTab === "tokens"}
                      onClick={() => setSecuritySubTab("tokens")}
                      className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        securitySubTab === "tokens"
                          ? "bg-theme text-white shadow-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <i className="ri-key-2-line text-xs" />
                      <span>图床口令</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-xs font-medium text-ink whitespace-nowrap">
                      允许访客上传图床
                    </span>
                    <ToggleSwitch
                      checked={allowPublicUpload}
                      disabled={savingPublicUpload}
                      onChange={handleToggleAllowPublicUpload}
                      label="允许访客上传图床"
                    />
                  </div>
                </div>

                <div className="rin-workbench-embedded">
                  {securitySubTab === "access" ? (
                    <Suspense fallback={<EmbeddedPanelFallback label="正在加载内容加锁控制台..." />}>
                      <LazyAdminAccessPage />
                    </Suspense>
                  ) : (
                    <Suspense fallback={<EmbeddedPanelFallback label="正在加载图床口令管理..." />}>
                      <LazyAdminTokensPage />
                    </Suspense>
                  )}
                </div>
              </div>
            ) : null}

            {/* SECTION 9: OPENLIST MOUNT (网盘挂载 — INLINE WORKER CONFIG) */}
            {activeSection === "openlist" && isAdmin ? (
              <section className="rounded-xl border border-hairline bg-canvas/40 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-[13px] font-semibold text-ink">
                      OpenList 边缘存储挂载
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                        openlistWorkerUrl.trim()
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-ink/[0.06] text-ink-muted"
                      }`}
                    >
                      {openlistWorkerUrl.trim() ? "已绑定 Worker" : "未挂载"}
                    </span>
                  </div>

                  {isValidOpenlistExternalUrl ? (
                    <a
                      href={openlistWorkerUrl.trim()}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-theme hover:border-theme/50 whitespace-nowrap shrink-0 transition-colors"
                    >
                      <HairlineIcon name="external" size={12} strokeWidth={1.5} />
                      <span>访问网盘</span>
                    </a>
                  ) : null}
                </div>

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
                    placeholder="https://your-openlist.workers.dev"
                    className="rin-field font-mono"
                  />
                  <p className="text-[11px] text-ink-muted">
                    填写在 Cloudflare Workers 上独立部署的 OpenList 路由完整访问地址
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
                  <div className="min-w-0">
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

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline">
                  <a
                    href="https://doc.oplist.org/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-theme whitespace-nowrap transition-colors"
                  >
                    <HairlineIcon name="external" size={13} strokeWidth={1.5} />
                    <span>OpenList 官方文档</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleSaveGlobal}
                    disabled={saveState === "saving"}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-theme px-4 py-2 text-xs font-semibold text-white hover:bg-theme-hover whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
                  >
                    <i
                      className={
                        saveState === "saving"
                          ? "ri-loader-4-line animate-spin"
                          : saveState === "saved"
                          ? "ri-check-line"
                          : "ri-save-3-line"
                      }
                    />
                    <span>
                      {saveState === "saving"
                        ? "保存中..."
                        : saveState === "saved"
                        ? "已保存网盘配置"
                        : "保存网盘配置"}
                    </span>
                  </button>
                </div>
              </section>
            ) : null}

            {/* SECTION 10: SYSTEM OPS (系统运维 — REAL SEGMENTED SUB-TABS) */}
            {activeSection === "ops" && isAdmin ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/50 px-3.5 py-2.5">
                  <div
                    role="tablist"
                    aria-label="系统运维模块"
                    className="inline-flex rounded-[9px] border border-hairline bg-surface p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsSubTab === "health"}
                      onClick={() => setOpsSubTab("health")}
                      className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        opsSubTab === "health"
                          ? "bg-theme text-white shadow-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <i className="ri-heart-pulse-line text-xs" />
                      <span>健康与 SEO</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsSubTab === "queue"}
                      onClick={() => setOpsSubTab("queue")}
                      className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        opsSubTab === "queue"
                          ? "bg-theme text-white shadow-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <i className="ri-stack-line text-xs" />
                      <span>任务队列</span>
                    </button>
                  </div>

                  <span className="text-[11px] text-ink-muted whitespace-nowrap">
                    边缘运行诊断 · 离线回填 · 分布式队列
                  </span>
                </div>

                <div className="rin-workbench-embedded">
                  {opsSubTab === "health" ? (
                    <Suspense fallback={<EmbeddedPanelFallback label="正在加载健康与 SEO 诊断..." />}>
                      <LazyAdminOpsHubPage />
                    </Suspense>
                  ) : (
                    <Suspense fallback={<EmbeddedPanelFallback label="正在加载异步任务队列..." />}>
                      <LazyQueueStatusPage />
                    </Suspense>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
