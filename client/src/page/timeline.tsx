import { useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import { Waiting } from "../components/loading";
import { PageHeader, GALLERY_CONTAINER_CLASS } from "../components/page-header";
import { client } from "../app/runtime";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { siteName } from "../utils/constants";
import { useTranslation } from "react-i18next";

interface TimelineUnifiedItem {
  id: number | string;
  type: "feed" | "moment";
  title?: string | null;
  content?: string;
  createdAt: any;
  updatedAt?: any;
}

type TimelineFilter = "all" | "feed" | "moment";

function parseSafeDate(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (typeof val === "number") {
    return new Date(val < 10000000000 ? val * 1000 : val);
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d+$/.test(trimmed)) {
      const num = parseInt(trimmed, 10);
      return new Date(num < 10000000000 ? num * 1000 : num);
    }
    // 关键时区防丢算法：SQLite 经常输出形如 "2026-10-31 22:28:26" 缺失时区标识的 UTC 字符串
    let normalized = trimmed;
    if (/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}/.test(normalized)) {
      normalized = normalized.replace(" ", "T") + "Z";
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(normalized)) {
      normalized = normalized + "Z";
    }
    const parsed = new Date(normalized);
    return isNaN(parsed.getTime()) ? new Date(val) : parsed;
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date() : d;
}

// 获取在时间轴上的有效展示时间（优先取最新更新或发表时间）
function getEffectiveDate(item: TimelineUnifiedItem): Date {
  const cDate = parseSafeDate(item.createdAt);
  if (!item.updatedAt) return cDate;
  const uDate = parseSafeDate(item.updatedAt);
  return uDate > cDate ? uDate : cDate;
}

function formatMonthDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${month}-${day}`;
}

function formatFullDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}年${month}月${day}日`;
}

function stripMarkdownTitle(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/```[\s\S]*?```/g, " [代码] ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " [图片] ")
    .replace(/<img[^>]*>/gi, " [图片] ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function TimelinePage() {
  const [timelineItems, setTimelineItems] = useState<TimelineUnifiedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<TimelineFilter>("all");
  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});
  const [hasInitializedCollapse, setHasInitializedCollapse] = useState(false);

  const { t } = useTranslation();
  const siteConfig = useSiteConfig();

  useEffect(() => {
    // 聚合全站文章与日常随想动态，完整还原岁月年历索引
    Promise.all([
      client.feed.timeline(),
      client.moments.list({ limit: 60 }).catch((err) => {
        console.warn("[TimelinePage] Failed to load moments:", err);
        return { data: [] };
      }),
    ])
      .then(([feedRes, momentRes]) => {
        const combined: TimelineUnifiedItem[] = [];
        if (feedRes.data && Array.isArray(feedRes.data)) {
          feedRes.data.forEach((f: any) => {
            combined.push({
              id: f.id,
              type: "feed",
              title: f.title,
              createdAt: f.createdAt,
              updatedAt: f.updatedAt,
            });
          });
        }
        const momentList = Array.isArray((momentRes.data as any)?.data)
          ? (momentRes.data as any).data
          : Array.isArray(momentRes.data)
          ? momentRes.data
          : [];
        momentList.forEach((m: any) => {
          const clean = stripMarkdownTitle(m.content);
          combined.push({
            id: `m_${m.id}`,
            type: "moment",
            title:
              clean.length > 64
                ? `${clean.slice(0, 64).trimEnd()}...`
                : clean || t("moments.default_entry_title", { defaultValue: "生活记事" }),
            content: m.content,
            createdAt: m.createdAt,
          });
        });
        setTimelineItems(combined);
      })
      .catch((err) => {
        console.error("fetch timeline error:", err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [t]);

  const filteredItems = useMemo(() => {
    if (filterType === "all") return timelineItems;
    return timelineItems.filter((item) => item.type === filterType);
  }, [timelineItems, filterType]);

  // 按年月归组（以有效发表/更新时间为准，倒序排列）
  const monthGroups = useMemo(() => {
    const groups: Record<
      string,
      { year: number; month: number; monthStr: string; items: TimelineUnifiedItem[] }
    > = {};

    filteredItems.forEach((item) => {
      const d = getEffectiveDate(item);
      const yr = d.getFullYear();
      const mo = d.getMonth() + 1;
      const moStr = String(mo).padStart(2, "0");
      const key = `${yr}-${moStr}`;
      if (!groups[key]) {
        groups[key] = {
          year: yr,
          month: mo,
          monthStr: moStr,
          items: [],
        };
      }
      groups[key].items.push(item);
    });

    Object.values(groups).forEach((g) => {
      g.items.sort((a, b) => getEffectiveDate(b).getTime() - getEffectiveDate(a).getTime());
    });

    return groups;
  }, [filteredItems]);

  const sortedMonthKeys = useMemo(() => {
    return Object.keys(monthGroups).sort((a, b) => b.localeCompare(a));
  }, [monthGroups]);

  // 首次数据就绪后：默认展开最新 2 个月，其余月份干净折叠，支持一键全部展开/收起
  useEffect(() => {
    if (hasInitializedCollapse || sortedMonthKeys.length === 0) return;
    if (sortedMonthKeys.length > 2) {
      const initial: Record<string, boolean> = {};
      sortedMonthKeys.slice(2).forEach((key) => {
        initial[key] = true;
      });
      setCollapsedMonths(initial);
    }
    setHasInitializedCollapse(true);
  }, [sortedMonthKeys, hasInitializedCollapse]);

  const allExpanded = useMemo(() => {
    if (sortedMonthKeys.length === 0) return true;
    return sortedMonthKeys.every((key) => !collapsedMonths[key]);
  }, [sortedMonthKeys, collapsedMonths]);

  const toggleMonthCollapse = (key: string) => {
    setCollapsedMonths((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleToggleExpandAll = () => {
    if (allExpanded) {
      const next: Record<string, boolean> = {};
      sortedMonthKeys.forEach((key) => {
        next[key] = true;
      });
      setCollapsedMonths(next);
    } else {
      setCollapsedMonths({});
    }
  };

  return (
    <>
      <Helmet>
        <title>{`${t("timeline.chronicle_title", { defaultValue: "纪年" })} - ${siteConfig.name}`}</title>
        <meta property="og:site_name" content={siteName} />
        <meta property="og:title" content={t("timeline.chronicle_title", { defaultValue: "纪年" })} />
        <meta property="og:image" content={siteConfig.avatar} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={document.URL} />
      </Helmet>

      <Waiting for={!loading}>
        <main className={`${GALLERY_CONTAINER_CLASS} py-6 sm:py-8 mb-16 ani-show`}>
          <PageHeader
            eyebrow={`CHRONICLE · ${filteredItems.length}`}
            title={t("timeline.chronicle_title", { defaultValue: "纪年" })}
            subtitle={t("timeline.chronicle_desc", { defaultValue: "按年月收录手记与片刻，岁序流转皆有迹可循。" })}
            mode={siteConfig.pageHeaderMode}
            titleFont={siteConfig.themeTitleFont as any}
            titleEffect={siteConfig.themeTitleEffect}
            bannerUrl={siteConfig.pageHeaderBannerUrl}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {/* 分段筛选条：全部 / 手记 / 片刻 */}
                <div
                  role="group"
                  aria-label="纪年内容筛选"
                  className="inline-flex items-center rounded-lg border border-hairline bg-surface p-0.5 text-xs shrink-0"
                >
                  {[
                    { id: "all" as const, label: "全部" },
                    { id: "feed" as const, label: "手记" },
                    { id: "moment" as const, label: "片刻" },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setFilterType(option.id)}
                      className={`rounded-md px-2.5 py-1 text-xs transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 ${
                        filterType === option.id
                          ? "bg-theme text-white font-medium"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                {/* 全部展开 / 全部收起 */}
                {sortedMonthKeys.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleToggleExpandAll}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:border-theme/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <i
                      className={
                        allExpanded
                          ? "ri-contract-up-down-line text-sm"
                          : "ri-expand-up-down-line text-sm"
                      }
                    />
                    <span>{allExpanded ? "全部收起" : "全部展开"}</span>
                  </button>
                ) : null}
              </div>
            }
          />

          {/* 端正清透的编辑部刊物年历索引 */}
          {sortedMonthKeys.length === 0 ? (
            <div className="w-full rounded-2xl border border-hairline bg-surface/60 py-16 text-center text-sm text-ink-muted">
              当前筛选条件下暂无记录
            </div>
          ) : (
            <div className="space-y-8">
              {sortedMonthKeys.map((key) => {
                const group = monthGroups[key];
                const monthItems = group.items;
                const isCollapsed = Boolean(collapsedMonths[key]);

                return (
                  <section key={key} className="space-y-3">
                    {/* 横向编辑部月份分割线标题 */}
                    <button
                      type="button"
                      onClick={() => toggleMonthCollapse(key)}
                      aria-expanded={!isCollapsed}
                      className="group w-full flex items-center gap-3 py-1 text-left cursor-pointer select-none"
                      title={isCollapsed ? "点击展开该月记录" : "点击收起该月记录"}
                    >
                      <span className="font-mono text-sm sm:text-base font-semibold tracking-tight text-ink group-hover:text-theme transition-colors whitespace-nowrap shrink-0 tabular-nums">
                        {group.year} · {group.monthStr}月
                      </span>

                      <span className="font-mono text-xs text-ink-muted whitespace-nowrap shrink-0 tabular-nums">
                        {monthItems.length} 篇
                      </span>

                      <span className="flex-1 min-w-[1rem] h-px bg-hairline group-hover:bg-theme/30 transition-colors" />

                      <i
                        className={`ri-arrow-down-s-line text-base text-ink-muted group-hover:text-theme transition-transform duration-200 shrink-0 ${
                          isCollapsed ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                    </button>

                    {/* 端正无倾角（0°）双列/单列发丝线索引条目 */}
                    {!isCollapsed ? (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 sm:gap-3 ani-show-fast">
                        {monthItems.map((item) => {
                          const effectiveDate = getEffectiveDate(item);
                          const shortDate = formatMonthDay(effectiveDate);
                          const fullDate = formatFullDate(effectiveDate);
                          const isFeed = item.type === "feed";

                          return (
                            <Link
                              key={item.id}
                              href={isFeed ? `/feed/${item.id}` : "/moments"}
                              className="group flex items-center gap-3 min-w-0 rounded-xl border border-hairline bg-surface/75 px-3.5 py-2.5 sm:px-4 sm:py-3 transition-colors hover:border-theme/40 hover:bg-surface"
                            >
                              <time
                                className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap shrink-0 w-11"
                                title={fullDate}
                              >
                                {shortDate}
                              </time>

                              <span className="whitespace-nowrap shrink-0 rounded border border-hairline bg-canvas/60 px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                {isFeed ? "手记" : "片刻"}
                              </span>

                              <span className="text-sm font-medium text-ink group-hover:text-theme transition-colors min-w-0 flex-1 break-words line-clamp-2 sm:line-clamp-1">
                                {item.title || (isFeed ? t("unlisted") : "生活随笔记录")}
                              </span>

                              <i className="ri-arrow-right-line text-sm text-ink-muted/60 group-hover:text-theme group-hover:translate-x-0.5 transition-all shrink-0" />
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          )}
        </main>
      </Waiting>
    </>
  );
}
