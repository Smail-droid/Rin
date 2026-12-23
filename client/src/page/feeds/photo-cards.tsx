import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { useSiteConfig } from "../../hooks/useSiteConfig";
import { getTagColorTheme } from "../../components/hashtag";
import { parseImageUrlMetadata } from "../../utils/image-upload";
import { drawBlurhashToCanvas } from "../../utils/blurhash";
import { useImageLoadState } from "../../utils/use-image-load-state";
import { formatChineseDate } from "../../utils/format";
import type { FeedCardVariant } from "../../components/feed-card-options";

export type FeedType = "draft" | "unlisted" | "normal";

export type FeedsData = {
    size: number;
    data: any[];
    hasNext: boolean;
};

export type FeedsMap = {
    [key in FeedType]: FeedsData;
};

export function getGalleryColumnsClass(cols: string): string {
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
}

export interface AtelierPhotoCardProps {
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
}

/**
 * Empty state displayed when the active article list has no entries.
 */
export function EmptyFeedsState({ listState, canWrite }: { listState: FeedType; canWrite?: boolean }) {
    const { t } = useTranslation();
    return (
        <div className="w-full flex flex-col items-center justify-center py-24 px-4 text-center ani-show">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-hairline bg-surface text-ink-muted mb-4 shadow-sm">
                <i className="ri-article-line text-4xl" aria-hidden="true" />
            </div>
            <h3 className="text-xl font-semibold text-ink mb-1">
                {listState === "draft" ? t("draft_bin") : listState === "unlisted" ? t("unlisted") : t("article.title")}
            </h3>
            <p className="max-w-md text-sm text-ink-muted mb-6">
                {listState === "draft"
                    ? t("draft_empty") || "暂无草稿"
                    : t("feed_empty") || "发布文章后将在此处自动呈现"}
            </p>
            {canWrite ? (
                <Link
                    href="/writing"
                    className="inline-flex items-center gap-2 rounded-full bg-theme px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-theme-hover active:scale-95 whitespace-nowrap shrink-0"
                >
                    <i className="ri-quill-pen-line" aria-hidden="true" />
                    <span>{t("writing")}</span>
                </Link>
            ) : null}
        </div>
    );
}

/**
 * Variant-matched loading skeleton eliminating layout shift and gallery flash.
 */
export function FeedsLoadingSkeleton({
    variant,
    columnsClass,
    gapSize,
}: {
    variant: FeedCardVariant;
    columnsClass: string;
    gapSize: number;
}) {
    if (variant === "compact") {
        return (
            <div data-content-zone="true" data-skeleton-variant="compact" className="w-full">
                <div className="w-full max-w-4xl mx-auto divide-y divide-hairline">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div key={i} className="px-3.5 sm:px-5 py-5 sm:py-6 animate-pulse">
                            <div className="flex items-center justify-between gap-4">
                                <div className="h-6 w-2/3 max-w-md rounded bg-elevated" />
                                <div className="h-4 w-24 rounded bg-elevated shrink-0" />
                            </div>
                            <div className="h-4 w-full max-w-xl rounded bg-elevated mt-2.5" />
                            <div className="mt-3 flex items-center gap-1.5">
                                <div className="h-5 w-14 rounded-full bg-elevated" />
                                <div className="h-5 w-16 rounded-full bg-elevated" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    if (variant === "editorial") {
        return (
            <div data-content-zone="true" data-skeleton-variant="editorial" className="w-full">
                <div className="w-full max-w-5xl mx-auto divide-y divide-hairline">
                    {[1, 2, 3, 4, 5].map((i) => (
                        <div
                            key={i}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 sm:gap-10 px-3 sm:px-5 py-7 sm:py-9 animate-pulse"
                        >
                            <div className="flex-1 min-w-0 flex items-start gap-4 sm:gap-5">
                                <div className="h-4 w-6 rounded bg-elevated mt-1.5 shrink-0" />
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
                            </div>
                            <div className="w-full sm:w-56 md:w-64 shrink-0 aspect-[16/10] rounded-lg bg-elevated" />
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div
            data-skeleton-variant="default"
            style={{ columnGap: `${gapSize}px` }}
            className={`${columnsClass} space-y-6`}
        >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div
                    key={i}
                    className="break-inside-avoid rounded-xl bg-surface p-2.5 sm:p-3 shadow-sm animate-pulse"
                >
                    <div className="h-64 w-full rounded-lg bg-elevated" />
                    <div className="pt-3 px-1 space-y-2">
                        <div className="h-4 w-3/4 rounded bg-elevated" />
                        <div className="flex items-center justify-between gap-2">
                            <div className="h-5 w-16 rounded-full bg-elevated" />
                            <div className="h-3.5 w-20 rounded bg-elevated" />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}

/**
 * Natural aspect-ratio cover container with BlurHash placeholder and zero forced cropping.
 */
export function AtelierCoverImage({
    src,
    index,
    roundedClass = "rounded-lg",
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
        } catch (err) {
            console.warn("[app] Suppressed non-fatal error:", err);
        }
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
                    : "bg-canvas/50"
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

function FeedStatusBadges({
    feed,
    bordered = false,
}: {
    feed: any;
    bordered?: boolean;
}) {
    const { t } = useTranslation();
    const isTop = feed.top === 1;
    const isDraft = feed.draft === 1;
    const isLocked = Boolean(feed.isLocked);
    if (!isTop && !isDraft && !isLocked) return null;

    return (
        <>
            {isTop ? (
                <span
                    className={`whitespace-nowrap shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-theme bg-theme/10 ${
                        bordered ? "border border-theme/25" : ""
                    }`}
                >
                    {t("article.top.title")}
                </span>
            ) : null}
            {isDraft ? (
                <span
                    className={`whitespace-nowrap shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-ink-muted ${
                        bordered ? "border border-hairline bg-canvas" : "bg-elevated"
                    }`}
                >
                    {t("draft")}
                </span>
            ) : null}
            {isLocked ? (
                <span
                    className="inline-flex items-center whitespace-nowrap shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400"
                    title="密码保护"
                >
                    <i className="ri-lock-2-fill text-xs" aria-hidden="true" />
                </span>
            ) : null}
        </>
    );
}

function FeedAdminControls({
    feed,
    mode,
    draggable,
    onDragStart,
    onMoveStep,
    onToggleTop,
    onEditCover,
    onOpenAccessModal,
    onEditArticle,
}: {
    feed: any;
    mode: "gallery" | "editorial" | "compact";
    draggable: boolean;
    onDragStart?: (e: React.DragEvent) => void;
    onMoveStep?: (key: string, direction: "prev" | "next") => void;
    onToggleTop?: (feedId: number, top: number) => void;
    onEditCover?: (feed: any) => void;
    onOpenAccessModal?: (feed: any) => void;
    onEditArticle: () => void;
}) {
    const isFloating = mode === "gallery";
    const btnBase = isFloating
        ? "flex h-7 w-7 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink shadow-sm backdrop-blur-sm transition hover:text-theme cursor-pointer"
        : "h-6 w-6 rounded-md border border-hairline bg-surface flex items-center justify-center text-xs text-ink-muted hover:text-theme hover:border-theme/45 transition-colors cursor-pointer";

    const stopAndRun = (fn?: () => void) => (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        fn?.();
    };

    return (
        <div
            onClick={(e) => e.stopPropagation()}
            className={
                isFloating
                    ? "absolute right-4 top-4 z-20 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    : "flex items-center gap-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
            }
        >
            {mode !== "editorial" ? (
                <>
                    <button
                        type="button"
                        onClick={stopAndRun(() => onMoveStep?.(`feed:${feed.id}`, "prev"))}
                        title="向前移动一格"
                        className={btnBase}
                    >
                        <i className="ri-arrow-left-s-line text-xs" aria-hidden="true" />
                    </button>
                    {isFloating && draggable ? (
                        <div
                            title="按住拖拽调整位置"
                            draggable
                            onDragStart={onDragStart}
                            className={`${btnBase} cursor-grab active:cursor-grabbing select-none`}
                        >
                            <i className="ri-drag-move-2-line text-xs" aria-hidden="true" />
                        </div>
                    ) : null}
                    <button
                        type="button"
                        onClick={stopAndRun(() => onMoveStep?.(`feed:${feed.id}`, "next"))}
                        title="向后移动一格"
                        className={btnBase}
                    >
                        <i className="ri-arrow-right-s-line text-xs" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={stopAndRun(() => onOpenAccessModal?.(feed))}
                        title={feed.isLocked ? "此文章受密码保护，点击配置权限" : "设置文章权限与密码锁"}
                        className={
                            feed.isLocked
                                ? `${isFloating ? "flex h-7 w-7 rounded-full" : "h-6 w-6 rounded-md"} items-center justify-center text-xs bg-amber-500 border border-amber-500 text-white shadow-sm transition cursor-pointer`
                                : btnBase
                        }
                    >
                        <i className={feed.isLocked ? "ri-lock-2-fill text-xs" : "ri-lock-unlock-line text-xs"} aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={stopAndRun(() => onToggleTop?.(feed.id, feed.top === 1 ? 0 : 1))}
                        title={feed.top === 1 ? "取消置顶" : "置顶"}
                        className={
                            feed.top === 1
                                ? `${isFloating ? "flex h-7 w-7 rounded-full" : "h-6 w-6 rounded-md"} items-center justify-center text-xs bg-theme border border-theme text-white shadow-sm transition cursor-pointer`
                                : btnBase
                        }
                    >
                        <i className={feed.top === 1 ? "ri-pushpin-fill text-xs" : "ri-pushpin-line text-xs"} aria-hidden="true" />
                    </button>
                </>
            ) : null}

            {mode !== "compact" ? (
                <button
                    type="button"
                    onClick={stopAndRun(() => onEditCover?.(feed))}
                    title="更换封面"
                    className={btnBase}
                >
                    <i className="ri-image-edit-line text-xs" aria-hidden="true" />
                </button>
            ) : null}

            <button
                type="button"
                onClick={stopAndRun(onEditArticle)}
                title="全屏编辑文章"
                className={btnBase}
            >
                <i className="ri-edit-line text-xs" aria-hidden="true" />
            </button>
        </div>
    );
}

/**
 * Article Card (Config-driven 3 refined variants: Museum Wall Gallery / Editorial Spread / Broadsheet Compact Index)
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
}: AtelierPhotoCardProps) {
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
    const editorialNumeral = String(index + 1).padStart(2, "0");

    // 1. 列表模式 (Compact — Broadsheet catalog index)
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
                    className={`group block px-3.5 sm:px-5 py-5 sm:py-6 rounded-xl transition-colors duration-200 hover:bg-surface/65 ${
                        isDragging ? "opacity-35" : ""
                    } ${isDragOver ? "bg-theme/[0.04] ring-1 ring-theme/25" : ""}`}
                >
                    <div className="flex flex-wrap sm:flex-nowrap items-baseline justify-between gap-x-4 gap-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                            <FeedStatusBadges feed={feed} bordered />
                            <h2 className="min-w-0 break-words text-[1.15rem] sm:text-[1.25rem] font-semibold tracking-tight text-ink group-hover:text-theme transition-colors leading-snug">
                                {feed.title}
                            </h2>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                            {canManage ? (
                                <FeedAdminControls
                                    feed={feed}
                                    mode="compact"
                                    draggable={draggable}
                                    onDragStart={onDragStart}
                                    onMoveStep={onMoveStep}
                                    onToggleTop={onToggleTop}
                                    onEditCover={onEditCover}
                                    onOpenAccessModal={onOpenAccessModal}
                                    onEditArticle={() => setLocation(`/writing/${feed.id}`)}
                                />
                            ) : null}
                            {formattedDate ? (
                                <time className="text-[13px] font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                                    {formattedDate}
                                </time>
                            ) : null}
                        </div>
                    </div>

                    {feed.summary ? (
                        <p className="text-[14.5px] text-ink-muted mt-1.5 line-clamp-1 leading-relaxed">
                            {feed.summary}
                        </p>
                    ) : null}

                    {safeHashtags.length > 0 ? (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 min-w-0">
                            {safeHashtags.slice(0, 4).map((tag, i) => (
                                <span
                                    key={tag.id ?? i}
                                    className={`${getTagColorTheme(tag.name).meTagClass} whitespace-nowrap shrink-0`}
                                >
                                    #{tag.name}
                                </span>
                            ))}
                        </div>
                    ) : null}
                </Link>
            </article>
        );
    }

    // 2. 杂志模式 (Editorial — Kinfolk / Monocle literary spread)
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
                    className={`group relative flex flex-col sm:flex-row sm:items-center justify-between gap-6 sm:gap-10 px-3 sm:px-5 py-7 sm:py-9 rounded-xl transition-colors duration-200 hover:bg-surface/55 ${
                        isDragging ? "opacity-35" : ""
                    } ${isDragOver ? "bg-theme/[0.04] ring-1 ring-theme/25" : ""}`}
                >
                    <div className="flex-1 min-w-0 flex items-start gap-4 sm:gap-5">
                        <span
                            data-editorial-index
                            className="font-mono text-xs tracking-widest text-ink-muted/50 tabular-nums shrink-0 pt-1.5 select-none"
                        >
                            {editorialNumeral}
                        </span>

                        <div className="flex-1 min-w-0 flex flex-col">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <FeedStatusBadges feed={feed} bordered />
                                <h2 className="rin-title-font-serif min-w-0 break-words text-xl sm:text-[1.35rem] font-semibold tracking-tight text-ink group-hover:text-theme transition-colors leading-snug">
                                    {feed.title}
                                </h2>
                            </div>

                            {feed.summary ? (
                                <p className="mt-2.5 line-clamp-2 text-[15px] leading-relaxed text-ink-muted">
                                    {feed.summary}
                                </p>
                            ) : null}

                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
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

                                <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                                    {formattedDate ? (
                                        <time className="text-[13px] font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                                            {formattedDate}
                                        </time>
                                    ) : null}
                                    {canManage ? (
                                        <FeedAdminControls
                                            feed={feed}
                                            mode="editorial"
                                            draggable={draggable}
                                            onDragStart={onDragStart}
                                            onEditCover={onEditCover}
                                            onEditArticle={() => setLocation(`/writing/${feed.id}`)}
                                        />
                                    ) : null}
                                </div>
                            </div>
                        </div>
                    </div>

                    {hasImage ? (
                        <div className="w-full sm:w-56 md:w-64 shrink-0 aspect-[16/10] overflow-hidden rounded-lg bg-canvas shadow-sm transition-shadow duration-300 group-hover:shadow-md">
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

    // 3. 画廊模式 (Default Gallery — Museum-matted borderless photographic wall + understated wall plaque)
    return (
        <div className="relative group/card break-inside-avoid w-full mb-6">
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
                className={`group relative block w-full rounded-xl bg-surface p-2.5 sm:p-3 shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 ${
                    isDragging ? "opacity-35 scale-95 ring-2 ring-theme" : ""
                } ${isDragOver ? "ring-4 ring-theme/40" : ""}`}
            >
                {canManage ? (
                    <FeedAdminControls
                        feed={feed}
                        mode="gallery"
                        draggable={draggable}
                        onDragStart={onDragStart}
                        onMoveStep={onMoveStep}
                        onToggleTop={onToggleTop}
                        onEditCover={onEditCover}
                        onOpenAccessModal={onOpenAccessModal}
                        onEditArticle={() => setLocation(`/writing/${feed.id}`)}
                    />
                ) : null}

                {hasImage ? (
                    <div className="overflow-hidden rounded-lg bg-canvas/50">
                        <AtelierCoverImage
                            src={feed.avatar}
                            index={index}
                            roundedClass="rounded-none"
                            imgClassName="w-full h-auto block transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                            onBroken={() => setImageError(true)}
                        />
                    </div>
                ) : (
                    <div className="flex min-h-40 w-full flex-col items-center justify-center rounded-lg bg-canvas/60 px-5 py-8 text-center gap-2">
                        {feed.summary ? (
                            <p className="text-[13px] text-ink-muted line-clamp-3 max-w-xs leading-relaxed">
                                {feed.summary}
                            </p>
                        ) : (
                            <i className="ri-quill-pen-line text-2xl text-ink-muted/45" aria-hidden="true" />
                        )}
                    </div>
                )}

                {/* Understated museum wall plaque */}
                <div data-gallery-plaque className="pt-3 px-1 pb-0.5">
                    {feed.top === 1 || feed.draft === 1 || feed.isLocked ? (
                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                            <FeedStatusBadges feed={feed} />
                        </div>
                    ) : null}

                    <h2 className="text-[15px] font-semibold tracking-tight text-ink group-hover:text-theme transition-colors leading-snug line-clamp-2">
                        {feed.title}
                    </h2>

                    {safeHashtags.length > 0 || formattedDate ? (
                        <div className="mt-2 flex items-center justify-between gap-2 min-w-0">
                            {safeHashtags.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1 min-w-0">
                                    {safeHashtags.slice(0, 2).map((tag, i) => (
                                        <span
                                            key={tag.id ?? i}
                                            className={`${getTagColorTheme(tag.name).meTagClass} whitespace-nowrap shrink-0`}
                                        >
                                            #{tag.name}
                                        </span>
                                    ))}
                                </div>
                            ) : (
                                <span />
                            )}
                            {formattedDate ? (
                                <time className="text-xs text-ink-muted tabular-nums whitespace-nowrap shrink-0 ml-auto">
                                    {formattedDate}
                                </time>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </Link>
        </div>
    );
}
