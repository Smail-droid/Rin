import { Suspense, lazy, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link, useLocation, useSearch } from "wouter";
import { Modal } from "@rin/ui";
import { client } from "../app/runtime";
import { ProfileContext } from "../state/profile";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { siteName } from "../utils/constants";
import { useTranslation } from "react-i18next";
import { useAlert } from "../components/dialog";
import { R2MediaPickerModal } from "../components/r2-media-picker-modal";
import { VectorIcon } from "../components/vector-icon";
import { getTagColorTheme } from "../components/hashtag";
import { parseImageUrlMetadata } from "../utils/image-upload";
import { drawBlurhashToCanvas } from "../utils/blurhash";
import { useImageLoadState } from "../utils/use-image-load-state";
import { PageHeader, GALLERY_CONTAINER_CLASS } from "../components/page-header";
import { SegmentedTabs } from "../components/segmented-tabs";
import type { FeedCardVariant } from "../components/feed-card-options";
import { formatChineseDate } from "../utils/format";
import { emitToast } from "../utils/toast";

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

type FeedsData = {
    size: number;
    data: any[];
    hasNext: boolean;
};

type FeedType = "draft" | "unlisted" | "normal";

type FeedsMap = {
    [key in FeedType]: FeedsData;
};

const feedsMemoryCache = new Map<string, FeedsData>();

function getFeedsCacheKey(type: FeedType, limit: number): string {
    return `${type}:${limit}`;
}

export function clearFeedsMemoryCache() {
    feedsMemoryCache.clear();
}

function EmptyFeedsState({ listState, canWrite }: { listState: FeedType; canWrite?: boolean }) {
    const { t } = useTranslation();
    return (
        <div className="w-full flex flex-col items-center justify-center py-24 px-4 text-center ani-show">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-hairline bg-surface text-ink-muted mb-4 shadow-sm">
                <i className="ri-article-line text-4xl" />
            </div>
            <h3 className="text-xl font-semibold text-ink mb-1">
                {listState === "draft" ? t("draft_bin") : listState === "unlisted" ? t("unlisted") : t("article.title")}
            </h3>
            <p className="max-w-md text-sm text-ink-muted mb-6">
                {listState === "draft"
                    ? t("draft_empty") || "暂无草稿"
                    : t("feed_empty") || "发布文章后将在此处自动呈现"}
            </p>
            {canWrite && (
                <Link
                    href="/writing"
                    className="inline-flex items-center gap-2 rounded-full bg-theme px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-theme-hover active:scale-95 whitespace-nowrap shrink-0"
                >
                    <i className="ri-quill-pen-line" />
                    <span>{t("writing")}</span>
                </Link>
            )}
        </div>
    );
}

/**
 * 原图自然比例画幅容器（支持 BlurHash 占位、宽高比防塌陷与零强裁呈现）
 */
function AtelierCoverImage({
    src,
    index,
    roundedClass = "rounded-2xl",
    imgClassName = "block w-full h-auto transition-all duration-500 ease-out group-hover:scale-[1.03]",
    onBroken,
}: {
    src: string;
    index: number;
    roundedClass?: string;
    imgClassName?: string;
    onBroken?: () => void;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { src: cleanSrc, blurhash, width, height } = parseImageUrlMetadata(src);
    const { failed, imageRef, loaded, onError, onLoad } = useImageLoadState(cleanSrc);
    const aspectRatio = width && height ? `${width} / ${height}` : undefined;

    useEffect(() => {
        if (!blurhash || !canvasRef.current) return;
        try {
            drawBlurhashToCanvas(canvasRef.current, blurhash);
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    }, [blurhash]);

    useEffect(() => {
        if (failed) {
            onBroken?.();
        }
    }, [failed, onBroken]);

    return (
        <div
            data-cover-frame
            style={{ aspectRatio }}
            className={`relative w-full overflow-hidden ${roundedClass} ${
                !loaded && !failed
                    ? `bg-elevated ${aspectRatio ? "" : "min-h-48 animate-pulse"}`
                    : "bg-canvas/70"
            }`}
        >
            {blurhash && !loaded ? (
                <canvas
                    ref={canvasRef}
                    aria-hidden="true"
                    className="absolute inset-0 h-full w-full scale-110 object-cover blur-sm"
                />
            ) : null}
            <img
                ref={imageRef}
                src={cleanSrc}
                alt=""
                width={width}
                height={height}
                loading={index < 8 ? "eager" : "lazy"}
                decoding="async"
                onLoad={onLoad}
                onError={onError}
                className={`${imgClassName} ${
                    failed ? "opacity-0" : blurhash && !loaded ? "opacity-0" : loaded ? "opacity-100" : "opacity-0"
                }`}
            />
        </div>
    );
}

/**
 * Article Card (Config-driven 3 refined variants: Gallery / Editorial / Compact List)
 */
export function AtelierPhotoCard({
    feed,
    index,
    canManage = false,
    draggable = false,
    isDragging = false,
    isDragOver = false,
    onDragStart,
    onDragOver,
    onDrop,
    onDragEnd,
    onMoveStep,
    onToggleTop,
    onEditCover,
    onOpenAccessModal,
    dragDropTimestampRef,
}: {
    feed: any;
    index: number;
    tiltOffset?: number;
    canManage?: boolean;
    draggable?: boolean;
    isDragging?: boolean;
    isDragOver?: boolean;
    onDragStart?: (e: React.DragEvent) => void;
    onDragOver?: (e: React.DragEvent) => void;
    onDrop?: (e: React.DragEvent) => void;
    onDragEnd?: () => void;
    onMoveStep?: (key: string, direction: "prev" | "next") => void;
    onToggleTop?: (feedId: number, top: number) => void;
    onEditCover?: (feed: any) => void;
    onOpenAccessModal?: (feed: any) => void;
    dragDropTimestampRef?: React.RefObject<number>;
}) {
    const { t } = useTranslation();
    const siteConfig = useSiteConfig();
    const [, setLocation] = useLocation();
    const [imageError, setImageError] = useState(false);

    useEffect(() => {
        setImageError(false);
    }, [feed.avatar]);

    const handleCardLinkClick = (e: React.MouseEvent) => {
        if (dragDropTimestampRef?.current && Date.now() - dragDropTimestampRef.current < 450) {
            e.preventDefault();
            e.stopPropagation();
        }
    };

    const hasImage = Boolean(feed.avatar) && !imageError;
    const rawVariant = siteConfig.feedCardVariant || "default";
    const variant = rawVariant === "poster" ? "default" : rawVariant;
    const safeHashtags: Array<{ id?: number; name: string }> = Array.isArray(feed.hashtags) ? feed.hashtags : [];
    const formattedDate = formatChineseDate(feed.createdAt);

    // 1. 列表模式 (Compact - me.niubi.online/servers 风格：发丝线分隔、醒目标题、单行摘要、莫兰迪哑光标签与中文日期)
    if (variant === "compact") {
        return (
            <article className="relative group/card w-full">
                <Link
                    href={`/feed/${feed.id}`}
                    onClick={handleCardLinkClick}
                    draggable={draggable && canManage}
                    onDragStart={onDragStart}
                    onDragOver={onDragOver}
                    onDrop={onDrop}
                    onDragEnd={onDragEnd}
                    className={`group block px-3 sm:px-4 py-5 rounded-xl transition-colors hover:bg-surface/75 ${
                        isDragging ? "opacity-35" : ""
                    } ${isDragOver ? "bg-theme/[0.04] ring-1 ring-theme/25" : ""}`}
                >
                    <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-2 sm:gap-3">
                        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                            {feed.top === 1 ? (
                                <span className="whitespace-nowrap shrink-0 rounded border border-theme/25 bg-theme/10 px-1.5 py-0.5 text-xs font-medium text-theme">
                                    {t("article.top.title")}
                                </span>
                            ) : null}
                            {feed.draft === 1 ? (
                                <span className="whitespace-nowrap shrink-0 rounded border border-hairline bg-canvas px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                                    {t("draft")}
                                </span>
                            ) : null}
                            <h2 className="min-w-0 break-words text-[1.2rem] sm:text-[1.28rem] font-semibold tracking-tight text-ink group-hover:text-theme transition-colors leading-snug">
                                {feed.title}
                            </h2>
                        </div>

                        {canManage ? (
                            <div
                                className="flex items-center gap-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                                onClick={(e) => e.stopPropagation()}
                            >
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onMoveStep?.(`feed:${feed.id}`, "prev");
                                    }}
                                    title="向前移动一格"
                                    className="h-6 w-6 rounded-md border border-hairline bg-surface text-ink-muted flex items-center justify-center text-xs hover:text-theme hover:border-theme/45 transition-colors cursor-pointer"
                                >
                                    <i className="ri-arrow-left-s-line" />
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onMoveStep?.(`feed:${feed.id}`, "next");
                                    }}
                                    title="向后移动一格"
                                    className="h-6 w-6 rounded-md border border-hairline bg-surface text-ink-muted flex items-center justify-center text-xs hover:text-theme hover:border-theme/45 transition-colors cursor-pointer"
                                >
                                    <i className="ri-arrow-right-s-line" />
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onOpenAccessModal?.(feed);
                                    }}
                                    title={feed.isLocked ? "此文章受密码保护，点击配置权限" : "设置文章权限与密码锁"}
                                    className={`h-6 w-6 rounded-md flex items-center justify-center text-xs transition-colors cursor-pointer ${
                                        feed.isLocked
                                            ? "bg-amber-500 text-white"
                                            : "border border-hairline bg-surface text-ink-muted hover:text-theme hover:border-theme/45"
                                    }`}
                                >
                                    <i className={feed.isLocked ? "ri-lock-2-fill" : "ri-lock-unlock-line"} />
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        onToggleTop?.(feed.id, feed.top === 1 ? 0 : 1);
                                    }}
                                    title={feed.top === 1 ? "取消置顶" : "置顶"}
                                    className={`h-6 w-6 rounded-md flex items-center justify-center text-xs transition-colors cursor-pointer ${
                                        feed.top === 1
                                            ? "bg-theme text-white"
                                            : "border border-hairline bg-surface text-ink-muted hover:text-theme hover:border-theme/45"
                                    }`}
                                >
                                    <i className={feed.top === 1 ? "ri-pushpin-fill" : "ri-pushpin-line"} />
                                </button>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setLocation(`/writing/${feed.id}`);
                                    }}
                                    title="全屏编辑文章"
                                    className="h-6 w-6 rounded-md border border-hairline bg-surface text-ink-muted flex items-center justify-center text-xs hover:text-theme hover:border-theme/45 transition-colors cursor-pointer"
                                >
                                    <i className="ri-edit-line" />
                                </button>
                            </div>
                        ) : null}
                    </div>

                    {feed.summary ? (
                        <p className="text-[15px] text-ink-muted mt-1.5 line-clamp-1 leading-relaxed">
                            {feed.summary}
                        </p>
                    ) : null}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            {safeHashtags.slice(0, 4).map((tag, i) => (
                                <span
                                    key={tag.id ?? i}
                                    className={`${getTagColorTheme(tag.name).meTagClass} whitespace-nowrap shrink-0`}
                                >
                                    #{tag.name}
                                </span>
                            ))}
                        </div>
                        <time className="text-[13.5px] text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                            {formattedDate}
                        </time>
                    </div>
                </Link>
            </article>
        );
    }

    // 2. 杂志模式 (Editorial - 居中宽幅编辑部左文右图，均衡缩略图与莫兰迪哑光标签底栏)
    if (variant === "editorial") {
        return (
            <article className="relative group/card w-full">
                <Link
                    href={`/feed/${feed.id}`}
                    onClick={handleCardLinkClick}
                    draggable={draggable && canManage}
                    onDragStart={onDragStart}
                    onDragOver={onDragOver}
                    onDrop={onDrop}
                    onDragEnd={onDragEnd}
                    className={`group relative flex flex-col sm:flex-row sm:items-center justify-between gap-5 sm:gap-8 px-3 sm:px-4 py-6 sm:py-7 rounded-xl transition-colors hover:bg-surface/75 ${
                        isDragging ? "opacity-35" : ""
                    } ${isDragOver ? "bg-theme/[0.04] ring-1 ring-theme/25" : ""}`}
                >
                    <div className="flex-1 min-w-0 flex flex-col">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {feed.top === 1 ? (
                                <span className="whitespace-nowrap shrink-0 rounded border border-theme/25 bg-theme/10 px-1.5 py-0.5 text-xs font-medium text-theme">
                                    {t("article.top.title")}
                                </span>
                            ) : null}
                            {feed.draft === 1 ? (
                                <span className="whitespace-nowrap shrink-0 rounded border border-hairline bg-canvas px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                                    {t("draft")}
                                </span>
                            ) : null}
                            <h2 className="min-w-0 break-words text-xl font-semibold tracking-tight text-ink group-hover:text-theme transition-colors leading-snug">
                                {feed.title}
                            </h2>
                        </div>

                        {feed.summary ? (
                            <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-ink-muted">
                                {feed.summary}
                            </p>
                        ) : null}

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                {safeHashtags.slice(0, 4).map((tag, i) => (
                                    <span
                                        key={tag.id ?? i}
                                        className={`${getTagColorTheme(tag.name).meTagClass} whitespace-nowrap shrink-0`}
                                    >
                                        #{tag.name}
                                    </span>
                                ))}
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                                <time className="text-[13.5px] text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                                    {formattedDate}
                                </time>

                                {canManage ? (
                                    <div
                                        className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                onEditCover?.(feed);
                                            }}
                                            title="更换封面"
                                            className="h-6 w-6 rounded-md border border-hairline bg-surface flex items-center justify-center text-ink-muted hover:text-theme hover:border-theme/45 transition-colors cursor-pointer"
                                        >
                                            <i className="ri-image-edit-line text-xs" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setLocation(`/writing/${feed.id}`);
                                            }}
                                            title="全屏编辑文章"
                                            className="h-6 w-6 rounded-md border border-hairline bg-surface flex items-center justify-center text-ink-muted hover:text-theme hover:border-theme/45 transition-colors cursor-pointer"
                                        >
                                            <i className="ri-edit-line text-xs" />
                                        </button>
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    </div>

                    {hasImage ? (
                        <div className="w-full sm:w-52 md:w-64 shrink-0 aspect-[16/10] overflow-hidden rounded-xl border border-hairline/85 bg-canvas shadow-sm">
                            <img
                                src={parseImageUrlMetadata(feed.avatar).src}
                                alt=""
                                loading={index < 6 ? "eager" : "lazy"}
                                decoding="async"
                                onError={() => setImageError(true)}
                                className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                            />
                        </div>
                    ) : null}
                </Link>
            </article>
        );
    }

    // 3. 画廊模式 (Default Gallery - 纯粹自然比例原图画框，零标题/摘要/标签/日期叠字干扰)
    return (
        <div className="relative group/card break-inside-avoid w-full mb-5">
            <Link
                href={`/feed/${feed.id}`}
                aria-label={feed.title}
                title={feed.title}
                onClick={handleCardLinkClick}
                draggable={draggable && canManage}
                onDragStart={onDragStart}
                onDragOver={onDragOver}
                onDrop={onDrop}
                onDragEnd={onDragEnd}
                className={`group relative block w-full rounded-xl overflow-hidden bg-surface border border-hairline/80 shadow-sm hover:-translate-y-0.5 hover:shadow-md hover:border-theme/35 transition-all duration-300 ${
                    isDragging ? "opacity-35 scale-95 ring-2 ring-theme" : ""
                } ${isDragOver ? "ring-4 ring-theme/40" : ""}`}
            >
                {canManage ? (
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-2.5 top-2.5 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onMoveStep?.(`feed:${feed.id}`, "prev");
                            }}
                            title="向前移动一个槽位"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 text-ink border border-hairline shadow-sm backdrop-blur-sm transition hover:text-theme cursor-pointer"
                        >
                            <i className="ri-arrow-left-s-line text-xs" />
                        </button>
                        {draggable ? (
                            <div
                                title="按住拖拽调整位置"
                                draggable
                                onDragStart={onDragStart}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 text-ink border border-hairline shadow-sm backdrop-blur-sm transition hover:text-theme cursor-grab active:cursor-grabbing select-none"
                            >
                                <i className="ri-drag-move-2-line text-xs" />
                            </div>
                        ) : null}
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onMoveStep?.(`feed:${feed.id}`, "next");
                            }}
                            title="向后移动一个槽位"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 text-ink border border-hairline shadow-sm backdrop-blur-sm transition hover:text-theme cursor-pointer"
                        >
                            <i className="ri-arrow-right-s-line text-xs" />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onOpenAccessModal?.(feed);
                            }}
                            title={feed.isLocked ? "此文章受密码保护，点击配置权限" : "设置文章权限与密码锁"}
                            className={`flex h-7 w-7 items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition cursor-pointer ${
                                feed.isLocked
                                    ? "bg-amber-500 border-amber-500 text-white"
                                    : "bg-surface/90 border-hairline text-ink hover:text-theme"
                            }`}
                        >
                            <i className={feed.isLocked ? "ri-lock-2-fill text-xs" : "ri-lock-unlock-line text-xs"} />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onToggleTop?.(feed.id, feed.top === 1 ? 0 : 1);
                            }}
                            title={feed.top === 1 ? "取消置顶" : "置顶"}
                            className={`flex h-7 w-7 items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition cursor-pointer ${
                                feed.top === 1
                                    ? "bg-theme border-theme text-white"
                                    : "bg-surface/90 border-hairline text-ink hover:text-theme"
                            }`}
                        >
                            <i className={feed.top === 1 ? "ri-pushpin-fill text-xs" : "ri-pushpin-line text-xs"} />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onEditCover?.(feed);
                            }}
                            title="更换封面"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 text-ink border border-hairline shadow-sm backdrop-blur-sm transition hover:text-theme cursor-pointer"
                        >
                            <i className="ri-image-edit-line text-xs" />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setLocation(`/writing/${feed.id}`);
                            }}
                            title="全屏编辑文章"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-surface/90 text-ink border border-hairline shadow-sm backdrop-blur-sm transition hover:text-theme cursor-pointer"
                        >
                            <i className="ri-edit-line text-xs" />
                        </button>
                    </div>
                ) : null}

                {hasImage ? (
                    <>
                        <AtelierCoverImage
                            src={feed.avatar}
                            index={index}
                            roundedClass="rounded-none"
                            imgClassName="w-full h-auto block transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                            onBroken={() => setImageError(true)}
                        />
                        <h2 className="sr-only">{feed.title}</h2>
                    </>
                ) : (
                    <div className="flex min-h-48 w-full flex-col items-center justify-center bg-surface px-6 py-10 text-center gap-2.5">
                        <h2 className="text-base font-semibold leading-relaxed tracking-tight text-ink group-hover:text-theme transition-colors line-clamp-3">
                            {feed.title}
                        </h2>
                        {feed.summary ? (
                            <p className="text-xs text-ink-muted line-clamp-2 max-w-xs leading-relaxed">
                                {feed.summary}
                            </p>
                        ) : null}
                        {formattedDate ? (
                            <time className="font-mono text-xs text-ink-muted/80 tabular-nums pt-0.5">
                                {formattedDate}
                            </time>
                        ) : null}
                    </div>
                )}
            </Link>
        </div>
    );
}

/**
 * 📌 Scattered Atelier Artifacts (Customizable Sticky Notes with Custom Cover & Quick Edit)
 */
function StickyNoteItem({
    type,
    siteConfig,
    canManage = false,
    draggable = false,
    isDragging = false,
    isDragOver = false,
    onDragStart,
    onDragOver,
    onDrop,
    onDragEnd,
    onMoveStep,
    onEditNote,
}: {
    type: "about" | "timeline" | "moments" | "friends" | "search";
    siteConfig: any;
    canManage?: boolean;
    draggable?: boolean;
    isDragging?: boolean;
    isDragOver?: boolean;
    onDragStart?: (e: React.DragEvent) => void;
    onDragOver?: (e: React.DragEvent) => void;
    onDrop?: (e: React.DragEvent) => void;
    onDragEnd?: (e: React.DragEvent) => void;
    onMoveStep?: (type: string, direction: "prev" | "next") => void;
    onEditNote?: (type: string) => void;
}) {
    const [, setLocation] = useLocation();
    const { t } = useTranslation();
    const [searchKeyword, setSearchKeyword] = useState("");

    const dragHandlers = draggable ? {
        draggable: true,
        onDragStart,
        onDragOver,
        onDrop,
        onDragEnd,
    } : {};

    const dragStyleClasses = `${isDragging ? "opacity-35 scale-95 transition-all" : ""} ${
        isDragOver ? "ring-2 ring-theme ring-offset-2 ring-dashed scale-102 transition-all shadow-xl" : ""
    }`;

    // 统一的便签右上角管理与拖拽/移动控制条（悬停显现，不遮挡封面图）
    const renderAdminControls = (_focusKey: string) => {
        if (!canManage) return null;
        return (
            <div className="absolute right-2.5 top-2.5 z-30 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onMoveStep?.(type, "prev");
                    }}
                    title="向前移动一个槽位"
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink-muted hover:text-theme shadow-sm backdrop-blur-sm transition hover:scale-110 select-none cursor-pointer"
                >
                    <i className="ri-arrow-left-s-line text-xs" />
                </button>
                <div
                    title="按住拖放重排次序"
                    draggable
                    onDragStart={onDragStart}
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink-muted hover:text-theme shadow-sm backdrop-blur-sm cursor-grab active:cursor-grabbing transition hover:scale-110 select-none"
                >
                    <i className="ri-drag-move-2-line text-xs" />
                </div>
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onMoveStep?.(type, "next");
                    }}
                    title="向后移动一个槽位"
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink-muted hover:text-theme shadow-sm backdrop-blur-sm transition hover:scale-110 select-none cursor-pointer"
                >
                    <i className="ri-arrow-right-s-line text-xs" />
                </button>
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onEditNote?.(type);
                    }}
                    title="就地编辑便签设置"
                    className="flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink-muted hover:text-theme shadow-sm backdrop-blur-sm transition hover:scale-110 select-none cursor-pointer"
                >
                    <i className="ri-settings-3-line text-xs" />
                </button>
            </div>
        );
    };

    // 统一克制便签元数据（遵循《美化章程》第三章：体量克制 + 封面图默认悬停浮现文字）
    const noteSpecMap = {
        about: {
            url: siteConfig.atelierAboutUrl || "/about",
            bgImage: siteConfig.atelierAboutBg || "",
            style: siteConfig.atelierAboutStyle || "card",
            textMode: (siteConfig.atelierAboutTextMode || "hover") as "hover" | "hidden" | "always",
            icon: siteConfig.atelierAboutIcon,
            fallbackIcon: "ri-user-smile-line",
            title: t("about.title", { defaultValue: siteConfig.name || "关于我" }),
            shortSub: t("about.title", { defaultValue: "关于我" }),
            desc: siteConfig.atelierAboutDesc,
            cta: t("notes.about_cta", { defaultValue: "关于我" }),
        },
        timeline: {
            url: siteConfig.atelierTimelineUrl || "/timeline",
            bgImage: siteConfig.atelierTimelineBg || "",
            style: siteConfig.atelierTimelineStyle || "card",
            textMode: (siteConfig.atelierTimelineTextMode || "hover") as "hover" | "hidden" | "always",
            icon: siteConfig.atelierTimelineIcon,
            fallbackIcon: "ri-time-line",
            title: t("timeline_title", { defaultValue: "岁月轨迹" }),
            shortSub: t("notes.timeline_sub", { defaultValue: "时光刻度" }),
            desc: siteConfig.atelierTimelineDesc,
            cta: t("notes.timeline_cta", { defaultValue: "查看轨迹" }),
        },
        moments: {
            url: siteConfig.atelierMomentsUrl || "/moments",
            bgImage: siteConfig.atelierMomentsBg || "",
            style: siteConfig.atelierMomentsStyle || "card",
            textMode: (siteConfig.atelierMomentsTextMode || "hover") as "hover" | "hidden" | "always",
            icon: siteConfig.atelierMomentsIcon,
            fallbackIcon: "ri-chat-heart-line",
            title: t("moments.title", { defaultValue: "日常随想" }),
            shortSub: t("notes.moments_sub", { defaultValue: "随笔动态" }),
            desc: siteConfig.atelierMomentsDesc,
            cta: t("notes.moments_cta", { defaultValue: "进入动态" }),
        },
        friends: {
            url: siteConfig.atelierFriendsUrl || "/friends",
            bgImage: siteConfig.atelierFriendsBg || "",
            style: siteConfig.atelierFriendsStyle || "card",
            textMode: (siteConfig.atelierFriendsTextMode || "hover") as "hover" | "hidden" | "always",
            icon: siteConfig.atelierFriendsIcon,
            fallbackIcon: "ri-planet-line",
            title: t("friends.title", { defaultValue: "星廊友链" }),
            shortSub: t("notes.friends_sub", { defaultValue: "数字花园" }),
            desc: siteConfig.atelierFriendsDesc,
            cta: t("notes.friends_cta", { defaultValue: "拜访朋友" }),
        },
        search: {
            url: siteConfig.atelierSearchUrl || "/search",
            bgImage: siteConfig.atelierSearchBg || "",
            style: siteConfig.atelierSearchStyle || "card",
            textMode: (siteConfig.atelierSearchTextMode || "hover") as "hover" | "hidden" | "always",
            icon: siteConfig.atelierSearchIcon,
            fallbackIcon: "ri-search-line",
            title: t("notes.search_title", { defaultValue: "随心探索" }),
            shortSub: t("article.search.title", { defaultValue: "站内检索" }),
            desc: siteConfig.atelierSearchDesc,
            cta: t("notes.search_cta", { defaultValue: "站内检索" }),
        },
    };

    const spec = noteSpecMap[type];

    // 紧凑文章列表 / 图文双栏杂志适配：便签自动收敛为克制横向导览条，避免破坏阅读流
    if (siteConfig?.feedCardVariant === "compact" || siteConfig?.feedCardVariant === "editorial") {
        return (
            <div
                className={`group relative flex items-center justify-between gap-3 px-4 py-3 my-2 rounded-xl border border-hairline/80 bg-surface/75 hover:border-theme/40 hover:bg-surface transition-all duration-200 text-xs ${dragStyleClasses}`}
                {...dragHandlers}
            >
                <Link href={spec.url} className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/10 text-theme text-sm shrink-0 ring-1 ring-theme/20 group-hover:scale-105 transition-transform">
                        <VectorIcon name={spec.icon || spec.fallbackIcon} fallback={spec.fallbackIcon} />
                    </span>
                    <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2">
                            <span className="font-semibold text-xs text-ink group-hover:text-theme transition-colors whitespace-nowrap shrink-0">
                                {spec.title}
                            </span>
                            <span className="text-xs px-1.5 py-0.5 rounded-md bg-theme/10 text-theme font-medium whitespace-nowrap shrink-0">
                                {t("notes.badge", { defaultValue: "便签" })}
                            </span>
                        </div>
                        {spec.desc ? (
                            <span className="truncate text-ink-muted text-xs mt-0.5">
                                {spec.desc}
                            </span>
                        ) : null}
                    </div>
                </Link>

                <div className="flex items-center gap-2 shrink-0">
                    <Link href={spec.url} className="inline-flex items-center gap-0.5 text-xs font-semibold text-theme hover:underline group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                        <span>{t("notes.enter", { defaultValue: "进入" })}</span>
                        <i className="ri-arrow-right-s-line text-xs" />
                    </Link>

                    {canManage ? (
                        <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onMoveStep?.(type, "prev");
                                }}
                                title="向前移动一个槽位"
                                className="h-6 w-6 rounded-md flex items-center justify-center text-ink-muted hover:text-theme hover:bg-theme/10 transition cursor-pointer"
                            >
                                <i className="ri-arrow-left-s-line text-xs" />
                            </button>
                            <div
                                title="按住拖放重排次序"
                                draggable
                                onDragStart={onDragStart}
                                className="h-6 w-6 rounded-md flex items-center justify-center text-ink-muted hover:text-theme hover:bg-theme/10 cursor-grab active:cursor-grabbing transition select-none"
                            >
                                <i className="ri-drag-move-2-line text-xs" />
                            </div>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onMoveStep?.(type, "next");
                                }}
                                title="向后移动一个槽位"
                                className="h-6 w-6 rounded-md flex items-center justify-center text-ink-muted hover:text-theme hover:bg-theme/10 transition cursor-pointer"
                            >
                                <i className="ri-arrow-right-s-line text-xs" />
                            </button>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onEditNote?.(type);
                                }}
                                className="h-6 w-6 rounded-md flex items-center justify-center text-ink-muted hover:text-theme hover:bg-theme/10 transition cursor-pointer"
                                title="就地配置此便签"
                            >
                                <i className="ri-settings-4-line text-xs" />
                            </button>
                        </div>
                    ) : null}
                </div>
            </div>
        );
    }

    const hasBg = Boolean(spec.bgImage && spec.bgImage.trim().length > 0);
    const showTextOverlay = !hasBg || spec.textMode !== "hidden";
    const overlayVisibilityClass =
        hasBg && spec.textMode === "hover"
            ? "opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            : "opacity-100";

    // 1. 精致小圆盘样式（收敛为 128~144px 轻巧徽章，绝不膨胀）
    if (spec.style === "circle") {
        return (
            <div
                {...dragHandlers}
                onClick={() => setLocation(spec.url)}
                className={`group relative break-inside-avoid mb-5 flex flex-col items-center justify-center rounded-full aspect-square w-32 sm:w-36 mx-auto shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 cursor-pointer select-none overflow-hidden border border-hairline ${
                    hasBg ? "bg-surface" : "bg-surface"
                } text-center ${dragStyleClasses}`}
            >
                {hasBg ? (
                    <img
                        src={spec.bgImage}
                        alt={spec.title}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                ) : null}
                {renderAdminControls(type)}
                {showTextOverlay ? (
                    <div
                        className={`relative z-10 flex h-full w-full flex-col items-center justify-center p-3 ${
                            hasBg ? `bg-black/55 backdrop-blur-[1px] text-white ${overlayVisibilityClass}` : ""
                        }`}
                    >
                        <span className={`text-xl mb-1 ${hasBg ? "text-white" : "text-theme"}`}>
                            <VectorIcon name={spec.icon} fallback={spec.fallbackIcon} />
                        </span>
                        <p className={`font-bold text-xs truncate max-w-[96px] ${hasBg ? "text-white" : "text-ink"}`}>
                            {spec.title}
                        </p>
                        <span className={`text-xs mt-0.5 font-medium ${hasBg ? "text-white/80" : "text-theme"}`}>
                            {spec.cta} &rarr;
                        </span>
                    </div>
                ) : null}
            </div>
        );
    }

    // 2. 极简小胶囊样式（高质感晶透双色胶囊，微动效渐变微光，杜绝粗糙 Emoji）
    if (spec.style === "capsule") {
        return (
            <div
                {...dragHandlers}
                onClick={() => setLocation(spec.url)}
                className={`group relative break-inside-avoid mb-4 flex items-center justify-between px-3.5 py-2 rounded-full shadow-sm hover:shadow-md transition-all duration-300 hover:scale-[1.01] cursor-pointer select-none overflow-hidden border border-hairline ${
                    hasBg ? "bg-surface min-h-[50px]" : "bg-surface/90 backdrop-blur-md hover:border-theme/40"
                } ${dragStyleClasses}`}
            >
                {hasBg ? (
                    <>
                        <img
                            src={spec.bgImage}
                            alt={spec.title}
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/25 backdrop-blur-[1px]" />
                    </>
                ) : (
                    <div className="absolute inset-0 bg-gradient-to-r from-theme/[0.04] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity" />
                )}
                {renderAdminControls(type)}
                {showTextOverlay ? (
                    <div className="relative z-10 flex w-full items-center justify-between gap-3 min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`flex h-7 w-7 items-center justify-center rounded-full shrink-0 shadow-sm transition-transform group-hover:scale-105 ${
                                hasBg ? "bg-white/20 text-white backdrop-blur-md" : "bg-theme/10 text-theme ring-1 ring-theme/20"
                            }`}>
                                <VectorIcon name={spec.icon} fallback={spec.fallbackIcon} />
                            </span>
                            <div className="min-w-0 flex flex-col">
                                <span className={`font-bold text-xs truncate ${hasBg ? "text-white" : "text-ink"}`}>
                                    {spec.title}
                                </span>
                                {spec.shortSub && (
                                    <span className={`text-xs truncate ${hasBg ? "text-white/75" : "text-ink-muted"}`}>
                                        {spec.shortSub}
                                    </span>
                                )}
                            </div>
                        </div>
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full shrink-0 transition-transform group-hover:translate-x-1 ${
                            hasBg ? "text-white/80" : "text-theme"
                        }`}>
                            <i className="ri-arrow-right-line text-xs" />
                        </span>
                    </div>
                ) : null}
            </div>
        );
    }

    // 3. 紧凑卡片样式（有封面图时完整展示原图，默认仅悬停时浮现轻磨砂文字，常态零遮挡）
    if (hasBg) {
        return (
            <div
                {...dragHandlers}
                onClick={type === "search" ? undefined : () => setLocation(spec.url)}
                className={`group relative break-inside-avoid mb-5 block w-full rounded-xl shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 cursor-pointer select-none overflow-hidden border border-hairline/80 bg-surface ${dragStyleClasses}`}
            >
                {renderAdminControls(type)}
                <img
                    src={spec.bgImage}
                    alt={spec.title}
                    className="block w-full h-auto transition-transform duration-500 group-hover:scale-[1.03]"
                />
                {showTextOverlay ? (
                    <div
                        className={`absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-3.5 pt-8 pb-3 text-white ${overlayVisibilityClass}`}
                    >
                        <div className="flex items-center gap-1.5">
                            <span className="text-sm text-white/90">
                                <VectorIcon name={spec.icon} fallback={spec.fallbackIcon} />
                            </span>
                            <p className="font-bold text-sm truncate">{spec.title}</p>
                        </div>
                        <p className="text-xs text-white/80 mt-0.5 line-clamp-2 leading-snug">{spec.desc}</p>
                        {type === "search" ? (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (searchKeyword.trim()) {
                                        setLocation(`/search/${encodeURIComponent(searchKeyword.trim())}`);
                                    }
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="mt-2 flex items-center gap-1.5"
                            >
                                <input
                                    type="text"
                                    value={searchKeyword}
                                    onChange={(e) => setSearchKeyword(e.target.value)}
                                    placeholder="输入关键词按回车..."
                                    className="w-full rounded-lg border border-white/25 bg-black/45 px-2.5 py-1 text-[13px] text-white placeholder-white/60 backdrop-blur-sm focus:outline-none focus:border-white"
                                />
                                <button
                                    type="submit"
                                    className="shrink-0 rounded-lg bg-theme px-2.5 py-1 text-xs font-bold text-white"
                                >
                                    搜
                                </button>
                            </form>
                        ) : null}
                    </div>
                ) : null}
            </div>
        );
    }

    // 无封面图时的精致克制手账卡片（统一跟随主题色语义令牌，端正无倾角）
    return (
        <div
            {...dragHandlers}
            onClick={type === "search" ? undefined : () => setLocation(spec.url)}
            className={`group relative break-inside-avoid mb-5 block w-full rounded-xl p-4 shadow-sm hover:-translate-y-0.5 hover:shadow-md hover:border-theme/35 transition-all duration-300 cursor-pointer select-none overflow-hidden border border-hairline/80 bg-surface ${dragStyleClasses}`}
        >
            <div className="absolute top-0 left-5 right-5 h-0.5 bg-gradient-to-r from-theme/40 via-theme/15 to-transparent rounded-full pointer-events-none" />
            {renderAdminControls(type)}

            <div className="relative z-10">
                <div className="flex items-center gap-2.5 mb-1.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/10 text-theme text-sm shrink-0">
                        <VectorIcon name={spec.icon} fallback={spec.fallbackIcon} />
                    </span>
                    <p className="font-semibold text-sm text-ink truncate">{spec.title}</p>
                </div>
                {spec.desc ? (
                    <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">
                        {spec.desc}
                    </p>
                ) : null}

                {type === "search" ? (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (searchKeyword.trim()) {
                                setLocation(`/search/${encodeURIComponent(searchKeyword.trim())}`);
                            }
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2.5 flex items-center gap-1.5"
                    >
                        <input
                            type="text"
                            value={searchKeyword}
                            onChange={(e) => setSearchKeyword(e.target.value)}
                            placeholder="输入关键词按回车..."
                            className="rin-field !py-1.5"
                        />
                        <button
                            type="submit"
                            className="shrink-0 rounded-lg bg-theme px-3 py-1.5 text-xs font-bold text-white hover:bg-theme-hover transition"
                        >
                            搜索
                        </button>
                    </form>
                ) : (
                    <div className="mt-2.5 flex items-center gap-1 text-xs font-medium text-theme group-hover:underline">
                        <span>{spec.cta} &rarr;</span>
                    </div>
                )}
            </div>
        </div>
    );
}

/**
 * 🃏 Interactive Flip / Gallery Deck Card
 * 支持管理员直接拖拽图片上传至 R2 图床，并提供快速复制直链
 */
function NextDeckFlipCard({
    totalCount,
    siteConfig,
    canManage = false,
    onEditDeck,
}: {
    totalCount: number;
    siteConfig: any;
    canManage?: boolean;
    onEditDeck?: () => void;
}) {
    const bgImage = siteConfig?.atelierDeckBg;
    const deckUrl = siteConfig?.atelierDeckUrl || "/gallery";
    const deckDesc = siteConfig?.atelierDeckDesc || `共 ${totalCount} 张记忆相片已收录`;
    const [isDragging, setIsDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const { showAlert, AlertUI } = useAlert();

    const handleUpload = async (file: File) => {
        if (!file.type.startsWith("image/")) {
            showAlert("请上传图片格式文件（jpg、png、webp 等）哦~");
            return;
        }
        setUploading(true);
        try {
            const { data, error } = await client.storage.upload(file);
            if (data?.url) {
                try {
                    await navigator.clipboard.writeText(data.url);
                } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
                emitToast("图片上传成功，直链已复制到剪贴板", "success");
            } else {
                showAlert(`上传失败：${error?.value || "网络错误"}`);
            }
        } catch (err: any) {
            showAlert(`上传发生异常：${err.message}`);
        } finally {
            setUploading(false);
        }
    };

    // 紧凑列表与图文杂志适配：画廊入口与列表节奏统一
    if (siteConfig?.feedCardVariant === "compact" || siteConfig?.feedCardVariant === "editorial") {
        return (
            <div className="group flex items-center justify-between gap-3 px-4 py-3 my-2 rounded-xl border border-hairline/80 bg-surface/75 hover:border-theme/40 hover:bg-surface transition-all duration-200 text-xs">
                <Link href={deckUrl} className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/10 text-theme shrink-0 ring-1 ring-theme/20">
                        <i className="ri-gallery-line" />
                    </span>
                    <span className="font-semibold text-ink whitespace-nowrap shrink-0">影集</span>
                    <span className="truncate text-ink-muted">{deckDesc}</span>
                </Link>
                <div className="flex items-center gap-2 shrink-0">
                    <Link href={deckUrl} className="text-xs font-semibold text-theme hover:underline whitespace-nowrap shrink-0">
                        浏览 &rarr;
                    </Link>
                    {canManage ? (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                onEditDeck?.();
                            }}
                            className="text-ink-muted hover:text-theme p-1 cursor-pointer transition-colors"
                            title="编辑图库入口"
                        >
                            <i className="ri-settings-4-line text-xs" />
                        </button>
                    ) : null}
                </div>
            </div>
        );
    }

    const deckTextMode = (siteConfig?.atelierDeckTextMode || "hover") as "hover" | "hidden" | "always";
    const deckHasBg = Boolean(bgImage && String(bgImage).trim().length > 0);
    const deckShowText = !deckHasBg || deckTextMode !== "hidden";
    const deckOverlayClass =
        deckHasBg && deckTextMode === "hover"
            ? "opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            : "opacity-100";

    return (
        <div
            onDragOver={(e) => {
                if (!canManage) return;
                e.preventDefault();
                setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
                if (!canManage) return;
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    void handleUpload(e.dataTransfer.files[0]);
                }
            }}
            className={`group relative break-inside-avoid mb-5 block w-full rounded-xl text-center select-none shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 overflow-hidden border ${
                isDragging
                    ? "border-theme ring-4 ring-theme/30 bg-theme/10 scale-[1.02]"
                    : deckHasBg
                    ? "bg-surface border-hairline/80"
                    : canManage
                    ? "p-4 bg-surface border-dashed border-theme/35"
                    : "p-5 bg-surface border-hairline/80"
            }`}
        >
            {deckHasBg ? (
                <img
                    src={bgImage}
                    alt="记忆翻动"
                    className="block w-full h-auto transition-transform duration-500 group-hover:scale-[1.03]"
                />
            ) : null}

            {canManage && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onEditDeck?.();
                    }}
                    title="就地编辑图库便签设置"
                    className="absolute right-2.5 top-2.5 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink-muted shadow-sm backdrop-blur-sm opacity-0 group-hover:opacity-100 transition hover:scale-110 hover:text-theme cursor-pointer"
                >
                    <i className="ri-settings-3-line text-xs" />
                </button>
            )}

            {/* 隐藏的上传选择 input */}
            {canManage && (
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                            void handleUpload(e.target.files[0]);
                        }
                    }}
                />
            )}

            {deckShowText ? (
                <div
                    className={
                        deckHasBg
                            ? `absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/45 to-transparent p-3.5 text-white ${deckOverlayClass}`
                            : "relative z-10"
                    }
                >
                    <span className={`text-2xl block mb-1 ${deckHasBg ? "text-white" : "text-theme"}`}>
                        {isDragging ? <i className="ri-inbox-archive-line" /> : <VectorIcon name={siteConfig.atelierDeckIcon} fallback="ri-camera-lens-line" />}
                    </span>
                    <p className={`font-bold text-sm ${deckHasBg ? "text-white" : "text-ink"}`}>
                        {isDragging ? "松开即刻上传至 R2" : "影集"}
                    </p>
                    <p className={`text-xs mt-0.5 line-clamp-2 ${deckHasBg ? "text-white/80" : "text-ink-muted"}`}>
                        {canManage ? "拖入图片极速上传至 R2" : deckDesc}
                    </p>

                    <div className="mt-2.5 flex items-center justify-center gap-2">
                        {canManage ? (
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={uploading}
                                className="inline-flex items-center justify-center gap-1 rounded-lg bg-theme px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-theme-hover active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                                <i className={uploading ? "ri-loader-4-line animate-spin" : "ri-upload-cloud-2-line"} />
                                <span>{uploading ? "上传中" : "传图"}</span>
                            </button>
                        ) : null}

                        <Link
                            href={deckUrl}
                            className={`inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition active:scale-95 whitespace-nowrap shrink-0 ${
                                deckHasBg
                                    ? "bg-white/20 hover:bg-white/30 text-white backdrop-blur-sm"
                                    : "border border-hairline bg-canvas/70 hover:border-theme/40 hover:text-theme text-ink"
                            }`}
                        >
                            <i className="ri-folder-image-line" />
                            <span>浏览相册</span>
                        </Link>
                    </div>
                </div>
            ) : (
                <Link href={deckUrl} aria-label="漫游影集" className="absolute inset-0 z-10" />
            )}
            <AlertUI />
        </div>
    );
}

export function FeedsPage() {
    const { t } = useTranslation();
    const siteConfig = useSiteConfig();
    const query = new URLSearchParams(useSearch());
    const profile = useContext(ProfileContext);
    const { showAlert, AlertUI } = useAlert();

    const limit = 36;
    const initialListState = (query.get("type") as FeedType) || "normal";
    const [listState, _setListState] = useState<FeedType>(initialListState);
    const [status, setStatus] = useState<"loading" | "idle">(() =>
        feedsMemoryCache.has(getFeedsCacheKey(initialListState, limit)) ? "idle" : "loading"
    );
    const [tags, setTags] = useState<{ id: number; name: string }[]>([]);
    const [feeds, setFeeds] = useState<FeedsMap>(() => ({
        draft: feedsMemoryCache.get(getFeedsCacheKey("draft", limit)) ?? { size: 0, data: [], hasNext: false },
        unlisted: feedsMemoryCache.get(getFeedsCacheKey("unlisted", limit)) ?? { size: 0, data: [], hasNext: false },
        normal: feedsMemoryCache.get(getFeedsCacheKey("normal", limit)) ?? { size: 0, data: [], hasNext: false },
    }));

    // 1. 文章快捷更换封面与权限状态
    const [editingCoverFeed, setEditingCoverFeed] = useState<any | null>(null);
    const [accessModalFeed, setAccessModalFeed] = useState<{ id: number; title: string } | null>(null);
    const [feedCoverUrl, setFeedCoverUrl] = useState("");
    const [isUploadingFeedCover, setIsUploadingFeedCover] = useState(false);
    const [isR2CoverPickerOpen, setIsR2CoverPickerOpen] = useState(false);
    const coverFileInputRef = useRef<HTMLInputElement>(null);

    // 2. 便签专属排版与内容前台就地编辑状态与弹窗
    const [editingNoteType, setEditingNoteType] = useState<string | null>(null);
    const [noteTitle, setNoteTitle] = useState("");
    const [noteDesc, setNoteDesc] = useState("");
    const [noteIcon, setNoteIcon] = useState("");
    const [noteStyle, setNoteStyle] = useState("card");
    const [noteTextMode, setNoteTextMode] = useState<"hover" | "hidden" | "always">("hover");
    const [noteBg, setNoteBg] = useState("");
    const [noteUrl, setNoteUrl] = useState("");
    const [noteShow, setNoteShow] = useState(true);
    const [isR2NoteBgPickerOpen, setIsR2NoteBgPickerOpen] = useState(false);
    const [isUploadingNoteBg, setIsUploadingNoteBg] = useState(false);
    const [isSavingNote, setIsSavingNote] = useState(false);
    const noteBgFileInputRef = useRef<HTMLInputElement>(null);

    // 仅在桌面大屏 (非移动触控设备) 下允许管理员拖拽重排卡片，杜绝移动触屏产生手势竞争与卡顿
    const canDragCards = useMemo(() => {
        if (!profile?.permission) return false;
        if (typeof window === "undefined") return false;
        return window.innerWidth >= 768 && !window.matchMedia("(pointer: coarse)").matches;
    }, [profile?.permission]);

    // 3. 首页推荐标签高密超级表格管理 (Dense DataGrid)
    const [isTagSettingsOpen, setIsTagSettingsOpen] = useState(false);
    const [draggedTagId, setDraggedTagId] = useState<number | null>(null);
    const [dragOverTagId, setDragOverTagId] = useState<number | null>(null);
    const [editingTagAliasId, setEditingTagAliasId] = useState<number | null>(null);
    const [editingTagAliasText, setEditingTagAliasText] = useState("");

    const [homepageTagsConfig, setHomepageTagsConfig] = useState<{
        enabled: boolean;
        hiddenIds: number[];
        customOrder: number[];
        limit: number | "all";
        palette: "pastel" | "macaron" | "cyber" | "theme" | "mono";
        aliases: Record<number, string>;
    }>(() => {
        // 1. 优先读取服务端全局下发的权威配置 (访客、无痕、全网设备 100% 同步)
        try {
            const serverRaw = (siteConfig as any).homepageTagsConfig;
            if (serverRaw) {
                const parsed = typeof serverRaw === "string" ? JSON.parse(serverRaw) : serverRaw;
                if (parsed && typeof parsed === "object") {
                    return {
                        enabled: parsed.enabled !== false,
                        hiddenIds: parsed.hiddenIds || [],
                        customOrder: parsed.customOrder || [],
                        limit: parsed.limit ?? 8,
                        palette: parsed.palette || "pastel",
                        aliases: parsed.aliases || {},
                    };
                }
            }
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }

        // 2. 本地缓存兜底
        try {
            const saved = localStorage.getItem("rin_gallery_homepage_tags_config");
            if (saved) {
                const parsed = JSON.parse(saved);
                return {
                    enabled: parsed.enabled !== false,
                    hiddenIds: parsed.hiddenIds || [],
                    customOrder: parsed.customOrder || [],
                    limit: parsed.limit ?? 8,
                    palette: parsed.palette || "pastel",
                    aliases: parsed.aliases || {},
                };
            }
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
        return { enabled: true, hiddenIds: [], customOrder: [], limit: 8, palette: "pastel", aliases: {} };
    });

    // 当服务端配置动态下发或更新时，自动同步状态
    useEffect(() => {
        const serverRaw = (siteConfig as any).homepageTagsConfig;
        if (!serverRaw) return;
        try {
            const parsed = typeof serverRaw === "string" ? JSON.parse(serverRaw) : serverRaw;
            if (parsed && typeof parsed === "object") {
                setHomepageTagsConfig((prev) => ({
                    ...prev,
                    enabled: parsed.enabled !== false,
                    hiddenIds: parsed.hiddenIds || [],
                    customOrder: parsed.customOrder || [],
                    limit: parsed.limit ?? 8,
                    palette: parsed.palette || "pastel",
                    aliases: parsed.aliases || {},
                }));
            }
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    }, [(siteConfig as any).homepageTagsConfig]);

    const shuffleSeed = 0;

    const currentFeeds = feeds[listState] ?? { size: 0, data: [], hasNext: false };
    const currentFeedData = Array.isArray(currentFeeds.data) ? currentFeeds.data : [];

    const isCentered = siteConfig.galleryAlign !== "fluid";
    const paddingSide = Math.max(0, siteConfig.galleryPadding ?? 24);
    const gapSize = Math.max(12, siteConfig.galleryCardGap ?? 24);
    const isWideGallery = isCentered && (siteConfig.galleryColumns === "4" || siteConfig.galleryColumns === "5");

    const getColumnsClass = (cols: string) => {
        switch (cols) {
            case "2":
                return "columns-1 sm:columns-2";
            case "3":
                return "columns-1 sm:columns-2 lg:columns-3";
            case "4":
                return "columns-1 sm:columns-2 lg:columns-3 xl:columns-4";
            case "5":
                return "columns-1 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5";
            case "auto":
            default:
                return "columns-1 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-4";
        }
    };

    const getMainMaxWidth = () => {
        if (!isCentered) return "100%";
        switch (siteConfig.galleryColumns) {
            case "4":
                return "1820px";
            case "5":
                return "2200px";
            default:
                return undefined;
        }
    };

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
            const cached = sessionStorage.getItem("config");
            const parsed = cached ? JSON.parse(cached) : {};
            sessionStorage.setItem("config", JSON.stringify({ ...parsed, ...updates }));
            if (!profile?.permission) {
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
            const cached = sessionStorage.getItem("config");
            const parsed = cached ? JSON.parse(cached) : {};
            parsed["ai_summary.enabled"] = nextVal;
            sessionStorage.setItem("config", JSON.stringify(parsed));
            window.dispatchEvent(new Event("rin:config-updated"));
            if (profile?.permission) {
                await client.config.update("server", { "ai_summary.enabled": nextVal });
            }
        } catch (err) {
            console.error("Failed to toggle AI summary:", err);
        }
    };

    function fetchFeeds(type: FeedType, targetPage = 1, append = false) {
        const cacheKey = getFeedsCacheKey(type, limit);
        const hasCached = feedsMemoryCache.has(cacheKey);
        if (!append && !hasCached) {
            setStatus("loading");
        }
        client.feed
            .list({
                page: targetPage,
                limit,
                type,
            })
            .then(({ data }) => {
                if (data) {
                    setFeeds((prev) => {
                        const nextTypeData: FeedsData = {
                            size: data.size,
                            data: append ? [...prev[type].data, ...data.data] : data.data,
                            hasNext: data.hasNext,
                        };
                        feedsMemoryCache.set(cacheKey, nextTypeData);
                        return {
                            ...prev,
                            [type]: nextTypeData,
                        };
                    });
                }
            })
            .finally(() => {
                setStatus("idle");
            });
    }

    // Fetch popular tags for floating charms
    useEffect(() => {
        client.tag.list().then(({ data }) => {
            if (data && Array.isArray(data)) {
                setTags(data);
            }
        }).catch((err) => {
            console.warn("[FeedsPage] Failed to load tags:", err);
        });
    }, []);

    // 画廊首页全流（文章 + 便签）自由混排拖拽与持久化排序
    const [draggedStreamItem, setDraggedStreamItem] = useState<string | null>(null);
    const [dragOverStreamItem, setDragOverStreamItem] = useState<string | null>(null);
    const dragEndTimestampRef = useRef<number>(0);
    const [streamOrder, setStreamOrder] = useState<string[]>(() => {
        try {
            const saved = localStorage.getItem("rin_gallery_stream_order");
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
        return [];
    });

    const resetStreamOrder = () => {
        setStreamOrder([]);
        try {
            localStorage.removeItem("rin_gallery_stream_order");
            localStorage.removeItem("rin_atelier_notes_order");
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    };

    const getItemKey = (item: { type: "photo" | "note" | "deck"; data?: any; noteType?: any }) => {
        if (item.type === "photo") return `feed:${item.data.id}`;
        if (item.type === "note") return `note:${item.noteType}`;
        return "deck";
    };

    const handleStreamDrop = (targetKey: string, firstPageKeys: string[]) => {
        if (!draggedStreamItem || draggedStreamItem === targetKey) {
            setDraggedStreamItem(null);
            setDragOverStreamItem(null);
            return;
        }

        let effectiveKeys = [...firstPageKeys];
        const fromIdx = effectiveKeys.indexOf(draggedStreamItem);
        const toIdx = effectiveKeys.indexOf(targetKey);
        if (fromIdx !== -1 && toIdx !== -1) {
            const nextOrder = [...effectiveKeys];
            nextOrder.splice(fromIdx, 1);
            nextOrder.splice(toIdx, 0, draggedStreamItem);
            setStreamOrder(nextOrder);
            try {
                localStorage.setItem("rin_gallery_stream_order", JSON.stringify(nextOrder));
            } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
        }
        dragEndTimestampRef.current = Date.now();
        setDraggedStreamItem(null);
        setDragOverStreamItem(null);
    };

    const moveNoteStep = (targetType: string, direction: "prev" | "next", currentKeys: string[]) => {
        const targetKey = targetType.startsWith("note:") || targetType.startsWith("feed:") || targetType === "deck"
            ? targetType
            : `note:${targetType}`;
        const idx = currentKeys.indexOf(targetKey);
        if (idx === -1) return;
        const targetIdx = direction === "prev" ? Math.max(0, idx - 1) : Math.min(currentKeys.length - 1, idx + 1);
        if (targetIdx === idx) return;

        const nextOrder = [...currentKeys];
        const item = nextOrder.splice(idx, 1)[0];
        nextOrder.splice(targetIdx, 0, item);
        setStreamOrder(nextOrder);
        try {
            localStorage.setItem("rin_gallery_stream_order", JSON.stringify(nextOrder));
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    };

    // 快捷打开文章封面置换
    const openCoverModal = (feed: any) => {
        setEditingCoverFeed(feed);
        setFeedCoverUrl(feed.avatar || "");
    };

    const handleCoverFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            showAlert("请选择图片格式文件");
            return;
        }
        setIsUploadingFeedCover(true);
        try {
            const { data, error } = await client.storage.upload(file);
            if (error || !data?.url) {
                showAlert(typeof error === "string" ? error : (error?.value as string) || "图片上传失败");
            } else {
                setFeedCoverUrl(data.url);
            }
        } catch (err: any) {
            showAlert(err.message || "上传异常");
        } finally {
            setIsUploadingFeedCover(false);
            if (coverFileInputRef.current) coverFileInputRef.current.value = "";
        }
    };

    const handleSaveFeedCover = async () => {
        if (!editingCoverFeed) return;
        const finalUrl = feedCoverUrl.trim();
        if (!finalUrl) {
            showAlert("请输入封面图片链接或上传本地图片");
            return;
        }

        try {
            const { error } = await client.feed.setCover(editingCoverFeed.id, finalUrl);
            if (error) {
                showAlert(typeof error === "string" ? error : (error.value as string) || "更换封面失败");
            } else {
                setFeeds((prev) => ({
                    ...prev,
                    [listState]: {
                        ...prev[listState],
                        data: prev[listState].data.map((f) =>
                            f.id === editingCoverFeed.id ? { ...f, avatar: finalUrl } : f
                        ),
                    },
                }));
                emitToast(`文章 #${editingCoverFeed.id}「${editingCoverFeed.title}」封面已成功更换！`, "success");
                setEditingCoverFeed(null);
            }
        } catch (err: any) {
            showAlert(err.message || "更新封面异常");
        }
    };

    // 快捷打开便签前台就地设置
    const openNoteSettingsModal = (type: string) => {
        setEditingNoteType(type);
        if (type === "about") {
            setNoteTitle(siteConfig.name || "80hou");
            setNoteDesc(siteConfig.atelierAboutDesc || "");
            setNoteIcon(siteConfig.atelierAboutIcon || "ri-user-smile-line");
            setNoteStyle(siteConfig.atelierAboutStyle || "card");
            setNoteTextMode(siteConfig.atelierAboutTextMode || "hover");
            setNoteBg(siteConfig.atelierAboutBg || "");
            setNoteUrl(siteConfig.atelierAboutUrl || "/about");
            setNoteShow(siteConfig.atelierAboutShow !== false);
        } else if (type === "timeline") {
            setNoteTitle("岁月轨迹");
            setNoteDesc(siteConfig.atelierTimelineDesc || "");
            setNoteIcon(siteConfig.atelierTimelineIcon || "ri-time-line");
            setNoteStyle(siteConfig.atelierTimelineStyle || "card");
            setNoteTextMode(siteConfig.atelierTimelineTextMode || "hover");
            setNoteBg(siteConfig.atelierTimelineBg || "");
            setNoteUrl(siteConfig.atelierTimelineUrl || "/timeline");
            setNoteShow(siteConfig.atelierTimelineShow !== false);
        } else if (type === "moments") {
            setNoteTitle("朋友圈动态");
            setNoteDesc(siteConfig.atelierMomentsDesc || "");
            setNoteIcon(siteConfig.atelierMomentsIcon || "ri-chat-heart-line");
            setNoteStyle(siteConfig.atelierMomentsStyle || "card");
            setNoteTextMode(siteConfig.atelierMomentsTextMode || "hover");
            setNoteBg(siteConfig.atelierMomentsBg || "");
            setNoteUrl(siteConfig.atelierMomentsUrl || "/moments");
            setNoteShow(siteConfig.atelierMomentsShow !== false);
        } else if (type === "friends") {
            setNoteTitle("星廊");
            setNoteDesc(siteConfig.atelierFriendsDesc || "");
            setNoteIcon(siteConfig.atelierFriendsIcon || "ri-planet-line");
            setNoteStyle(siteConfig.atelierFriendsStyle || "card");
            setNoteTextMode(siteConfig.atelierFriendsTextMode || "hover");
            setNoteBg(siteConfig.atelierFriendsBg || "");
            setNoteUrl(siteConfig.atelierFriendsUrl || "/friends");
            setNoteShow(siteConfig.atelierFriendsShow !== false);
        } else if (type === "search") {
            setNoteTitle("随心探索");
            setNoteDesc(siteConfig.atelierSearchDesc || "");
            setNoteIcon(siteConfig.atelierSearchIcon || "ri-search-line");
            setNoteStyle(siteConfig.atelierSearchStyle || "card");
            setNoteTextMode(siteConfig.atelierSearchTextMode || "hover");
            setNoteBg(siteConfig.atelierSearchBg || "");
            setNoteUrl(siteConfig.atelierSearchUrl || "/search");
            setNoteShow(siteConfig.atelierSearchShow !== false);
        } else if (type === "deck") {
            setNoteTitle("影集");
            setNoteDesc(siteConfig.atelierDeckDesc || "");
            setNoteIcon(siteConfig.atelierDeckIcon || "ri-camera-lens-line");
            setNoteStyle("card");
            setNoteTextMode(siteConfig.atelierDeckTextMode || "hover");
            setNoteBg(siteConfig.atelierDeckBg || "");
            setNoteUrl(siteConfig.atelierDeckUrl || "/gallery");
            setNoteShow(siteConfig.atelierDeckShow !== false);
        }
    };

    const handleNoteBgFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("image/")) {
            showAlert("请选择图片格式文件");
            return;
        }
        setIsUploadingNoteBg(true);
        try {
            const { data, error } = await client.storage.upload(file);
            if (error || !data?.url) {
                showAlert(typeof error === "string" ? error : (error?.value as string) || "图片上传失败");
            } else {
                setNoteBg(data.url);
            }
        } catch (err: any) {
            showAlert(err.message || "上传异常");
        } finally {
            setIsUploadingNoteBg(false);
            if (noteBgFileInputRef.current) noteBgFileInputRef.current.value = "";
        }
    };

    const handleSaveNoteSettings = async () => {
        if (!editingNoteType) return;
        setIsSavingNote(true);
        const updates: Record<string, any> = {};

        if (editingNoteType === "about") {
            updates["atelier.about_desc"] = noteDesc;
            updates["atelier.about_icon"] = noteIcon;
            updates["atelier.about_style"] = noteStyle;
            updates["atelier.about_text_mode"] = noteTextMode;
            updates["atelier.about_bg"] = noteBg;
            updates["atelier.about_url"] = noteUrl;
            updates["atelier.about_show"] = noteShow;
        } else if (editingNoteType === "timeline") {
            updates["atelier.timeline_desc"] = noteDesc;
            updates["atelier.timeline_icon"] = noteIcon;
            updates["atelier.timeline_style"] = noteStyle;
            updates["atelier.timeline_text_mode"] = noteTextMode;
            updates["atelier.timeline_bg"] = noteBg;
            updates["atelier.timeline_url"] = noteUrl;
            updates["atelier.timeline_show"] = noteShow;
        } else if (editingNoteType === "moments") {
            updates["atelier.moments_desc"] = noteDesc;
            updates["atelier.moments_icon"] = noteIcon;
            updates["atelier.moments_style"] = noteStyle;
            updates["atelier.moments_text_mode"] = noteTextMode;
            updates["atelier.moments_bg"] = noteBg;
            updates["atelier.moments_url"] = noteUrl;
            updates["atelier.moments_show"] = noteShow;
        } else if (editingNoteType === "friends") {
            updates["atelier.friends_desc"] = noteDesc;
            updates["atelier.friends_icon"] = noteIcon;
            updates["atelier.friends_style"] = noteStyle;
            updates["atelier.friends_text_mode"] = noteTextMode;
            updates["atelier.friends_bg"] = noteBg;
            updates["atelier.friends_url"] = noteUrl;
            updates["atelier.friends_show"] = noteShow;
        } else if (editingNoteType === "search") {
            updates["atelier.search_desc"] = noteDesc;
            updates["atelier.search_icon"] = noteIcon;
            updates["atelier.search_style"] = noteStyle;
            updates["atelier.search_text_mode"] = noteTextMode;
            updates["atelier.search_bg"] = noteBg;
            updates["atelier.search_url"] = noteUrl;
            updates["atelier.search_show"] = noteShow;
        } else if (editingNoteType === "deck") {
            updates["atelier.deck_desc"] = noteDesc;
            updates["atelier.deck_icon"] = noteIcon;
            updates["atelier.deck_text_mode"] = noteTextMode;
            updates["atelier.deck_bg"] = noteBg;
            updates["atelier.deck_url"] = noteUrl;
            updates["atelier.deck_show"] = noteShow;
        }

        try {
            const cached = sessionStorage.getItem("config");
            const parsed = cached ? JSON.parse(cached) : {};
            sessionStorage.setItem("config", JSON.stringify({ ...parsed, ...updates }));
            window.dispatchEvent(new Event("rin:config-updated"));
            await client.config.update("client", updates);
            setEditingNoteType(null);
        } catch (e: any) {
            showAlert(e.message || "保存失败");
        } finally {
            setIsSavingNote(false);
        }
    };

    const updateTagsConfig = (updates: Partial<typeof homepageTagsConfig>) => {
        const next = { ...homepageTagsConfig, ...updates };
        setHomepageTagsConfig(next);
        try {
            localStorage.setItem("rin_gallery_homepage_tags_config", JSON.stringify(next));
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }

        // 持久化到服务端全局配置中心，确保访客端、无痕模式 100% 同步！
        try {
            const cached = sessionStorage.getItem("config");
            const parsed = cached ? JSON.parse(cached) : {};
            parsed["gallery.homepage_tags_config"] = JSON.stringify(next);
            sessionStorage.setItem("config", JSON.stringify(parsed));
            window.dispatchEvent(new Event("rin:config-updated"));
            void client.config.update("client", {
                "gallery.homepage_tags_config": JSON.stringify(next),
            });
        } catch (e) {
            console.error("Failed to persist homepage tags config:", e);
        }
    };

    const getTagColorClass = (index: number) => {
        const p = homepageTagsConfig.palette || "pastel";
        if (p === "theme") {
            return "bg-theme/10 text-theme border-theme/20 hover:bg-theme/20";
        }
        if (p === "mono") {
            return "bg-ink/[0.05] text-ink border-hairline hover:border-theme";
        }
        if (p === "macaron") {
            const macaron = [
                "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900",
                "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900",
                "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900",
                "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900",
                "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900",
            ];
            return macaron[index % macaron.length];
        }
        if (p === "cyber") {
            const cyber = [
                "bg-fuchsia-500/10 text-fuchsia-600 border-fuchsia-500/30 dark:bg-fuchsia-950/50 dark:text-fuchsia-300 shadow-sm",
                "bg-cyan-500/10 text-cyan-600 border-cyan-500/30 dark:bg-cyan-950/50 dark:text-cyan-300 shadow-sm",
                "bg-lime-500/10 text-lime-600 border-lime-500/30 dark:bg-lime-950/50 dark:text-lime-300 shadow-sm",
                "bg-pink-500/10 text-pink-600 border-pink-500/30 dark:bg-pink-950/50 dark:text-pink-300 shadow-sm",
            ];
            return cyber[index % cyber.length];
        }
        // "pastel" (清亮晶透书签色)
        const pastel = [
            "bg-sky-50/90 text-sky-700 border-sky-200/80 dark:bg-sky-950/45 dark:text-sky-300 dark:border-sky-800/50",
            "bg-rose-50/90 text-rose-600 border-rose-200/80 dark:bg-rose-950/45 dark:text-rose-300 dark:border-rose-800/50",
            "bg-emerald-50/90 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/45 dark:text-emerald-300 dark:border-emerald-800/50",
            "bg-violet-50/90 text-violet-700 border-violet-200/80 dark:bg-violet-950/45 dark:text-violet-300 dark:border-violet-800/50",
            "bg-amber-50/90 text-amber-700 border-amber-200/80 dark:bg-amber-950/45 dark:text-amber-300 dark:border-amber-800/50",
        ];
        return pastel[index % pastel.length];
    };

    const tagOrderList = useMemo(() => {
        const currentIds = (tags || []).map((t) => t.id);
        const orderList = homepageTagsConfig.customOrder.length > 0 ? [...homepageTagsConfig.customOrder] : [...currentIds];
        currentIds.forEach((id) => {
            if (!orderList.includes(id)) orderList.push(id);
        });
        return orderList;
    }, [tags, homepageTagsConfig.customOrder]);

    const orderedTagObjects = useMemo(() => {
        return tagOrderList
            .map((id) => (tags || []).find((t) => t.id === id))
            .filter(Boolean) as { id: number; name: string }[];
    }, [tagOrderList, tags]);

    const displayTags = useMemo(() => {
        if (homepageTagsConfig.enabled === false || homepageTagsConfig.limit === 0) return [];
        if (!tags || tags.length === 0) return [];
        let list = orderedTagObjects.filter((t) => !homepageTagsConfig.hiddenIds.includes(t.id));
        if (list.length === 0) return [];
        const limitCount = homepageTagsConfig.limit === "all" ? list.length : (homepageTagsConfig.limit || 8);
        return list.slice(0, limitCount);
    }, [homepageTagsConfig.enabled, homepageTagsConfig.limit, tags, orderedTagObjects, homepageTagsConfig.hiddenIds]);

    // 核心排序：输入目标数字直接调序，被替换的位置项依次自动顺延下移
    const handleMoveTagToIndex = (fromIndex: number, targetNumStr: string) => {
        const targetNum = parseInt(targetNumStr.trim(), 10);
        if (isNaN(targetNum) || targetNum < 1) return;
        const targetIdx = Math.min(tagOrderList.length, targetNum) - 1;
        if (targetIdx === fromIndex) return;

        const nextOrder = [...tagOrderList];
        const [moved] = nextOrder.splice(fromIndex, 1);
        nextOrder.splice(targetIdx, 0, moved);
        updateTagsConfig({ customOrder: nextOrder });
    };

    // 首页展示数量预设
    const handleSelectTagLimit = (val: number | "all") => {
        if (val === 0) {
            updateTagsConfig({ enabled: false, limit: 0, hiddenIds: [...tagOrderList] });
            return;
        }
        if (val === "all") {
            updateTagsConfig({ enabled: true, limit: "all", hiddenIds: [] });
            return;
        }
        const targetCount = Math.max(1, Math.min(val, orderedTagObjects.length));
        const keepIds = new Set(orderedTagObjects.slice(0, targetCount).map((t) => t.id));
        const nextHidden = orderedTagObjects.filter((t) => !keepIds.has(t.id)).map((t) => t.id);
        updateTagsConfig({ enabled: true, limit: val, hiddenIds: nextHidden });
    };

    // 历史缓存自动纠偏自愈：若本地 localStorage 残留了历史旧版本的 3 个开启脏数据，自动按当前 limit 校准
    useEffect(() => {
        if (!orderedTagObjects || orderedTagObjects.length === 0) return;
        const currentLimit = homepageTagsConfig.limit;
        if (typeof currentLimit === "number") {
            const enabledCount = orderedTagObjects.filter((t) => !homepageTagsConfig.hiddenIds.includes(t.id)).length;
            if (enabledCount === 3 && currentLimit !== 3) {
                const keepIds = new Set(orderedTagObjects.slice(0, currentLimit).map((t) => t.id));
                const newHidden = orderedTagObjects.filter((t) => !keepIds.has(t.id)).map((t) => t.id);
                updateTagsConfig({ hiddenIds: newHidden });
            }
        }
    }, [orderedTagObjects.length]);

    // 全选/全开：所有标签开启展示
    const handleSelectAllTags = () => {
        updateTagsConfig({ enabled: true, hiddenIds: [] });
    };

    // 反选：已开启的关闭，已关闭的开启
    const handleInvertTagsVisibility = () => {
        const currentHidden = new Set(homepageTagsConfig.hiddenIds);
        const nextHidden = tagOrderList.filter((id) => !currentHidden.has(id));
        updateTagsConfig({ hiddenIds: nextHidden });
    };

    // 全关：关闭所有标签展示
    const handleDisableAllTags = () => {
        updateTagsConfig({ enabled: false, hiddenIds: [...tagOrderList] });
    };

    const handleToggleTagVisibility = (tagId: number) => {
        const nextHidden = homepageTagsConfig.hiddenIds.includes(tagId)
            ? homepageTagsConfig.hiddenIds.filter((id) => id !== tagId)
            : [...homepageTagsConfig.hiddenIds, tagId];
        updateTagsConfig({ hiddenIds: nextHidden });
    };

    const handleMoveTagStep = (tagId: number, direction: "up" | "down", currentList: number[]) => {
        const orderList = homepageTagsConfig.customOrder.length > 0
            ? [...homepageTagsConfig.customOrder]
            : [...currentList];

        currentList.forEach((id) => {
            if (!orderList.includes(id)) orderList.push(id);
        });

        const idx = orderList.indexOf(tagId);
        if (idx === -1) return;
        const targetIdx = direction === "up" ? Math.max(0, idx - 1) : Math.min(orderList.length - 1, idx + 1);
        if (targetIdx === idx) return;

        const nextOrder = [...orderList];
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(targetIdx, 0, moved);
        updateTagsConfig({ customOrder: nextOrder });
    };

    const handleTagRowDrop = (targetId: number, orderedIds: number[]) => {
        if (!draggedTagId || draggedTagId === targetId) {
            setDraggedTagId(null);
            setDragOverTagId(null);
            return;
        }
        const currentList = [...orderedIds];
        const fromIdx = currentList.indexOf(draggedTagId);
        const toIdx = currentList.indexOf(targetId);
        if (fromIdx !== -1 && toIdx !== -1) {
            const nextOrder = [...currentList];
            nextOrder.splice(fromIdx, 1);
            nextOrder.splice(toIdx, 0, draggedTagId);
            updateTagsConfig({ customOrder: nextOrder });
        }
        setDraggedTagId(null);
        setDragOverTagId(null);
    };

    const handleResetTagsConfig = () => {
        const resetVal = { enabled: true, hiddenIds: [], customOrder: [], limit: 8, palette: "pastel" as const, aliases: {} };
        setHomepageTagsConfig(resetVal);
        try {
            localStorage.removeItem("rin_gallery_homepage_tags_config");
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    };

    const handleToggleTop = async (feedId: number, nextTop: number) => {
        try {
            await client.feed.setTop(feedId, nextTop);
            fetchFeeds(listState, 1, false);
        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
    };

    useEffect(() => {
        const type = (query.get("type") as FeedType) || "normal";
        if (type !== listState) {
            _setListState(type);
        }
        fetchFeeds(type, 1, false);
    }, [query.get("type")]);

    const interleavedItems = useMemo(() => {
        const items: Array<{ type: "photo" | "note" | "deck"; data?: any; noteType?: any }> = [];
        const allNoteTypes: Array<{ id: "about" | "timeline" | "moments" | "friends" | "search"; show: boolean }> = [
            { id: "about", show: siteConfig.atelierAboutShow !== false },
            { id: "timeline", show: siteConfig.atelierTimelineShow !== false },
            { id: "moments", show: siteConfig.atelierMomentsShow !== false },
            { id: "friends", show: siteConfig.atelierFriendsShow !== false },
            { id: "search", show: siteConfig.atelierSearchShow !== false },
        ];

        // 仅筛选出用户在后台设置为【在画廊首页展示】的便签！
        const activeNoteTypes = allNoteTypes.filter((n) => n.show).map((n) => n.id);

        // 仅在 normal 模式展示便签；非 normal 模式（草稿/未列出）100% 纯文章展示
        if (listState !== "normal" || currentFeedData.length === 0) {
            return currentFeedData.map((feed) => ({ type: "photo" as const, data: feed }));
        }

        // 核心边界：以第一页上限为分界线，无论后续加载更多追加了多少篇，便签坚决只排在第一页！
        const firstPageLimit = Math.max(1, siteConfig.pageSize || 12);
        const firstPageFeeds = currentFeedData.slice(0, firstPageLimit);
        const subsequentFeeds = currentFeedData.slice(firstPageLimit);

        const layoutMode = siteConfig.atelierNotesLayout || "grid";

        let orderedNotes = [...activeNoteTypes];
        if (layoutMode === "random") {
            orderedNotes = orderedNotes.sort(() => Math.sin(firstPageFeeds.length) - 0.5);
        }

        let noteIdx = 0;
        const totalNotes = orderedNotes.length;

        // 计算便签在首屏文章间的默认插入槽位索引
        const insertionSlots = new Set<number>();
        if (firstPageFeeds.length <= 2) {
            insertionSlots.add(0);
            insertionSlots.add(1);
        } else if (layoutMode === "grid") {
            // 九宫格分布：均衡挑选首屏文章前段、中段、后段槽位
            const step = Math.max(1, Math.floor(firstPageFeeds.length / (totalNotes + 1)));
            for (let i = 1; i <= totalNotes; i++) {
                insertionSlots.add(Math.min(firstPageFeeds.length - 1, i * step));
            }
        } else {
            [1, 4, 7, 11, 15].forEach((slot) => {
                if (slot < firstPageFeeds.length) insertionSlots.add(slot);
            });
        }

        const rawFirstPageItems: Array<{ type: "photo" | "note" | "deck"; data?: any; noteType?: any }> = [];

        // 将首屏文章与便签交错混合
        firstPageFeeds.forEach((feed, i) => {
            rawFirstPageItems.push({ type: "photo", data: feed });
            if (insertionSlots.has(i) && noteIdx < totalNotes) {
                rawFirstPageItems.push({ type: "note", noteType: orderedNotes[noteIdx] });
                noteIdx++;
            }
        });

        // 如果首屏文章太少没放完所有便签，在首屏末尾一次性补充完毕
        while (noteIdx < totalNotes) {
            rawFirstPageItems.push({ type: "note", noteType: orderedNotes[noteIdx] });
            noteIdx++;
        }

        // 记忆翻动卡片（仅当后台开启展示时，在首屏末尾呈现一次）
        if (siteConfig.atelierDeckShow !== false) {
            rawFirstPageItems.push({ type: "deck" });
        }

        // 如果开启了自定义全局混排（支持文章与便签跨界自由拖拽重排）
        if (streamOrder.length > 0) {
            rawFirstPageItems.sort((a, b) => {
                const keyA = getItemKey(a);
                const keyB = getItemKey(b);
                const idxA = streamOrder.indexOf(keyA);
                const idxB = streamOrder.indexOf(keyB);
                if (idxA === -1 && idxB === -1) return 0;
                if (idxA === -1) return 1;
                if (idxB === -1) return -1;
                return idxA - idxB;
            });
        }

        items.push(...rawFirstPageItems);

        // 第一页之后（翻页/加载更多追加进来的所有文章）：100% 纯照片文章卡片，绝无任何便签污染！
        subsequentFeeds.forEach((feed) => {
            items.push({ type: "photo", data: feed });
        });

        return items;
    }, [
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
    ]);

    return (
        <>
            <Helmet>
                <title>{`${siteConfig.name} - ${siteConfig.description || "随性画廊工坊"}`}</title>
                <meta property="og:site_name" content={siteName} />
                <meta property="og:title" content={siteConfig.name} />
                <meta property="og:image" content={siteConfig.avatar} />
                <meta property="og:type" content="website" />
                <meta property="og:url" content={document.URL} />
            </Helmet>

            <main
                style={
                    isCentered && !isWideGallery
                        ? undefined
                        : ({
                              ["--gallery-padding" as any]: `${paddingSide}px`,
                              maxWidth: getMainMaxWidth(),
                          } as React.CSSProperties)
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
                                <i className="ri-sparkling-2-line text-xs" />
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
                                    <i className="ri-price-tag-3-line text-xs text-theme" />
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
                                    <i className="ri-restart-line text-xs" />
                                    <span>{t("notes.reset_order", { defaultValue: "恢复默认排序" })}</span>
                                </button>
                            ) : null}

                            {profile?.permission ? (
                                <div className="inline-flex items-center rounded-lg border border-hairline/70 bg-ink/[0.05] p-0.5 text-xs shrink-0 max-w-full">
                                    <Link
                                        href="/?type=normal"
                                        className={`rounded-md px-2.5 py-1 transition-all whitespace-nowrap shrink-0 ${
                                            listState === "normal"
                                                ? "bg-surface text-ink font-semibold shadow-sm ring-1 ring-hairline/60"
                                                : "font-medium text-ink-muted hover:text-ink"
                                        }`}
                                    >
                                        {t("article.title")}
                                    </Link>
                                    <Link
                                        href="/?type=draft"
                                        className={`rounded-md px-2.5 py-1 transition-all whitespace-nowrap shrink-0 ${
                                            listState === "draft"
                                                ? "bg-surface text-ink font-semibold shadow-sm ring-1 ring-hairline/60"
                                                : "font-medium text-ink-muted hover:text-ink"
                                        }`}
                                    >
                                        {t("draft_bin")}
                                    </Link>
                                    <Link
                                        href="/?type=unlisted"
                                        className={`rounded-md px-2.5 py-1 transition-all whitespace-nowrap shrink-0 ${
                                            listState === "unlisted"
                                                ? "bg-surface text-ink font-semibold shadow-sm ring-1 ring-hairline/60"
                                                : "font-medium text-ink-muted hover:text-ink"
                                        }`}
                                    >
                                        {t("unlisted")}
                                    </Link>
                                </div>
                            ) : null}
                        </div>
                    }
                />

                {/* 莫兰迪哑光标签快捷索引行 */}
                {displayTags.length > 0 && listState === "normal" ? (
                    <div className="flex flex-wrap items-center gap-2 my-4 select-none ani-show">
                        {displayTags.map((tag) => {
                            const tagData = (tags || []).find((t: any) => t.id === tag.id) as any;
                            const isSingleArticle = tagData?.feeds === 1 && Boolean(tagData?.singleFeedId);
                            const targetHref = isSingleArticle
                                ? `/feed/${tagData.singleFeedId}`
                                : `/hashtag/${encodeURIComponent(tag.name)}`;
                            const tagDisplayName = homepageTagsConfig.aliases?.[tag.id] || tag.name;
                            const tagTheme = getTagColorTheme(tag.name);
                            return (
                                <Link
                                    key={tag.id}
                                    href={targetHref}
                                    className={`me-tag ${tagTheme.meTagClass} whitespace-nowrap shrink-0`}
                                    title={isSingleArticle ? `独家文章，点击直达正文` : `浏览 ${tag.name} 标签聚合`}
                                >
                                    {tagDisplayName}
                                </Link>
                            );
                        })}
                    </div>
                ) : null}

                {/* Main Atelier Canvas: Staggered, Organic Columns with Large Posters */}
                {status === "loading" && currentFeedData.length === 0 ? (
                    currentVariant === "compact" ? (
                        <div
                            data-content-zone="true"
                            data-skeleton-variant="compact"
                            className="w-full"
                        >
                            <div className="w-full max-w-4xl mx-auto divide-y divide-hairline">
                                {[1, 2, 3, 4, 5, 6].map((i) => (
                                    <div key={i} className="px-3 sm:px-4 py-5 animate-pulse">
                                        <div className="h-6 w-2/3 max-w-md rounded bg-elevated" />
                                        <div className="h-4 w-full max-w-xl rounded bg-elevated mt-2.5" />
                                        <div className="mt-3.5 flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5">
                                                <div className="h-5 w-14 rounded-full bg-elevated" />
                                                <div className="h-5 w-16 rounded-full bg-elevated" />
                                            </div>
                                            <div className="h-4 w-24 rounded bg-elevated" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : currentVariant === "editorial" ? (
                        <div
                            data-content-zone="true"
                            data-skeleton-variant="editorial"
                            className="w-full"
                        >
                            <div className="w-full max-w-5xl mx-auto divide-y divide-hairline">
                                {[1, 2, 3, 4, 5].map((i) => (
                                    <div
                                        key={i}
                                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 sm:gap-8 px-3 sm:px-4 py-6 sm:py-7 animate-pulse"
                                    >
                                        <div className="flex-1 min-w-0 flex flex-col gap-2.5">
                                            <div className="h-6 w-3/4 max-w-md rounded bg-elevated" />
                                            <div className="h-4 w-full rounded bg-elevated" />
                                            <div className="h-4 w-4/5 rounded bg-elevated" />
                                            <div className="mt-2 flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5">
                                                    <div className="h-5 w-14 rounded-full bg-elevated" />
                                                    <div className="h-5 w-16 rounded-full bg-elevated" />
                                                </div>
                                                <div className="h-4 w-24 rounded bg-elevated" />
                                            </div>
                                        </div>
                                        <div className="w-full sm:w-52 md:w-64 shrink-0 aspect-[16/10] rounded-xl bg-elevated" />
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div
                            data-skeleton-variant="default"
                            style={{ columnGap: `${gapSize}px` }}
                            className={`${getColumnsClass(siteConfig.galleryColumns)} space-y-6`}
                        >
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                                <div
                                    key={i}
                                    className="break-inside-avoid rounded-2xl border border-hairline bg-surface p-3 animate-pulse"
                                >
                                    <div className="h-72 w-full rounded-xl bg-elevated mb-2" />
                                    <div className="h-4 w-1/3 rounded bg-elevated" />
                                </div>
                            ))}
                        </div>
                    )
                ) : currentFeedData.length === 0 ? (
                    <EmptyFeedsState listState={listState} canWrite={Boolean(profile?.permission)} />
                ) : (
                    <div
                        data-content-zone={
                            currentVariant === "compact" || currentVariant === "editorial"
                                ? "true"
                                : undefined
                        }
                        style={
                            currentVariant === "default"
                                ? { columnGap: `${gapSize}px` }
                                : undefined
                        }
                        className={`${
                            currentVariant === "compact" || currentVariant === "editorial"
                                ? "w-full"
                                : `${getColumnsClass(siteConfig.galleryColumns)} space-y-5`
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
                            const currentFirstPageKeys = interleavedItems.map(getItemKey);

                            if (item.type === "photo") {
                                const itemK = `feed:${item.data.id}`;
                                return (
                                    <AtelierPhotoCard
                                        key={item.data.id}
                                        feed={item.data}
                                        index={idx}
                                        tiltOffset={shuffleSeed}
                                        canManage={Boolean(profile?.permission)}
                                        draggable={canDragCards}
                                        isDragging={draggedStreamItem === itemK}
                                        isDragOver={dragOverStreamItem === itemK}
                                        onDragStart={(e) => {
                                            e.dataTransfer.setData("text/plain", itemK);
                                            setDraggedStreamItem(itemK);
                                        }}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            if (dragOverStreamItem !== itemK) setDragOverStreamItem(itemK);
                                        }}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            handleStreamDrop(itemK, currentFirstPageKeys);
                                        }}
                                        onDragEnd={() => {
                                            setDraggedStreamItem(null);
                                            setDragOverStreamItem(null);
                                        }}
                                        onToggleTop={handleToggleTop}
                                        onEditCover={openCoverModal}
                                        onMoveStep={(k, dir) => moveNoteStep(k, dir, currentFirstPageKeys)}
                                        onOpenAccessModal={(f) => setAccessModalFeed({ id: f.id, title: f.title })}
                                        dragDropTimestampRef={dragEndTimestampRef}
                                    />
                                );
                            }

                            if (item.type === "note") {
                                const itemK = `note:${item.noteType}`;
                                return (
                                    <StickyNoteItem
                                        key={`note-${item.noteType}-${idx}`}
                                        type={item.noteType}
                                        siteConfig={siteConfig}
                                        canManage={Boolean(profile?.permission)}
                                        draggable={canDragCards}
                                        isDragging={draggedStreamItem === itemK}
                                        isDragOver={dragOverStreamItem === itemK}
                                        onMoveStep={(nt, dir) => moveNoteStep(nt, dir, currentFirstPageKeys)}
                                        onEditNote={(nt) => openNoteSettingsModal(nt)}
                                        onDragStart={(e) => {
                                            e.dataTransfer.setData("text/plain", itemK);
                                            setDraggedStreamItem(itemK);
                                        }}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            if (dragOverStreamItem !== itemK) setDragOverStreamItem(itemK);
                                        }}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            handleStreamDrop(itemK, currentFirstPageKeys);
                                        }}
                                        onDragEnd={() => {
                                            setDraggedStreamItem(null);
                                            setDragOverStreamItem(null);
                                        }}
                                    />
                                );
                            }

                            return (
                                <NextDeckFlipCard
                                    key="next-deck-card"
                                    totalCount={currentFeeds.size}
                                    siteConfig={siteConfig}
                                    canManage={Boolean(profile?.permission)}
                                    onEditDeck={() => openNoteSettingsModal("deck")}
                                />
                            );
                        })}
                        </div>
                    </div>
                )}

                {/* 加载更多 / 浏览更多相片 */}
                {currentFeeds.hasNext && (
                    <div className="flex justify-center items-center py-8 w-full">
                        <button
                            type="button"
                            onClick={() => {
                                const nextPage = Math.floor(currentFeedData.length / limit) + 1;
                                fetchFeeds(listState, nextPage, true);
                            }}
                            className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-6 py-2.5 text-xs font-bold text-ink shadow-sm hover:border-theme hover:text-theme hover:scale-105 active:scale-95 transition-all select-none whitespace-nowrap shrink-0 cursor-pointer"
                        >
                            <i className="ri-arrow-down-line text-theme text-sm" />
                            <span>浏览下一页画廊相片</span>
                        </button>
                    </div>
                )}
            </main>

            {/* 1. 快捷更换文章封面 Modal (前台就地直接置换，不跳后台) */}
            {editingCoverFeed && (
                <Modal
                    isOpen={!!editingCoverFeed}
                    onRequestClose={() => !isUploadingFeedCover && setEditingCoverFeed(null)}
                    contentLabel="快捷更换文章封面"
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-surface text-ink border border-hairline rounded-2xl shadow-2xl"
                >
                    <div className="flex flex-col gap-4 text-xs">
                        <div className="flex items-center justify-between pb-2 border-b border-hairline/70">
                            <div>
                                <h3 className="text-sm font-bold text-ink">快捷更换文章封面</h3>
                                <p className="text-xs text-ink-muted truncate max-w-xs mt-0.5">
                                    #{editingCoverFeed.id} {editingCoverFeed.title || "无标题文章"}
                                </p>
                            </div>
                            <button
                                onClick={() => setEditingCoverFeed(null)}
                                disabled={isUploadingFeedCover}
                                className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
                            >
                                <i className="ri-close-line text-lg" />
                            </button>
                        </div>

                        {/* 封面实时预览区 */}
                        <div className="flex flex-col items-center justify-center p-3 rounded-xl border border-dashed border-hairline bg-canvas/70">
                            {feedCoverUrl.trim() ? (
                                <div className="relative h-36 w-full rounded-lg overflow-hidden group/img">
                                    <img
                                        src={feedCoverUrl}
                                        alt="cover preview"
                                        className="h-full w-full object-cover rounded-lg shadow-inner"
                                    />
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition flex items-center justify-center">
                                        <span className="text-white text-xs font-bold">封面实时预览</span>
                                    </div>
                                </div>
                            ) : (
                                <div className="py-8 flex flex-col items-center justify-center text-ink-muted">
                                    <i className="ri-image-line text-3xl mb-1 opacity-40" />
                                    <span>暂无封面，请输入网络链接或选择媒体图片</span>
                                </div>
                            )}
                        </div>

                        {/* 图片链接输入与来源选择 */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-bold text-ink">
                                封面图片地址 (URL)
                            </label>
                            <div className="flex flex-wrap sm:flex-nowrap gap-2">
                                <input
                                    type="text"
                                    value={feedCoverUrl}
                                    onChange={(e) => setFeedCoverUrl(e.target.value)}
                                    placeholder="https://example.com/cover.jpg"
                                    className="flex-1 min-w-0 rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme"
                                />
                                <button
                                    type="button"
                                    onClick={() => setIsR2CoverPickerOpen(true)}
                                    disabled={isUploadingFeedCover}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                                    title="从 Cloudflare R2 存储桶中点选已有相册图片"
                                >
                                    <i className="ri-folder-image-line" />
                                    <span>R2 相册</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => coverFileInputRef.current?.click()}
                                    disabled={isUploadingFeedCover}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-hairline bg-canvas hover:border-theme/40 text-ink text-xs font-semibold shrink-0 transition cursor-pointer"
                                >
                                    {isUploadingFeedCover ? (
                                        <i className="ri-loader-4-line animate-spin text-sm" />
                                    ) : (
                                        <i className="ri-upload-cloud-line text-sm" />
                                    )}
                                </button>
                                <input
                                    ref={coverFileInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleCoverFileSelected}
                                    className="hidden"
                                />
                            </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline/70">
                            <button
                                type="button"
                                onClick={() => setEditingCoverFeed(null)}
                                disabled={isUploadingFeedCover}
                                className="px-3.5 py-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas font-semibold cursor-pointer"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={handleSaveFeedCover}
                                disabled={isUploadingFeedCover || !feedCoverUrl.trim()}
                                className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition cursor-pointer"
                            >
                                更新封面
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            {/* 2. 便签专属排版与内容前台就地设置 Modal (图6) */}
            {editingNoteType && (
                <Modal
                    isOpen={!!editingNoteType}
                    onRequestClose={() => !isSavingNote && setEditingNoteType(null)}
                    contentLabel={`便签设置 · ${noteTitle}`}
                    panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-lg w-full bg-surface text-ink border border-hairline rounded-2xl shadow-2xl"
                >
                    <div className="flex flex-col gap-4 text-xs">
                        <div className="flex items-center justify-between pb-2 border-b border-hairline/70">
                            <div className="flex items-center gap-2">
                                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-base shadow-sm">
                                    <i className="ri-equalizer-line" />
                                </span>
                                <div>
                                    <h3 className="text-sm font-bold text-ink">便签专属排版与内容设置 · {noteTitle}</h3>
                                    <p className="text-xs text-ink-muted">在前台就地修改便签的文案、形态、背景与跳转链接</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setEditingNoteType(null)}
                                disabled={isSavingNote}
                                className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
                            >
                                <i className="ri-close-line text-lg" />
                            </button>
                        </div>

                        {/* 首页展示开关 */}
                        <div className="p-3 rounded-xl border border-hairline/70 bg-canvas/50 flex items-center justify-between">
                            <div>
                                <span className="font-bold text-xs text-ink block">在画廊首页展示此便签</span>
                                <span className="text-xs text-ink-muted">开启后此便签将在首页首屏相纸流中呈现</span>
                            </div>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={noteShow}
                                onClick={() => setNoteShow(!noteShow)}
                                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                                    noteShow ? "bg-theme" : "bg-ink/20"
                                }`}
                            >
                                <span className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition transform mt-1 ${
                                    noteShow ? "translate-x-6" : "translate-x-1"
                                }`} />
                            </button>
                        </div>

                        {/* 视觉形态选择 (除 deck 外均可三段切换) */}
                        {editingNoteType !== "deck" && (
                            <div className="space-y-1.5">
                                <label className="text-[13px] font-bold text-ink">
                                    便签视觉形态
                                </label>
                                <div className="grid grid-cols-3 gap-2">
                                    {[
                                        { id: "card", label: "经典长条", icon: "ri-postcard-line", desc: "拍立得长纸质感" },
                                        { id: "circle", label: "精致小圆盘", icon: "ri-record-circle-line", desc: "立体微光徽章" },
                                        { id: "capsule", label: "极简小胶囊", icon: "ri-capsule-line", desc: "单行圆角药丸" },
                                    ].map((v) => (
                                        <button
                                            key={v.id}
                                            type="button"
                                            onClick={() => setNoteStyle(v.id)}
                                            className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition select-none cursor-pointer ${
                                                noteStyle === v.id
                                                    ? "border-theme bg-theme/10 ring-1 ring-theme/30 text-theme font-bold shadow-sm"
                                                    : "border-hairline bg-canvas/40 hover:bg-canvas text-ink-muted hover:text-ink"
                                            }`}
                                        >
                                            <i className={`${v.icon} text-base mb-0.5`} />
                                            <span className="text-xs">{v.label}</span>
                                            <span className="text-xs text-ink-muted">{v.desc}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* 在全流中的排列位置（支持跨文章自由位移与直接对调） */}
                        <div className="p-3 rounded-xl border border-hairline/70 bg-canvas/50 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                            <div className="min-w-0">
                                <span className="font-bold text-xs text-ink block">在画廊相纸流中的槽位次序</span>
                                <span className="text-xs text-ink-muted block truncate">
                                    {(() => {
                                        const targetKey = editingNoteType === "deck" ? "deck" : `note:${editingNoteType}`;
                                        const allKeys = interleavedItems.map(getItemKey);
                                        const pos = allKeys.indexOf(targetKey);
                                        if (pos === -1) return "尚未加入当前首屏流";
                                        return `当前位于第 ${pos + 1} 槽位（与文章混排共 ${allKeys.length} 项）`;
                                    })()}
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const targetKey = editingNoteType === "deck" ? "deck" : `note:${editingNoteType}`;
                                        const allKeys = interleavedItems.map(getItemKey);
                                        moveNoteStep(targetKey, "prev", allKeys);
                                    }}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-hairline hover:border-theme/40 text-ink-muted hover:text-theme text-xs font-medium transition cursor-pointer select-none active:scale-95 whitespace-nowrap shrink-0"
                                    title="向前移动一个槽位（可越过相邻文章）"
                                >
                                    <i className="ri-arrow-left-s-line" />
                                    <span>前移一位</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const targetKey = editingNoteType === "deck" ? "deck" : `note:${editingNoteType}`;
                                        const allKeys = interleavedItems.map(getItemKey);
                                        moveNoteStep(targetKey, "next", allKeys);
                                    }}
                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-hairline hover:border-theme/40 text-ink-muted hover:text-theme text-xs font-medium transition cursor-pointer select-none active:scale-95 whitespace-nowrap shrink-0"
                                    title="向后移动一个槽位（可越过相邻文章）"
                                >
                                    <span>后移一位</span>
                                    <i className="ri-arrow-right-s-line" />
                                </button>
                            </div>
                        </div>

                        {/* 一键直接与任意指定文章互换位置 */}
                        <div className="p-3 rounded-xl border border-hairline/70 bg-canvas/50 space-y-1.5">
                            <label className="text-[13px] font-bold text-ink flex items-center justify-between">
                                <span>一键与指定文章对调位置</span>
                                <span className="text-xs text-ink-muted">彻底告别单步微移</span>
                            </label>
                            <select
                                onChange={(e) => {
                                    const targetFeedKey = e.target.value;
                                    if (!targetFeedKey) return;
                                    const noteKey = editingNoteType === "deck" ? "deck" : `note:${editingNoteType}`;
                                    const allKeys = interleavedItems.map(getItemKey);
                                    const fromIdx = allKeys.indexOf(noteKey);
                                    const toIdx = allKeys.indexOf(targetFeedKey);
                                    if (fromIdx !== -1 && toIdx !== -1) {
                                        const next = [...allKeys];
                                        next[fromIdx] = targetFeedKey;
                                        next[toIdx] = noteKey;
                                        setStreamOrder(next);
                                        try {
                                            localStorage.setItem("rin_gallery_stream_order", JSON.stringify(next));
                                        } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
                                        emitToast("已成功将此便签与目标文章对调位置！", "success");
                                    }
                                    e.target.value = "";
                                }}
                                className="w-full rounded-xl border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-theme"
                                defaultValue=""
                            >
                                <option value="" disabled>选择要对调位置的目标文章...</option>
                                {interleavedItems
                                    .filter((item) => item.type === "photo")
                                    .map((item, idx) => (
                                        <option key={item.data.id} value={`feed:${item.data.id}`}>
                                            第 {idx + 1} 项: {item.data.title || `文章 #${item.data.id}`}
                                        </option>
                                    ))}
                            </select>
                        </div>

                        {/* 矢量图标定制（杜绝粗糙 Emoji，采用微光线性质感） */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-bold text-ink flex items-center justify-between">
                                <span>便签专属矢量图标（杜绝 Emoji，纯粹微光线性质感）</span>
                                {noteIcon && (
                                    <span className="inline-flex items-center gap-1 text-xs text-theme font-mono">
                                        <VectorIcon name={noteIcon} />
                                        <span>{noteIcon}</span>
                                    </span>
                                )}
                            </label>
                            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                                {[
                                    "ri-user-smile-line",
                                    "ri-time-line",
                                    "ri-chat-heart-line",
                                    "ri-planet-line",
                                    "ri-search-line",
                                    "ri-camera-lens-line",
                                    "ri-bookmark-3-line",
                                    "ri-cup-line",
                                    "ri-book-open-line",
                                    "ri-sparkling-2-line",
                                    "ri-leaf-line",
                                    "ri-music-2-line",
                                ].map((ico) => (
                                    <button
                                        key={ico}
                                        type="button"
                                        onClick={() => setNoteIcon(ico)}
                                        className={`h-8 rounded-lg flex items-center justify-center text-sm transition cursor-pointer ${
                                            noteIcon === ico
                                                ? "bg-theme text-white shadow-sm scale-105"
                                                : "bg-canvas text-ink-muted hover:text-theme hover:bg-theme/10"
                                        }`}
                                        title={ico}
                                    >
                                        <i className={ico} />
                                    </button>
                                ))}
                            </div>
                            <input
                                type="text"
                                value={noteIcon}
                                onChange={(e) => setNoteIcon(e.target.value.trim())}
                                placeholder="输入 Remix Icon 类名（如 ri-compass-3-line）"
                                className="w-full rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink outline-none focus:border-theme font-mono mt-1"
                            />
                        </div>

                        {/* 描述文案 */}
                        <div className="space-y-1">
                            <label className="text-[13px] font-bold text-ink">
                                情绪寄语 / 描述文案
                            </label>
                            <textarea
                                rows={2}
                                value={noteDesc}
                                onChange={(e) => setNoteDesc(e.target.value)}
                                placeholder="写下这篇便签的随想或引导语..."
                                className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-theme resize-none"
                            />
                        </div>

                        {/* 背景图片 */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-bold text-ink">
                                专属背景图片 (支持R2相册/本地上传/URL)
                            </label>
                            <div className="flex flex-wrap sm:flex-nowrap gap-2">
                                <input
                                    type="text"
                                    value={noteBg}
                                    onChange={(e) => setNoteBg(e.target.value)}
                                    placeholder="https://... 或留空使用默认清新纸张"
                                    className="flex-1 min-w-0 rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme"
                                />
                                <button
                                    type="button"
                                    onClick={() => setIsR2NoteBgPickerOpen(true)}
                                    disabled={isUploadingNoteBg}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                                    title="从 Cloudflare R2 存储桶中选取背景图片"
                                >
                                    <i className="ri-folder-image-line" />
                                    <span>R2 相册</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => noteBgFileInputRef.current?.click()}
                                    disabled={isUploadingNoteBg}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-hairline bg-canvas hover:border-theme/40 text-ink text-xs font-semibold shrink-0 transition cursor-pointer"
                                >
                                    {isUploadingNoteBg ? (
                                        <i className="ri-loader-4-line animate-spin text-sm" />
                                    ) : (
                                        <i className="ri-upload-cloud-line text-sm" />
                                    )}
                                </button>
                                <input
                                    ref={noteBgFileInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleNoteBgFileSelected}
                                    className="hidden"
                                />
                            </div>
                            {noteBg.trim() && (
                                <div className="relative h-20 w-full rounded-xl overflow-hidden border border-hairline mt-1">
                                    <img src={noteBg} alt="background preview" className="h-full w-full object-cover" />
                                    <button
                                        type="button"
                                        onClick={() => setNoteBg("")}
                                        className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-md bg-black/60 text-white text-xs hover:bg-black/80 transition cursor-pointer"
                                    >
                                        清空背景
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* 封面图文字显隐策略（遵循《美化章程》第三章：避免文字常驻遮挡封面图） */}
                        <div className="space-y-1.5">
                            <label className="text-[13px] font-bold text-ink">
                                封面图文字显示方式（设置背景图时生效）
                            </label>
                            <div className="grid grid-cols-3 gap-2">
                                {[
                                    { id: "hover" as const, label: "悬停浮现", desc: "默认纯图无遮挡" },
                                    { id: "hidden" as const, label: "纯图无字", desc: "始终仅展封面" },
                                    { id: "always" as const, label: "常驻显示", desc: "底部始终显示文字" },
                                ].map((opt) => (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setNoteTextMode(opt.id)}
                                        className={`flex flex-col items-center justify-center p-2 rounded-xl border text-center transition select-none cursor-pointer ${
                                            noteTextMode === opt.id
                                                ? "border-theme bg-theme/10 text-theme font-bold"
                                                : "border-hairline text-ink-muted hover:border-theme/40 hover:text-ink"
                                        }`}
                                    >
                                        <span className="text-xs">{opt.label}</span>
                                        <span className="text-xs opacity-75">{opt.desc}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* 跳转目标链接 */}
                        <div className="space-y-1">
                            <label className="text-[13px] font-bold text-ink">
                                点击跳转目标链接 (URL)
                            </label>
                            <input
                                type="text"
                                value={noteUrl}
                                onChange={(e) => setNoteUrl(e.target.value)}
                                placeholder="/about 或 https://..."
                                className="w-full rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-xs text-ink outline-none focus:border-theme font-mono"
                            />
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline/70">
                            <button
                                type="button"
                                onClick={() => setEditingNoteType(null)}
                                disabled={isSavingNote}
                                className="px-3.5 py-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas font-semibold cursor-pointer"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={handleSaveNoteSettings}
                                disabled={isSavingNote}
                                className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition cursor-pointer"
                            >
                                {isSavingNote ? "保存中..." : "保存并在前台生效"}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            {/* 3. 首页推荐标签高密超级表格管理 Modal (图4) */}
            {isTagSettingsOpen && (
                <Modal
                    isOpen={isTagSettingsOpen}
                    onRequestClose={() => setIsTagSettingsOpen(false)}
                    contentLabel="首页推荐标签管理 (Dense DataGrid)"
                    panelClassName="p-3 sm:p-6 max-w-[96vw] sm:max-w-2xl w-full max-h-[92vh] sm:max-h-[85vh] flex flex-col bg-surface text-ink border border-hairline rounded-2xl shadow-2xl overflow-hidden"
                >
                    <div className="flex flex-col gap-2.5 sm:gap-3.5 flex-1 min-h-0 overflow-hidden">
                        <div className="flex items-center justify-between pb-2.5 border-b border-hairline/70 shrink-0">
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-sm sm:text-base shadow-sm shrink-0">
                                    <i className="ri-price-tag-3-line" />
                                </span>
                                <div className="min-w-0">
                                    <h3 className="text-xs sm:text-sm font-bold text-ink truncate">画廊首页推荐标签管理 (Dense DataGrid)</h3>
                                    <p className="text-xs text-ink-muted truncate hidden sm:block">支持输入数字直接跳位排序、展示上限与色彩方案联动</p>
                                </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setIsTagSettingsOpen(false)}
                                    className="sm:hidden px-3 py-1 rounded-lg bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 transition"
                                >
                                    完成
                                </button>
                                <button
                                    onClick={() => setIsTagSettingsOpen(false)}
                                    className="h-7 w-7 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition flex items-center justify-center cursor-pointer"
                                    title="关闭"
                                >
                                    <i className="ri-close-line text-lg font-bold" />
                                </button>
                            </div>
                        </div>

                        {/* 顶部总开关与预设控制区 */}
                        <div className="p-3.5 rounded-xl border border-hairline/70 bg-canvas/50 flex flex-col gap-3">
                            {/* 0. 首页标签显隐总开关 */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-hairline/70">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <span className="font-bold text-xs text-ink whitespace-nowrap">首页标签前台总开关</span>
                                    <span className="text-xs text-ink-muted">关闭后访客端与前台 100% 完全隐藏</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const nextEnabled = !homepageTagsConfig.enabled;
                                        updateTagsConfig({
                                            enabled: nextEnabled,
                                            hiddenIds: nextEnabled ? [] : [...tagOrderList],
                                        });
                                    }}
                                    className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer select-none whitespace-nowrap shrink-0 ${
                                        homepageTagsConfig.enabled && homepageTagsConfig.limit !== 0
                                            ? "bg-theme text-white shadow-sm"
                                            : "bg-ink/15 text-ink-muted"
                                    }`}
                                >
                                    {homepageTagsConfig.enabled && homepageTagsConfig.limit !== 0 ? "✓ 前台开启显示" : "已彻底隐藏"}
                                </button>
                            </div>

                            {/* 1. 首页展示数量预设 */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                    <span className="font-bold text-xs text-ink">首页展示数量上限</span>
                                    <span className="text-xs text-ink-muted block sm:inline sm:ml-2">
                                        控制画廊首页前台最多推荐呈现的标签个数 (当前可用总数: {orderedTagObjects.length} 个)
                                    </span>
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {[
                                        { label: "0 个 (隐藏)", val: 0 },
                                        { label: "4 个", val: 4 },
                                        { label: "6 个", val: 6 },
                                        { label: "8 个 (默认)", val: 8 },
                                        { label: "12 个", val: 12 },
                                        { label: "全部", val: "all" as const },
                                    ].map((opt) => {
                                        const isSel = opt.val === 0
                                            ? (!homepageTagsConfig.enabled || homepageTagsConfig.limit === 0)
                                            : (homepageTagsConfig.enabled && homepageTagsConfig.limit === opt.val);
                                        return (
                                            <button
                                                key={String(opt.val)}
                                                type="button"
                                                onClick={() => handleSelectTagLimit(opt.val)}
                                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition select-none cursor-pointer whitespace-nowrap shrink-0 ${
                                                    isSel
                                                        ? "bg-theme text-white shadow-sm font-bold"
                                                        : "bg-surface border border-hairline text-ink-muted hover:text-ink hover:border-theme/40"
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* 2. 色彩方案联动 (参考全局主题与色彩体系) */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-hairline/70">
                                <div>
                                    <span className="font-bold text-xs text-ink">色彩方案预设</span>
                                    <span className="text-xs text-ink-muted block sm:inline sm:ml-2">前台标签卡片飘逸色彩搭配风格</span>
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {[
                                        { id: "pastel" as const, label: "和风五彩" },
                                        { id: "macaron" as const, label: "柔和马卡龙" },
                                        { id: "cyber" as const, label: "赛博霓虹" },
                                        { id: "theme" as const, label: "画廊粉白" },
                                        { id: "mono" as const, label: "极简冷萃" },
                                    ].map((p) => {
                                        const isSel = (homepageTagsConfig.palette || "pastel") === p.id;
                                        return (
                                            <button
                                                key={p.id}
                                                type="button"
                                                onClick={() => updateTagsConfig({ palette: p.id })}
                                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition select-none flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                                                    isSel
                                                        ? "bg-theme text-white shadow-sm font-bold"
                                                        : "bg-surface border border-hairline text-ink-muted hover:text-ink hover:border-theme/40"
                                                }`}
                                            >
                                                <span>{p.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* 3. 标签展示状态与全选/反选快捷控制栏 */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
                            <div className="flex items-center gap-2 text-xs flex-wrap">
                                <span className="font-bold text-ink">标签展示状态：</span>
                                <span className="px-2.5 py-0.5 rounded-full bg-theme/10 text-theme font-mono font-bold text-xs">
                                    已开启 {orderedTagObjects.filter((t) => !homepageTagsConfig.hiddenIds.includes(t.id)).length} / {orderedTagObjects.length} 个
                                </span>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap self-end sm:self-auto">
                                <button
                                    type="button"
                                    onClick={handleSelectAllTags}
                                    className="px-2.5 py-1 rounded-lg border border-hairline hover:border-theme hover:text-theme text-xs font-semibold text-ink transition shadow-sm active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                    title="开启所有标签的首页展示"
                                >
                                    全选 (全部启用)
                                </button>
                                <button
                                    type="button"
                                    onClick={handleInvertTagsVisibility}
                                    className="px-2.5 py-1 rounded-lg border border-hairline hover:border-theme hover:text-theme text-xs font-semibold text-ink transition shadow-sm active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                    title="反转所有标签的展示开关"
                                >
                                    反选
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDisableAllTags}
                                    className="px-2.5 py-1 rounded-lg border border-hairline hover:bg-canvas text-xs text-ink-muted hover:text-rose-500 transition shadow-sm active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                                    title="关闭全部标签展示"
                                >
                                    全关
                                </button>
                            </div>
                        </div>

                        {/* 高密超级表格 (自适应纵向撑满，移动端 8~10 行尽览无阻) */}
                        <div className="overflow-x-auto rounded-xl border border-hairline bg-surface flex-1 min-h-[140px] sm:min-h-[220px] overflow-y-auto scrollbar-thin">
                            <table className="w-full text-left text-xs border-collapse min-w-full sm:min-w-[480px]">
                                <thead>
                                    <tr className="border-b border-hairline/70 select-none text-ink-muted font-mono text-xs sticky top-0 bg-surface z-10">
                                        <th className="py-2 px-1 sm:px-3 w-12 sm:w-24 text-center whitespace-nowrap">序号</th>
                                        <th className="py-2 px-2 sm:px-3 whitespace-nowrap">标签预览与别名</th>
                                        <th className="py-2 px-1 sm:px-3 w-14 sm:w-24 text-center whitespace-nowrap">首页展示</th>
                                        <th className="py-2 px-1 sm:px-3 w-14 sm:w-20 text-right pr-2 sm:pr-4 whitespace-nowrap">微调</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-hairline/60">
                                    {orderedTagObjects.map((t, idx) => {
                                        const isHidden = homepageTagsConfig.hiddenIds.includes(t.id);
                                        const isDraggingRow = draggedTagId === t.id;
                                        const isDragOverRow = dragOverTagId === t.id;
                                        const currentAlias = homepageTagsConfig.aliases?.[t.id] || "";

                                        return (
                                            <tr
                                                key={t.id}
                                                onDragOver={(e) => {
                                                    e.preventDefault();
                                                    if (dragOverTagId !== t.id) setDragOverTagId(t.id);
                                                }}
                                                onDrop={(e) => {
                                                    e.preventDefault();
                                                    handleTagRowDrop(t.id, tagOrderList);
                                                }}
                                                className={`hover:bg-canvas/50 transition-all select-none ${
                                                    isDraggingRow ? "opacity-30 bg-theme/10" : ""
                                                } ${isDragOverRow ? "border-t-2 border-theme bg-theme/5" : ""}`}
                                            >
                                                {/* 序号与拖动手柄 (支持输入数字直接跳位调序，被替换项自动顺延) */}
                                                <td className="py-2 px-3 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <span
                                                            draggable
                                                            onDragStart={(e) => {
                                                                e.dataTransfer.setData("text/plain", String(t.id));
                                                                setDraggedTagId(t.id);
                                                            }}
                                                            onDragEnd={() => {
                                                                setDraggedTagId(null);
                                                                setDragOverTagId(null);
                                                            }}
                                                            className="text-ink-muted hover:text-theme cursor-grab active:cursor-grabbing p-1 rounded-md hover:bg-canvas select-none shrink-0 hidden sm:inline-flex"
                                                            title="按住手柄自由拖放调整排序"
                                                        >
                                                            <i className="ri-drag-move-2-line text-sm" />
                                                        </span>
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            max={orderedTagObjects.length}
                                                            defaultValue={idx + 1}
                                                            key={`${t.id}_${idx + 1}`}
                                                            onKeyDown={(e) => {
                                                                if (e.key === "Enter") {
                                                                    handleMoveTagToIndex(idx, e.currentTarget.value);
                                                                }
                                                            }}
                                                            onBlur={(e) => {
                                                                handleMoveTagToIndex(idx, e.currentTarget.value);
                                                            }}
                                                            className="w-12 text-center rounded-lg bg-canvas border border-hairline/70 hover:border-theme/40 focus:border-theme focus:bg-surface text-xs font-mono font-bold text-ink outline-none transition py-0.5"
                                                            title="输入目标序号敲回车，当前项直接调整至该位置，原位置项目自动下移"
                                                        />
                                                    </div>
                                                </td>

                                                {/* 标签预览与就地别名修改 (移动端点击直接编辑，防止输入框阻断滑动) */}
                                                <td className="py-2 px-3">
                                                    {editingTagAliasId === t.id ? (
                                                        <div className="flex items-center gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
                                                            <input
                                                                type="text"
                                                                value={editingTagAliasText}
                                                                onChange={(e) => setEditingTagAliasText(e.target.value)}
                                                                placeholder={t.name}
                                                                autoFocus
                                                                onKeyDown={(e) => {
                                                                    if (e.key === "Enter") {
                                                                        const newAliases = { ...homepageTagsConfig.aliases, [t.id]: editingTagAliasText.trim() };
                                                                        if (!editingTagAliasText.trim()) delete newAliases[t.id];
                                                                        updateTagsConfig({ aliases: newAliases });
                                                                        setEditingTagAliasId(null);
                                                                    } else if (e.key === "Escape") {
                                                                        setEditingTagAliasId(null);
                                                                    }
                                                                }}
                                                                className="w-32 sm:w-44 px-2 py-1 rounded-lg border border-theme text-xs bg-surface text-ink outline-none font-semibold focus:ring-1 focus:ring-theme"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const newAliases = { ...homepageTagsConfig.aliases, [t.id]: editingTagAliasText.trim() };
                                                                    if (!editingTagAliasText.trim()) delete newAliases[t.id];
                                                                    updateTagsConfig({ aliases: newAliases });
                                                                    setEditingTagAliasId(null);
                                                                }}
                                                                className="px-2.5 py-1 rounded-lg bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 transition"
                                                            >
                                                                确定
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setEditingTagAliasId(null)}
                                                                className="px-2 py-1 rounded-lg text-ink-muted hover:text-ink text-xs"
                                                            >
                                                                取消
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="flex items-center gap-1.5 group/tag">
                                                            <span
                                                                onClick={() => {
                                                                    setEditingTagAliasId(t.id);
                                                                    setEditingTagAliasText(currentAlias || t.name);
                                                                }}
                                                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold text-xs border cursor-pointer hover:opacity-80 transition select-none whitespace-nowrap shrink-0 ${getTagColorClass(idx)}`}
                                                                title="点击就地修改展示别名"
                                                            >
                                                                <i className="ri-price-tag-3-line text-xs" />
                                                                <span>#{currentAlias || t.name}</span>
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setEditingTagAliasId(t.id);
                                                                    setEditingTagAliasText(currentAlias || t.name);
                                                                }}
                                                                className="p-1 rounded-md text-ink-muted hover:text-theme hover:bg-canvas opacity-70 sm:opacity-0 sm:group-hover/tag:opacity-100 transition cursor-pointer"
                                                                title="修改前台展示别名"
                                                            >
                                                                <i className="ri-edit-2-line text-xs" />
                                                            </button>
                                                            {currentAlias && (
                                                                <span className="text-xs text-ink-muted font-mono hidden sm:inline">(原: #{t.name})</span>
                                                            )}
                                                        </div>
                                                    )}
                                                </td>

                                                {/* 首页展示开关 (滑动开关) */}
                                                <td className="py-2 px-3 text-center">
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-checked={!isHidden}
                                                        onClick={() => handleToggleTagVisibility(t.id)}
                                                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
                                                            !isHidden ? "bg-theme" : "bg-ink/20"
                                                        }`}
                                                        title={!isHidden ? "已开启首页展示" : "已隐藏"}
                                                    >
                                                        <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition transform mt-0.5 ${
                                                            !isHidden ? "translate-x-4" : "translate-x-1"
                                                        }`} />
                                                    </button>
                                                </td>

                                                {/* 微调按钮组 */}
                                                <td className="py-2 px-3 text-right pr-4">
                                                    <div className="inline-flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMoveTagStep(t.id, "up", tagOrderList)}
                                                            disabled={idx === 0}
                                                            className="p-1 rounded-lg hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                                                            title="向前微调一位"
                                                        >
                                                            <i className="ri-arrow-up-s-line text-sm" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleMoveTagStep(t.id, "down", tagOrderList)}
                                                            disabled={idx === orderedTagObjects.length - 1}
                                                            className="p-1 rounded-lg hover:bg-canvas disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
                                                            title="向后微调一位"
                                                        >
                                                            <i className="ri-arrow-down-s-line text-sm" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 pb-1 border-t border-hairline/70 shrink-0 bg-surface sticky bottom-0 z-10">
                            <button
                                type="button"
                                onClick={handleResetTagsConfig}
                                className="text-xs text-ink-muted hover:text-theme transition whitespace-nowrap shrink-0 cursor-pointer"
                            >
                                恢复系统默认排序
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsTagSettingsOpen(false)}
                                className="px-5 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 transition cursor-pointer whitespace-nowrap shrink-0"
                            >
                                完成
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            {/* R2 媒体库选择器 (用于文章封面与便签背景) */}
            <R2MediaPickerModal
                isOpen={isR2CoverPickerOpen}
                onClose={() => setIsR2CoverPickerOpen(false)}
                onSelect={(url) => setFeedCoverUrl(url)}
                title="选择文章封面图片"
            />
            <R2MediaPickerModal
                isOpen={isR2NoteBgPickerOpen}
                onClose={() => setIsR2NoteBgPickerOpen(false)}
                onSelect={(url) => setNoteBg(url)}
                title="选择便签背景图片"
            />
            {accessModalFeed && (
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
                                        data: next[k].data.map((f: any) =>
                                            f.id === feedId ? { ...f, isLocked } : f
                                        ),
                                    };
                                });
                                return next;
                            });
                        }}
                    />
                </Suspense>
            )}
            <AlertUI />
        </>
    );
}
