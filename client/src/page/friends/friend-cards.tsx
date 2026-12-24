import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { client } from "../../app/runtime";
import { ImageWithFallback } from "../../components/image-with-fallback";
import { ProfileContext } from "../../state/profile";
import { emitToast } from "../../utils/toast";
import { safeHttpUrl } from "../../utils/url";
import {
    type FriendItem,
    type FriendViewStyle,
    type NSUserData,
    NodeSeekAccountCard,
    buildSyncedFriendUpdate,
    extractFriendNodeSeekUid,
    fetchClientAvatarBase64,
    fetchClientSideNsDetail,
    formatFriendDesc,
    openNodeSeekInfoAndListenForCopy,
    parseFriendCategory,
    postFriendApiJson,
    readNodeSeekFromClipboard,
    sanitizeAvatarUrl,
} from "./ns-parser";

export interface FriendCardProps {
    friend: FriendItem;
    index: number;
    categories?: string[];
    onEdit: () => void;
    onDelete: () => void;
    onApprove: () => void;
    onReject: () => void;
    onUpdate?: () => void;
    onError?: (msg: string) => void;
    onMoveCategory?: (friend: FriendItem, newCat: string) => void;
    onReorder?: (friendId: number, newSortOrder: number) => void;
}

function getCleanHost(url: string): string {
    return url.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

function getDisplayName(friend: FriendItem, uid: string | null): string {
    if (friend.name.includes("NodeSeek#") || friend.name.startsWith("UID:")) {
        const stripped = friend.name.replace(/NodeSeek#\d+\s*的?空间?/i, "").trim();
        if (stripped) return stripped;
        if (uid) return `UID: ${uid}`;
    }
    return friend.name;
}

/**
 * Hook encapsulating NodeSeek metadata discovery and in-place friend profile synchronization.
 */
export function useFriendNsRefresh(
    friend: FriendItem,
    parsed: ReturnType<typeof parseFriendCategory>,
    onUpdate?: () => void,
    onError?: (msg: string) => void,
) {
    const { category, cleanDesc, spaceUrl } = parsed;
    const uid = extractFriendNodeSeekUid(friend, parsed);
    const displayName = getDisplayName(friend, uid);

    const [isRefreshingNs, setIsRefreshingNs] = useState(false);
    const [refreshNsDone, setRefreshNsDone] = useState(false);
    const focusCleanupRef = useRef<(() => void) | null>(null);
    const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (focusCleanupRef.current) {
                focusCleanupRef.current();
                focusCleanupRef.current = null;
            }
            if (doneTimerRef.current) {
                clearTimeout(doneTimerRef.current);
            }
        };
    }, []);

    const scheduleDoneReset = () => {
        if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
        doneTimerRef.current = setTimeout(() => setRefreshNsDone(false), 2500);
    };

    const handleQuickRefreshNs = async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const target = spaceUrl || (uid ? `https://www.nodeseek.com/space/${uid}#/general` : (friend.url.includes("nodeseek") ? friend.url : ""));
        if (!target && !uid) return;
        setIsRefreshingNs(true);
        setRefreshNsDone(false);

        try {
            const [clientDetail, clientAvatar] = await Promise.all([
                uid ? fetchClientSideNsDetail(uid) : Promise.resolve(null),
                uid ? fetchClientAvatarBase64(uid) : Promise.resolve(null),
            ]);

            let serverData: Record<string, any> | null = null;
            try {
                const res = await postFriendApiJson<Record<string, any>>("/api/friend/extract-source-avatar", {
                    sourceUrl: target || (uid ? `https://www.nodeseek.com/space/${uid}#/general` : ""),
                    name: friend.name,
                    clientNsDetail: clientDetail || undefined,
                    clientAvatarBase64: clientAvatar || undefined,
                });
                if (res.ok) {
                    serverData = res.data;
                }
            } catch (netErr) {
                console.warn("Server extract error, falling back to client-only:", netErr);
            }

            let finalNsDetail: NSUserData | null = serverData?.nsDetail || clientDetail;
            if (!finalNsDetail) {
                const clipParsed = await readNodeSeekFromClipboard();
                if (clipParsed) {
                    finalNsDetail = {
                        name: clipParsed.name || displayName || friend.name,
                        member_name: clipParsed.name || displayName || friend.name,
                        rank: clipParsed.rank ?? 1,
                        coin: clipParsed.coin ?? 0,
                        days: clipParsed.days ?? 1,
                        posts: clipParsed.posts ?? 0,
                        comments: clipParsed.comments ?? 0,
                        bio: clipParsed.bio ?? "",
                    };
                }
            }

            const serverAvatarUrl = serverData?.avatarUrl || "";
            const isR2Avatar = serverAvatarUrl.includes("/api/blob/");
            const finalAvatarUrl = isR2Avatar
                ? serverAvatarUrl
                : (uid ? `https://www.nodeseek.com/avatar/${uid}.png` : sanitizeAvatarUrl(serverAvatarUrl || friend.avatar));

            if (!finalNsDetail && uid) {
                if (focusCleanupRef.current) {
                    focusCleanupRef.current();
                }
                focusCleanupRef.current = await openNodeSeekInfoAndListenForCopy(uid, async (parsedNs) => {
                    const newDesc = formatFriendDesc(category, cleanDesc || `${displayName}的空间`, {
                        spaceUrl: serverData?.spaceUrl || spaceUrl || `https://www.nodeseek.com/space/${uid}#/general`,
                        avatarMode: parsed.avatarMode,
                        siteAvatar: parsed.siteAvatar,
                        nsAvatar: finalAvatarUrl || parsed.nsAvatar,
                        nsData: {
                            name: parsedNs.name || displayName || friend.name,
                            rank: parsedNs.rank ?? 1,
                            coin: parsedNs.coin ?? 0,
                            days: parsedNs.days ?? 1,
                            posts: parsedNs.posts ?? 0,
                            comments: parsedNs.comments ?? 0,
                            bio: parsedNs.bio ?? "",
                        },
                    });
                    await client.friend.update(friend.id, {
                        name: parsedNs.name || displayName || friend.name,
                        desc: newDesc,
                        avatar: finalAvatarUrl,
                    });
                    setRefreshNsDone(true);
                    if (onUpdate) onUpdate();
                    scheduleDoneReset();
                });
            }

            if (finalNsDetail || isR2Avatar) {
                const payload = buildSyncedFriendUpdate({
                    friend,
                    parsed,
                    uid,
                    nsDetail: finalNsDetail,
                    serverData,
                    fallbackDisplayName: displayName || friend.name,
                    fallbackAvatarUrl: finalAvatarUrl,
                });

                const updateRes = await client.friend.update(friend.id, payload);

                if (updateRes.error) {
                    throw new Error(typeof updateRes.error.value === "string" ? updateRes.error.value : "更新失败");
                }

                setRefreshNsDone(true);
                emitToast(`已同步「${payload.name}」资产数据`, "success");
                if (onUpdate) onUpdate();
                scheduleDoneReset();
            } else if (!uid && onError) {
                onError("未获取到坛友资产数据，请检查 UID 或重新操作");
            }
        } catch (err: any) {
            console.error("Quick refresh NS failed:", err);
            if (onError) {
                onError(err?.message || "同步坛友资产失败");
            }
        } finally {
            setIsRefreshingNs(false);
        }
    };

    return {
        uid,
        displayName,
        isRefreshingNs,
        refreshNsDone,
        handleQuickRefreshNs,
    };
}

/**
 * Top-right restrained `#N` order badge with inline click-to-edit sort ordering for admins.
 */
export function FriendOrderBadge({
    friend,
    index,
    displayName,
    canEdit,
    onReorder,
    variant = "inline",
}: {
    friend: FriendItem;
    index: number;
    displayName: string;
    canEdit: boolean;
    onReorder?: (friendId: number, newSortOrder: number) => void;
    variant?: "inline" | "glass";
}) {
    const [isEditing, setIsEditing] = useState(false);
    const [draft, setDraft] = useState(() => String(friend.sort_order ?? 0));
    const inputRef = useRef<HTMLInputElement | null>(null);
    const committedRef = useRef(false);

    const displayOrder = friend.sort_order != null && friend.sort_order !== 0 ? friend.sort_order : index + 1;

    useEffect(() => {
        if (!isEditing) {
            setDraft(String(friend.sort_order ?? 0));
        }
    }, [friend.sort_order, isEditing]);

    useEffect(() => {
        if (isEditing && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isEditing]);

    const commitOrder = (overrideValue?: string) => {
        if (committedRef.current) return;
        committedRef.current = true;
        const val = parseInt((overrideValue ?? draft).trim(), 10);
        setIsEditing(false);
        if (!isNaN(val) && val !== (friend.sort_order ?? 0) && onReorder) {
            onReorder(friend.id, val);
        }
    };

    const cancelEdit = () => {
        committedRef.current = true;
        setDraft(String(friend.sort_order ?? 0));
        setIsEditing(false);
    };

    if (!canEdit || !onReorder) {
        return (
            <span
                data-friend-order-badge="true"
                className={
                    variant === "glass"
                        ? "inline-flex items-center px-2 h-6 rounded-full bg-surface/85 backdrop-blur-md border border-hairline/75 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0 tabular-nums shadow-sm"
                        : "text-xs font-mono text-ink-muted/80 whitespace-nowrap shrink-0 tabular-nums"
                }
            >
                #{displayOrder}
            </span>
        );
    }

    if (isEditing) {
        return (
            <span
                data-friend-order-badge="true"
                onClick={(e) => e.stopPropagation()}
                className={
                    variant === "glass"
                        ? "inline-flex items-center gap-0.5 pl-2 pr-1 h-6 rounded-full bg-surface border border-theme/55 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0"
                        : "inline-flex items-center gap-0.5 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0"
                }
            >
                <span aria-hidden="true">#</span>
                <input
                    ref={inputRef}
                    type="number"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter") {
                            e.preventDefault();
                            commitOrder(e.currentTarget.value);
                        } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEdit();
                        }
                    }}
                    onBlur={(e) => commitOrder(e.currentTarget.value)}
                    className={
                        variant === "glass"
                            ? "w-11 h-5 text-center rounded bg-canvas border border-hairline focus:border-theme outline-none font-mono text-xs font-semibold text-ink tabular-nums"
                            : "w-11 h-6 text-center rounded-md bg-canvas border border-theme/55 focus:border-theme outline-none font-mono text-xs font-semibold text-ink tabular-nums"
                    }
                    title="输入排序序号敲回车即时排序 (数字越小越靠前，0 为默认)"
                    aria-label={`${displayName} 排序序号`}
                />
            </span>
        );
    }

    return (
        <button
            type="button"
            data-friend-order-badge="true"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                committedRef.current = false;
                setDraft(String(friend.sort_order ?? 0));
                setIsEditing(true);
            }}
            className={
                variant === "glass"
                    ? "inline-flex items-center px-2 h-6 rounded-full bg-surface/85 backdrop-blur-md border border-hairline/75 text-xs font-mono text-ink-muted hover:text-theme hover:border-theme/50 transition whitespace-nowrap shrink-0 cursor-pointer tabular-nums shadow-sm"
                    : "inline-flex items-center px-1.5 h-5 rounded-md text-xs font-mono text-ink-muted/80 hover:text-theme hover:bg-theme/10 border border-transparent hover:border-theme/30 transition whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
            }
            title="点击修改排序序号 (数字越小越靠前，0 为默认)"
            aria-label={`调整 ${displayName} 排序序号，当前 #${displayOrder}`}
        >
            #{displayOrder}
        </button>
    );
}

const FRIEND_CATEGORY_VISUALS: Record<string, { icon: string; dot: string; activeBg: string }> = {
    "博客": { icon: "ri-quill-pen-line", dot: "bg-rose-400", activeBg: "border-rose-400/50 bg-rose-500/10 text-rose-600 dark:text-rose-300" },
    "主机": { icon: "ri-server-line", dot: "bg-sky-400", activeBg: "border-sky-400/50 bg-sky-500/10 text-sky-600 dark:text-sky-300" },
    "探针": { icon: "ri-radar-line", dot: "bg-emerald-400", activeBg: "border-emerald-400/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300" },
    "工具": { icon: "ri-compasses-2-line", dot: "bg-amber-400", activeBg: "border-amber-400/50 bg-amber-500/10 text-amber-600 dark:text-amber-300" },
    "社区": { icon: "ri-planet-line", dot: "bg-violet-400", activeBg: "border-violet-400/50 bg-violet-500/10 text-violet-600 dark:text-violet-300" },
    "灵感": { icon: "ri-sparkling-2-line", dot: "bg-teal-400", activeBg: "border-teal-400/50 bg-teal-500/10 text-teal-600 dark:text-teal-300" },
};

function getFriendCategoryVisual(category: string): { icon: string; dot: string; activeBg: string } {
    if (FRIEND_CATEGORY_VISUALS[category]) {
        return FRIEND_CATEGORY_VISUALS[category];
    }
    return {
        icon: "ri-bookmark-3-line",
        dot: "bg-theme",
        activeBg: "border-theme/55 bg-theme/10 text-theme",
    };
}

function FriendCategoryControl({
    friend,
    category,
    categories,
    isAdmin,
    onMoveCategory,
    pill = false,
    variant = "inline",
}: {
    friend: FriendItem;
    category: string;
    categories?: string[];
    isAdmin: boolean;
    onMoveCategory?: (friend: FriendItem, newCat: string) => void;
    pill?: boolean;
    variant?: "inline" | "glass";
}) {
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState<{ top: number; right: number }>({ top: 0, right: 16 });
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);

    const isInteractive = Boolean(isAdmin && categories && onMoveCategory);
    const visual = getFriendCategoryVisual(category);
    const options = categories && categories.length > 0
        ? (categories.includes(category) ? categories : [category, ...categories])
        : [category];

    useEffect(() => {
        if (!open) return;

        const updatePosition = () => {
            const btn = triggerRef.current;
            if (!btn || typeof window === "undefined") return;
            const rect = btn.getBoundingClientRect();
            const estimatedHeight = Math.ceil(options.length / 2) * 38 + 44;
            const openUpward = rect.bottom + estimatedHeight + 12 > window.innerHeight && rect.top > estimatedHeight;
            setCoords({
                top: openUpward ? Math.max(8, rect.top - estimatedHeight - 6) : Math.min(window.innerHeight - 80, rect.bottom + 6),
                right: Math.max(12, window.innerWidth - rect.right),
            });
        };

        updatePosition();

        const handlePointerDown = (e: PointerEvent | MouseEvent) => {
            const target = e.target as Node | null;
            if (
                triggerRef.current?.contains(target) ||
                popoverRef.current?.contains(target)
            ) {
                return;
            }
            setOpen(false);
        };

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.preventDefault();
                setOpen(false);
                triggerRef.current?.focus();
            }
        };

        window.addEventListener("resize", updatePosition);
        window.addEventListener("scroll", updatePosition, true);
        document.addEventListener("pointerdown", handlePointerDown);
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            window.removeEventListener("resize", updatePosition);
            window.removeEventListener("scroll", updatePosition, true);
            document.removeEventListener("pointerdown", handlePointerDown);
            document.removeEventListener("keydown", handleKeyDown);
        };
    }, [open, options.length]);

    const paddingClass =
        variant === "glass"
            ? "px-2.5 h-6"
            : pill
            ? "px-2.5 py-0.5"
            : "px-2 h-6";
    const surfaceStyle =
        variant === "glass"
            ? "inline-flex items-center gap-1 rounded-full border border-hairline/75 bg-surface/85 backdrop-blur-md text-ink shadow-sm"
            : `inline-flex items-center gap-1 ${pill ? "rounded-full" : "rounded-full"} border border-hairline/80 bg-canvas/85 text-ink shadow-sm`;

    if (isInteractive && onMoveCategory) {
        const popover =
            open && typeof document !== "undefined"
                ? createPortal(
                      <div
                          ref={popoverRef}
                          data-friend-category-popover="true"
                          role="listbox"
                          aria-label={`选择 ${friend.name} 分组`}
                          style={{ top: `${coords.top}px`, right: `${coords.right}px` }}
                          onClick={(e) => e.stopPropagation()}
                          className="fixed z-[9999] w-[204px] rounded-2xl border border-hairline bg-surface/95 p-2 backdrop-blur-xl shadow-xl ani-show"
                      >
                          <div className="flex items-center justify-between px-1.5 pb-1.5 mb-1.5 border-b border-hairline/70">
                              <span className="text-xs font-medium text-ink-muted">切换星域分组</span>
                              <span className="font-mono text-xs text-ink-muted/75">{options.length}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                              {options.map((catOpt) => {
                                  const itemVisual = getFriendCategoryVisual(catOpt);
                                  const isSelected = catOpt === category;
                                  return (
                                      <button
                                          key={catOpt}
                                          type="button"
                                          role="option"
                                          aria-selected={isSelected}
                                          onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setOpen(false);
                                              if (catOpt !== category) {
                                                  onMoveCategory(friend, catOpt);
                                              }
                                          }}
                                          className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition cursor-pointer ${
                                              isSelected
                                                  ? `${itemVisual.activeBg} font-semibold shadow-sm`
                                                  : "border-hairline/65 bg-canvas/55 text-ink hover:border-theme/45 hover:bg-theme/10 hover:text-theme font-medium"
                                          }`}
                                      >
                                          <span className="inline-flex items-center gap-1.5 min-w-0">
                                              <i className={`${itemVisual.icon} text-xs shrink-0`} aria-hidden="true" />
                                              <span className="truncate">{catOpt}</span>
                                          </span>
                                          {isSelected ? (
                                              <i className="ri-check-line text-xs shrink-0" aria-hidden="true" />
                                          ) : (
                                              <span className={`h-1.5 w-1.5 rounded-full shrink-0 opacity-75 ${itemVisual.dot}`} aria-hidden="true" />
                                          )}
                                      </button>
                                  );
                              })}
                          </div>
                      </div>,
                      document.body,
                  )
                : null;

        return (
            <>
                <button
                    ref={triggerRef}
                    type="button"
                    data-friend-category-control="true"
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    aria-label={`当前分组 ${category}，点击切换 ${friend.name} 分组`}
                    title="点击展开创意分组面板"
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setOpen((prev) => !prev);
                    }}
                    className={`group/cat text-xs ${paddingClass} ${surfaceStyle} ${
                        open
                            ? "border-theme text-theme ring-1 ring-theme/30"
                            : "hover:border-theme/55 hover:text-theme"
                    } font-medium cursor-pointer whitespace-nowrap shrink-0 transition-all`}
                >
                    <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${visual.dot}`} aria-hidden="true" />
                    <i className={`${visual.icon} text-xs opacity-75 group-hover/cat:opacity-100 shrink-0`} aria-hidden="true" />
                    <span>{category}</span>
                    <i
                        className={`ri-arrow-down-s-line text-xs text-ink-muted transition-transform duration-150 shrink-0 ${
                            open ? "rotate-180 text-theme" : ""
                        }`}
                        aria-hidden="true"
                    />
                </button>
                {popover}
            </>
        );
    }

    return (
        <span
            data-friend-category-control="true"
            className={`text-xs ${paddingClass} ${surfaceStyle} font-medium whitespace-nowrap shrink-0`}
        >
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${visual.dot}`} aria-hidden="true" />
            <span>{category}</span>
        </span>
    );
}

function FriendAdminButtons({
    displayName,
    uid,
    showNsRefresh,
    isRefreshingNs,
    refreshNsDone,
    rounded = false,
    onQuickRefreshNs,
    onEdit,
    onDelete,
}: {
    displayName: string;
    uid: string | null;
    showNsRefresh: boolean;
    isRefreshingNs: boolean;
    refreshNsDone: boolean;
    rounded?: boolean;
    onQuickRefreshNs: (e: React.MouseEvent) => void;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const btnSize = rounded ? "h-5 w-5 rounded-full" : "h-6 w-6 rounded-md";
    return (
        <>
            {uid && showNsRefresh ? (
                <button
                    type="button"
                    onClick={onQuickRefreshNs}
                    disabled={isRefreshingNs}
                    className={`${btnSize} inline-flex items-center justify-center text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 transition cursor-pointer shrink-0`}
                    title={refreshNsDone ? "更正成功！" : "更正/同步坛友资产"}
                    aria-label="更正或同步坛友资产"
                >
                    <i className={`ri-refresh-line text-xs ${isRefreshingNs ? "animate-spin" : ""}`} />
                </button>
            ) : null}
            <button
                type="button"
                onClick={onEdit}
                className={`${btnSize} inline-flex items-center justify-center text-ink-muted hover:text-theme hover:bg-theme/10 transition cursor-pointer shrink-0`}
                title="编辑友链"
                aria-label={`编辑友链 ${displayName}`}
            >
                <i className="ri-edit-line text-xs" />
            </button>
            <button
                type="button"
                onClick={onDelete}
                className={`${btnSize} inline-flex items-center justify-center text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer shrink-0`}
                title="删除友链"
                aria-label={`删除友链 ${displayName}`}
            >
                <i className="ri-delete-bin-line text-xs" />
            </button>
        </>
    );
}

function FriendPendingBadges({
    isAdmin,
    onApprove,
    onReject,
    className = "",
}: {
    isAdmin: boolean;
    onApprove: () => void;
    onReject: () => void;
    className?: string;
}) {
    return (
        <div className={`flex items-center gap-1 shrink-0 ${className}`.trim()}>
            <span className="px-1.5 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-xs whitespace-nowrap shrink-0">
                待审核
            </span>
            {isAdmin ? (
                <>
                    <button
                        type="button"
                        onClick={onApprove}
                        className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-white font-bold text-xs hover:bg-emerald-600 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                        通过
                    </button>
                    <button
                        type="button"
                        onClick={onReject}
                        className="px-1.5 py-0.5 rounded-md bg-rose-500 text-white font-bold text-xs hover:bg-rose-600 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                        拒绝
                    </button>
                </>
            ) : null}
        </div>
    );
}

function FriendAvatarPlate({
    src,
    alt,
    fallbackText,
    nsAvatar,
    siteAvatar,
    avatarMode,
    sizeClass,
}: {
    src: string;
    alt: string;
    fallbackText: string;
    nsAvatar?: string;
    siteAvatar?: string;
    avatarMode?: string;
    sizeClass: string;
}) {
    return (
        <div className="relative shrink-0">
            <ImageWithFallback
                src={src}
                alt={alt}
                fallbackText={fallbackText}
                surfaceTone="light-badge"
                className={sizeClass}
            />
            {nsAvatar && siteAvatar && avatarMode === "dual" ? (
                <ImageWithFallback
                    src={sanitizeAvatarUrl(nsAvatar)}
                    alt="NodeSeek"
                    fallbackText="N"
                    surfaceTone="light-badge"
                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full object-cover border-2 border-surface shadow-sm"
                    title="NodeSeek 坛友认证"
                />
            ) : null}
        </div>
    );
}

function FriendExpandableDesc({
    displayDesc,
    canExpandDesc,
    isExpanded,
    onToggle,
    centered = false,
}: {
    displayDesc: string;
    canExpandDesc: boolean;
    isExpanded: boolean;
    onToggle: () => void;
    centered?: boolean;
}) {
    return (
        <div className={centered ? "mt-2.5 w-full" : "mt-2"}>
            <p
                onClick={() => canExpandDesc && onToggle()}
                className={`text-xs text-ink-muted leading-relaxed transition-all duration-200 ${
                    isExpanded ? "" : "line-clamp-3"
                } ${canExpandDesc ? "cursor-pointer" : ""}`}
            >
                {displayDesc}
            </p>
            {canExpandDesc ? (
                <button
                    type="button"
                    onClick={onToggle}
                    className="mt-1 text-xs text-theme/85 hover:text-theme hover:underline cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                    {isExpanded ? "收起简介" : "展开全部"}
                </button>
            ) : null}
        </div>
    );
}

/**
 * Mode 1: Architectural horizontal business card ("横版名片") with 48x48 pearl-matted logo,
 * serif/sans typographic contrast, and integrated bottom NodeSeek strip.
 */
export function FriendCard({
    friend,
    index,
    categories,
    onEdit,
    onDelete,
    onApprove,
    onReject,
    onUpdate,
    onError,
    onMoveCategory,
    onReorder,
}: FriendCardProps) {
    const profile = useContext(ProfileContext);
    const parsed = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
    const { category, cleanDesc, spaceUrl, nsData } = parsed;
    const { uid, displayName, isRefreshingNs, refreshNsDone, handleQuickRefreshNs } = useFriendNsRefresh(
        friend,
        parsed,
        onUpdate,
        onError,
    );
    const [isDescExpanded, setIsDescExpanded] = useState(false);

    const primaryUrl = safeHttpUrl(spaceUrl) || safeHttpUrl(friend.url);
    const cleanHost = getCleanHost(friend.url);
    const displayDesc = cleanDesc || "个人技术生活随想";
    const canExpandDesc = displayDesc.length > 68;
    const hasNsData = Boolean(uid || nsData);
    const isPending = friend.accepted === 0;
    const isAdmin = Boolean(profile?.permission);

    return (
        <article className="group relative bg-surface border border-hairline rounded-xl hover:border-theme/45 hover:shadow-sm transition-all duration-200 flex flex-col font-sans">
            <div className="p-4 flex items-start gap-3.5 min-w-0">
                <div className="mt-0.5 shrink-0 rounded-xl ring-1 ring-hairline/40 shadow-sm">
                    <FriendAvatarPlate
                        src={sanitizeAvatarUrl(friend.avatar)}
                        alt={friend.name}
                        fallbackText={displayName}
                        nsAvatar={parsed.nsAvatar}
                        siteAvatar={parsed.siteAvatar}
                        avatarMode={parsed.avatarMode}
                        sizeClass="w-12 h-12 rounded-xl object-cover border border-hairline group-hover:scale-[1.03] transition-transform"
                    />
                </div>

                <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                        <a
                            href={primaryUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-serif font-semibold text-[15px] leading-snug tracking-tight text-ink hover:text-theme transition truncate min-w-0 flex-1"
                            title={displayName}
                        >
                            {displayName}
                        </a>

                        <div
                            onClick={(e) => e.stopPropagation()}
                            data-friend-top-right="true"
                            className="relative flex items-center gap-1.5 shrink-0"
                        >
                            {isAdmin ? (
                                <div className="flex items-center gap-0.5 sm:absolute sm:right-full sm:mr-1 sm:top-1/2 sm:-translate-y-1/2 sm:z-20 sm:bg-surface sm:border sm:border-hairline sm:rounded-lg sm:px-0.5 sm:py-0.5 sm:shadow-sm sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:focus-within:opacity-100 sm:focus-within:pointer-events-auto transition-opacity">
                                    <FriendAdminButtons
                                        displayName={displayName}
                                        uid={uid}
                                        showNsRefresh={true}
                                        isRefreshingNs={isRefreshingNs}
                                        refreshNsDone={refreshNsDone}
                                        onQuickRefreshNs={handleQuickRefreshNs}
                                        onEdit={onEdit}
                                        onDelete={onDelete}
                                    />
                                </div>
                            ) : null}

                            <FriendCategoryControl
                                friend={friend}
                                category={category}
                                categories={categories}
                                isAdmin={isAdmin}
                                onMoveCategory={onMoveCategory}
                            />

                            <FriendOrderBadge
                                friend={friend}
                                index={index}
                                displayName={displayName}
                                canEdit={Boolean(isAdmin && onReorder)}
                                onReorder={onReorder}
                            />
                        </div>
                    </div>

                    <div className="mt-1 flex items-center min-w-0">
                        <a
                            href={safeHttpUrl(friend.url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 min-w-0 max-w-full text-xs text-ink-muted/85 hover:text-theme transition font-mono"
                        >
                            <span className="truncate">{cleanHost}</span>
                            <i className="ri-arrow-right-up-line text-xs shrink-0" aria-hidden="true" />
                        </a>
                    </div>

                    <FriendExpandableDesc
                        displayDesc={displayDesc}
                        canExpandDesc={canExpandDesc}
                        isExpanded={isDescExpanded}
                        onToggle={() => setIsDescExpanded((prev) => !prev)}
                    />
                </div>
            </div>

            {hasNsData || isPending ? (
                <div
                    data-friend-card-footer="true"
                    className="px-4 py-2.5 border-t border-hairline/75 bg-canvas/55 rounded-b-xl flex items-center justify-between gap-2 flex-wrap"
                >
                    <NodeSeekAccountCard uid={uid} nsData={nsData} />

                    {isPending ? (
                        <FriendPendingBadges
                            isAdmin={isAdmin}
                            onApprove={onApprove}
                            onReject={onReject}
                            className="ml-auto"
                        />
                    ) : null}
                </div>
            ) : null}
        </article>
    );
}

/**
 * Mode 2: Exhibition monograph portrait card ("画册卡") with 16:9 subtle banner sheen,
 * centered cross-seam avatar ring, and crisp hairline domain footer.
 */
export function PolaroidFriendCard({
    friend,
    index,
    categories,
    onEdit,
    onDelete,
    onApprove,
    onReject,
    onUpdate,
    onError,
    onMoveCategory,
    onReorder,
}: FriendCardProps) {
    const profile = useContext(ProfileContext);
    const parsed = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
    const { category, cleanDesc, spaceUrl, nsData } = parsed;
    const { uid, displayName, isRefreshingNs, refreshNsDone, handleQuickRefreshNs } = useFriendNsRefresh(
        friend,
        parsed,
        onUpdate,
        onError,
    );
    const [isDescExpanded, setIsDescExpanded] = useState(false);

    const primaryUrl = safeHttpUrl(spaceUrl) || safeHttpUrl(friend.url);
    const safeAvatar = sanitizeAvatarUrl(friend.avatar);
    const cleanHost = getCleanHost(friend.url);
    const displayDesc = cleanDesc || "个人技术生活随想";
    const canExpandDesc = displayDesc.length > 68;
    const hasNsData = Boolean(uid || nsData);
    const isPending = friend.accepted === 0;
    const isAdmin = Boolean(profile?.permission);

    return (
        <article className="group relative bg-surface border border-hairline rounded-xl overflow-hidden hover:border-theme/45 hover:shadow-md transition-all duration-300 flex flex-col font-sans">
            <div
                data-friend-gallery-banner="true"
                className="aspect-[16/9] w-full relative overflow-hidden bg-gradient-to-br from-theme/15 via-theme-secondary/10 to-canvas border-b border-hairline/65 select-none"
            >
                {safeAvatar ? (
                    <img
                        src={safeAvatar}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        onError={(e) => {
                            e.currentTarget.style.display = "none";
                        }}
                        className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-150 blur-2xl opacity-35 dark:opacity-25 saturate-150"
                    />
                ) : null}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface/75 via-surface/15 to-transparent"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-surface/10 to-surface/35 opacity-80"
                />

                <div
                    onClick={(e) => e.stopPropagation()}
                    data-friend-top-right="true"
                    className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5"
                >
                    {isAdmin ? (
                        <div className="flex items-center gap-0.5 h-6 px-1 rounded-full bg-surface/85 backdrop-blur-md border border-hairline/75 shadow-sm sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:focus-within:opacity-100 sm:focus-within:pointer-events-auto transition-opacity">
                            <FriendAdminButtons
                                displayName={displayName}
                                uid={uid}
                                showNsRefresh={true}
                                isRefreshingNs={isRefreshingNs}
                                refreshNsDone={refreshNsDone}
                                rounded={true}
                                onQuickRefreshNs={handleQuickRefreshNs}
                                onEdit={onEdit}
                                onDelete={onDelete}
                            />
                        </div>
                    ) : null}

                    <FriendCategoryControl
                        friend={friend}
                        category={category}
                        categories={categories}
                        isAdmin={isAdmin}
                        onMoveCategory={onMoveCategory}
                        pill={true}
                        variant="glass"
                    />

                    <FriendOrderBadge
                        friend={friend}
                        index={index}
                        displayName={displayName}
                        canEdit={Boolean(isAdmin && onReorder)}
                        onReorder={onReorder}
                        variant="glass"
                    />
                </div>
            </div>

            <div className="relative z-10 -mt-8 flex justify-center px-4">
                <div className="relative inline-flex p-1.5 rounded-2xl bg-surface border border-hairline ring-4 ring-surface/85 shadow-sm transition-transform duration-300 group-hover:scale-[1.04]">
                    <FriendAvatarPlate
                        src={safeAvatar}
                        alt={friend.name}
                        fallbackText={displayName}
                        nsAvatar={parsed.nsAvatar}
                        siteAvatar={parsed.siteAvatar}
                        avatarMode={parsed.avatarMode}
                        sizeClass="w-14 h-14 rounded-xl object-cover"
                    />
                </div>
            </div>

            <div className="px-4 pt-3 pb-3.5 flex flex-col items-center text-center flex-1 min-w-0">
                <a
                    href={primaryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-serif font-semibold text-[15px] leading-snug tracking-tight text-ink hover:text-theme transition truncate max-w-full block"
                    title={displayName}
                >
                    {displayName}
                </a>

                {isPending ? (
                    <FriendPendingBadges
                        isAdmin={isAdmin}
                        onApprove={onApprove}
                        onReject={onReject}
                        className="mt-2 justify-center flex-wrap"
                    />
                ) : null}

                <FriendExpandableDesc
                    displayDesc={displayDesc}
                    canExpandDesc={canExpandDesc}
                    isExpanded={isDescExpanded}
                    onToggle={() => setIsDescExpanded((prev) => !prev)}
                    centered={true}
                />

                {hasNsData ? (
                    <div data-friend-card-footer="true" className="mt-2.5 w-full flex justify-center">
                        <NodeSeekAccountCard uid={uid} nsData={nsData} centered />
                    </div>
                ) : null}

                <div
                    data-friend-gallery-domain="true"
                    className="mt-3 pt-2.5 w-full border-t border-hairline/70 flex items-center justify-center"
                >
                    <a
                        href={safeHttpUrl(friend.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 max-w-full text-xs font-mono text-ink-muted/80 hover:text-theme transition"
                    >
                        <span className="truncate">{cleanHost}</span>
                        <i className="ri-arrow-right-up-line text-xs shrink-0" aria-hidden="true" />
                    </a>
                </div>
            </div>
        </article>
    );
}

/**
 * Mode 3: Broadsheet catalog index row ("书签行") with monospace domain and single-line bio.
 */
export function CompactFriendRow({
    friend,
    index,
    categories,
    onEdit,
    onDelete,
    onApprove,
    onReject,
    onUpdate,
    onError,
    onMoveCategory,
    onReorder,
}: FriendCardProps) {
    const profile = useContext(ProfileContext);
    const parsed = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
    const { category, cleanDesc, spaceUrl } = parsed;
    const { uid, displayName, isRefreshingNs, refreshNsDone, handleQuickRefreshNs } = useFriendNsRefresh(
        friend,
        parsed,
        onUpdate,
        onError,
    );
    const primaryUrl = safeHttpUrl(spaceUrl) || safeHttpUrl(friend.url);
    const cleanHost = getCleanHost(friend.url);
    const isAdmin = Boolean(profile?.permission);

    return (
        <div className="group px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4 hover:bg-canvas/60 transition-colors text-xs font-sans">
            <div className="flex items-center gap-3 min-w-0 flex-1">
                <ImageWithFallback
                    src={sanitizeAvatarUrl(friend.avatar)}
                    alt={friend.name}
                    fallbackText={displayName}
                    surfaceTone="light-badge"
                    className="w-8 h-8 rounded-lg object-cover shrink-0 border border-hairline"
                />
                <a
                    href={primaryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-serif font-semibold text-sm text-ink hover:text-theme transition whitespace-nowrap shrink-0 max-w-[160px] sm:max-w-[200px] truncate"
                    title={displayName}
                >
                    {displayName}
                </a>
                <span className="hidden md:inline text-xs font-mono text-ink-muted/80 whitespace-nowrap shrink-0 max-w-[190px] truncate">
                    {cleanHost}
                </span>
                <span className="hidden sm:inline min-w-0 flex-1 truncate text-xs text-ink-muted">
                    {cleanDesc || "个人技术生活随想"}
                </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto">
                <FriendCategoryControl
                    friend={friend}
                    category={category}
                    categories={categories}
                    isAdmin={isAdmin}
                    onMoveCategory={onMoveCategory}
                />

                {friend.accepted === 0 ? (
                    <FriendPendingBadges
                        isAdmin={isAdmin}
                        onApprove={onApprove}
                        onReject={onReject}
                    />
                ) : null}

                <FriendOrderBadge
                    friend={friend}
                    index={index}
                    displayName={displayName}
                    canEdit={Boolean(isAdmin && onReorder)}
                    onReorder={onReorder}
                />

                <a
                    href={safeHttpUrl(friend.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center h-6 w-6 rounded-md text-ink-muted hover:text-theme hover:bg-theme/10 transition shrink-0"
                    title="访问站点"
                    aria-label={`访问 ${displayName}`}
                >
                    <i className="ri-external-link-line text-xs" />
                </a>

                {isAdmin ? (
                    <div className="flex items-center gap-0.5 shrink-0">
                        <FriendAdminButtons
                            displayName={displayName}
                            uid={uid}
                            showNsRefresh={friend.accepted !== 0}
                            isRefreshingNs={isRefreshingNs}
                            refreshNsDone={refreshNsDone}
                            onQuickRefreshNs={handleQuickRefreshNs}
                            onEdit={onEdit}
                            onDelete={onDelete}
                        />
                    </div>
                ) : null}
            </div>
        </div>
    );
}

/**
 * Admin-only banner listing pending friend link applications with quick approve/reject controls.
 */
export function PendingApplicationsBanner({
    pendingFriends,
    onApprove,
    onReject,
}: {
    pendingFriends: FriendItem[];
    onApprove: (id: number) => void;
    onReject: (id: number) => void;
}) {
    if (pendingFriends.length === 0) return null;
    return (
        <div className="mb-6 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-medium min-w-0">
                <i className="ri-time-line text-base shrink-0" />
                <span>有 {pendingFriends.length} 条待审核的友链申请等待处理</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
                {pendingFriends.map((p) => (
                    <div key={p.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-amber-500/30 text-xs whitespace-nowrap shrink-0">
                        <span className="font-medium truncate max-w-[120px]">{p.name}</span>
                        <button
                            type="button"
                            onClick={() => onApprove(p.id)}
                            className="inline-flex items-center justify-center text-emerald-600 hover:text-emerald-700 font-bold ml-1 cursor-pointer shrink-0"
                            title="通过审核"
                            aria-label={`通过 ${p.name} 的友链申请`}
                        >
                            <i className="ri-check-line text-sm" />
                        </button>
                        <button
                            type="button"
                            onClick={() => onReject(p.id)}
                            className="inline-flex items-center justify-center text-rose-500 hover:text-rose-600 font-bold ml-1 cursor-pointer shrink-0"
                            title="拒绝申请"
                            aria-label={`拒绝 ${p.name} 的友链申请`}
                        >
                            <i className="ri-close-line text-sm" />
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}

const VIEW_MODES: Array<{ id: FriendViewStyle; label: string; desc: string; icon: string }> = [
    { id: "card", label: "横版名片", desc: "精致商务名片", icon: "ri-layout-grid-line" },
    { id: "polaroid", label: "画廊卡", desc: "视觉展览琉璃卡", icon: "ri-polaroid-line" },
    { id: "compact", label: "书签行", desc: "极简刊物名录", icon: "ri-list-check-2" },
];

/**
 * Single-row directory toolbar combining segmented categories, search filter, and 3-way view switcher.
 */
export function FriendsToolbar({
    categories,
    activeCategory,
    onSelectCategory,
    isAdmin,
    onOpenManageCategories,
    searchKeyword,
    onSearchChange,
    viewStyle,
    onViewStyleChange,
}: {
    categories: string[];
    activeCategory: string;
    onSelectCategory: (cat: string) => void;
    isAdmin: boolean;
    onOpenManageCategories: () => void;
    searchKeyword: string;
    onSearchChange: (val: string) => void;
    viewStyle: FriendViewStyle;
    onViewStyleChange: (style: FriendViewStyle) => void;
}) {
    return (
        <div
            data-friends-toolbar="true"
            className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-5 mb-6 border-b border-hairline/80"
        >
            <div className="flex items-center gap-2 min-w-0 max-w-full">
                <div
                    data-friends-category-segmented="true"
                    role="group"
                    aria-label="友邻分类筛选"
                    className="inline-flex items-center bg-ink/[0.05] p-0.5 rounded-lg border border-hairline/70 overflow-x-auto scrollbar-none max-w-full"
                >
                    {["全部", ...categories].map((cat) => {
                        const isActive = activeCategory === cat;
                        return (
                            <button
                                key={cat}
                                type="button"
                                aria-pressed={isActive}
                                onClick={() => onSelectCategory(cat)}
                                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                    isActive ? "bg-surface text-ink shadow-sm font-semibold" : "text-ink-muted hover:text-ink"
                                }`}
                            >
                                {cat}
                            </button>
                        );
                    })}
                </div>

                {isAdmin ? (
                    <button
                        type="button"
                        onClick={onOpenManageCategories}
                        className="px-2.5 py-1 rounded-lg border border-dashed border-hairline bg-surface text-ink-muted hover:text-theme hover:border-theme/45 text-xs font-medium transition inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                        title="自定义新增、重命名或重排全站星廊分类"
                    >
                        <span>+ 管理分类</span>
                    </button>
                ) : null}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 shrink-0">
                <div className="relative flex-1 min-w-[150px] sm:flex-initial sm:w-52">
                    <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted text-xs pointer-events-none" />
                    <input
                        type="text"
                        value={searchKeyword}
                        onChange={(e) => onSearchChange(e.target.value)}
                        placeholder="搜索友邻名称或网址..."
                        className="w-full pl-8 pr-7 py-1.5 rounded-full text-xs bg-surface text-ink border border-hairline focus:outline-none focus:border-theme/55 transition placeholder:text-ink-muted"
                    />
                    {searchKeyword ? (
                        <button
                            type="button"
                            onClick={() => onSearchChange("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer shrink-0"
                            aria-label="清空搜索"
                        >
                            <i className="ri-close-circle-line text-xs" />
                        </button>
                    ) : null}
                </div>

                <div
                    role="group"
                    aria-label="视图切换"
                    className="inline-flex items-center bg-ink/[0.05] p-0.5 rounded-lg border border-hairline/70 shrink-0"
                >
                    {VIEW_MODES.map((modeOpt) => (
                        <button
                            key={modeOpt.id}
                            type="button"
                            aria-pressed={viewStyle === modeOpt.id}
                            onClick={() => onViewStyleChange(modeOpt.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                                viewStyle === modeOpt.id
                                    ? "bg-surface text-ink shadow-sm font-semibold"
                                    : "text-ink-muted hover:text-ink"
                            }`}
                            title={`${modeOpt.label} · ${modeOpt.desc}`}
                        >
                            <i className={`${modeOpt.icon} text-xs hidden sm:inline shrink-0`} />
                            <span>{modeOpt.label}</span>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
