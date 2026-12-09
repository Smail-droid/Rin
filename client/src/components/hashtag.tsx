import React, { useState } from "react";
import { useLocation } from "wouter";
import { client } from "../app/runtime";

export interface TagColorMeta {
  id: string;
  name: string;
  iconColor: string;
  textColor: string;
  bgLight: string;
  badgeClass: string;
  dotClass: string;
}

/**
 * 参考 me.niubi.online/servers/ 的克制莫兰迪胶囊色系：
 * 浅色模式用柔和清透底色 + 高对比同色系深字；暗黑模式自动切换为 20% 半透明底 + 柔和亮字
 * 零阴影、零旋转、零花哨描边，信噪比清晰克制
 */
export const TAG_COLOR_PALETTES: TagColorMeta[] = [
  {
    id: "slate-blue",
    name: "纸墨晴蓝",
    iconColor: "#1b4d72",
    textColor: "text-[#1b4d72] dark:text-[#acd4dd]",
    bgLight: "bg-[#9abdd6]/35 dark:bg-[#52a9c2]/20",
    badgeClass: "bg-[#9abdd6]/45 text-[#1b4d72] border-transparent hover:bg-[#9abdd6]/70 dark:bg-[#52a9c2]/20 dark:text-[#acd4dd] dark:hover:bg-[#52a9c2]/30",
    dotClass: "bg-[#52a9c2]",
  },
  {
    id: "rose-mauve",
    name: "微醺藕粉",
    iconColor: "#741b47",
    textColor: "text-[#741b47] dark:text-[#f0a8cf]",
    bgLight: "bg-[#d69ab8]/35 dark:bg-[#bf3989]/20",
    badgeClass: "bg-[#d69ab8]/45 text-[#741b47] border-transparent hover:bg-[#d69ab8]/70 dark:bg-[#bf3989]/20 dark:text-[#f0a8cf] dark:hover:bg-[#bf3989]/30",
    dotClass: "bg-[#bf3989]",
  },
  {
    id: "sage-mint",
    name: "青苔薄荷",
    iconColor: "#175f22",
    textColor: "text-[#175f22] dark:text-[#b7d9bf]",
    bgLight: "bg-[#a4d6ac]/35 dark:bg-[#5bb575]/20",
    badgeClass: "bg-[#a4d6ac]/45 text-[#175f22] border-transparent hover:bg-[#a4d6ac]/70 dark:bg-[#5bb575]/20 dark:text-[#b7d9bf] dark:hover:bg-[#5bb575]/30",
    dotClass: "bg-[#5bb575]",
  },
  {
    id: "lavender-mist",
    name: "雾霭淡紫",
    iconColor: "#471b74",
    textColor: "text-[#471b74] dark:text-[#d0bce2]",
    bgLight: "bg-[#b89ad6]/35 dark:bg-[#a374cf]/20",
    badgeClass: "bg-[#b89ad6]/45 text-[#471b74] border-transparent hover:bg-[#b89ad6]/70 dark:bg-[#a374cf]/20 dark:text-[#d0bce2] dark:hover:bg-[#a374cf]/30",
    dotClass: "bg-[#a374cf]",
  },
  {
    id: "apricot-sand",
    name: "暖杏赤陶",
    iconColor: "#703e1a",
    textColor: "text-[#703e1a] dark:text-[#edbea4]",
    bgLight: "bg-[#d6b39a]/35 dark:bg-[#db7a46]/20",
    badgeClass: "bg-[#d6b39a]/45 text-[#703e1a] border-transparent hover:bg-[#d6b39a]/70 dark:bg-[#db7a46]/20 dark:text-[#edbea4] dark:hover:bg-[#db7a46]/30",
    dotClass: "bg-[#db7a46]",
  },
  {
    id: "warm-ochre",
    name: "麦芽赭石",
    iconColor: "#655218",
    textColor: "text-[#655218] dark:text-[#ddcca4]",
    bgLight: "bg-[#d6c79a]/35 dark:bg-[#c49b43]/20",
    badgeClass: "bg-[#d6c79a]/45 text-[#655218] border-transparent hover:bg-[#d6c79a]/70 dark:bg-[#c49b43]/20 dark:text-[#ddcca4] dark:hover:bg-[#c49b43]/30",
    dotClass: "bg-[#c49b43]",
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

export function SolidTagIcon({
  color,
  className = "w-3 h-3 shrink-0",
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
      aria-hidden="true"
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
 * 极简莫兰迪语义胶囊标签（对标 me.niubi.online/servers/ .test-tag）：
 * - 柔和低饱和底色 + 同色系清晰字体，无重阴影、无旋转歪斜
 * - 单篇独家标签直接直达文章，多篇进入聚合页
 */
export function HashTag({
  name,
  currentFeedId,
  className = "",
  colorClass = "",
  showIcon = false,
}: HashTagProps) {
  const [, setLocation] = useLocation();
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
    } catch {}
    setLocation(`/hashtag/${encodeURIComponent(name)}`);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center gap-1 min-h-[1.45rem] px-2.5 py-0.5 rounded-full text-xs font-medium leading-[1.35] whitespace-nowrap border transition-colors duration-150 select-none cursor-pointer ${
        colorClass || theme.badgeClass
      } ${className}`}
      title={`查看「${name}」标签所有随想`}
    >
      {showIcon && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${theme.dotClass}`} aria-hidden="true" />}
      <span>{name}</span>
    </button>
  );
}

/**
 * 🏷️ 功能性按钮标签 (Functional Action Tag Capsule)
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
    } catch {} finally {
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
        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border border-neutral-200/80 dark:border-white/10 hover:border-theme/40 bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 hover:text-theme transition select-none cursor-pointer ${className}`}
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
        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border border-neutral-200/80 dark:border-white/10 hover:border-theme/40 bg-black/[0.02] dark:bg-white/[0.03] text-neutral-600 dark:text-neutral-300 hover:text-theme transition select-none cursor-pointer ${className}`}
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
        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border border-theme/20 bg-theme/5 hover:bg-theme/15 text-theme transition select-none cursor-pointer disabled:opacity-50 ${className}`}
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
 * 🏷️ 文章标签与功能动作组合栏 (Article Tag & Action Bar)
 */
export function ArticleTagBar({
  tags,
  currentFeedId,
  previousFeed,
  nextFeed,
  className = "",
}: {
  tags: Array<{ name: string }>;
  currentFeedId?: number | string;
  previousFeed?: { id: number | string; title?: string } | null;
  nextFeed?: { id: number | string; title?: string } | null;
  className?: string;
}) {
  const enabledActions = (() => {
    try {
      const saved = localStorage.getItem("rin_feed_tag_actions");
      if (saved) return JSON.parse(saved) as string[];
    } catch {}
    return [];
  })();

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {tags.map(({ name }, index) => (
        <HashTag key={index} name={name} currentFeedId={currentFeedId} />
      ))}

      {enabledActions.includes("prev") && previousFeed && (
        <ActionTag
          type="prev"
          targetFeedId={previousFeed.id}
          title={previousFeed.title}
        />
      )}
      {enabledActions.includes("next") && nextFeed && (
        <ActionTag
          type="next"
          targetFeedId={nextFeed.id}
          title={nextFeed.title}
        />
      )}
      {enabledActions.includes("random") && (
        <ActionTag
          type="random"
          currentFeedId={currentFeedId}
        />
      )}
    </div>
  );
}
