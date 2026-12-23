import { Suspense, lazy, useContext, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { client } from "../app/runtime";
import { ProfileContext } from "../state/profile";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { siteName } from "../utils/constants";
import { getTagColorTheme } from "../components/hashtag";
import { PageHeader, GALLERY_CONTAINER_CLASS } from "../components/page-header";
import { SegmentedTabs } from "../components/segmented-tabs";
import type { FeedCardVariant } from "../components/feed-card-options";
import {
    AtelierPhotoCard,
    EmptyFeedsState,
    FeedsLoadingSkeleton,
    getGalleryColumnsClass,
    type FeedType,
    type FeedsData,
    type FeedsMap,
} from "./feeds/photo-cards";
import {
    NextDeckFlipCard,
    StickyNoteItem,
    buildAtelierStreamItems,
    getStreamItemKey,
    useAtelierStreamOrder,
} from "./feeds/atelier-notes";
import {
    FeedCoverEditModal,
    HomepageTagsManagerModal,
    NoteSettingsModal,
    useHomepageTagsConfig,
} from "./feeds/feeds-modals";

export { AtelierPhotoCard };

const VARIANT_TABS: ReadonlyArray<{
    id: FeedCardVariant;
    labelKey: string;
    defaultLabel: string;
    icon: string;
}> = [
    { id: "default", labelKey: "variant.gallery", defaultLabel: "画廊", icon: "ri-layout-masonry-line" },
    { id: "editorial", labelKey: "variant.editorial", defaultLabel: "杂志", icon: "ri-layout-left-line" },
    { id: "compact", labelKey: "variant.compact", defaultLabel: "列表", icon: "ri-list-check-2" },
];

const ArticleAccessModal = lazy(() =>
    import("../components/article-access-modal").then((m) => ({ default: m.ArticleAccessModal }))
);

const feedsMemoryCache = new Map<string, FeedsData>();

function getFeedsCacheKey(type: FeedType, limit: number): string {
    return `${type}:${limit}`;
}

export function clearFeedsMemoryCache() {
    feedsMemoryCache.clear();
}

function patchCachedConfig(updates: Record<string, unknown>, persistVisitorOverride = false) {
    const cached = sessionStorage.getItem("config");
    const parsed = cached ? JSON.parse(cached) : {};
    sessionStorage.setItem("config", JSON.stringify({ ...parsed, ...updates }));
    if (persistVisitorOverride) {
        try {
            const rawOverrides = sessionStorage.getItem("rin_visitor_overrides");
            const parsedOverrides = rawOverrides ? JSON.parse(rawOverrides) : {};
            const nextOverrides =
                parsedOverrides && typeof parsedOverrides === "object" && !Array.isArray(parsedOverrides)
                    ? { ...parsedOverrides, ...updates }
                    : updates;
            sessionStorage.setItem("rin_visitor_overrides", JSON.stringify(nextOverrides));
        } catch (err) {
            console.warn("[FeedsPage] Failed to persist visitor override:", err);
        }
    }
    window.dispatchEvent(new Event("rin:config-updated"));
}

export function FeedsPage() {
    const { t } = useTranslation();
    const siteConfig = useSiteConfig();
    const query = new URLSearchParams(useSearch());
    const profile = useContext(ProfileContext);

    const limit = 36;
    const typeParam = (query.get("type") as FeedType) || "normal";
    const [listState, setListState] = useState<FeedType>(typeParam);
    const [status, setStatus] = useState<"loading" | "idle">(() =>
        feedsMemoryCache.has(getFeedsCacheKey(typeParam, limit)) ? "idle" : "loading"
    );
    const [tags, setTags] = useState<Array<{ id: number; name: string }>>([]);
    const [feeds, setFeeds] = useState<FeedsMap>(() => ({
        draft: feedsMemoryCache.get(getFeedsCacheKey("draft", limit)) ?? { size: 0, data: [], hasNext: false },
        unlisted: feedsMemoryCache.get(getFeedsCacheKey("unlisted", limit)) ?? { size: 0, data: [], hasNext: false },
        normal: feedsMemoryCache.get(getFeedsCacheKey("normal", limit)) ?? { size: 0, data: [], hasNext: false },
    }));

    const [editingCoverFeed, setEditingCoverFeed] = useState<any | null>(null);
    const [accessModalFeed, setAccessModalFeed] = useState<{ id: number; title: string } | null>(null);
    const [editingNoteType, setEditingNoteType] = useState<string | null>(null);
    const [isTagSettingsOpen, setIsTagSettingsOpen] = useState(false);

    const canDragCards = useMemo(() => {
        if (!profile?.permission || typeof window === "undefined") return false;
        return window.innerWidth >= 768 && !window.matchMedia("(pointer: coarse)").matches;
    }, [profile?.permission]);

    const {
        homepageTagsConfig,
        tagOrderList,
        orderedTagObjects,
        displayTags,
        updateTagsConfig,
        resetTagsConfig,
    } = useHomepageTagsConfig(tags, (siteConfig as any).homepageTagsConfig);

    const {
        streamOrder,
        dragEndTimestampRef,
        getItemDragProps,
        moveNoteStep,
        swapStreamItems,
        resetStreamOrder,
    } = useAtelierStreamOrder();

    const currentFeeds = feeds[listState] ?? { size: 0, data: [], hasNext: false };
    const currentFeedData = Array.isArray(currentFeeds.data) ? currentFeeds.data : [];

    const isCentered = siteConfig.galleryAlign !== "fluid";
    const paddingSide = Math.max(0, siteConfig.galleryPadding ?? 24);
    const gapSize = Math.max(12, siteConfig.galleryCardGap ?? 24);
    const isWideGallery = isCentered && (siteConfig.galleryColumns === "4" || siteConfig.galleryColumns === "5");
    const maxWidth = !isCentered
        ? "100%"
        : siteConfig.galleryColumns === "4"
        ? "1820px"
        : siteConfig.galleryColumns === "5"
        ? "2200px"
        : undefined;

    const rawVariant = siteConfig.feedCardVariant || "default";
    const currentVariant: FeedCardVariant = rawVariant === "poster" ? "default" : rawVariant;

    const handleSelectVariant = async (nextId: FeedCardVariant) => {
        if (nextId === currentVariant) return;
        const updates = { "feed.card_variant": nextId };
        try {
            try {
                if (typeof localStorage !== "undefined") {
                    localStorage.setItem("rin_feed_card_variant", nextId);
                }
            } catch (err) {
                console.warn("[FeedsPage] Failed to persist feed.card_variant to localStorage:", err);
            }
            patchCachedConfig(updates, !profile?.permission);
            if (profile?.permission) {
                await client.config.update("client", updates);
            }
        } catch (err) {
            console.error("Failed to switch layout variant:", err);
        }
    };

    const handleToggleAISummary = async () => {
        const nextVal = !siteConfig.aiSummaryEnabled;
        try {
            patchCachedConfig({ "ai_summary.enabled": nextVal });
            if (profile?.permission) {
                await client.config.update("server", { "ai_summary.enabled": nextVal });
            }
        } catch (err) {
            console.error("Failed to toggle AI summary:", err);
        }
    };

    function fetchFeeds(type: FeedType, targetPage = 1, append = false) {
        const cacheKey = getFeedsCacheKey(type, limit);
        if (!append && !feedsMemoryCache.has(cacheKey)) {
            setStatus("loading");
        }
        client.feed
            .list({ page: targetPage, limit, type })
            .then(({ data }) => {
                if (!data) return;
                setFeeds((prev) => {
                    const nextTypeData: FeedsData = {
                        size: data.size,
                        data: append ? [...prev[type].data, ...data.data] : data.data,
                        hasNext: data.hasNext,
                    };
                    feedsMemoryCache.set(cacheKey, nextTypeData);
                    return { ...prev, [type]: nextTypeData };
                });
            })
            .finally(() => setStatus("idle"));
    }

    useEffect(() => {
        client.tag
            .list()
            .then(({ data }) => {
                if (data && Array.isArray(data)) setTags(data);
            })
            .catch((err) => console.warn("[FeedsPage] Failed to load tags:", err));
    }, []);

    useEffect(() => {
        if (typeParam !== listState) setListState(typeParam);
        fetchFeeds(typeParam, 1, false);
    }, [typeParam]);

    const handleToggleTop = async (feedId: number, nextTop: number) => {
        try {
            await client.feed.setTop(feedId, nextTop);
            fetchFeeds(listState, 1, false);
        } catch (err) {
            console.warn("[app] Suppressed non-fatal error:", err);
        }
    };

    const interleavedItems = useMemo(
        () => buildAtelierStreamItems({ currentFeedData, listState, streamOrder, siteConfig }),
        [
            currentFeedData,
            listState,
            streamOrder,
            siteConfig.pageSize,
            siteConfig.atelierNotesLayout,
            siteConfig.atelierAboutShow,
            siteConfig.atelierTimelineShow,
            siteConfig.atelierMomentsShow,
            siteConfig.atelierFriendsShow,
            siteConfig.atelierSearchShow,
            siteConfig.atelierDeckShow,
        ],
    );

    const columnsClass = getGalleryColumnsClass(siteConfig.galleryColumns);
    const firstPageKeys = interleavedItems.map(getStreamItemKey);
    let articleOrdinal = 0;

    return (
        <>
            <Helmet>
                <title>{`${siteConfig.name} - ${siteConfig.description || "随性画廊工坊"}`}</title>
                <meta property="og:site_name" content={siteName} />
                <meta property="og:title" content={siteConfig.name} />
                <meta property="og:image" content={siteConfig.avatar} />
                <meta property="og:type" content="website" />
                <meta property="og:url" content={typeof document !== "undefined" ? document.URL : ""} />
            </Helmet>

            <main
                style={
                    isCentered && !isWideGallery
                        ? undefined
                        : ({ ["--gallery-padding" as any]: `${paddingSide}px`, maxWidth } as React.CSSProperties)
                }
                className={
                    isCentered && !isWideGallery
                        ? `${GALLERY_CONTAINER_CLASS} py-6 sm:py-8 mb-16 transition-all duration-300`
                        : "w-full mx-auto px-4 sm:px-[var(--gallery-padding)] py-6 sm:py-8 mb-16 transition-all duration-300"
                }
            >
                <PageHeader
                    eyebrow={
                        listState === "draft"
                            ? "DRAFT ARCHIVE"
                            : listState === "unlisted"
                            ? "UNLISTED ESSAYS"
                            : `GALLERY ESSAYS · ${currentFeeds.size}`
                    }
                    title={
                        listState === "draft"
                            ? t("draft_bin")
                            : listState === "unlisted"
                            ? t("unlisted")
                            : siteConfig.atelierTitle || t("atelier.title", { defaultValue: "画廊随想" })
                    }
                    subtitle={siteConfig.description}
                    mode={siteConfig.pageHeaderMode}
                    titleFont={siteConfig.themeTitleFont as any}
                    titleEffect={siteConfig.themeTitleEffect}
                    avatar={siteConfig.avatar}
                    bannerUrl={siteConfig.pageHeaderBannerUrl}
                    actions={
                        <div className="flex flex-wrap items-center gap-2 max-w-full">
                            <SegmentedTabs<FeedCardVariant>
                                ariaLabel={t("variant.switcher_label", { defaultValue: "文章版式切换" })}
                                value={currentVariant}
                                onChange={handleSelectVariant}
                                tone="surface"
                                items={VARIANT_TABS.map((item) => ({
                                    id: item.id,
                                    label: t(item.labelKey, { defaultValue: item.defaultLabel }),
                                    icon: item.icon,
                                }))}
                            />

                            <button
                                type="button"
                                onClick={handleToggleAISummary}
                                aria-pressed={siteConfig.aiSummaryEnabled}
                                title={
                                    siteConfig.aiSummaryEnabled
                                        ? t("ai_summary.disable_hint", { defaultValue: "点击即刻关闭全站文章导读" })
                                        : t("ai_summary.enable_hint", { defaultValue: "点击即刻开启全站文章导读" })
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                                    siteConfig.aiSummaryEnabled
                                        ? "border-theme/35 bg-theme/10 text-theme font-semibold"
                                        : "border-hairline bg-surface text-ink-muted hover:border-theme/40 hover:text-theme"
                                }`}
                            >
                                <i className="ri-sparkling-2-line text-xs" aria-hidden="true" />
                                <span>
                                    {siteConfig.aiSummaryEnabled
                                        ? t("ai_summary.status_on", { defaultValue: "导读:开" })
                                        : t("ai_summary.status_off", { defaultValue: "导读:关" })}
                                </span>
                            </button>

                            {profile?.permission ? (
                                <button
                                    type="button"
                                    onClick={() => setIsTagSettingsOpen(true)}
                                    title="管理画廊首页推荐标签展示与顺序 (Dense DataGrid)"
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition hover:border-theme/45 hover:text-theme cursor-pointer whitespace-nowrap shrink-0"
                                >
                                    <i className="ri-price-tag-3-line text-xs text-theme" aria-hidden="true" />
                                    <span>标签管理</span>
                                </button>
                            ) : null}

                            {profile?.permission && streamOrder.length > 0 ? (
                                <button
                                    type="button"
                                    onClick={resetStreamOrder}
                                    title={t("notes.reset_order_title", { defaultValue: "恢复文章与便签为默认排布次序" })}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 transition select-none active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                    <i className="ri-restart-line text-xs" aria-hidden="true" />
                                    <span>{t("notes.reset_order", { defaultValue: "恢复默认排序" })}</span>
                                </button>
                            ) : null}

                            {profile?.permission ? (
                                <div className="inline-flex items-center rounded-lg border border-hairline/70 bg-ink/[0.05] p-0.5 text-xs shrink-0 max-w-full">
                                    {(
                                        [
                                            { id: "normal", label: t("article.title") },
                                            { id: "draft", label: t("draft_bin") },
                                            { id: "unlisted", label: t("unlisted") },
                                        ] as const
                                    ).map((tab) => (
                                        <Link
                                            key={tab.id}
                                            href={`/?type=${tab.id}`}
                                            className={`rounded-md px-2.5 py-1 transition-all whitespace-nowrap shrink-0 ${
                                                listState === tab.id
                                                    ? "bg-surface text-ink font-semibold shadow-sm ring-1 ring-hairline/60"
                                                    : "font-medium text-ink-muted hover:text-ink"
                                            }`}
                                        >
                                            {tab.label}
                                        </Link>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    }
                />

                {displayTags.length > 0 && listState === "normal" ? (
                    <div className="flex flex-wrap items-center gap-2 my-4 select-none ani-show">
                        {displayTags.map((tag) => {
                            const tagData = (tags || []).find((item: any) => item.id === tag.id) as any;
                            const isSingleArticle = tagData?.feeds === 1 && Boolean(tagData?.singleFeedId);
                            const targetHref = isSingleArticle
                                ? `/feed/${tagData.singleFeedId}`
                                : `/hashtag/${encodeURIComponent(tag.name)}`;
                            const tagDisplayName = homepageTagsConfig.aliases?.[tag.id] || tag.name;
                            return (
                                <Link
                                    key={tag.id}
                                    href={targetHref}
                                    className={`me-tag ${getTagColorTheme(tag.name).meTagClass} whitespace-nowrap shrink-0`}
                                    title={isSingleArticle ? "独家文章，点击直达正文" : `浏览 ${tag.name} 标签聚合`}
                                >
                                    {tagDisplayName}
                                </Link>
                            );
                        })}
                    </div>
                ) : null}

                {status === "loading" && currentFeedData.length === 0 ? (
                    <FeedsLoadingSkeleton variant={currentVariant} columnsClass={columnsClass} gapSize={gapSize} />
                ) : currentFeedData.length === 0 ? (
                    <EmptyFeedsState listState={listState} canWrite={Boolean(profile?.permission)} />
                ) : (
                    <div
                        data-content-zone={
                            currentVariant === "compact" || currentVariant === "editorial" ? "true" : undefined
                        }
                        style={currentVariant === "default" ? { columnGap: `${gapSize}px` } : undefined}
                        className={`${
                            currentVariant === "compact" || currentVariant === "editorial"
                                ? "w-full"
                                : `${columnsClass} space-y-6`
                        } ani-show`}
                    >
                        <div
                            className={
                                currentVariant === "compact"
                                    ? "w-full max-w-4xl mx-auto divide-y divide-hairline"
                                    : currentVariant === "editorial"
                                    ? "w-full max-w-5xl mx-auto divide-y divide-hairline"
                                    : "contents"
                            }
                        >
                            {interleavedItems.map((item, idx) => {
                                if (item.type === "photo") {
                                    const cardIndex = articleOrdinal;
                                    articleOrdinal += 1;
                                    return (
                                        <AtelierPhotoCard
                                            key={item.data.id}
                                            feed={item.data}
                                            index={cardIndex}
                                            canManage={Boolean(profile?.permission)}
                                            {...getItemDragProps(`feed:${item.data.id}`, firstPageKeys, canDragCards)}
                                            onToggleTop={handleToggleTop}
                                            onEditCover={setEditingCoverFeed}
                                            onMoveStep={(k, dir) => moveNoteStep(k, dir, firstPageKeys)}
                                            onOpenAccessModal={(f) => setAccessModalFeed({ id: f.id, title: f.title })}
                                            dragDropTimestampRef={dragEndTimestampRef}
                                        />
                                    );
                                }
                                if (item.type === "note" && item.noteType) {
                                    return (
                                        <StickyNoteItem
                                            key={`note-${item.noteType}-${idx}`}
                                            type={item.noteType}
                                            siteConfig={siteConfig}
                                            canManage={Boolean(profile?.permission)}
                                            {...getItemDragProps(`note:${item.noteType}`, firstPageKeys, canDragCards)}
                                            onMoveStep={(nt, dir) => moveNoteStep(nt, dir, firstPageKeys)}
                                            onEditNote={setEditingNoteType}
                                        />
                                    );
                                }
                                return (
                                    <NextDeckFlipCard
                                        key="next-deck-card"
                                        totalCount={currentFeeds.size}
                                        siteConfig={siteConfig}
                                        canManage={Boolean(profile?.permission)}
                                        onEditDeck={() => setEditingNoteType("deck")}
                                    />
                                );
                            })}
                        </div>
                    </div>
                )}

                {currentFeeds.hasNext ? (
                    <div className="flex justify-center items-center py-8 w-full">
                        <button
                            type="button"
                            onClick={() => fetchFeeds(listState, Math.floor(currentFeedData.length / limit) + 1, true)}
                            className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-6 py-2.5 text-xs font-bold text-ink shadow-sm hover:border-theme hover:text-theme hover:scale-105 active:scale-95 transition-all select-none whitespace-nowrap shrink-0 cursor-pointer"
                        >
                            <i className="ri-arrow-down-line text-theme text-sm" aria-hidden="true" />
                            <span>浏览下一页画廊相片</span>
                        </button>
                    </div>
                ) : null}
            </main>

            <FeedCoverEditModal
                feed={editingCoverFeed}
                onClose={() => setEditingCoverFeed(null)}
                onSaved={(feedId, coverUrl) => {
                    setFeeds((prev) => ({
                        ...prev,
                        [listState]: {
                            ...prev[listState],
                            data: prev[listState].data.map((f) =>
                                f.id === feedId ? { ...f, avatar: coverUrl } : f
                            ),
                        },
                    }));
                }}
            />
            <NoteSettingsModal
                noteType={editingNoteType}
                siteConfig={siteConfig}
                interleavedItems={interleavedItems}
                onClose={() => setEditingNoteType(null)}
                onMoveStep={moveNoteStep}
                onSwapStreamItems={swapStreamItems}
            />
            <HomepageTagsManagerModal
                isOpen={isTagSettingsOpen}
                onClose={() => setIsTagSettingsOpen(false)}
                tagsConfig={homepageTagsConfig}
                orderedTagObjects={orderedTagObjects}
                tagOrderList={tagOrderList}
                onUpdateConfig={updateTagsConfig}
                onResetConfig={resetTagsConfig}
            />
            {accessModalFeed ? (
                <Suspense fallback={null}>
                    <ArticleAccessModal
                        isOpen={Boolean(accessModalFeed)}
                        feedId={accessModalFeed.id}
                        feedTitle={accessModalFeed.title}
                        onClose={() => setAccessModalFeed(null)}
                        onPermissionUpdated={(feedId, isLocked) => {
                            setFeeds((prev) => {
                                const next = { ...prev };
                                (Object.keys(next) as FeedType[]).forEach((k) => {
                                    next[k] = {
                                        ...next[k],
                                        data: next[k].data.map((f: any) => (f.id === feedId ? { ...f, isLocked } : f)),
                                    };
                                });
                                return next;
                            });
                        }}
                    />
                </Suspense>
            ) : null}
        </>
    );
}
