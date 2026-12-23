import { useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import { Waiting } from "../components/loading";
import { PageHeader, GALLERY_CONTAINER_CLASS } from "../components/page-header";
import { SegmentedTabs } from "../components/segmented-tabs";
import { formatFullDatePadded, formatMonthDay, parseUtcDate } from "../utils/format";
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

interface TimelineMonthGroup {
  key: string;
  year: number;
  month: number;
  monthStr: string;
  items: TimelineUnifiedItem[];
}

interface TimelineYearGroup {
  year: number;
  months: TimelineMonthGroup[];
  totalCount: number;
}

// 获取在时间轴上的有效展示时间（优先取最新更新或发表时间）
function getEffectiveDate(item: TimelineUnifiedItem): Date {
  const cDate = parseUtcDate(item.createdAt) ?? new Date();
  if (!item.updatedAt) return cDate;
  const uDate = parseUtcDate(item.updatedAt);
  return uDate && uDate > cDate ? uDate : cDate;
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
  const tRef = useRef(t);
  tRef.current = t;
  const siteConfig = useSiteConfig();

  useEffect(() => {
    let active = true;
    // 聚合全站文章与日常随想动态，完整还原岁月年历索引
    Promise.all([
      client.feed.timeline(),
      client.moments.list({ limit: 60 }).catch((err) => {
        console.warn("[TimelinePage] Failed to load moments:", err);
        return { data: [] };
      }),
    ])
      .then(([feedRes, momentRes]) => {
        if (!active) return;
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
                : clean || tRef.current("moments.default_entry_title", { defaultValue: "生活记事" }),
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
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredItems = useMemo(() => {
    if (filterType === "all") return timelineItems;
    return timelineItems.filter((item) => item.type === filterType);
  }, [timelineItems, filterType]);

  // 按年份与月份归组（以有效发表/更新时间为准，倒序排列）
  const yearGroups = useMemo<TimelineYearGroup[]>(() => {
    const yearsMap = new Map<number, Map<string, TimelineMonthGroup>>();

    filteredItems.forEach((item) => {
      const d = getEffectiveDate(item);
      const yr = d.getFullYear();
      const mo = d.getMonth() + 1;
      const moStr = String(mo).padStart(2, "0");
      const key = `${yr}-${moStr}`;

      if (!yearsMap.has(yr)) {
        yearsMap.set(yr, new Map());
      }
      const monthsMap = yearsMap.get(yr)!;
      if (!monthsMap.has(key)) {
        monthsMap.set(key, {
          key,
          year: yr,
          month: mo,
          monthStr: moStr,
          items: [],
        });
      }
      monthsMap.get(key)!.items.push(item);
    });

    return Array.from(yearsMap.entries())
      .sort(([a], [b]) => b - a)
      .map(([year, monthsMap]) => {
        const months = Array.from(monthsMap.values())
          .sort((a, b) => b.month - a.month)
          .map((m) => ({
            ...m,
            items: [...m.items].sort(
              (a, b) => getEffectiveDate(b).getTime() - getEffectiveDate(a).getTime()
            ),
          }));
        const totalCount = months.reduce((sum, m) => sum + m.items.length, 0);
        return { year, months, totalCount };
      });
  }, [filteredItems]);

  const sortedMonthKeys = useMemo(
    () => yearGroups.flatMap((yg) => yg.months.map((m) => m.key)),
    [yearGroups]
  );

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
                <SegmentedTabs<TimelineFilter>
                  ariaLabel="纪年内容筛选"
                  value={filterType}
                  onChange={setFilterType}
                  tone="surface"
                  items={[
                    { id: "all", label: "全部" },
                    { id: "feed", label: "手记" },
                    { id: "moment", label: "片刻" },
                  ]}
                />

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
                      aria-hidden="true"
                    />
                    <span>{allExpanded ? "全部收起" : "全部展开"}</span>
                  </button>
                ) : null}
              </div>
            }
          />

          {/* 端正清透的粘性年份导览 × 展览档案编年索引 */}
          {yearGroups.length === 0 ? (
            <div className="w-full border-y border-hairline/70 py-16 text-center text-sm text-ink-muted">
              当前筛选条件下暂无记录
            </div>
          ) : (
            <div className="w-full space-y-10 sm:space-y-12">
              {yearGroups.map((yearGroup) => (
                <section
                  key={yearGroup.year}
                  data-timeline-year={yearGroup.year}
                  className="grid grid-cols-1 md:grid-cols-[11rem_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)] gap-4 md:gap-8 lg:gap-12 pt-8 first:pt-2 border-t first:border-t-0 border-hairline/70"
                >
                  {/* 桌面端粘性建筑感年份陈列栏 */}
                  <div className="md:sticky md:top-20 md:self-start flex md:flex-col items-baseline md:items-start justify-between gap-2 pb-1 md:pb-0">
                    <h2 className="text-3xl md:text-5xl font-light tracking-tight tabular-nums text-ink/25 leading-none select-none">
                      {yearGroup.year}
                    </h2>
                    <span className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap">
                      {yearGroup.totalCount} 篇收录
                    </span>
                  </div>

                  {/* 右侧宽敞月度目录条与档案索引列表 */}
                  <div className="min-w-0 max-w-4xl space-y-7 sm:space-y-8">
                    {yearGroup.months.map((group) => {
                      const monthItems = group.items;
                      const isCollapsed = Boolean(collapsedMonths[group.key]);

                      return (
                        <div key={group.key} data-timeline-month={group.key} className="space-y-1">
                          <button
                            type="button"
                            onClick={() => toggleMonthCollapse(group.key)}
                            aria-expanded={!isCollapsed}
                            className="group w-full flex items-center justify-between gap-3 py-2 text-left cursor-pointer select-none border-b border-hairline/80 hover:border-theme/45 transition-colors"
                            title={isCollapsed ? "点击展开该月记录" : "点击收起该月记录"}
                          >
                            <span className="font-mono text-sm font-semibold tracking-tight text-ink group-hover:text-theme transition-colors tabular-nums whitespace-nowrap">
                              {group.monthStr} 月 · {monthItems.length} 篇
                            </span>

                            <i
                              className={`ri-arrow-down-s-line text-base text-ink-muted group-hover:text-theme transition-transform duration-200 shrink-0 ${
                                isCollapsed ? "-rotate-90" : "rotate-0"
                              }`}
                              aria-hidden="true"
                            />
                          </button>

                          {!isCollapsed ? (
                            <div className="divide-y divide-hairline/55 ani-show-fast">
                              {monthItems.map((item) => {
                                const effectiveDate = getEffectiveDate(item);
                                const shortDate = formatMonthDay(effectiveDate).replace("-", " · ");
                                const fullDate = formatFullDatePadded(effectiveDate);
                                const isFeed = item.type === "feed";

                                return (
                                  <div key={item.id} className="py-1">
                                    <Link
                                      href={isFeed ? `/feed/${item.id}` : "/moments"}
                                      data-timeline-type={item.type}
                                      className={`group flex items-center justify-between gap-4 min-w-0 py-2.5 px-3.5 rounded-r-lg transition-colors duration-150 hover:bg-surface/70 ${
                                        isFeed
                                          ? "border-l-2 border-theme/55"
                                          : "border-l-2 border-transparent"
                                      }`}
                                    >
                                      <div className="flex items-center gap-3 min-w-0 flex-1">
                                        {!isFeed ? (
                                          <span
                                            className="h-1.5 w-1.5 rounded-full bg-ink-muted/45 group-hover:bg-theme/70 transition-colors shrink-0"
                                            aria-hidden="true"
                                          />
                                        ) : null}

                                        <span
                                          className={`font-mono text-xs whitespace-nowrap shrink-0 ${
                                            isFeed ? "text-theme/85" : "text-ink-muted"
                                          }`}
                                        >
                                          {isFeed ? "手记" : "片刻"}
                                        </span>

                                        <span className="text-sm sm:text-[15px] font-medium text-ink group-hover:text-theme transition-colors min-w-0 flex-1 break-words line-clamp-2 sm:line-clamp-1 leading-snug">
                                          {item.title || (isFeed ? t("unlisted") : "生活随笔记录")}
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-2.5 shrink-0">
                                        <time
                                          className="font-mono text-xs text-ink-muted tabular-nums whitespace-nowrap shrink-0"
                                          title={fullDate}
                                        >
                                          {shortDate}
                                        </time>
                                        <i
                                          className="ri-arrow-right-line text-sm text-ink-muted/40 group-hover:text-theme group-hover:translate-x-0.5 transition-all shrink-0"
                                          aria-hidden="true"
                                        />
                                      </div>
                                    </Link>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </main>
      </Waiting>
    </>
  );
}
