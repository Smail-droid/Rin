import type { SVGProps } from "react";

export type HairlineIconName =
  | "home"
  | "articles"
  | "moments"
  | "timeline"
  | "hashtags"
  | "gallery"
  | "music"
  | "friends"
  | "about"
  | "search"
  | "workbench"
  | "day"
  | "dusk"
  | "night"
  | "prev"
  | "play"
  | "pause"
  | "next"
  | "shuffle"
  | "repeat"
  | "repeatOne"
  | "lyrics"
  | "queue"
  | "sidebarLeft"
  | "sidebarRight"
  | "user"
  | "external"
  | "palette"
  | "skin"
  | "tune"
  | "layout"
  | "reading"
  | "quicknav"
  | "site"
  | "ai"
  | "shield"
  | "cloud"
  | "ops"
  | "close"
  | "chevronLeft"
  | "chevronRight"
  | "chevronUp"
  | "chevronDown"
  | "check"
  | "plus"
  | "minus"
  | "pin"
  | "reset";

export interface HairlineIconProps extends SVGProps<SVGSVGElement> {
  name: HairlineIconName;
  size?: number;
  strokeWidth?: number;
}

const VALID_HAIRLINE_ICONS: ReadonlySet<HairlineIconName> = new Set<HairlineIconName>([
  "home",
  "articles",
  "moments",
  "timeline",
  "hashtags",
  "gallery",
  "music",
  "friends",
  "about",
  "search",
  "workbench",
  "day",
  "dusk",
  "night",
  "prev",
  "play",
  "pause",
  "next",
  "shuffle",
  "repeat",
  "repeatOne",
  "lyrics",
  "queue",
  "sidebarLeft",
  "sidebarRight",
  "user",
  "external",
  "palette",
  "skin",
  "tune",
  "layout",
  "reading",
  "quicknav",
  "site",
  "ai",
  "shield",
  "cloud",
  "ops",
  "close",
  "chevronLeft",
  "chevronRight",
  "chevronUp",
  "chevronDown",
  "check",
  "plus",
  "minus",
  "pin",
  "reset",
]);

const LOWERCASE_EXACT_MAP: Record<string, HairlineIconName> = {
  home: "home",
  articles: "articles",
  moments: "moments",
  timeline: "timeline",
  hashtags: "hashtags",
  gallery: "gallery",
  music: "music",
  friends: "friends",
  about: "about",
  search: "search",
  workbench: "workbench",
  day: "day",
  dusk: "dusk",
  night: "night",
  prev: "prev",
  play: "play",
  pause: "pause",
  next: "next",
  shuffle: "shuffle",
  repeat: "repeat",
  repeatone: "repeatOne",
  "repeat-one": "repeatOne",
  lyrics: "lyrics",
  queue: "queue",
  sidebarleft: "sidebarLeft",
  "sidebar-left": "sidebarLeft",
  sidebarright: "sidebarRight",
  "sidebar-right": "sidebarRight",
  user: "user",
  external: "external",
  palette: "palette",
  skin: "skin",
  tune: "tune",
  layout: "layout",
  reading: "reading",
  quicknav: "quicknav",
  "quick-nav": "quicknav",
  site: "site",
  ai: "ai",
  shield: "shield",
  cloud: "cloud",
  ops: "ops",
  close: "close",
  chevronleft: "chevronLeft",
  "chevron-left": "chevronLeft",
  chevronright: "chevronRight",
  "chevron-right": "chevronRight",
  chevronup: "chevronUp",
  "chevron-up": "chevronUp",
  chevrondown: "chevronDown",
  "chevron-down": "chevronDown",
  check: "check",
  plus: "plus",
  minus: "minus",
  pin: "pin",
  reset: "reset",
};

const NAV_AND_ALIAS_MAP: Record<string, HairlineIconName> = {
  index: "home",
  hub: "home",
  planet: "home",
  star: "home",
  dashboard: "home",
  feed: "articles",
  feeds: "articles",
  post: "articles",
  posts: "articles",
  blog: "articles",
  notes: "articles",
  writing: "articles",
  moment: "moments",
  memo: "moments",
  memos: "moments",
  bubble: "moments",
  bubbles: "moments",
  talk: "moments",
  archive: "timeline",
  archives: "timeline",
  history: "timeline",
  clock: "timeline",
  tag: "hashtags",
  tags: "hashtags",
  hashtag: "hashtags",
  category: "hashtags",
  categories: "hashtags",
  photo: "gallery",
  photos: "gallery",
  image: "gallery",
  images: "gallery",
  album: "gallery",
  media: "gallery",
  audio: "music",
  player: "music",
  playlist: "music",
  song: "music",
  songs: "music",
  friend: "friends",
  links: "friends",
  neighbors: "friends",
  profile: "about",
  me: "about",
  author: "about",
  appearance: "palette",
  theme: "palette",
  themes: "palette",
  color: "palette",
  colors: "palette",
  sectionskin: "skin",
  "section-skin": "skin",
  surface: "skin",
  brush: "skin",
  tweaks: "tune",
  tweak: "tune",
  sliders: "tune",
  adjust: "tune",
  navigation: "layout",
  nav: "layout",
  sidebar: "layout",
  grid: "layout",
  read: "reading",
  typography: "reading",
  book: "reading",
  ambience: "reading",
  quick: "quicknav",
  shortcuts: "quicknav",
  compass: "quicknav",
  settings: "site",
  config: "site",
  globe: "site",
  website: "site",
  assistant: "ai",
  spark: "ai",
  sparkles: "ai",
  llm: "ai",
  security: "shield",
  auth: "shield",
  lock: "shield",
  access: "shield",
  storage: "cloud",
  drive: "cloud",
  r2: "cloud",
  webdav: "cloud",
  mount: "cloud",
  system: "ops",
  server: "ops",
  monitor: "ops",
  maintenance: "ops",
  admin: "ops",
  light: "day",
  sun: "day",
  sunset: "dusk",
  warm: "dusk",
  dark: "night",
  moon: "night",
  x: "close",
  dismiss: "close",
  cancel: "close",
  refresh: "reset",
  restore: "reset",
  undo: "reset",
  add: "plus",
  remove: "minus",
};

const LEGACY_REMIX_PREFIX_MAP: ReadonlyArray<readonly [string, HairlineIconName]> = [
  ["ri-planet", "home"],
  ["ri-home", "home"],
  ["ri-article", "articles"],
  ["ri-file-list", "articles"],
  ["ri-file-text", "articles"],
  ["ri-draft", "articles"],
  ["ri-quill", "moments"],
  ["ri-chat-", "moments"],
  ["ri-bubble-", "moments"],
  ["ri-time-", "timeline"],
  ["ri-history", "timeline"],
  ["ri-calendar", "timeline"],
  ["ri-archive", "timeline"],
  ["ri-hashtag", "hashtags"],
  ["ri-price-tag", "hashtags"],
  ["ri-image", "gallery"],
  ["ri-gallery", "gallery"],
  ["ri-camera", "gallery"],
  ["ri-music", "music"],
  ["ri-disc", "music"],
  ["ri-album", "music"],
  ["ri-links", "friends"],
  ["ri-group", "friends"],
  ["ri-team", "friends"],
  ["ri-heart", "friends"],
  ["ri-user-smile", "about"],
  ["ri-account-", "about"],
  ["ri-user", "user"],
  ["ri-search", "search"],
  ["ri-palette", "palette"],
  ["ri-paint-", "palette"],
  ["ri-brush", "skin"],
  ["ri-contrast", "skin"],
  ["ri-equalizer", "tune"],
  ["ri-sound-module", "tune"],
  ["ri-layout", "layout"],
  ["ri-grid", "layout"],
  ["ri-apps", "layout"],
  ["ri-book", "reading"],
  ["ri-font-", "reading"],
  ["ri-compass", "quicknav"],
  ["ri-rocket", "quicknav"],
  ["ri-focus", "quicknav"],
  ["ri-global", "site"],
  ["ri-earth", "site"],
  ["ri-settings", "site"],
  ["ri-sparkling", "ai"],
  ["ri-magic", "ai"],
  ["ri-robot", "ai"],
  ["ri-shield", "shield"],
  ["ri-lock", "shield"],
  ["ri-key", "shield"],
  ["ri-cloud", "cloud"],
  ["ri-folder-cloud", "cloud"],
  ["ri-hard-drive", "cloud"],
  ["ri-server", "ops"],
  ["ri-cpu", "ops"],
  ["ri-terminal", "ops"],
  ["ri-dashboard", "ops"],
  ["ri-sun-foggy", "dusk"],
  ["ri-haze", "dusk"],
  ["ri-sun", "day"],
  ["ri-moon", "night"],
  ["ri-close", "close"],
  ["ri-arrow-left", "chevronLeft"],
  ["ri-arrow-right-up", "external"],
  ["ri-arrow-right", "chevronRight"],
  ["ri-arrow-up", "chevronUp"],
  ["ri-arrow-down", "chevronDown"],
  ["ri-check", "check"],
  ["ri-add", "plus"],
  ["ri-subtract", "minus"],
  ["ri-pushpin", "pin"],
  ["ri-refresh", "reset"],
  ["ri-restart", "reset"],
  ["ri-external-link", "external"],
  ["ri-play", "play"],
  ["ri-pause", "pause"],
  ["ri-skip-back", "prev"],
  ["ri-skip-forward", "next"],
  ["ri-shuffle", "shuffle"],
  ["ri-repeat-one", "repeatOne"],
  ["ri-repeat", "repeat"],
  ["ri-sidebar", "sidebarLeft"],
  ["ri-sliders", "workbench"],
  ["ri-tools", "workbench"],
];

/**
 * 将动态导航 ID、区块别名或历史 RemixIcon 类名安全解析为受严格类型约束的 HairlineIconName
 */
export function resolveHairlineIconName(
  value: string,
  fallback: HairlineIconName = "articles"
): HairlineIconName {
  const trimmed = value.trim();
  if (!trimmed) return fallback;

  if (VALID_HAIRLINE_ICONS.has(trimmed as HairlineIconName)) {
    return trimmed as HairlineIconName;
  }

  const lower = trimmed.toLowerCase();
  const exactLower = LOWERCASE_EXACT_MAP[lower];
  if (exactLower) return exactLower;

  const aliasMatch = NAV_AND_ALIAS_MAP[lower];
  if (aliasMatch) return aliasMatch;

  if (lower.startsWith("ri-")) {
    for (const [prefix, mapped] of LEGACY_REMIX_PREFIX_MAP) {
      if (lower.startsWith(prefix)) {
        return mapped;
      }
    }
  }

  return fallback;
}

/**
 * 极致纤细几何线条矢量图标集（统一 1.45px 笔触，契合独立画廊与 macOS 原生质感）
 */
export function HairlineIcon({
  name,
  size = 18,
  strokeWidth = 1.45,
  className = "",
  ...rest
}: HairlineIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: `shrink-0 ${className}`.trim(),
    "aria-hidden": true as const,
    ...rest,
  };

  switch (name) {
    case "home":
      // 星廊：3D 遮挡行星环、核心星体与轨道微星
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.2" />
          <path d="M16.4 9.15A9.3 3.25 0 1 1 7.6 9.15" transform="rotate(-26 12 12)" />
          <circle cx="12" cy="12" r="0.85" fill="currentColor" stroke="none" />
          <circle cx="18.6" cy="5.6" r="0.95" fill="currentColor" stroke="none" />
        </svg>
      );

    case "articles":
      // 手记：极简书页与落笔折角
      return (
        <svg {...common}>
          <path d="M5.5 4.5h9.5l3.5 3.5v11.5a1 1 0 0 1-1 1h-12a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1Z" />
          <path d="M15 4.5v3.5h3.5" />
          <path d="M8.5 12h7" />
          <path d="M8.5 15.5h4.5" />
        </svg>
      );

    case "moments":
      // 片刻：细腻羽毛/微澜灵感线
      return (
        <svg {...common}>
          <path d="M19.5 4.5c-4.8.4-9.2 3.2-11.8 7.6L6 15l2.9-1.7c4.4-2.6 7.2-7 7.6-11.8Z" />
          <path d="M6 15l-1.5 4.5L9 18" />
          <path d="M10.5 13.5 15.5 8.5" />
        </svg>
      );

    case "timeline":
      // 纪年：极简日晷弧线与刻度
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.2v4.8l3.2 2" />
          <path d="M12 3.5v1.2" />
          <path d="M20.5 12h-1.2" />
        </svg>
      );

    case "hashtags":
      // 索引：精致平行斜井格
      return (
        <svg {...common}>
          <path d="M9.5 4.5 7.2 19.5" />
          <path d="M16.8 4.5 14.5 19.5" />
          <path d="M4.5 9.2h15" />
          <path d="M3.8 14.8h15" />
        </svg>
      );

    case "gallery":
      // 影集：极简画框与远山旭日
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
          <circle cx="9" cy="9.5" r="1.4" />
          <path d="m4.2 16.8 4.8-4.4a1.2 1.2 0 0 1 1.6 0l3.2 3a1.2 1.2 0 0 0 1.6 0l1.9-1.7a1.2 1.2 0 0 1 1.6 0l1.6 1.5" />
        </svg>
      );

    case "music":
      // 音廊：精密同心黑胶唱片、中轴孔与对称声槽弧线
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="2.6" />
          <circle cx="12" cy="12" r="0.7" fill="currentColor" stroke="none" />
          <path d="M12 6.4A5.6 5.6 0 0 1 16.85 9.2" />
          <path d="M12 17.6A5.6 5.6 0 0 1 7.15 14.8" />
        </svg>
      );

    case "friends":
      // 星邻：共线精裁三星连轨星座图与远景伴星
      return (
        <svg {...common}>
          <circle cx="6.8" cy="9.2" r="2.1" />
          <circle cx="17.4" cy="6.6" r="1.75" />
          <circle cx="14.6" cy="17.2" r="2.1" />
          <path d="M8.84 8.7 15.7 7.02" />
          <path d="M8.27 10.7 13.13 15.7" />
          <path d="M16.95 8.29 15.14 15.17" />
          <circle cx="6.2" cy="16.8" r="0.85" fill="currentColor" stroke="none" />
        </svg>
      );

    case "about":
      // 自述：极简建筑感人物轮廓线
      return (
        <svg {...common}>
          <circle cx="12" cy="8.5" r="3.4" />
          <path d="M5.5 19.2c1.2-3.4 3.7-5.1 6.5-5.1s5.3 1.7 6.5 5.1" />
        </svg>
      );

    case "search":
      return (
        <svg {...common}>
          <circle cx="10.8" cy="10.8" r="6.3" />
          <path d="m15.6 15.6 4.2 4.2" />
        </svg>
      );

    case "workbench":
      return (
        <svg {...common}>
          <path d="M4.5 7h2.5M11 7h8.5" />
          <circle cx="9" cy="7" r="2" />
          <path d="M4.5 12h9M17.5 12h2" />
          <circle cx="15.5" cy="12" r="2" />
          <path d="M4.5 17h4M12.5 17h7" />
          <circle cx="10.5" cy="17" r="2" />
        </svg>
      );

    case "day":
      // 素昼
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.8" />
          <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18" />
        </svg>
      );

    case "dusk":
      // 暮色：落日地平线
      return (
        <svg {...common}>
          <path d="M3.5 16.5h17" />
          <path d="M7.5 16.5a4.5 4.5 0 0 1 9 0" />
          <path d="M12 7v2M6.2 10.7l1.4 1.4M17.8 10.7l-1.4 1.4" />
          <path d="M6.5 19.5h11" />
        </svg>
      );

    case "night":
      // 夜阑：静谧弯月
      return (
        <svg {...common}>
          <path d="M19.2 14.6A7.6 7.6 0 0 1 9.4 4.8a7.8 7.8 0 1 0 9.8 9.8Z" />
        </svg>
      );

    case "prev":
      return (
        <svg {...common}>
          <path d="M6 6.5v11" />
          <path d="M17.5 6.8 9.5 12l8 5.2V6.8Z" />
        </svg>
      );

    case "next":
      return (
        <svg {...common}>
          <path d="M18 6.5v11" />
          <path d="M6.5 6.8 14.5 12l-8 5.2V6.8Z" />
        </svg>
      );

    case "play":
      return (
        <svg {...common}>
          <path d="M8 6.2 17.8 12 8 17.8V6.2Z" />
        </svg>
      );

    case "pause":
      return (
        <svg {...common}>
          <path d="M9 6.5v11" />
          <path d="M15 6.5v11" />
        </svg>
      );

    case "shuffle":
      return (
        <svg {...common}>
          <path d="M4 7.5h3.2c1.4 0 2.4.7 3.2 1.8l3.2 5.4c.8 1.1 1.8 1.8 3.2 1.8H20" />
          <path d="M17.5 14l2.5 2.5-2.5 2.5" />
          <path d="M4 16.5h3.2c1.2 0 2.1-.5 2.9-1.4" />
          <path d="M13.9 9.1c.8-1 1.7-1.6 2.9-1.6H20" />
          <path d="M17.5 5l2.5 2.5-2.5 2.5" />
        </svg>
      );

    case "repeat":
      return (
        <svg {...common}>
          <path d="M17 4.5 20 7.5 17 10.5" />
          <path d="M4 11.5V9.5a2 2 0 0 1 2-2h14" />
          <path d="M7 19.5 4 16.5 7 13.5" />
          <path d="M20 12.5v2a2 2 0 0 1-2 2H4" />
        </svg>
      );

    case "repeatOne":
      return (
        <svg {...common}>
          <path d="M17 4.5 20 7.5 17 10.5" />
          <path d="M4 11.5V9.5a2 2 0 0 1 2-2h14" />
          <path d="M7 19.5 4 16.5 7 13.5" />
          <path d="M20 12.5v2a2 2 0 0 1-2 2H4" />
          <path d="M12 10.2v3.8" />
        </svg>
      );

    case "lyrics":
      // 悬浮歌词：极简 LRC 徽章线框
      return (
        <svg {...common}>
          <rect x="2.5" y="6" width="19" height="12" rx="3" />
          <g strokeWidth={Math.min(strokeWidth, 1.35)}>
            <path d="M5.5 9.5v5h2.3" />
            <path d="M9.6 14.5v-5h1.75a1.25 1.25 0 0 1 0 2.5H9.6m1.6 0l1.4 2.5" />
            <path d="M18.5 10.25a2.1 2.45 0 1 0 0 3.5" />
          </g>
        </svg>
      );

    case "queue":
      return (
        <svg {...common}>
          <path d="M4.5 7.5h11" />
          <path d="M4.5 12h11" />
          <path d="M4.5 16.5h7" />
          <path d="m15.5 15.5 3.5 2-3.5 2v-4Z" />
        </svg>
      );

    case "sidebarLeft":
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
          <path d="M9.5 4.5v15" />
        </svg>
      );

    case "sidebarRight":
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
          <path d="M9.5 4.5v15" />
          <path d="m13.5 10 2 2-2 2" />
        </svg>
      );

    case "user":
      return (
        <svg {...common}>
          <circle cx="12" cy="8.5" r="3.2" />
          <path d="M5.8 19a6.2 6.2 0 0 1 12.4 0" />
        </svg>
      );

    case "external":
      return (
        <svg {...common}>
          <path d="M14.5 5.5h4v4" />
          <path d="M18.5 5.5 10.5 13.5" />
          <path d="M17.5 13v4.5a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1H11" />
        </svg>
      );

    case "palette":
      // 外观主题：极简调色盘与色点
      return (
        <svg {...common}>
          <path d="M12 3.8a8.2 8.2 0 0 0 0 16.4c1.5 0 2.5-.9 2.5-2.1 0-.7-.3-1.2-.3-1.8 0-1 .8-1.8 1.8-1.8h1.5c1.5 0 2.7-1.2 2.7-2.7A8.2 8.2 0 0 0 12 3.8Z" />
          <circle cx="8.2" cy="11.2" r="0.95" fill="currentColor" stroke="none" />
          <circle cx="10.4" cy="7.9" r="0.95" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="8.2" r="0.95" fill="currentColor" stroke="none" />
          <circle cx="9.2" cy="15.1" r="0.95" fill="currentColor" stroke="none" />
        </svg>
      );

    case "skin":
      // 分区皮肤：三层建筑感材质叠片
      return (
        <svg {...common}>
          <path d="m12 4.5 8 4.2-8 4.2-8-4.2 8-4.2Z" />
          <path d="m4 12.6 8 4.2 8-4.2" />
          <path d="m4 16.3 8 4.2 8-4.2" />
        </svg>
      );

    case "tune":
      // 分区微调：纵向精密推子滑块
      return (
        <svg {...common}>
          <path d="M6.5 4.5v4.5M6.5 13v6.5" />
          <circle cx="6.5" cy="11" r="2" />
          <path d="M12 4.5v9M12 17.5v2" />
          <circle cx="12" cy="15.5" r="2" />
          <path d="M17.5 4.5v2M17.5 10.5v9" />
          <circle cx="17.5" cy="8.5" r="2" />
        </svg>
      );

    case "layout":
      // 布局侧栏：侧栏与双分区画布栅格
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
          <path d="M9.5 4.5v15" />
          <path d="M9.5 11.5h11" />
        </svg>
      );

    case "reading":
      // 阅读氛围：展开刊物书页与中脊
      return (
        <svg {...common}>
          <path d="M12 6.2c-1.8-1.2-4.4-1.7-7.5-1.4a1 1 0 0 0-.9 1v11.6a1 1 0 0 0 1.1 1c2.9-.3 5.4.2 7.3 1.4" />
          <path d="M12 6.2c1.8-1.2 4.4-1.7 7.5-1.4a1 1 0 0 1 .9 1v11.6a1 1 0 0 1-1.1 1c-2.9-.3-5.4.2-7.3 1.4" />
          <path d="M12 6.2v13.6" />
        </svg>
      );

    case "quicknav":
      // 快捷直达：精密罗盘指针
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z" />
        </svg>
      );

    case "site":
      // 站点配置：经纬线地球仪
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <ellipse cx="12" cy="12" rx="3.8" ry="8.5" />
          <path d="M3.8 12h16.4" />
        </svg>
      );

    case "ai":
      // 智能助手：四芒星芒与伴星微光
      return (
        <svg {...common}>
          <path d="M11 4.2 12.6 9.4 17.8 11l-5.2 1.6L11 17.8l-1.6-5.2L4.2 11l5.2-1.6L11 4.2Z" />
          <path d="M18.2 4.8v3.2M16.6 6.4h3.2" />
        </svg>
      );

    case "shield":
      // 安全访问：建筑感护盾与校验勾
      return (
        <svg {...common}>
          <path d="M12 3.8 5 6.6v5.2c0 4.4 2.9 7.6 7 8.8 4.1-1.2 7-4.4 7-8.8V6.6L12 3.8Z" />
          <path d="m9.2 12 1.9 1.9 3.8-3.8" />
        </svg>
      );

    case "cloud":
      // 网盘挂载：极简几何云端轮廓
      return (
        <svg {...common}>
          <path d="M7.2 18h9.6a3.7 3.7 0 0 0 .7-7.2 5.3 5.3 0 0 0-10-1A4.2 4.2 0 0 0 7.2 18Z" />
        </svg>
      );

    case "ops":
      // 系统运维：双层机架节点与状态指示
      return (
        <svg {...common}>
          <rect x="4" y="5" width="16" height="5.5" rx="1.6" />
          <rect x="4" y="13.5" width="16" height="5.5" rx="1.6" />
          <circle cx="7.5" cy="7.75" r="0.85" fill="currentColor" stroke="none" />
          <circle cx="7.5" cy="16.25" r="0.85" fill="currentColor" stroke="none" />
          <path d="M11 7.75h5.5M11 16.25h5.5" />
        </svg>
      );

    case "close":
      return (
        <svg {...common}>
          <path d="M6.5 6.5 17.5 17.5" />
          <path d="M17.5 6.5 6.5 17.5" />
        </svg>
      );

    case "chevronLeft":
      return (
        <svg {...common}>
          <path d="M14.5 6.5 9 12l5.5 5.5" />
        </svg>
      );

    case "chevronRight":
      return (
        <svg {...common}>
          <path d="M9.5 6.5 15 12l-5.5 5.5" />
        </svg>
      );

    case "chevronUp":
      return (
        <svg {...common}>
          <path d="M6.5 14.5 12 9l5.5 5.5" />
        </svg>
      );

    case "chevronDown":
      return (
        <svg {...common}>
          <path d="M6.5 9.5 12 15l5.5-5.5" />
        </svg>
      );

    case "check":
      return (
        <svg {...common}>
          <path d="M5.5 12.5 9.8 16.8 18.5 7.5" />
        </svg>
      );

    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5.5v13" />
          <path d="M5.5 12h13" />
        </svg>
      );

    case "minus":
      return (
        <svg {...common}>
          <path d="M5.5 12h13" />
        </svg>
      );

    case "pin":
      return (
        <svg {...common}>
          <path d="m14.5 4.8 4.7 4.7" />
          <path d="m15.3 5.6-3.5 3.5-3.1.8 5.4 5.4.8-3.1 3.5-3.5" />
          <path d="m11.4 12.6-6 6" />
        </svg>
      );

    case "reset":
      return (
        <svg {...common}>
          <path d="M5 12a7 7 0 1 0 2.05-4.95L4.8 9.3" />
          <path d="M4.8 5.2v4.1h4.1" />
        </svg>
      );

    default: {
      const _exhaustive: never = name;
      void _exhaustive;
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.5" />
        </svg>
      );
    }
  }
}
