import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { FeedCard } from "../components/feed_card";
import { Waiting } from "../components/loading";
import { getTagColorTheme } from "../components/hashtag";
import { GALLERY_CONTAINER_CLASS, PageHeader } from "../components/page-header";
import { client } from "../app/runtime";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { siteName } from "../utils/constants";

type FeedsData = {
  name: string;
  id: number;
  createdAt: Date;
  updatedAt: Date;
  feeds:
    | {
        hashtags: {
          name: string;
          id: number;
        }[];
        id: number;
        title: string | null;
        summary: string;
        content: string;
        createdAt: Date;
        updatedAt: Date;
        user: {
          id: number;
          username: string;
          avatar: string | null;
        };
      }[]
    | undefined;
};

export function HashtagPage({ name }: { name: string }) {
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const [status, setStatus] = useState<"loading" | "idle">("idle");
  const [hashtag, setHashtag] = useState<FeedsData>();
  const [isSmartSearch, setIsSmartSearch] = useState(false);
  const ref = useRef("");

  const hashtagFeeds = Array.isArray(hashtag?.feeds) ? hashtag.feeds : [];
  const feedListClass =
    siteConfig.feedLayout === "masonry"
      ? "w-full columns-1 md:columns-2 gap-5"
      : "w-full flex flex-col gap-3";

  function fetchFeeds() {
    const nameDecoded = decodeURI(name).trim();
    setIsSmartSearch(false);

    client.tag
      .get(nameDecoded)
      .then(async ({ data }) => {
        if (data && Array.isArray(data.feeds) && data.feeds.length > 0) {
          setHashtag(data as any);
          setStatus("idle");
          return;
        }

        // 智能多词关联聚合：当精确标签没有直接匹配到文章，或属于复合标签时，智能拆词联合检索相关内容
        const tokens = nameDecoded
          .split(/[、,，\s+]+/)
          .map((s) => s.trim().replace(/^#+/, ""))
          .filter((s) => s.length > 0);

        if (tokens.length > 0) {
          try {
            const searchResults = await Promise.all(
              tokens.map((token) => client.search.search(token, { page: 1, limit: 20 }))
            );

            const feedMap = new Map<number, any>();
            for (const res of searchResults) {
              if (res.data?.data && Array.isArray(res.data.data)) {
                for (const feed of res.data.data) {
                  if (!feedMap.has(feed.id)) {
                    feedMap.set(feed.id, feed);
                  }
                }
              }
            }

            const combinedFeeds = Array.from(feedMap.values());
            setHashtag({
              name: nameDecoded,
              id: 0,
              createdAt: new Date(),
              updatedAt: new Date(),
              feeds: combinedFeeds as any,
            });
            setIsSmartSearch(combinedFeeds.length > 0);
          } catch {
            setHashtag(
              (data as any) || {
                name: nameDecoded,
                id: 0,
                createdAt: new Date(),
                updatedAt: new Date(),
                feeds: [],
              }
            );
          }
        } else {
          setHashtag(data as any);
        }
        setStatus("idle");
      })
      .catch(() => {
        setStatus("idle");
      });
  }

  useEffect(() => {
    if (ref.current === name) return;
    setStatus("loading");
    fetchFeeds();
    ref.current = name;
  }, [name]);

  const tagName = hashtag?.name || decodeURI(name);
  const tagTheme = getTagColorTheme(tagName);

  return (
    <>
      <Helmet>
        <title>{`${tagName} - ${siteConfig.name}`}</title>
        <meta property="og:site_name" content={siteName} />
        <meta property="og:title" content={tagName} />
        <meta property="og:image" content={siteConfig.avatar} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={document.URL} />
      </Helmet>

      <Waiting for={hashtag || status === "idle"}>
        <main className={`${GALLERY_CONTAINER_CLASS} py-6 sm:py-8 mb-16 ani-show`}>
          <PageHeader
            eyebrow={`TAG ARCHIVE · ${hashtagFeeds.length}`}
            title={
              <span className="inline-flex flex-wrap items-center gap-3">
                <span>{tagName}</span>
                <span className={`${tagTheme.meTagClass} align-middle`}>
                  {t("tag_category", { defaultValue: "标签归档" })}
                </span>
              </span>
            }
            subtitle={
              <span className="inline-flex flex-wrap items-center gap-2">
                <span>{t("article.total$count", { count: hashtagFeeds.length })}</span>
                {isSmartSearch ? (
                  <span className="me-tag me-tag--lilac">
                    <i className="ri-sparkling-line mr-1 text-xs" />
                    <span>{t("tag_smart_search_hint", { defaultValue: "已智能关联匹配复合标签内容" })}</span>
                  </span>
                ) : null}
              </span>
            }
            mode={siteConfig.pageHeaderMode}
            titleFont={siteConfig.themeTitleFont as any}
            titleEffect={siteConfig.themeTitleEffect}
            bannerUrl={siteConfig.pageHeaderBannerUrl}
            actions={
              <Link
                href="/hashtags"
                className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:border-theme/40 transition-colors"
              >
                <i className="ri-price-tag-3-line text-sm" />
                <span>{t("hashtags_index", { defaultValue: "全部标签" })}</span>
              </Link>
            }
          />

          <Waiting for={status === "idle"}>
            {hashtagFeeds.length === 0 ? (
              <div className="w-full rounded-2xl border border-hairline bg-surface/70 py-16 text-center text-sm text-ink-muted">
                该标签下暂无公开文章
              </div>
            ) : (
              <div className={feedListClass}>
                {hashtagFeeds.map(({ id, ...feed }: any) => (
                  <FeedCard key={id} id={id} {...feed} />
                ))}
              </div>
            )}
          </Waiting>
        </main>
      </Waiting>
    </>
  );
}
