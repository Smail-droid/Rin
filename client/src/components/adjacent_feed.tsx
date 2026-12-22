import type { AdjacentFeed, AdjacentFeedResponse } from "@rin/api";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { client } from "../app/runtime";
import { timeago } from "../utils/timeago";

interface AdjacentSectionProps {
  id: string;
  setError?: (error: string) => void;
}

/**
 * 文章正文文末：统一章节导航条 (上一篇 · 换一篇 · 下一篇)
 * 收拢全部文章跳转操作至文末发丝线容器，保持正文与顶部标签区清爽克制
 */
export function AdjacentSection({ id, setError }: AdjacentSectionProps) {
  const [adjacentFeeds, setAdjacentFeeds] = useState<AdjacentFeedResponse>();
  const [isRandomLoading, setIsRandomLoading] = useState(false);
  const [, setLocation] = useLocation();

  useEffect(() => {
    client.feed
      .adjacent(id)
      .then(({ data, error }) => {
        if (error && setError) {
          setError(typeof error === "string" ? error : (error.value as string));
        } else if (data && typeof data !== "string") {
          setAdjacentFeeds(data);
        }
      })
      .catch((err) => {
        console.warn("[AdjacentSection] Failed to load adjacent feeds:", err);
      });
  }, [id, setError]);

  const handleRandomFeed = async () => {
    if (isRandomLoading) return;
    setIsRandomLoading(true);
    try {
      const res = await fetch(`/api/feed/random?exclude=${encodeURIComponent(id)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.feed?.url || data.feed?.id) {
          setLocation(data.feed.url || `/feed/${data.feed.id}`);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }
    } catch (err) {
      console.warn("[AdjacentSection] Failed to load random feed:", err);
    } finally {
      setIsRandomLoading(false);
    }
  };

  return (
    <section aria-label="前后章节导航" className="mt-8 mb-6 ani-show">
      <div className="rounded-2xl border border-hairline bg-surface grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-hairline">
        <AdjacentCard data={adjacentFeeds?.previousFeed} type="previous" />

        <div className="flex items-center justify-center px-4 py-3 sm:py-5 bg-canvas/40">
          <button
            type="button"
            onClick={handleRandomFeed}
            disabled={isRandomLoading}
            title="随机阅读站内另一篇文章"
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-muted hover:text-theme hover:border-theme/45 transition-colors select-none cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <i className={`ri-shuffle-line text-xs ${isRandomLoading ? "animate-spin" : ""}`} />
            <span>{isRandomLoading ? "漫游中..." : "换一篇"}</span>
          </button>
        </div>

        <AdjacentCard data={adjacentFeeds?.nextFeed} type="next" />
      </div>
    </section>
  );
}

export function AdjacentCard({
  data,
  type,
}: {
  data: AdjacentFeed | null | undefined;
  type: "previous" | "next";
}) {
  const isPrev = type === "previous";
  const direction = isPrev ? "text-start" : "text-end";
  const { t } = useTranslation();

  if (!data) {
    return (
      <div className={`w-full min-w-0 p-5 sm:p-6 duration-300 opacity-45 select-none ${direction}`}>
        <p className={`text-xs text-ink-muted font-medium uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap ${isPrev ? "justify-start" : "justify-end"}`}>
          {isPrev ? <i className="ri-arrow-left-s-line text-sm shrink-0" /> : null}
          <span className="whitespace-nowrap shrink-0">{isPrev ? "上一篇" : "下一篇"}</span>
          {!isPrev ? <i className="ri-arrow-right-s-line text-sm shrink-0" /> : null}
        </p>
        <p className="text-sm font-medium text-ink-muted mt-2">{t("no_more")}</p>
      </div>
    );
  }

  return (
    <Link
      href={`/feed/${data.id}`}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className={`group block w-full min-w-0 p-5 sm:p-6 transition-colors duration-200 hover:bg-canvas/50 ${direction}`}
    >
      <p
        className={`text-xs text-ink-muted font-medium uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap group-hover:text-theme transition-colors ${
          isPrev ? "justify-start" : "justify-end"
        }`}
      >
        {isPrev ? <i className="ri-arrow-left-s-line text-sm shrink-0 transition-transform group-hover:-translate-x-0.5" /> : null}
        <span className="whitespace-nowrap shrink-0">{isPrev ? "上一篇" : "下一篇"}</span>
        {!isPrev ? <i className="ri-arrow-right-s-line text-sm shrink-0 transition-transform group-hover:translate-x-0.5" /> : null}
      </p>
      <h3 className="mt-2 min-w-0 text-base font-semibold text-ink group-hover:text-theme transition-colors truncate">
        {data.title}
      </h3>
      <div className={`flex flex-wrap items-center gap-2 mt-1 text-[11px] text-ink-muted ${isPrev ? "justify-start" : "justify-end"}`}>
        <span className="whitespace-nowrap shrink-0">
          {data.createdAt === data.updatedAt
            ? timeago(data.createdAt)
            : t("feed_card.published$time", { time: timeago(data.createdAt) })}
        </span>
        {data.hashtags && data.hashtags.length > 0 ? (
          <span className="text-[11px] text-theme font-medium whitespace-nowrap shrink-0">
            {data.hashtags[0].name}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
