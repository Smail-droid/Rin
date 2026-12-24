import React, { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { client } from "../app/runtime";

export type TagCloudStyle = "washi" | "matte";
export const TAG_STYLE_STORAGE_KEY = "rin_tag_cloud_style";
export const TAG_STYLE_CHANGE_EVENT = "rin:tag-cloud-style-change";

function normalizeTagCloudStyle(raw: unknown): TagCloudStyle {
  if (raw === "washi" || raw === "matte") {
    return raw;
  }
  if (raw === "pill") {
    return "matte";
  }
  return "washi";
}

export function getStoredTagCloudStyle(): TagCloudStyle {
  try {
    if (typeof localStorage === "undefined") return "washi";
    return normalizeTagCloudStyle(localStorage.getItem(TAG_STYLE_STORAGE_KEY));
  } catch (err) {
    console.warn("[hashtag] Failed to read tag cloud style:", err);
    return "washi";
  }
}

export function setStoredTagCloudStyle(style: TagCloudStyle): void {
  const normalized = normalizeTagCloudStyle(style);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(TAG_STYLE_STORAGE_KEY, normalized);
    }
  } catch (err) {
    console.warn("[hashtag] Failed to save tag cloud style:", err);
  }
  if (typeof window !== "undefined") {
    const event =
      typeof CustomEvent === "function"
        ? new CustomEvent(TAG_STYLE_CHANGE_EVENT, { detail: normalized })
        : new Event(TAG_STYLE_CHANGE_EVENT);
    window.dispatchEvent(event);
  }
}

export function useTagCloudStyle(): TagCloudStyle {
  const [style, setStyle] = useState<TagCloudStyle>(getStoredTagCloudStyle);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncFromStorage = () => {
      setStyle(getStoredTagCloudStyle());
    };
    const handleCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (detail === "washi" || detail === "matte") {
        setStyle(detail);
      } else {
        syncFromStorage();
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === TAG_STYLE_STORAGE_KEY) {
        syncFromStorage();
      }
    };

    syncFromStorage();
    window.addEventListener(TAG_STYLE_CHANGE_EVENT, handleCustomEvent);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(TAG_STYLE_CHANGE_EVENT, handleCustomEvent);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return style;
}

export interface TagColorMeta {
  id: string;
  name: string;
  meTagClass: string;
  iconColor: string;
  textColor: string;
  bgLight: string;
  badgeClass: string;
  dotClass: string;
}

/**
 * 6 套莫兰迪哑光纯文字标签色系 (me.niubi.online/servers 风格)
 * 浅色 / 黄昏：低饱和莫兰迪实底配同色深墨字
 * 暗黑模式：22% 透色柔雾底配柔亮粉彩字（由 index.css .me-tag--* 驱动）
 */
export const TAG_COLOR_PALETTES: TagColorMeta[] = [
  {
    id: "morandi-blue",
    name: "雾霭蓝",
    meTagClass: "me-tag me-tag--blue",
    iconColor: "#1b4d72",
    textColor: "text-[#1b4d72] dark:text-[#acd4dd]",
    bgLight: "bg-[#9abdd6]/30 dark:bg-[#52a9c2]/20",
    badgeClass: "me-tag me-tag--blue",
    dotClass: "bg-[#9abdd6] dark:bg-[#acd4dd]",
  },
  {
    id: "morandi-rose",
    name: "烟粉玫瑰",
    meTagClass: "me-tag me-tag--rose",
    iconColor: "#741b47",
    textColor: "text-[#741b47] dark:text-[#f0a8cf]",
    bgLight: "bg-[#d69ab8]/30 dark:bg-[#bf3989]/20",
    badgeClass: "me-tag me-tag--rose",
    dotClass: "bg-[#d69ab8] dark:bg-[#f0a8cf]",
  },
  {
    id: "morandi-terracotta",
    name: "陶土暖褐",
    meTagClass: "me-tag me-tag--terracotta",
    iconColor: "#703e1a",
    textColor: "text-[#703e1a] dark:text-[#edbea4]",
    bgLight: "bg-[#d6b39a]/30 dark:bg-[#db7a46]/20",
    badgeClass: "me-tag me-tag--terracotta",
    dotClass: "bg-[#d6b39a] dark:bg-[#edbea4]",
  },
  {
    id: "morandi-sage",
    name: "鼠尾草绿",
    meTagClass: "me-tag me-tag--sage",
    iconColor: "#175f22",
    textColor: "text-[#175f22] dark:text-[#b7d9bf]",
    bgLight: "bg-[#a4d6ac]/30 dark:bg-[#5bb575]/20",
    badgeClass: "me-tag me-tag--sage",
    dotClass: "bg-[#a4d6ac] dark:bg-[#b7d9bf]",
  },
  {
    id: "morandi-lilac",
    name: "灰调丁香",
    meTagClass: "me-tag me-tag--lilac",
    iconColor: "#471b74",
    textColor: "text-[#471b74] dark:text-[#d0bce2]",
    bgLight: "bg-[#b89ad6]/30 dark:bg-[#a374cf]/20",
    badgeClass: "me-tag me-tag--lilac",
    dotClass: "bg-[#b89ad6] dark:bg-[#d0bce2]",
  },
  {
    id: "morandi-ochre",
    name: "赭石麦黄",
    meTagClass: "me-tag me-tag--ochre",
    iconColor: "#655218",
    textColor: "text-[#655218] dark:text-[#ddcca4]",
    bgLight: "bg-[#d6c79a]/30 dark:bg-[#c49b43]/20",
    badgeClass: "me-tag me-tag--ochre",
    dotClass: "bg-[#d6c79a] dark:bg-[#ddcca4]",
  },
];

/** 确定性字符串哈希：同一标签在全站任何视口下保持完全一致的色彩映射 */
export function getTagColorTheme(name: string): TagColorMeta {
  if (!name) return TAG_COLOR_PALETTES[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash << 5) - hash + name.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % TAG_COLOR_PALETTES.length;
  return TAG_COLOR_PALETTES[index];
}

/**
 * 兼容旧引用保留的实心标签矢量图标（默认 HashTag 不再渲染此图标）
 */
export function SolidTagIcon({
  color,
  className = "w-3.5 h-3.5 shrink-0",
}: {
  color?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill={color || "currentColor"}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M10.9 2.1c-.6-.6-1.4-.9-2.2-.9H3.5C2.1 1.2 1 2.3 1 3.7v5.2c0 .8.3 1.6.9 2.2l9.8 9.8c1.2 1.2 3.2 1.2 4.4 0l6-6c1.2-1.2 1.2-3.2 0-4.4L10.9 2.1zM5.5 7C4.7 7 4 6.3 4 5.5S4.7 4 5.5 4 7 4.7 7 5.5 6.3 7 5.5 7z" />
    </svg>
  );
}

interface HashTagProps {
  name: string;
  currentFeedId?: number | string;
  className?: string;
  colorClass?: string;
  showIcon?: boolean;
}

/**
 * 随全局索引风格同步的话题标签 (水晶书签 washi / 莫兰迪哑光色块 matte)
 * - 默认水晶书签：半透明毛玻璃圆角卡片 + 莫兰迪彩点 + 清晰墨字
 * - 哑光色块：me.niubi.online 风格圆润纯色小胶囊
 * - 单篇独家标签点击直达正文，多篇标签进入标签归档页
 */
export function HashTag({
  name,
  currentFeedId,
  className = "",
  colorClass = "",
  showIcon = false,
}: HashTagProps) {
  const [, setLocation] = useLocation();
  const tagStyle = useTagCloudStyle();
  const theme = getTagColorTheme(name);

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const res = await client.tag.get(name);
      if (res.data?.feeds && res.data.feeds.length === 1) {
        const targetFeed = res.data.feeds[0];
        if (String(targetFeed.id) !== String(currentFeedId)) {
          setLocation(`/feed/${targetFeed.id}`);
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    setLocation(`/hashtag/${encodeURIComponent(name)}`);
  };

  const hasCustomColor = Boolean(colorClass);
  const resolvedDataStyle = hasCustomColor ? undefined : tagStyle;
  const resolvedClassName = hasCustomColor
    ? `${colorClass} gap-1 select-none cursor-pointer active:scale-[0.97] ${className}`.trim()
    : tagStyle === "matte"
      ? `${theme.meTagClass} gap-1 select-none cursor-pointer active:scale-[0.97] ${className}`.trim()
      : `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-hairline/80 bg-surface/85 backdrop-blur-md shadow-[0_2px_8px_-3px_rgba(15,23,42,0.08)] dark:shadow-[0_3px_10px_-3px_rgba(0,0,0,0.35)] text-xs font-medium text-ink hover:border-theme/65 hover:text-theme hover:bg-surface transition-[border-color,box-shadow,color,background-color,transform] duration-200 select-none cursor-pointer active:scale-[0.97] whitespace-nowrap shrink-0 ${className}`.trim();

  return (
    <button
      type="button"
      onClick={handleClick}
      data-tag-style={resolvedDataStyle}
      className={resolvedClassName}
      title={`查看「${name}」标签所有随想`}
    >
      {showIcon ? (
        <SolidTagIcon color={theme.iconColor} className="w-3 h-3 shrink-0" />
      ) : !hasCustomColor && tagStyle === "washi" ? (
        <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${theme.dotClass}`} />
      ) : null}
      <span>{name}</span>
    </button>
  );
}

/**
 * 功能性文章漫游动作按钮 (上一篇 / 下一篇 / 随机漫游)
 */
export function ActionTag({
  type,
  targetFeedId,
  currentFeedId,
  title,
  className = "",
}: {
  type: "prev" | "next" | "random";
  targetFeedId?: number | string;
  currentFeedId?: number | string;
  title?: string;
  className?: string;
}) {
  const [, setLocation] = useLocation();
  const [isLoading, setIsLoading] = useState(false);

  const handleRandom = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isLoading) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/feed/random?exclude=${currentFeedId || ""}`);
      if (res.ok) {
        const data = await res.json();
        if (data.feed?.url || data.feed?.id) {
          setLocation(data.feed.url || `/feed/${data.feed.id}`);
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
      }
    } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); } finally {
      setIsLoading(false);
    }
  };

  if (type === "prev" && targetFeedId) {
    return (
      <button
        type="button"
        onClick={() => {
          setLocation(`/feed/${targetFeedId}`);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border border-hairline bg-surface text-ink-muted hover:text-theme hover:border-theme/40 transition-colors select-none cursor-pointer ${className}`.trim()}
        title={`上一篇: ${title || ""}`}
      >
        <i className="ri-arrow-left-s-line text-xs" />
        <span>上一篇</span>
      </button>
    );
  }

  if (type === "next" && targetFeedId) {
    return (
      <button
        type="button"
        onClick={() => {
          setLocation(`/feed/${targetFeedId}`);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border border-hairline bg-surface text-ink-muted hover:text-theme hover:border-theme/40 transition-colors select-none cursor-pointer ${className}`.trim()}
        title={`下一篇: ${title || ""}`}
      >
        <span>下一篇</span>
        <i className="ri-arrow-right-s-line text-xs" />
      </button>
    );
  }

  if (type === "random") {
    return (
      <button
        type="button"
        onClick={handleRandom}
        disabled={isLoading}
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border border-theme/25 bg-theme/10 hover:bg-theme/15 text-theme transition-colors select-none cursor-pointer disabled:opacity-50 ${className}`.trim()}
        title="全站随机换一篇随想漫游"
      >
        <i className={`ri-shuffle-line text-xs ${isLoading ? "animate-spin" : ""}`} />
        <span>{isLoading ? "漫游中..." : "换一篇"}</span>
      </button>
    );
  }

  return null;
}

/**
 * 文章标签栏 (Article Tag Bar)
 * 随全站索引风格（水晶书签 / 哑光色块）自动同步展示，默认不堆砌多余动作按钮
 */
export function ArticleTagBar({
  tags,
  currentFeedId,
  previousFeed,
  nextFeed,
  showActions = false,
  className = "",
}: {
  tags: Array<{ name: string }>;
  currentFeedId?: number | string;
  previousFeed?: { id: number | string; title?: string } | null;
  nextFeed?: { id: number | string; title?: string } | null;
  showActions?: boolean;
  className?: string;
}) {
  const enabledActions = showActions
    ? (() => {
        try {
          const saved = localStorage.getItem("rin_feed_tag_actions");
          if (saved) return JSON.parse(saved) as string[];
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
        return [];
      })()
    : [];

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`.trim()}>
      {tags.map(({ name }, index) => (
        <HashTag key={`${name}-${index}`} name={name} currentFeedId={currentFeedId} />
      ))}

      {showActions && enabledActions.includes("prev") && previousFeed ? (
        <ActionTag
          type="prev"
          targetFeedId={previousFeed.id}
          title={previousFeed.title}
        />
      ) : null}
      {showActions && enabledActions.includes("next") && nextFeed ? (
        <ActionTag
          type="next"
          targetFeedId={nextFeed.id}
          title={nextFeed.title}
        />
      ) : null}
      {showActions && enabledActions.includes("random") ? (
        <ActionTag
          type="random"
          currentFeedId={currentFeedId}
        />
      ) : null}
    </div>
  );
}
