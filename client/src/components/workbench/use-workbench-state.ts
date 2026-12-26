import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { useTranslation } from "react-i18next";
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
  applyCustomPalettes,
  applyNavigationZoneColors,
  applyPartitionSkin,
  applyThemeColor,
  applyThemeFontFamily,
  applyThemeFontSize,
  applyThemePalette,
  applyThemeTitleEffect,
  applyThemeTitleFont,
  evaluatePaletteContrast,
  findPaletteByIdOrColor,
  getMacThemeDefinition,
  getNavigationColorPreset,
  parseCustomPalettes,
  parsePartitionSkin,
  type CustomBasePalette,
  type CustomPalettesByScheme,
  type MacThemeId,
  type MultiColorPalette,
  type NavigationColorPreset,
  type NavigationZoneColors,
  type NavigationZoneId,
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
import { validateSchemaField, validateSchemaForm } from "./schema-form";
import type {
  AdminOpenListSectionProps,
  AdminOpsSectionProps,
  AdminSecuritySectionProps,
} from "./sections/admin-embedded-sections";
import type { AppearanceSectionProps } from "./sections/appearance-section";
import type { NavigationSectionProps } from "./sections/navigation-section";
import type { PartitionSkinSectionProps } from "./sections/partition-skin-section";
import type { ReadingSectionProps } from "./sections/reading-section";
import {
  SITE_VALIDATION_GROUPS,
  type SiteSettingsSectionProps,
} from "./sections/site-settings-section";
import {
  EMBEDDED_ADMIN_SECTIONS,
  WORKBENCH_SECTIONS,
  clearVisitorOverrideKeys,
  getBrowserStorage,
  isValidSection,
  normalizePageHeaderMode,
  readSessionJson,
  writeLocalConfigPatch,
  type OpsSubTab,
  type OrbIconMode,
  type PageHeaderModeOption,
  type SaveState,
  type SecuritySubTab,
  type WorkbenchSectionId,
} from "./workbench-shared";

interface DraftSnapshot {
  colorMode: ResolvedColorMode;
  themePreset: string;
  orbVisible: boolean;
  orbIconMode: OrbIconMode;
  orbCustomUrl: string;
  navColorPreset: NavigationColorPreset["id"];
  navColorCustomEnabled: boolean;
  navColorCustomTokens: Partial<NavigationZoneColors>;
  customPalettesEnabled: boolean;
  customPalettes: CustomPalettesByScheme;
  partitionSkin: PartitionSkinConfig;
  sidebarEnabled: boolean;
  sidebarCollapsed: boolean;
  homepageMode: "bubbles" | "articles";
  musicDockPosition: "top" | "bottom";
  musicDefaultExpanded: boolean;
  navItems: SidebarNavItemConfig[];
  ambienceMode: AmbienceMode;
  ambienceIntensity: AmbienceIntensity;
  bodyFont: ThemeFontFamily;
  titleFont: TitleFont;
  titleEffect: TitleEffect;
  fontSize: number;
  readingProgress: boolean;
  siteName: string;
  siteDescription: string;
  siteAvatar: string;
  sitePageSize: number | string;
  pageHeaderMode: PageHeaderModeOption;
  pageHeaderBannerUrl: string;
  footerByText: string;
  footerByUrl: string;
  rssEnabled: boolean;
  loginEnabled: boolean;
  aiSummaryEnabled: boolean;
  cacheEnabled: boolean;
  commentEnabled: boolean;
  counterEnabled: boolean;
  friendApplyEnabled: boolean;
  friendAutoAccept: boolean;
  friendCrontab: boolean;
  webhookUrl: string;
  webhookMethod: string;
  webhookContentType: string;
  webhookHeaders: string;
  webhookBodyTemplate: string;
  allowPublicUpload: boolean;
  openlistWorkerUrl: string;
  openlistShowInNav: boolean;
  openlistNavTitle: string;
  sessionConfigBackup: Record<string, unknown>;
}

export interface UseWorkbenchStateOptions {
  open: boolean;
  initialSection?: string;
  initialSubTab?: string;
  openNonce: number;
  onClose: () => void;
}

const LOCATION_EVENTS = ["popstate", "pushState", "replaceState", "hashchange"] as const;

function useSafePathname(): string {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== "undefined" && window.location ? window.location.pathname : "/"
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      if (window.location) {
        setPathname(window.location.pathname);
      }
    };
    for (const event of LOCATION_EVENTS) {
      window.addEventListener(event, sync);
    }
    return () => {
      for (const event of LOCATION_EVENTS) {
        window.removeEventListener(event, sync);
      }
    };
  }, []);

  return pathname;
}

export function useWorkbenchState({
  open,
  initialSection,
  initialSubTab,
  openNonce,
  onClose,
}: UseWorkbenchStateOptions) {
  const { t } = useTranslation();
  const location = useSafePathname();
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
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [pendingClientChanges, setPendingClientChanges] = useState<Record<string, unknown>>({});
  const [pendingServerChanges, setPendingServerChanges] = useState<Record<string, unknown>>({});
  const [siteFieldErrors, setSiteFieldErrors] = useState<Record<string, string>>({});

  // Section 1: Appearance + Nav 4-Zone Colors + Base Palettes
  const [themePreset, setThemePreset] = useState<string>(siteConfig.themePreset);
  const [orbVisible, setOrbVisible] = useState<boolean>(siteConfig.workbenchOrbVisible);
  const [orbIconMode, setOrbIconMode] = useState<OrbIconMode>(siteConfig.workbenchOrbIconMode);
  const [orbCustomUrl, setOrbCustomUrl] = useState<string>(siteConfig.workbenchOrbCustomUrl);
  const [navColorPreset, setNavColorPreset] = useState<NavigationColorPreset["id"]>(
    siteConfig.navColorPreset
  );
  const [navColorCustomEnabled, setNavColorCustomEnabled] = useState<boolean>(
    siteConfig.navColorCustomEnabled
  );
  const [navColorCustomTokens, setNavColorCustomTokens] = useState<Partial<NavigationZoneColors>>(
    siteConfig.navColorCustomTokens
  );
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

  // Section 6: Site Settings
  const [siteName, setSiteName] = useState<string>(siteConfig.name);
  const [siteDescription, setSiteDescription] = useState<string>(siteConfig.description);
  const [siteAvatar, setSiteAvatar] = useState<string>(siteConfig.avatar);
  const [sitePageSize, setSitePageSize] = useState<number | string>(siteConfig.pageSize || 5);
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
  const [commentEnabled, setCommentEnabled] = useState<boolean>(
    rawClientConfig.get("comment.enabled") !== false &&
      rawClientConfig.get("comment.enabled") !== "false"
  );
  const [counterEnabled, setCounterEnabled] = useState<boolean>(
    rawClientConfig.get("counter.enabled") !== false &&
      rawClientConfig.get("counter.enabled") !== "false"
  );
  const [friendApplyEnabled, setFriendApplyEnabled] = useState<boolean>(
    rawClientConfig.get("friend_apply_enable") !== false &&
      rawClientConfig.get("friend_apply_enable") !== "false"
  );
  const [friendAutoAccept, setFriendAutoAccept] = useState<boolean>(false);
  const [friendCrontab, setFriendCrontab] = useState<boolean>(true);
  const [clearingCache, setClearingCache] = useState<boolean>(false);

  // Server-backed webhook fields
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

  // Section 8 & 9: Security & OpenList
  const [allowPublicUpload, setAllowPublicUpload] = useState<boolean>(
    siteConfig.storageAllowPublicUpload
  );
  const [savingPublicUpload, setSavingPublicUpload] = useState<boolean>(false);
  const [openlistWorkerUrl, setOpenlistWorkerUrl] = useState<string>(siteConfig.openlistWorkerUrl);
  const [openlistShowInNav, setOpenlistShowInNav] = useState<boolean>(siteConfig.openlistShowInNav);
  const [openlistNavTitle, setOpenlistNavTitle] = useState<string>(siteConfig.openlistNavTitle);

  const faviconInputRef = useRef<HTMLInputElement | null>(null);
  const wpInputRef = useRef<HTMLInputElement | null>(null);
  const prevOpenRef = useRef<boolean>(false);
  const prevLocationRef = useRef<string>(location);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const faviconTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapshotRef = useRef<DraftSnapshot | null>(null);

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

  // Hydrate draft state snapshot when modal transitions closed -> open
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;

    let localOrbVisible = siteConfig.workbenchOrbVisible;
    const localStore = getBrowserStorage("local");
    if (localStore) {
      try {
        const stored = localStore.getItem("rin_workbench_orb_visible");
        if (stored === "0" || stored === "false") localOrbVisible = false;
        if (stored === "1" || stored === "true") localOrbVisible = true;
      } catch (err) {
        console.warn("[workbench] Failed to read orb visibility:", err);
      }
    }

    let activeAmbience = normalizeAmbienceMode(siteConfig.themeAmbience);
    let activeIntensity = normalizeAmbienceIntensity(siteConfig.themeAmbienceIntensity);
    const sessionStore = getBrowserStorage("session");
    if (sessionStore) {
      try {
        const savedMode = sessionStore.getItem("rin_visitor_ambience");
        if (savedMode !== null) activeAmbience = normalizeAmbienceMode(savedMode);
        const savedIntensity = sessionStore.getItem("rin_visitor_ambience_intensity");
        if (savedIntensity !== null) activeIntensity = normalizeAmbienceIntensity(savedIntensity);
      } catch (err) {
        console.warn("[workbench] Failed to read visitor ambience preference:", err);
      }
    }

    const parsedCustomPalettes = parseCustomPalettes(siteConfig.themeCustomPalettes);
    const parsedPartitionSkin = parsePartitionSkin(siteConfig.themePartitionSkin);
    const initialBodyFont = (siteConfig.themeFontFamily as ThemeFontFamily) || "sans";
    const initialTitleFont = (siteConfig.themeTitleFont as TitleFont) || "serif";
    const initialTitleEffect = (siteConfig.themeTitleEffect as TitleEffect) || "clean";
    const initialFontSize = siteConfig.themeFontSize || 16;
    const initialPageSize = siteConfig.pageSize || 5;
    const initialHeaderMode = normalizePageHeaderMode(siteConfig.pageHeaderMode);
    const initialFooterByText = String(rawClientConfig.get("footer.by_text") ?? "");
    const initialFooterByUrl = String(rawClientConfig.get("footer.by_url") ?? "");
    const initialRss = rawClientConfig.getBoolean("rss");
    const initialLogin =
      rawClientConfig.get("login.enabled") !== false &&
      rawClientConfig.get("login.enabled") !== "false";
    const initialCache = rawClientConfig.getBoolean("cache.enabled");
    const initialComment =
      rawClientConfig.get("comment.enabled") !== false &&
      rawClientConfig.get("comment.enabled") !== "false";
    const initialCounter =
      rawClientConfig.get("counter.enabled") !== false &&
      rawClientConfig.get("counter.enabled") !== "false";
    const initialFriendApply =
      rawClientConfig.get("friend_apply_enable") !== false &&
      rawClientConfig.get("friend_apply_enable") !== "false";

    setEditingScheme(colorMode);
    setSaveState("idle");
    setPendingClientChanges({});
    setPendingServerChanges({});
    setSiteFieldErrors({});
    setServerConfigLoaded(false);
    setWpImportNotice("");
    setFaviconSaved(false);

    setThemePreset(siteConfig.themePreset);
    setOrbVisible(localOrbVisible);
    setOrbIconMode(siteConfig.workbenchOrbIconMode);
    setOrbCustomUrl(siteConfig.workbenchOrbCustomUrl);
    setNavColorPreset(siteConfig.navColorPreset);
    setNavColorCustomEnabled(siteConfig.navColorCustomEnabled);
    setNavColorCustomTokens(siteConfig.navColorCustomTokens);
    setCustomPalettesEnabled(siteConfig.themeCustomPalettesEnabled);
    setCustomPalettes(parsedCustomPalettes);
    setPartitionSkin(parsedPartitionSkin);

    setSidebarEnabled(siteConfig.navSidebarEnabled);
    setSidebarCollapsed(siteConfig.navSidebarCollapsed);
    setHomepageMode(siteConfig.homepageMode);
    setMusicDockPosition(siteConfig.musicDockPosition);
    setMusicDefaultExpanded(siteConfig.musicDefaultExpanded);
    setNavItems(siteConfig.navItemsConfig);

    setAmbienceMode(activeAmbience);
    setAmbienceIntensity(activeIntensity);
    setBodyFont(initialBodyFont);
    setTitleFont(initialTitleFont);
    setTitleEffect(initialTitleEffect);
    setFontSize(initialFontSize);
    setReadingProgress(siteConfig.themeReadingProgress);

    setSiteName(siteConfig.name);
    setSiteDescription(siteConfig.description);
    setSiteAvatar(siteConfig.avatar);
    setSitePageSize(initialPageSize);
    setPageHeaderMode(initialHeaderMode);
    setPageHeaderBannerUrl(siteConfig.pageHeaderBannerUrl);
    setFooterByText(initialFooterByText);
    setFooterByUrl(initialFooterByUrl);
    setRssEnabled(initialRss);
    setLoginEnabled(initialLogin);
    setAiSummaryEnabled(siteConfig.aiSummaryEnabled);
    setCacheEnabled(initialCache);
    setCommentEnabled(initialComment);
    setCounterEnabled(initialCounter);
    setFriendApplyEnabled(initialFriendApply);

    setAllowPublicUpload(siteConfig.storageAllowPublicUpload);
    setOpenlistWorkerUrl(siteConfig.openlistWorkerUrl);
    setOpenlistShowInNav(siteConfig.openlistShowInNav);
    setOpenlistNavTitle(siteConfig.openlistNavTitle);

    snapshotRef.current = {
      colorMode,
      themePreset: siteConfig.themePreset,
      orbVisible: localOrbVisible,
      orbIconMode: siteConfig.workbenchOrbIconMode,
      orbCustomUrl: siteConfig.workbenchOrbCustomUrl,
      navColorPreset: siteConfig.navColorPreset,
      navColorCustomEnabled: siteConfig.navColorCustomEnabled,
      navColorCustomTokens: siteConfig.navColorCustomTokens,
      customPalettesEnabled: siteConfig.themeCustomPalettesEnabled,
      customPalettes: parsedCustomPalettes,
      partitionSkin: parsedPartitionSkin,
      sidebarEnabled: siteConfig.navSidebarEnabled,
      sidebarCollapsed: siteConfig.navSidebarCollapsed,
      homepageMode: siteConfig.homepageMode,
      musicDockPosition: siteConfig.musicDockPosition,
      musicDefaultExpanded: siteConfig.musicDefaultExpanded,
      navItems: siteConfig.navItemsConfig,
      ambienceMode: activeAmbience,
      ambienceIntensity: activeIntensity,
      bodyFont: initialBodyFont,
      titleFont: initialTitleFont,
      titleEffect: initialTitleEffect,
      fontSize: initialFontSize,
      readingProgress: siteConfig.themeReadingProgress,
      siteName: siteConfig.name,
      siteDescription: siteConfig.description,
      siteAvatar: siteConfig.avatar,
      sitePageSize: initialPageSize,
      pageHeaderMode: initialHeaderMode,
      pageHeaderBannerUrl: siteConfig.pageHeaderBannerUrl,
      footerByText: initialFooterByText,
      footerByUrl: initialFooterByUrl,
      rssEnabled: initialRss,
      loginEnabled: initialLogin,
      aiSummaryEnabled: siteConfig.aiSummaryEnabled,
      cacheEnabled: initialCache,
      commentEnabled: initialComment,
      counterEnabled: initialCounter,
      friendApplyEnabled: initialFriendApply,
      friendAutoAccept: false,
      friendCrontab: true,
      webhookUrl: "",
      webhookMethod: "POST",
      webhookContentType: "",
      webhookHeaders: "",
      webhookBodyTemplate: "",
      allowPublicUpload: siteConfig.storageAllowPublicUpload,
      openlistWorkerUrl: siteConfig.openlistWorkerUrl,
      openlistShowInNav: siteConfig.openlistShowInNav,
      openlistNavTitle: siteConfig.openlistNavTitle,
      sessionConfigBackup: readSessionJson("config"),
    };
  }, [open, colorMode, siteConfig, rawClientConfig]);

  // Keep Workbench aiSummaryEnabled in sync when AdminAIPage saves inside the same modal
  useEffect(() => {
    if (!open) return;
    if (SITE_CONFIG_KEYS.aiSummaryEnabled in pendingClientChanges) return;
    setAiSummaryEnabled(siteConfig.aiSummaryEnabled);
    if (snapshotRef.current) {
      snapshotRef.current = {
        ...snapshotRef.current,
        aiSummaryEnabled: siteConfig.aiSummaryEnabled,
      };
    }
  }, [open, siteConfig.aiSummaryEnabled, pendingClientChanges]);

  // Lazily fetch server config when admin opens the Site tab (uses getAll with fallback to get("server"))
  useEffect(() => {
    if (!open || !isAdmin || activeSection !== "site" || serverConfigLoaded) return;
    let cancelled = false;
    setServerConfigLoading(true);

    const hydrateServerData = (serverData: Record<string, unknown>) => {
      const loadedUrl = String(serverData["webhook_url"] ?? "");
      const loadedMethod = String(serverData["webhook.method"] || "POST");
      const loadedContentType = String(serverData["webhook.content_type"] ?? "");
      const loadedHeaders = String(serverData["webhook.headers"] ?? "");
      const loadedBodyTemplate = String(serverData["webhook.body_template"] ?? "");

      setWebhookUrl(loadedUrl);
      setWebhookMethod(loadedMethod);
      setWebhookContentType(loadedContentType);
      setWebhookHeaders(loadedHeaders);
      setWebhookBodyTemplate(loadedBodyTemplate);

      let loadedAiSummary: boolean | undefined;
      if (serverData["ai_summary.enabled"] !== undefined) {
        loadedAiSummary =
          serverData["ai_summary.enabled"] === true ||
          serverData["ai_summary.enabled"] === "true";
        setAiSummaryEnabled(loadedAiSummary);
      }

      let loadedAutoAccept = false;
      if (serverData["friend_apply_auto_accept"] !== undefined) {
        loadedAutoAccept =
          serverData["friend_apply_auto_accept"] === true ||
          serverData["friend_apply_auto_accept"] === "true";
      }
      setFriendAutoAccept(loadedAutoAccept);

      let loadedCrontab = true;
      if (serverData["friend_crontab"] !== undefined) {
        loadedCrontab =
          serverData["friend_crontab"] !== false &&
          serverData["friend_crontab"] !== "false";
      }
      setFriendCrontab(loadedCrontab);

      if (snapshotRef.current) {
        snapshotRef.current = {
          ...snapshotRef.current,
          webhookUrl: loadedUrl,
          webhookMethod: loadedMethod,
          webhookContentType: loadedContentType,
          webhookHeaders: loadedHeaders,
          webhookBodyTemplate: loadedBodyTemplate,
          aiSummaryEnabled:
            loadedAiSummary !== undefined ? loadedAiSummary : snapshotRef.current.aiSummaryEnabled,
          friendAutoAccept: loadedAutoAccept,
          friendCrontab: loadedCrontab,
        };
      }
      setServerConfigLoaded(true);
    };

    client.config
      .getAll()
      .then(async ({ data, error }) => {
        if (cancelled) return;
        if (!error && data?.serverConfig) {
          hydrateServerData(data.serverConfig);
          return;
        }
        const fallback = await client.config.get("server");
        if (cancelled) return;
        if (fallback.error || !fallback.data) {
          console.warn("[workbench] Failed to load server config:", error || fallback.error);
          return;
        }
        hydrateServerData(fallback.data);
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn("[workbench] Error while loading server config:", err);
        }
      })
      .finally(() => {
        if (!cancelled) setServerConfigLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, isAdmin, activeSection, serverConfigLoaded]);

  // Auto-close workbench when embedded links navigate to non-admin routes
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

  const stageChange = useCallback((patch: Record<string, unknown>) => {
    writeLocalConfigPatch(patch, true);
    setPendingClientChanges((prev) => ({ ...prev, ...patch }));
    setSaveState("idle");
  }, []);

  const stageServerChange = useCallback(
    (patch: Record<string, unknown>) => {
      if (!isAdmin) return;
      setPendingServerChanges((prev) => ({ ...prev, ...patch }));
      setSaveState("idle");
    },
    [isAdmin]
  );

  // Appearance Handlers
  const handleSelectMacTheme = useCallback(
    (mode: ResolvedColorMode) => {
      setThemeMode(mode);
      setEditingScheme(mode);
      stageChange({ [SITE_CONFIG_KEYS.themeColorMode]: mode });
    },
    [stageChange]
  );

  const handleToggleNavColorCustom = useCallback(
    (enabled: boolean) => {
      setNavColorCustomEnabled(enabled);
      applyNavigationZoneColors({
        enabled,
        presetId: navColorPreset,
        customTokens: navColorCustomTokens,
      });
      stageChange({
        [SITE_CONFIG_KEYS.navColorCustomEnabled]: enabled,
        [SITE_CONFIG_KEYS.navColorPreset]: navColorPreset,
        [SITE_CONFIG_KEYS.navColorCustomTokens]: JSON.stringify(navColorCustomTokens),
      });
    },
    [navColorPreset, navColorCustomTokens, stageChange]
  );

  const handleSelectNavColorPreset = useCallback(
    (preset: NavigationColorPreset) => {
      const emptyTokens: Partial<NavigationZoneColors> = {};
      setNavColorPreset(preset.id);
      setNavColorCustomEnabled(true);
      setNavColorCustomTokens(emptyTokens);
      applyNavigationZoneColors({
        enabled: true,
        presetId: preset.id,
        customTokens: emptyTokens,
      });
      stageChange({
        [SITE_CONFIG_KEYS.navColorPreset]: preset.id,
        [SITE_CONFIG_KEYS.navColorCustomEnabled]: true,
        [SITE_CONFIG_KEYS.navColorCustomTokens]: JSON.stringify(emptyTokens),
      });
    },
    [stageChange]
  );

  const handleUpdateNavZoneColor = useCallback(
    (zone: NavigationZoneId, part: "fg" | "activeBg", value: string) => {
      const presetPair = getNavigationColorPreset(navColorPreset).tokens[zone];
      setNavColorCustomEnabled(true);
      setNavColorCustomTokens((prev) => {
        const currentPair = prev[zone];
        const next: Partial<NavigationZoneColors> = {
          ...prev,
          [zone]: {
            fg: currentPair?.fg || presetPair.fg,
            activeBg: currentPair?.activeBg || presetPair.activeBg,
            [part]: value,
          },
        };
        applyNavigationZoneColors({
          enabled: true,
          presetId: navColorPreset,
          customTokens: next,
        });
        stageChange({
          [SITE_CONFIG_KEYS.navColorCustomEnabled]: true,
          [SITE_CONFIG_KEYS.navColorPreset]: navColorPreset,
          [SITE_CONFIG_KEYS.navColorCustomTokens]: JSON.stringify(next),
        });
        return next;
      });
    },
    [navColorPreset, stageChange]
  );

  const handleResetNavZoneColors = useCallback(() => {
    const emptyTokens: Partial<NavigationZoneColors> = {};
    setNavColorPreset("macos_prism");
    setNavColorCustomEnabled(false);
    setNavColorCustomTokens(emptyTokens);
    applyNavigationZoneColors({
      enabled: false,
      presetId: "macos_prism",
      customTokens: emptyTokens,
    });
    stageChange({
      [SITE_CONFIG_KEYS.navColorPreset]: "macos_prism",
      [SITE_CONFIG_KEYS.navColorCustomEnabled]: false,
      [SITE_CONFIG_KEYS.navColorCustomTokens]: JSON.stringify(emptyTokens),
    });
    emitToast("已恢复默认导航配色", "info");
  }, [stageChange]);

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
      const localStore = getBrowserStorage("local");
      if (localStore) {
        try {
          localStore.setItem("rin_workbench_orb_visible", next ? "1" : "0");
        } catch (err) {
          console.warn("[workbench] Failed to persist orb visibility:", err);
        }
      }
      window.dispatchEvent(
        new CustomEvent("rin:orb-visibility-changed", { detail: { visible: next } })
      );
      stageChange({ [SITE_CONFIG_KEYS.workbenchOrbVisible]: next });
    },
    [stageChange]
  );

  const handleOrbIconMode = useCallback(
    (mode: OrbIconMode) => {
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

  // Partition Skin Handlers
  const handleUpdatePartitionSkin = useCallback(
    (patch: Partial<PartitionSkinConfig>) => {
      setPartitionSkin((prev) => {
        const next: PartitionSkinConfig = { ...prev, ...patch };
        applyPartitionSkin(next);
        stageChange({ [SITE_CONFIG_KEYS.themePartitionSkin]: JSON.stringify(next) });
        return next;
      });
    },
    [stageChange]
  );

  const handleResetPartitionSkin = useCallback(() => {
    const empty: PartitionSkinConfig = {};
    setPartitionSkin(empty);
    applyPartitionSkin(empty);
    stageChange({ [SITE_CONFIG_KEYS.themePartitionSkin]: JSON.stringify(empty) });
    emitToast("已还原默认磨砂皮肤", "info");
  }, [stageChange]);

  // Navigation Handlers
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
      commitNavItems(
        navItems.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item))
      );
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

  // Reading & Ambience Handlers
  const handleAmbienceMode = useCallback(
    (mode: AmbienceMode) => {
      setAmbienceMode(mode);
      const nextIntensity =
        mode !== "none" && ambienceIntensity === "off" ? "subtle" : ambienceIntensity;
      if (nextIntensity !== ambienceIntensity) setAmbienceIntensity(nextIntensity);
      const sessionStore = getBrowserStorage("session");
      if (sessionStore) {
        try {
          sessionStore.setItem("rin_visitor_ambience", mode);
          sessionStore.setItem("rin_visitor_ambience_intensity", nextIntensity);
        } catch (err) {
          console.warn("[workbench] Failed to persist ambience mode:", err);
        }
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
      const sessionStore = getBrowserStorage("session");
      if (sessionStore) {
        try {
          sessionStore.setItem("rin_visitor_ambience_intensity", intensity);
        } catch (err) {
          console.warn("[workbench] Failed to persist ambience intensity:", err);
        }
      }
      window.dispatchEvent(new CustomEvent("rin:ambience-updated", { detail: { intensity } }));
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

  // Site Settings SchemaForm Field Change Handler + Live Validation Feedback
  const handleSiteSchemaFieldChange = useCallback(
    (key: string, value: unknown) => {
      const strVal = typeof value === "string" ? value : String(value ?? "");
      switch (key) {
        case SITE_CONFIG_KEYS.name:
          setSiteName(strVal);
          stageChange({ [SITE_CONFIG_KEYS.name]: strVal });
          break;
        case SITE_CONFIG_KEYS.pageSize: {
          const nextVal = typeof value === "number" ? value : strVal;
          setSitePageSize(nextVal);
          stageChange({ [SITE_CONFIG_KEYS.pageSize]: nextVal });
          break;
        }
        case SITE_CONFIG_KEYS.description:
          setSiteDescription(strVal);
          stageChange({ [SITE_CONFIG_KEYS.description]: strVal });
          break;
        case SITE_CONFIG_KEYS.avatar:
          setSiteAvatar(strVal);
          stageChange({ [SITE_CONFIG_KEYS.avatar]: strVal });
          break;
        case "footer.by_text":
          setFooterByText(strVal);
          stageChange({ "footer.by_text": strVal });
          break;
        case "footer.by_url":
          setFooterByUrl(strVal);
          stageChange({ "footer.by_url": strVal });
          break;
        case SITE_CONFIG_KEYS.pageHeaderBannerUrl:
          setPageHeaderBannerUrl(strVal);
          stageChange({ [SITE_CONFIG_KEYS.pageHeaderBannerUrl]: strVal });
          break;
        case "webhook_url":
          setWebhookUrl(strVal);
          stageServerChange({ webhook_url: strVal });
          break;
        case "webhook.method":
          setWebhookMethod(strVal);
          stageServerChange({ "webhook.method": strVal });
          break;
        case "webhook.content_type":
          setWebhookContentType(strVal);
          stageServerChange({ "webhook.content_type": strVal });
          break;
        case "webhook.headers":
          setWebhookHeaders(strVal);
          stageServerChange({ "webhook.headers": strVal });
          break;
        case "webhook.body_template":
          setWebhookBodyTemplate(strVal);
          stageServerChange({ "webhook.body_template": strVal });
          break;
        default:
          break;
      }

      // Live re-validate field if it currently has an error (or clear once valid)
      setSiteFieldErrors((prev) => {
        if (!(key in prev)) return prev;
        const fieldDef = SITE_VALIDATION_GROUPS.flatMap((g) => g.fields).find((f) => f.key === key);
        if (!fieldDef) return prev;
        const err = validateSchemaField(fieldDef, value);
        const next = { ...prev };
        if (err) {
          next[key] = err;
        } else {
          delete next[key];
        }
        return next;
      });
    },
    [stageChange, stageServerChange]
  );

  const handleChangePageHeaderMode = useCallback(
    (mode: PageHeaderModeOption) => {
      setPageHeaderMode(mode);
      stageChange({ [SITE_CONFIG_KEYS.pageHeaderMode]: mode });
    },
    [stageChange]
  );

  const handleToggleRss = useCallback(
    (next: boolean) => {
      setRssEnabled(next);
      stageChange({ rss: next });
    },
    [stageChange]
  );

  const handleToggleLogin = useCallback(
    (next: boolean) => {
      setLoginEnabled(next);
      stageChange({ "login.enabled": next });
    },
    [stageChange]
  );

  const handleToggleAiSummary = useCallback(
    (next: boolean) => {
      setAiSummaryEnabled(next);
      stageChange({ [SITE_CONFIG_KEYS.aiSummaryEnabled]: next });
      stageServerChange({ "ai_summary.enabled": String(next) });
    },
    [stageChange, stageServerChange]
  );

  const handleToggleCache = useCallback(
    (next: boolean) => {
      setCacheEnabled(next);
      stageChange({ "cache.enabled": next });
    },
    [stageChange]
  );

  const handleToggleComment = useCallback(
    (next: boolean) => {
      setCommentEnabled(next);
      stageChange({ "comment.enabled": next });
    },
    [stageChange]
  );

  const handleToggleCounter = useCallback(
    (next: boolean) => {
      setCounterEnabled(next);
      stageChange({ "counter.enabled": next });
    },
    [stageChange]
  );

  const handleToggleFriendApply = useCallback(
    (next: boolean) => {
      setFriendApplyEnabled(next);
      stageChange({ friend_apply_enable: next });
    },
    [stageChange]
  );

  const handleToggleFriendAutoAccept = useCallback(
    (next: boolean) => {
      setFriendAutoAccept(next);
      stageServerChange({ friend_apply_auto_accept: next });
    },
    [stageServerChange]
  );

  const handleToggleFriendCrontab = useCallback(
    (next: boolean) => {
      setFriendCrontab(next);
      stageServerChange({ friend_crontab: next });
    },
    [stageServerChange]
  );

  const handleInsertWebhookVar = useCallback(
    (variable: string) => {
      const next = webhookBodyTemplate + (webhookBodyTemplate ? " " : "") + variable;
      setWebhookBodyTemplate(next);
      stageServerChange({ "webhook.body_template": next });
    },
    [webhookBodyTemplate, stageServerChange]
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
        console.warn("[workbench] Failed to upload favicon:", err);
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
      console.warn("[workbench] WordPress XML import failed:", err);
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
      console.warn("[workbench] Failed to clear edge cache:", err);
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
    const webhookErrors = validateSchemaForm(SITE_VALIDATION_GROUPS, {
      [SITE_CONFIG_KEYS.pageSize]: sitePageSize,
      webhook_url: webhookUrl,
      "webhook.headers": webhookHeaders,
    });
    const relevantErrors: Record<string, string> = {};
    if (webhookErrors["webhook_url"]) relevantErrors["webhook_url"] = webhookErrors["webhook_url"];
    if (webhookErrors["webhook.headers"]) {
      relevantErrors["webhook.headers"] = webhookErrors["webhook.headers"];
    }
    if (Object.keys(relevantErrors).length > 0) {
      setSiteFieldErrors((prev) => ({ ...prev, ...relevantErrors }));
      emitToast("请先修正 Webhook URL 或自定义请求头 JSON 格式", "error");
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
      console.warn("[workbench] Webhook test request failed:", err);
      emitToast("Webhook 测试推送异常", "error");
    } finally {
      setTestingWebhook(false);
    }
  }, [
    isAdmin,
    testingWebhook,
    sitePageSize,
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
        console.warn("[workbench] Failed to update allow_public_upload:", err);
        setAllowPublicUpload(!next);
        writeLocalConfigPatch({ [SITE_CONFIG_KEYS.storageAllowPublicUpload]: !next }, false);
        emitToast("更新上传权限失败", "error");
      } finally {
        setSavingPublicUpload(false);
      }
    },
    [isAdmin, savingPublicUpload]
  );

  const handleOpenlistWorkerUrl = useCallback(
    (url: string) => {
      setOpenlistWorkerUrl(url);
      stageChange({ [SITE_CONFIG_KEYS.openlistWorkerUrl]: url });
    },
    [stageChange]
  );

  const handleOpenlistNavTitle = useCallback(
    (title: string) => {
      setOpenlistNavTitle(title);
      stageChange({ [SITE_CONFIG_KEYS.openlistNavTitle]: title });
    },
    [stageChange]
  );

  const handleOpenlistShowInNav = useCallback(
    (next: boolean) => {
      setOpenlistShowInNav(next);
      stageChange({ [SITE_CONFIG_KEYS.openlistShowInNav]: next });
    },
    [stageChange]
  );

  // One-click Reset of all staged/unsaved draft changes
  const handleResetChanges = useCallback(() => {
    const snap = snapshotRef.current;
    if (!snap) return;

    setThemeMode(snap.colorMode);
    setEditingScheme(snap.colorMode);
    setThemePreset(snap.themePreset);
    setOrbVisible(snap.orbVisible);
    setOrbIconMode(snap.orbIconMode);
    setOrbCustomUrl(snap.orbCustomUrl);
    setNavColorPreset(snap.navColorPreset);
    setNavColorCustomEnabled(snap.navColorCustomEnabled);
    setNavColorCustomTokens(snap.navColorCustomTokens);
    setCustomPalettesEnabled(snap.customPalettesEnabled);
    setCustomPalettes(snap.customPalettes);
    setPartitionSkin(snap.partitionSkin);
    setSidebarEnabled(snap.sidebarEnabled);
    setSidebarCollapsed(snap.sidebarCollapsed);
    setHomepageMode(snap.homepageMode);
    setMusicDockPosition(snap.musicDockPosition);
    setMusicDefaultExpanded(snap.musicDefaultExpanded);
    setNavItems(snap.navItems);
    setAmbienceMode(snap.ambienceMode);
    setAmbienceIntensity(snap.ambienceIntensity);
    setBodyFont(snap.bodyFont);
    setTitleFont(snap.titleFont);
    setTitleEffect(snap.titleEffect);
    setFontSize(snap.fontSize);
    setReadingProgress(snap.readingProgress);
    setSiteName(snap.siteName);
    setSiteDescription(snap.siteDescription);
    setSiteAvatar(snap.siteAvatar);
    setSitePageSize(snap.sitePageSize);
    setPageHeaderMode(snap.pageHeaderMode);
    setPageHeaderBannerUrl(snap.pageHeaderBannerUrl);
    setFooterByText(snap.footerByText);
    setFooterByUrl(snap.footerByUrl);
    setRssEnabled(snap.rssEnabled);
    setLoginEnabled(snap.loginEnabled);
    setAiSummaryEnabled(snap.aiSummaryEnabled);
    setCacheEnabled(snap.cacheEnabled);
    setCommentEnabled(snap.commentEnabled);
    setCounterEnabled(snap.counterEnabled);
    setFriendApplyEnabled(snap.friendApplyEnabled);
    setFriendAutoAccept(snap.friendAutoAccept);
    setFriendCrontab(snap.friendCrontab);
    setWebhookUrl(snap.webhookUrl);
    setWebhookMethod(snap.webhookMethod);
    setWebhookContentType(snap.webhookContentType);
    setWebhookHeaders(snap.webhookHeaders);
    setWebhookBodyTemplate(snap.webhookBodyTemplate);
    setAllowPublicUpload(snap.allowPublicUpload);
    setOpenlistWorkerUrl(snap.openlistWorkerUrl);
    setOpenlistShowInNav(snap.openlistShowInNav);
    setOpenlistNavTitle(snap.openlistNavTitle);

    // Re-apply snapshot DOM styles
    applyCustomPalettes(snap.customPalettes, snap.customPalettesEnabled);
    applyNavigationZoneColors({
      enabled: snap.navColorCustomEnabled,
      presetId: snap.navColorPreset,
      customTokens: snap.navColorCustomTokens,
    });
    applyPartitionSkin(snap.partitionSkin);
    if (snap.themePreset === "mac_default") {
      const macDef = getMacThemeDefinition(snap.colorMode);
      applyThemeColor(macDef.tokens.accent, macDef.tokens.accentSecondary, "mac_default");
    } else {
      const matched = findPaletteByIdOrColor(snap.themePreset);
      if (matched) applyThemePalette(matched);
    }
    applyThemeFontFamily(snap.bodyFont);
    applyThemeTitleFont(snap.titleFont);
    applyThemeTitleEffect(snap.titleEffect);
    applyThemeFontSize(snap.fontSize);
    window.dispatchEvent(
      new CustomEvent("rin:ambience-updated", {
        detail: { mode: snap.ambienceMode, intensity: snap.ambienceIntensity },
      })
    );
    window.dispatchEvent(
      new CustomEvent("rin:orb-visibility-changed", { detail: { visible: snap.orbVisible } })
    );

    const stagedKeys = Object.keys(pendingClientChanges);
    clearVisitorOverrideKeys(stagedKeys);
    const sessionStore = getBrowserStorage("session");
    if (sessionStore) {
      try {
        sessionStore.setItem("config", JSON.stringify(snap.sessionConfigBackup));
      } catch (err) {
        console.warn("[workbench] Failed to restore sessionStorage config:", err);
      }
    }
    window.dispatchEvent(new Event("rin:config-updated"));

    setPendingClientChanges({});
    setPendingServerChanges({});
    setSiteFieldErrors({});
    setSaveState("idle");
    emitToast("已重置未保存的更改", "info");
  }, [pendingClientChanges]);

  // Global Save to D1 with SchemaForm Validation Gate
  const handleSaveGlobal = useCallback(async () => {
    if (!isAdmin || saveState === "saving") return;

    const validationValues: Record<string, unknown> = {
      [SITE_CONFIG_KEYS.name]: siteName,
      [SITE_CONFIG_KEYS.pageSize]: sitePageSize,
      [SITE_CONFIG_KEYS.description]: siteDescription,
      [SITE_CONFIG_KEYS.avatar]: siteAvatar,
      "footer.by_text": footerByText,
      "footer.by_url": footerByUrl,
      [SITE_CONFIG_KEYS.pageHeaderBannerUrl]: pageHeaderBannerUrl,
      webhook_url: webhookUrl,
      "webhook.method": webhookMethod,
      "webhook.content_type": webhookContentType,
      "webhook.headers": webhookHeaders,
      "webhook.body_template": webhookBodyTemplate,
    };

    const validationErrors = validateSchemaForm(SITE_VALIDATION_GROUPS, validationValues);
    if (Object.keys(validationErrors).length > 0) {
      setSiteFieldErrors(validationErrors);
      setActiveSection("site");
      emitToast(`请先修正 ${Object.keys(validationErrors).length} 项站点配置格式错误`, "error");
      return;
    }
    setSiteFieldErrors({});

    const normalizedPageSize = Math.min(100, Math.max(1, Math.round(Number(sitePageSize) || 5)));

    const clientPayload: Record<string, unknown> = {
      [SITE_CONFIG_KEYS.themeColorMode]: colorMode,
      [SITE_CONFIG_KEYS.themePreset]: themePreset,
      [SITE_CONFIG_KEYS.navColorPreset]: navColorPreset,
      [SITE_CONFIG_KEYS.navColorCustomEnabled]: navColorCustomEnabled,
      [SITE_CONFIG_KEYS.navColorCustomTokens]: JSON.stringify(navColorCustomTokens),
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
      [SITE_CONFIG_KEYS.pageHeaderMode]: pageHeaderMode,
      [SITE_CONFIG_KEYS.pageHeaderBannerUrl]: pageHeaderBannerUrl.trim(),
      "footer.by_text": footerByText.trim(),
      "footer.by_url": footerByUrl.trim(),
      rss: rssEnabled,
      "login.enabled": loginEnabled,
      "cache.enabled": cacheEnabled,
      "comment.enabled": commentEnabled,
      "counter.enabled": counterEnabled,
      friend_apply_enable: friendApplyEnabled,
      [SITE_CONFIG_KEYS.storageAllowPublicUpload]: allowPublicUpload,
      [SITE_CONFIG_KEYS.openlistWorkerUrl]: openlistWorkerUrl.trim(),
      [SITE_CONFIG_KEYS.openlistShowInNav]: openlistShowInNav,
      [SITE_CONFIG_KEYS.openlistNavTitle]: openlistNavTitle.trim() || "资源列表",
      ...pendingClientChanges,
      [SITE_CONFIG_KEYS.pageSize]: normalizedPageSize,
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
          friend_apply_auto_accept: friendAutoAccept,
          friend_crontab: friendCrontab,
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
      setPendingClientChanges({});
      setPendingServerChanges({});
      setSaveState("saved");
      emitToast("已同步保存至全站配置", "success");

      snapshotRef.current = {
        colorMode,
        themePreset,
        orbVisible,
        orbIconMode,
        orbCustomUrl,
        navColorPreset,
        navColorCustomEnabled,
        navColorCustomTokens,
        customPalettesEnabled,
        customPalettes,
        partitionSkin,
        sidebarEnabled,
        sidebarCollapsed,
        homepageMode,
        musicDockPosition,
        musicDefaultExpanded,
        navItems,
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
        sitePageSize: normalizedPageSize,
        pageHeaderMode,
        pageHeaderBannerUrl,
        footerByText,
        footerByUrl,
        rssEnabled,
        loginEnabled,
        aiSummaryEnabled,
        cacheEnabled,
        commentEnabled,
        counterEnabled,
        friendApplyEnabled,
        friendAutoAccept,
        friendCrontab,
        webhookUrl,
        webhookMethod,
        webhookContentType,
        webhookHeaders,
        webhookBodyTemplate,
        allowPublicUpload,
        openlistWorkerUrl,
        openlistShowInNav,
        openlistNavTitle,
        sessionConfigBackup: readSessionJson("config"),
      };

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        setSaveState((prev) => (prev === "saved" ? "idle" : prev));
      }, 2200);
    } catch (err) {
      console.warn("[workbench] Failed to save global config:", err);
      setSaveState("idle");
      const message = err instanceof Error ? err.message : "网络请求异常";
      emitToast(`保存失败：${message}`, "error");
    }
  }, [
    isAdmin,
    saveState,
    colorMode,
    themePreset,
    navColorPreset,
    navColorCustomEnabled,
    navColorCustomTokens,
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
    commentEnabled,
    counterEnabled,
    friendApplyEnabled,
    friendAutoAccept,
    friendCrontab,
    aiSummaryEnabled,
    allowPublicUpload,
    openlistWorkerUrl,
    openlistShowInNav,
    openlistNavTitle,
    pendingClientChanges,
    serverConfigLoaded,
    pendingServerChanges,
    webhookUrl,
    webhookMethod,
    webhookContentType,
    webhookHeaders,
    webhookBodyTemplate,
  ]);

  const editingPalette = customPalettes[editingScheme] || {};
  const contrastReport = useMemo(
    () => evaluatePaletteContrast(editingScheme, editingPalette),
    [editingScheme, editingPalette]
  );

  const dirtyCount =
    Object.keys(pendingClientChanges).length + Object.keys(pendingServerChanges).length;
  const isEmbeddedAdminSection = EMBEDDED_ADMIN_SECTIONS.has(activeSection);

  const appearanceProps: AppearanceSectionProps = {
    colorMode,
    themePreset,
    siteAvatar: siteConfig.avatar,
    orbVisible,
    orbIconMode,
    orbCustomUrl,
    navColorPreset,
    navColorCustomEnabled,
    navColorCustomTokens,
    customPalettesEnabled,
    editingScheme,
    customPalettes,
    contrastReport,
    onSelectMacTheme: handleSelectMacTheme,
    onToggleNavColorCustom: handleToggleNavColorCustom,
    onSelectNavColorPreset: handleSelectNavColorPreset,
    onUpdateNavZoneColor: handleUpdateNavZoneColor,
    onResetNavZoneColors: handleResetNavZoneColors,
    onSelectCuratedPalette: handleSelectCuratedPalette,
    onSelectMacNativePalette: handleSelectMacNativePalette,
    onToggleOrbVisible: handleToggleOrbVisible,
    onSelectOrbIconMode: handleOrbIconMode,
    onChangeOrbCustomUrl: handleOrbCustomUrl,
    onToggleCustomPalettes: handleToggleCustomPalettes,
    onChangeEditingScheme: setEditingScheme,
    onUpdatePaletteColor: handleUpdatePaletteColor,
    onResetSchemePalette: handleResetSchemePalette,
  };

  const skinProps: PartitionSkinSectionProps = {
    partitionSkin,
    onUpdatePartitionSkin: handleUpdatePartitionSkin,
    onResetPartitionSkin: handleResetPartitionSkin,
  };

  const navigationProps: NavigationSectionProps = {
    sidebarEnabled,
    sidebarCollapsed,
    homepageMode,
    musicDockPosition,
    musicDefaultExpanded,
    navItems,
    onToggleSidebarEnabled: handleToggleSidebarEnabled,
    onToggleSidebarCollapsed: handleToggleSidebarCollapsed,
    onChangeHomepageMode: handleHomepageMode,
    onChangeMusicDockPosition: handleMusicDockPosition,
    onToggleMusicDefaultExpanded: handleMusicDefaultExpanded,
    onToggleNavItem: handleToggleNavItem,
    onMoveNavItem: handleMoveNavItem,
    onResetNavOrder: handleResetNavOrder,
  };

  const readingProps: ReadingSectionProps = {
    ambienceMode,
    ambienceIntensity,
    bodyFont,
    titleFont,
    titleEffect,
    fontSize,
    readingProgress,
    onChangeAmbienceMode: handleAmbienceMode,
    onChangeAmbienceIntensity: handleAmbienceIntensity,
    onChangeBodyFont: handleBodyFont,
    onChangeTitleFont: handleTitleFont,
    onChangeTitleEffect: handleTitleEffect,
    onChangeFontSize: handleFontSize,
    onToggleReadingProgress: handleReadingProgress,
  };

  const siteProps: SiteSettingsSectionProps = {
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
    aiSummaryEnabled,
    cacheEnabled,
    commentEnabled,
    counterEnabled,
    friendApplyEnabled,
    friendAutoAccept,
    friendCrontab,
    clearingCache,
    serverConfigLoading,
    serverConfigLoaded,
    webhookUrl,
    webhookMethod,
    webhookContentType,
    webhookHeaders,
    webhookBodyTemplate,
    webhookTestMessage,
    testingWebhook,
    faviconKey,
    uploadingFavicon,
    faviconSaved,
    importingWp,
    wpImportNotice,
    errors: siteFieldErrors,
    faviconInputRef,
    wpInputRef,
    onSchemaFieldChange: handleSiteSchemaFieldChange,
    onChangePageHeaderMode: handleChangePageHeaderMode,
    onToggleRss: handleToggleRss,
    onToggleLogin: handleToggleLogin,
    onToggleAiSummary: handleToggleAiSummary,
    onToggleCache: handleToggleCache,
    onToggleComment: handleToggleComment,
    onToggleCounter: handleToggleCounter,
    onToggleFriendApply: handleToggleFriendApply,
    onToggleFriendAutoAccept: handleToggleFriendAutoAccept,
    onToggleFriendCrontab: handleToggleFriendCrontab,
    onClearEdgeCache: handleClearEdgeCache,
    onChangeWebhookTestMessage: setWebhookTestMessage,
    onInsertWebhookVar: handleInsertWebhookVar,
    onTestWebhook: handleTestWebhook,
    onFaviconFileChange: handleFaviconChange,
    onWordPressFileChange: handleWordPressImport,
  };

  const securityProps: AdminSecuritySectionProps = {
    securitySubTab,
    allowPublicUpload,
    savingPublicUpload,
    onChangeSecuritySubTab: setSecuritySubTab,
    onToggleAllowPublicUpload: handleToggleAllowPublicUpload,
  };

  const openlistProps: AdminOpenListSectionProps = {
    openlistWorkerUrl,
    openlistNavTitle,
    openlistShowInNav,
    onChangeWorkerUrl: handleOpenlistWorkerUrl,
    onChangeNavTitle: handleOpenlistNavTitle,
    onToggleShowInNav: handleOpenlistShowInNav,
  };

  const opsProps: AdminOpsSectionProps = {
    opsSubTab,
    onChangeOpsSubTab: setOpsSubTab,
  };

  return {
    isAdmin,
    activeSection,
    setActiveSection,
    isMaximized,
    setIsMaximized,
    saveState,
    dirtyCount,
    isEmbeddedAdminSection,
    personalSections,
    adminSections,
    currentSectionMeta,
    orbVisible,
    handleToggleOrbVisible,
    handleResetChanges,
    handleSaveGlobal,
    appearanceProps,
    skinProps,
    navigationProps,
    readingProps,
    siteProps,
    securityProps,
    openlistProps,
    opsProps,
  };
}
