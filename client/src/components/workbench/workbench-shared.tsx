import {
  TITLE_EFFECT_OPTIONS,
  TITLE_FONT_OPTIONS,
  type CustomBasePalette,
  type ThemeFontFamily,
} from "../../utils/theme-color";
import type { AmbienceIntensity, AmbienceMode } from "../ambient-effects-canvas";
import type { HairlineIconName } from "../hairline-icons";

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

export type WorkbenchSectionGroup = "personal" | "admin";
export type PageHeaderModeOption = "clean" | "banner" | "hidden";
export type SecuritySubTab = "access" | "tokens";
export type OpsSubTab = "health" | "queue";
export type SaveState = "idle" | "saving" | "saved";
export type OrbIconMode = "default" | "avatar" | "custom";

export interface WorkbenchSectionMeta {
  id: WorkbenchSectionId;
  label: string;
  subtitle: string;
  icon: HairlineIconName;
  group: WorkbenchSectionGroup;
  adminOnly?: boolean;
}

export const WORKBENCH_SECTIONS: WorkbenchSectionMeta[] = [
  {
    id: "appearance",
    label: "外观主题",
    subtitle: "素昼 / 暮色 / 夜阑三态基调、四分区导航配色、画廊色盘与对比度保护",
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

export const BODY_FONT_OPTIONS: Array<{ id: ThemeFontFamily; label: string; sample: string }> = [
  { id: "sans", label: "无衬线", sample: "Aa 现代清晰" },
  { id: "serif", label: "思源宋体", sample: "Aa 刊物衬线" },
  { id: "kai", label: "霞鹜文楷", sample: "Aa 温润手账" },
  { id: "mono", label: "等宽", sample: "Aa 索引等宽" },
];

export const AMBIENCE_MODE_OPTIONS: Array<{ id: AmbienceMode; label: string; icon: string }> = [
  { id: "none", label: "关闭", icon: "ri-prohibited-line" },
  { id: "sakura", label: "微樱", icon: "ri-flower-line" },
  { id: "rain", label: "细雨", icon: "ri-drizzle-line" },
  { id: "fireflies", label: "流萤", icon: "ri-sparkling-line" },
];

export const AMBIENCE_INTENSITY_OPTIONS: Array<{ id: AmbienceIntensity; label: string }> = [
  { id: "off", label: "停用" },
  { id: "subtle", label: "极简" },
  { id: "standard", label: "标准" },
];

export const PALETTE_FIELDS: Array<{ key: keyof CustomBasePalette; label: string; hint: string }> = [
  { key: "canvas", label: "页面背景", hint: "canvas" },
  { key: "surface", label: "卡片表面", hint: "surface" },
  { key: "sidebar", label: "侧边栏", hint: "sidebar" },
  { key: "ink", label: "正文文字", hint: "ink" },
  { key: "accent", label: "主题强调色", hint: "accent" },
  { key: "codeBg", label: "代码块背景", hint: "codeBg" },
  { key: "codeInk", label: "代码块文字", hint: "codeInk" },
];

export const SIDEBAR_ACCENT_PRESETS: Array<{ label: string; hex: string }> = [
  { label: "访达蓝", hex: "#0066D6" },
  { label: "莫兰迪玫瑰", hex: "#A94B63" },
  { label: "暖棕琥珀", hex: "#9A4E12" },
  { label: "青瓷松石", hex: "#0F766E" },
  { label: "紫罗兰", hex: "#7C3AED" },
  { label: "跟随主题", hex: "" },
];

export const PAGE_HEADER_MODE_OPTIONS: Array<{
  id: PageHeaderModeOption;
  label: string;
  desc: string;
  icon: string;
}> = [
  { id: "clean", label: "极简文字", desc: "干净分隔线页眉", icon: "ri-text" },
  { id: "banner", label: "微光横幅", desc: "圆角柔光横幅", icon: "ri-landscape-line" },
  { id: "hidden", label: "彻底隐藏", desc: "仅保留右侧操作键", icon: "ri-eye-off-line" },
];

export const WEBHOOK_METHODS = ["POST", "GET", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
export const WEBHOOK_TEMPLATE_VARS = [
  "${event}",
  "${title}",
  "${message}",
  "${url}",
  "${username}",
] as const;

export const EMBEDDED_ADMIN_SECTIONS = new Set<WorkbenchSectionId>([
  "dashboard",
  "ai",
  "security",
  "ops",
]);

export { TITLE_EFFECT_OPTIONS, TITLE_FONT_OPTIONS };

export function isValidSection(value: string | undefined, isAdmin: boolean): WorkbenchSectionId {
  if (!value) return "appearance";
  if (value === "quicknav") {
    return isAdmin ? "dashboard" : "navigation";
  }
  const found = WORKBENCH_SECTIONS.find((sec) => sec.id === value);
  if (!found) return "appearance";
  if (found.adminOnly && !isAdmin) return "appearance";
  return found.id;
}

export function normalizePageHeaderMode(value: unknown): PageHeaderModeOption {
  const raw = String(value ?? "clean");
  if (raw === "banner" || raw === "hidden") return raw;
  return "clean";
}

export function getBrowserStorage(kind: "local" | "session"): Storage | null {
  try {
    if (kind === "local") {
      return typeof localStorage !== "undefined" ? localStorage : null;
    }
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch (err) {
    console.warn(`[workbench] Browser ${kind}Storage unavailable:`, err);
    return null;
  }
}

export function readSessionJson(key: string): Record<string, unknown> {
  const storage = getBrowserStorage("session");
  if (!storage) return {};
  try {
    const raw = storage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch (err) {
    console.warn(`[workbench] Failed to read sessionStorage key "${key}":`, err);
    return {};
  }
}

export function writeLocalConfigPatch(patch: Record<string, unknown>, writeVisitorOverrides = true) {
  const storage = getBrowserStorage("session");
  if (storage) {
    try {
      const currentConfig = readSessionJson("config");
      storage.setItem("config", JSON.stringify({ ...currentConfig, ...patch }));
      if (writeVisitorOverrides) {
        const currentOverrides = readSessionJson("rin_visitor_overrides");
        storage.setItem(
          "rin_visitor_overrides",
          JSON.stringify({ ...currentOverrides, ...patch })
        );
      }
    } catch (err) {
      console.warn("[workbench] Failed to write local config patch:", err);
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("rin:config-updated"));
  }
}

export function clearVisitorOverrideKeys(keys: string[]) {
  const storage = getBrowserStorage("session");
  if (!storage) return;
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
        storage.removeItem("rin_visitor_overrides");
      } else {
        storage.setItem("rin_visitor_overrides", JSON.stringify(current));
      }
    }
  } catch (err) {
    console.warn("[workbench] Failed to clear visitor override keys:", err);
  }
}

export function ToggleSwitch({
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

export function EmbeddedPanelFallback({ label }: { label: string }) {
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
