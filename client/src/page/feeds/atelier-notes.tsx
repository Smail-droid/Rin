import { useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { client } from "../../app/runtime";
import { useAlert } from "../../components/dialog";
import { VectorIcon } from "../../components/vector-icon";
import { emitToast } from "../../utils/toast";
import type { FeedType } from "./photo-cards";

export type AtelierNoteType = "about" | "timeline" | "moments" | "friends" | "search";

export interface AtelierStreamItem {
    type: "photo" | "note" | "deck";
    data?: any;
    noteType?: AtelierNoteType;
}

export function getStreamItemKey(item: AtelierStreamItem): string {
    if (item.type === "photo") return `feed:${item.data.id}`;
    if (item.type === "note") return `note:${item.noteType}`;
    return "deck";
}

export function buildAtelierStreamItems({
    currentFeedData,
    listState,
    streamOrder,
    siteConfig,
}: {
    currentFeedData: any[];
    listState: FeedType;
    streamOrder: string[];
    siteConfig: any;
}): AtelierStreamItem[] {
    if (listState !== "normal" || currentFeedData.length === 0) {
        return currentFeedData.map((feed) => ({ type: "photo" as const, data: feed }));
    }

    const allNoteTypes: Array<{ id: AtelierNoteType; show: boolean }> = [
        { id: "about", show: siteConfig.atelierAboutShow !== false },
        { id: "timeline", show: siteConfig.atelierTimelineShow !== false },
        { id: "moments", show: siteConfig.atelierMomentsShow !== false },
        { id: "friends", show: siteConfig.atelierFriendsShow !== false },
        { id: "search", show: siteConfig.atelierSearchShow !== false },
    ];
    const activeNoteTypes = allNoteTypes.filter((n) => n.show).map((n) => n.id);

    const firstPageLimit = Math.max(1, siteConfig.pageSize || 12);
    const firstPageFeeds = currentFeedData.slice(0, firstPageLimit);
    const subsequentFeeds = currentFeedData.slice(firstPageLimit);
    const layoutMode = siteConfig.atelierNotesLayout || "grid";

    let orderedNotes = [...activeNoteTypes];
    if (layoutMode === "random") {
        orderedNotes = orderedNotes.sort(() => Math.sin(firstPageFeeds.length) - 0.5);
    }

    const totalNotes = orderedNotes.length;
    const insertionSlots = new Set<number>();
    if (firstPageFeeds.length <= 2) {
        insertionSlots.add(0);
        insertionSlots.add(1);
    } else if (layoutMode === "grid") {
        const step = Math.max(1, Math.floor(firstPageFeeds.length / (totalNotes + 1)));
        for (let i = 1; i <= totalNotes; i++) {
            insertionSlots.add(Math.min(firstPageFeeds.length - 1, i * step));
        }
    } else {
        [1, 4, 7, 11, 15].forEach((slot) => {
            if (slot < firstPageFeeds.length) insertionSlots.add(slot);
        });
    }

    const rawFirstPageItems: AtelierStreamItem[] = [];
    let noteIdx = 0;

    firstPageFeeds.forEach((feed, i) => {
        rawFirstPageItems.push({ type: "photo", data: feed });
        if (insertionSlots.has(i) && noteIdx < totalNotes) {
            rawFirstPageItems.push({ type: "note", noteType: orderedNotes[noteIdx] });
            noteIdx++;
        }
    });

    while (noteIdx < totalNotes) {
        rawFirstPageItems.push({ type: "note", noteType: orderedNotes[noteIdx] });
        noteIdx++;
    }

    if (siteConfig.atelierDeckShow !== false) {
        rawFirstPageItems.push({ type: "deck" });
    }

    if (streamOrder.length > 0) {
        rawFirstPageItems.sort((a, b) => {
            const idxA = streamOrder.indexOf(getStreamItemKey(a));
            const idxB = streamOrder.indexOf(getStreamItemKey(b));
            if (idxA === -1 && idxB === -1) return 0;
            if (idxA === -1) return 1;
            if (idxB === -1) return -1;
            return idxA - idxB;
        });
    }

    return [
        ...rawFirstPageItems,
        ...subsequentFeeds.map((feed) => ({ type: "photo" as const, data: feed })),
    ];
}

const STREAM_ORDER_STORAGE_KEY = "rin_gallery_stream_order";

function persistStreamOrder(nextOrder: string[]) {
    try {
        localStorage.setItem(STREAM_ORDER_STORAGE_KEY, JSON.stringify(nextOrder));
    } catch (err) {
        console.warn("[app] Suppressed non-fatal error:", err);
    }
}

export function useAtelierStreamOrder() {
    const [draggedStreamItem, setDraggedStreamItem] = useState<string | null>(null);
    const [dragOverStreamItem, setDragOverStreamItem] = useState<string | null>(null);
    const dragEndTimestampRef = useRef<number>(0);
    const [streamOrder, setStreamOrder] = useState<string[]>(() => {
        try {
            const saved = localStorage.getItem(STREAM_ORDER_STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch (err) {
            console.warn("[app] Suppressed non-fatal error:", err);
        }
        return [];
    });

    const resetStreamOrder = () => {
        setStreamOrder([]);
        try {
            localStorage.removeItem(STREAM_ORDER_STORAGE_KEY);
            localStorage.removeItem("rin_atelier_notes_order");
        } catch (err) {
            console.warn("[app] Suppressed non-fatal error:", err);
        }
    };

    const handleStreamDrop = (targetKey: string, firstPageKeys: string[]) => {
        if (!draggedStreamItem || draggedStreamItem === targetKey) {
            setDraggedStreamItem(null);
            setDragOverStreamItem(null);
            return;
        }

        const effectiveKeys = [...firstPageKeys];
        const fromIdx = effectiveKeys.indexOf(draggedStreamItem);
        const toIdx = effectiveKeys.indexOf(targetKey);
        if (fromIdx !== -1 && toIdx !== -1) {
            const nextOrder = [...effectiveKeys];
            nextOrder.splice(fromIdx, 1);
            nextOrder.splice(toIdx, 0, draggedStreamItem);
            setStreamOrder(nextOrder);
            persistStreamOrder(nextOrder);
        }
        dragEndTimestampRef.current = Date.now();
        setDraggedStreamItem(null);
        setDragOverStreamItem(null);
    };

    const moveNoteStep = (targetType: string, direction: "prev" | "next", currentKeys: string[]) => {
        const targetKey =
            targetType.startsWith("note:") || targetType.startsWith("feed:") || targetType === "deck"
                ? targetType
                : `note:${targetType}`;
        const idx = currentKeys.indexOf(targetKey);
        if (idx === -1) return;
        const targetIdx = direction === "prev" ? Math.max(0, idx - 1) : Math.min(currentKeys.length - 1, idx + 1);
        if (targetIdx === idx) return;

        const nextOrder = [...currentKeys];
        const [item] = nextOrder.splice(idx, 1);
        nextOrder.splice(targetIdx, 0, item);
        setStreamOrder(nextOrder);
        persistStreamOrder(nextOrder);
    };

    const swapStreamItems = (sourceKey: string, targetKey: string, currentKeys: string[]): boolean => {
        const fromIdx = currentKeys.indexOf(sourceKey);
        const toIdx = currentKeys.indexOf(targetKey);
        if (fromIdx === -1 || toIdx === -1) return false;
        const nextOrder = [...currentKeys];
        nextOrder[fromIdx] = targetKey;
        nextOrder[toIdx] = sourceKey;
        setStreamOrder(nextOrder);
        persistStreamOrder(nextOrder);
        return true;
    };

    const getItemDragProps = (
        itemKey: string,
        firstPageKeys: string[],
        draggable: boolean,
    ) => ({
        draggable,
        isDragging: draggedStreamItem === itemKey,
        isDragOver: dragOverStreamItem === itemKey,
        onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData("text/plain", itemKey);
            setDraggedStreamItem(itemKey);
        },
        onDragOver: (e: React.DragEvent) => {
            e.preventDefault();
            if (dragOverStreamItem !== itemKey) setDragOverStreamItem(itemKey);
        },
        onDrop: (e: React.DragEvent) => {
            e.preventDefault();
            handleStreamDrop(itemKey, firstPageKeys);
        },
        onDragEnd: () => {
            setDraggedStreamItem(null);
            setDragOverStreamItem(null);
        },
    });

    return {
        streamOrder,
        dragEndTimestampRef,
        getItemDragProps,
        moveNoteStep,
        swapStreamItems,
        resetStreamOrder,
    };
}

function NoteAdminControls({
    type,
    compactMode = false,
    onDragStart,
    onMoveStep,
    onEditNote,
}: {
    type: AtelierNoteType;
    compactMode?: boolean;
    onDragStart?: (e: React.DragEvent) => void;
    onMoveStep?: (type: string, direction: "prev" | "next") => void;
    onEditNote?: (type: string) => void;
}) {
    const btnClass = compactMode
        ? "h-6 w-6 rounded-md flex items-center justify-center text-ink-muted hover:text-theme hover:bg-theme/10 transition cursor-pointer"
        : "flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink-muted hover:text-theme shadow-sm backdrop-blur-sm transition hover:scale-110 select-none cursor-pointer";

    return (
        <div
            className={
                compactMode
                    ? "flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity"
                    : "absolute right-2.5 top-2.5 z-30 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
            }
            onClick={(e) => e.stopPropagation()}
        >
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    onMoveStep?.(type, "prev");
                }}
                title="向前移动一个槽位"
                className={btnClass}
            >
                <i className="ri-arrow-left-s-line text-xs" aria-hidden="true" />
            </button>
            <div
                title="按住拖放重排次序"
                draggable
                onDragStart={onDragStart}
                className={`${btnClass} cursor-grab active:cursor-grabbing select-none`}
            >
                <i className="ri-drag-move-2-line text-xs" aria-hidden="true" />
            </div>
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    onMoveStep?.(type, "next");
                }}
                title="向后移动一个槽位"
                className={btnClass}
            >
                <i className="ri-arrow-right-s-line text-xs" aria-hidden="true" />
            </button>
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    onEditNote?.(type);
                }}
                title="就地编辑便签设置"
                className={btnClass}
            >
                <i className={compactMode ? "ri-settings-4-line text-xs" : "ri-settings-3-line text-xs"} aria-hidden="true" />
            </button>
        </div>
    );
}

/**
 * Scattered Atelier Artifacts (Customizable Sticky Notes with Custom Cover & Quick Edit)
 */
export function StickyNoteItem({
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
    type: AtelierNoteType;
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

    const dragHandlers = draggable
        ? {
              draggable: true,
              onDragStart,
              onDragOver,
              onDrop,
              onDragEnd,
          }
        : {};

    const dragStyleClasses = `${isDragging ? "opacity-35 scale-95 transition-all" : ""} ${
        isDragOver ? "ring-2 ring-theme ring-offset-2 ring-dashed scale-102 transition-all shadow-xl" : ""
    }`;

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

    // 紧凑文章列表 / 图文双栏杂志适配：便签自动收敛为克制横向导览条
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
                            <span className="truncate text-ink-muted text-xs mt-0.5">{spec.desc}</span>
                        ) : null}
                    </div>
                </Link>

                <div className="flex items-center gap-2 shrink-0">
                    <Link
                        href={spec.url}
                        className="inline-flex items-center gap-0.5 text-xs font-semibold text-theme hover:underline group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0"
                    >
                        <span>{t("notes.enter", { defaultValue: "进入" })}</span>
                        <i className="ri-arrow-right-s-line text-xs" aria-hidden="true" />
                    </Link>

                    {canManage ? (
                        <NoteAdminControls
                            type={type}
                            compactMode
                            onDragStart={onDragStart}
                            onMoveStep={onMoveStep}
                            onEditNote={onEditNote}
                        />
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

    const renderSearchForm = (overlayMode: boolean) => (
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
                className={
                    overlayMode
                        ? "w-full rounded-lg border border-hairline bg-surface/95 px-2.5 py-1 text-[13px] text-ink placeholder:text-ink-muted focus:outline-none focus:border-theme"
                        : "rin-field !py-1.5"
                }
            />
            <button
                type="submit"
                className="shrink-0 rounded-lg bg-theme px-3 py-1.5 text-xs font-bold text-white hover:bg-theme-hover transition cursor-pointer"
            >
                {overlayMode ? "搜" : "搜索"}
            </button>
        </form>
    );

    if (spec.style === "circle") {
        return (
            <div
                {...dragHandlers}
                onClick={() => setLocation(spec.url)}
                className={`group relative break-inside-avoid mb-6 flex flex-col items-center justify-center rounded-full aspect-square w-32 sm:w-36 mx-auto bg-surface shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 cursor-pointer select-none overflow-hidden text-center ${dragStyleClasses}`}
            >
                {hasBg ? (
                    <img
                        src={spec.bgImage}
                        alt={spec.title}
                        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                ) : null}
                {canManage ? (
                    <NoteAdminControls
                        type={type}
                        onDragStart={onDragStart}
                        onMoveStep={onMoveStep}
                        onEditNote={onEditNote}
                    />
                ) : null}
                {showTextOverlay ? (
                    <div
                        className={`relative z-10 flex h-full w-full flex-col items-center justify-center p-3 ${
                            hasBg ? `bg-zinc-950/55 backdrop-blur-[1px] text-white ${overlayVisibilityClass}` : ""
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

    if (spec.style === "capsule") {
        return (
            <div
                {...dragHandlers}
                onClick={() => setLocation(spec.url)}
                className={`group relative break-inside-avoid mb-5 flex items-center justify-between px-3.5 py-2.5 rounded-full shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 cursor-pointer select-none overflow-hidden bg-surface ${
                    hasBg ? "min-h-[50px]" : ""
                } ${dragStyleClasses}`}
            >
                {hasBg ? (
                    <>
                        <img
                            src={spec.bgImage}
                            alt={spec.title}
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/75 via-zinc-950/45 to-zinc-950/25 backdrop-blur-[1px]" />
                    </>
                ) : (
                    <div className="absolute inset-0 bg-gradient-to-r from-theme/[0.04] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity" />
                )}
                {canManage ? (
                    <NoteAdminControls
                        type={type}
                        onDragStart={onDragStart}
                        onMoveStep={onMoveStep}
                        onEditNote={onEditNote}
                    />
                ) : null}
                {showTextOverlay ? (
                    <div className="relative z-10 flex w-full items-center justify-between gap-3 min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <span
                                className={`flex h-7 w-7 items-center justify-center rounded-full shrink-0 shadow-sm transition-transform group-hover:scale-105 ${
                                    hasBg ? "bg-white/20 text-white backdrop-blur-md" : "bg-theme/10 text-theme"
                                }`}
                            >
                                <VectorIcon name={spec.icon} fallback={spec.fallbackIcon} />
                            </span>
                            <div className="min-w-0 flex flex-col">
                                <span className={`font-bold text-xs truncate ${hasBg ? "text-white" : "text-ink"}`}>
                                    {spec.title}
                                </span>
                                {spec.shortSub ? (
                                    <span className={`text-xs truncate ${hasBg ? "text-white/75" : "text-ink-muted"}`}>
                                        {spec.shortSub}
                                    </span>
                                ) : null}
                            </div>
                        </div>
                        <span
                            className={`flex h-5 w-5 items-center justify-center rounded-full shrink-0 transition-transform group-hover:translate-x-1 ${
                                hasBg ? "text-white/80" : "text-theme"
                            }`}
                        >
                            <i className="ri-arrow-right-line text-xs" aria-hidden="true" />
                        </span>
                    </div>
                ) : null}
            </div>
        );
    }

    if (hasBg) {
        return (
            <div
                {...dragHandlers}
                onClick={type === "search" ? undefined : () => setLocation(spec.url)}
                className={`group relative break-inside-avoid mb-6 block w-full rounded-xl bg-surface p-2.5 sm:p-3 shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 cursor-pointer select-none ${dragStyleClasses}`}
            >
                {canManage ? (
                    <NoteAdminControls
                        type={type}
                        onDragStart={onDragStart}
                        onMoveStep={onMoveStep}
                        onEditNote={onEditNote}
                    />
                ) : null}
                <div className="relative overflow-hidden rounded-lg">
                    <img
                        src={spec.bgImage}
                        alt={spec.title}
                        className="block w-full h-auto transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    {showTextOverlay ? (
                        <div
                            className={`absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-zinc-950/80 via-zinc-950/45 to-transparent px-3.5 pt-8 pb-3 text-white ${overlayVisibilityClass}`}
                        >
                            <div className="flex items-center gap-1.5">
                                <span className="text-sm text-white/90">
                                    <VectorIcon name={spec.icon} fallback={spec.fallbackIcon} />
                                </span>
                                <p className="font-bold text-sm truncate">{spec.title}</p>
                            </div>
                            {spec.desc ? (
                                <p className="text-xs text-white/80 mt-0.5 line-clamp-2 leading-snug">{spec.desc}</p>
                            ) : null}
                            {type === "search" ? renderSearchForm(true) : null}
                        </div>
                    ) : null}
                </div>
            </div>
        );
    }

    return (
        <div
            {...dragHandlers}
            onClick={type === "search" ? undefined : () => setLocation(spec.url)}
            className={`group relative break-inside-avoid mb-6 block w-full rounded-xl p-4 shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 cursor-pointer select-none overflow-hidden bg-surface ${dragStyleClasses}`}
        >
            <div className="absolute top-0 left-5 right-5 h-0.5 bg-gradient-to-r from-theme/40 via-theme/15 to-transparent rounded-full pointer-events-none" />
            {canManage ? (
                <NoteAdminControls
                    type={type}
                    onDragStart={onDragStart}
                    onMoveStep={onMoveStep}
                    onEditNote={onEditNote}
                />
            ) : null}

            <div className="relative z-10">
                <div className="flex items-center gap-2.5 mb-1.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/10 text-theme text-sm shrink-0">
                        <VectorIcon name={spec.icon} fallback={spec.fallbackIcon} />
                    </span>
                    <p className="font-semibold text-sm text-ink truncate">{spec.title}</p>
                </div>
                {spec.desc ? (
                    <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">{spec.desc}</p>
                ) : null}

                {type === "search" ? (
                    renderSearchForm(false)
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
 * Interactive Gallery Deck Card supporting admin drag-and-drop upload to R2.
 */
export function NextDeckFlipCard({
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
                } catch (err) {
                    console.warn("[app] Suppressed non-fatal error:", err);
                }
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

    if (siteConfig?.feedCardVariant === "compact" || siteConfig?.feedCardVariant === "editorial") {
        return (
            <div className="group flex items-center justify-between gap-3 px-4 py-3 my-2 rounded-xl border border-hairline/80 bg-surface/75 hover:border-theme/40 hover:bg-surface transition-all duration-200 text-xs">
                <Link href={deckUrl} className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-theme/10 text-theme shrink-0 ring-1 ring-theme/20">
                        <i className="ri-gallery-line" aria-hidden="true" />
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
                            <i className="ri-settings-4-line text-xs" aria-hidden="true" />
                        </button>
                    ) : null}
                </div>
                <AlertUI />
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
            className={`group relative break-inside-avoid mb-6 block w-full rounded-xl text-center select-none shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-300 overflow-hidden ${
                isDragging
                    ? "ring-4 ring-theme/30 bg-theme/10 scale-[1.02]"
                    : deckHasBg
                    ? "bg-surface p-2.5 sm:p-3"
                    : canManage
                    ? "p-4 bg-surface border border-dashed border-theme/35"
                    : "p-5 bg-surface"
            }`}
        >
            {deckHasBg ? (
                <div className="overflow-hidden rounded-lg">
                    <img
                        src={bgImage}
                        alt="记忆翻动"
                        className="block w-full h-auto transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                </div>
            ) : null}

            {canManage ? (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onEditDeck?.();
                    }}
                    title="就地编辑图库便签设置"
                    className="absolute right-4 top-4 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-surface/90 text-ink-muted shadow-sm backdrop-blur-sm opacity-0 group-hover:opacity-100 transition hover:scale-110 hover:text-theme cursor-pointer"
                >
                    <i className="ri-settings-3-line text-xs" aria-hidden="true" />
                </button>
            ) : null}

            {canManage ? (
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
            ) : null}

            {deckShowText ? (
                <div
                    className={
                        deckHasBg
                            ? `absolute inset-x-2.5 sm:inset-x-3 bottom-2.5 sm:bottom-3 z-10 rounded-b-lg bg-gradient-to-t from-zinc-950/80 via-zinc-950/45 to-transparent p-3.5 text-white ${deckOverlayClass}`
                            : "relative z-10"
                    }
                >
                    <span className={`text-2xl block mb-1 ${deckHasBg ? "text-white" : "text-theme"}`}>
                        {isDragging ? (
                            <i className="ri-inbox-archive-line" aria-hidden="true" />
                        ) : (
                            <VectorIcon name={siteConfig.atelierDeckIcon} fallback="ri-camera-lens-line" />
                        )}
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
                                <i
                                    className={uploading ? "ri-loader-4-line animate-spin" : "ri-upload-cloud-2-line"}
                                    aria-hidden="true"
                                />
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
                            <i className="ri-folder-image-line" aria-hidden="true" />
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
