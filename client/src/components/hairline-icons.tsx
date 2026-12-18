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
  | "external";

interface HairlineIconProps extends SVGProps<SVGSVGElement> {
  name: HairlineIconName | string;
  size?: number;
  strokeWidth?: number;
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
      // 星廊：斜向行星环与核心星辰
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.2" />
          <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-26 12 12)" />
          <circle cx="18.2" cy="6.2" r="0.9" fill="currentColor" stroke="none" />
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
      // 音廊：黑胶纹路唱片与中轴
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="2.2" />
          <path d="M12 6.8a5.2 5.2 0 0 1 4.5 2.6" />
          <path d="M12 17.2a5.2 5.2 0 0 1-4.5-2.6" />
        </svg>
      );

    case "friends":
      // 星邻：双星连轨星座图
      return (
        <svg {...common}>
          <circle cx="7" cy="8.5" r="2.2" />
          <circle cx="17.2" cy="6.8" r="1.8" />
          <circle cx="15.5" cy="16.8" r="2.2" />
          <path d="M9.1 8.1 15.4 7.1" />
          <path d="M8.5 10.2 13.9 15.2" />
          <path d="M16.9 8.6 15.9 14.6" />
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
          <path d="M4.5 7h15" />
          <circle cx="9" cy="7" r="2" fill="rgb(var(--rin-sidebar-rgb))" />
          <path d="M4.5 12h15" />
          <circle cx="15.5" cy="12" r="2" fill="rgb(var(--rin-sidebar-rgb))" />
          <path d="M4.5 17h15" />
          <circle cx="10.5" cy="17" r="2" fill="rgb(var(--rin-sidebar-rgb))" />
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
      return (
        <svg {...common}>
          <path d="M5 7h14" />
          <path d="M5 12h10" />
          <path d="M5 17h7" />
          <circle cx="17.5" cy="16.5" r="1.8" />
          <path d="M19.3 16.5v-5.2" />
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

    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.5" />
        </svg>
      );
  }
}
