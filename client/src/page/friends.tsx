import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { client } from "../app/runtime";
import { useAlert, useConfirm } from "../components/dialog";
import { Waiting } from "../components/loading";
import { GALLERY_CONTAINER_CLASS, PageHeader } from "../components/page-header";
import { SeoHead } from "../components/seo-head";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { ProfileContext } from "../state/profile";
import { emitToast } from "../utils/toast";
import {
    CompactFriendRow,
    FriendCard,
    FriendsToolbar,
    PendingApplicationsBanner,
    PolaroidFriendCard,
} from "./friends/friend-cards";
import {
    AddFriendModal,
    type CategoryRenameRule,
    EditFriendModal,
    ManageCategoriesModal,
} from "./friends/friend-modals";
import {
    DEFAULT_FRIEND_CATEGORIES,
    FRIEND_LIST_STYLE_STORAGE_KEY,
    type FriendItem,
    type FriendViewStyle,
    buildSyncedFriendUpdate,
    extractFriendNodeSeekUid,
    fetchClientAvatarBase64,
    formatFriendDesc,
    isR2MediaPath,
    normalizeCategory,
    parseFriendCategory,
    postFriendApiJson,
} from "./friends/ns-parser";

export type {
    AvatarDisplayMode,
    FriendItem,
    FriendViewStyle,
    NSUserData,
    NodeSeekUserData,
    ParsedFriendMeta,
} from "./friends/ns-parser";

export {
    DiamondRankSvg,
    DrumstickIcon,
    FRIEND_LIST_STYLE_STORAGE_KEY,
    NodeSeekAccountCard,
    PRESET_CATEGORIES,
    fetchClientAvatarBase64,
    fetchClientSideNsDetail,
    formatFriendDesc,
    normalizeCategory,
    parseFriendCategory,
    parseNodeSeekPastedText,
    sanitizeAvatarUrl,
} from "./friends/ns-parser";

function readSavedViewStyle(): FriendViewStyle {
    try {
        const saved = localStorage.getItem(FRIEND_LIST_STYLE_STORAGE_KEY);
        if (saved === "compact" || saved === "polaroid") return saved;
        return "card";
    } catch (err) {
        console.warn("Failed to read friends view style from localStorage:", err);
        return "card";
    }
}

function normalizeFriendsCategories(raw: unknown): string[] {
    const source = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_FRIEND_CATEGORIES;
    const deduped = Array.from(
        new Set(
            source
                .filter((cat): cat is string => typeof cat === "string" && cat.trim().length > 0)
                .map((cat) => normalizeCategory(cat))
                .filter((cat) => Boolean(cat) && cat !== "全部"),
        ),
    );
    return deduped.length > 0 ? deduped : DEFAULT_FRIEND_CATEGORIES;
}

/**
 * Starlight Neighbors ("星邻") directory page orchestrating categories, search, 3 view modes, and admin management.
 */
export function FriendsPage() {
    const { t } = useTranslation();
    const profile = useContext(ProfileContext);
    const siteConfig = useSiteConfig();

    const rawFriendsCategoriesKey = useMemo(() => {
        const raw = (siteConfig as any).friendsCategories;
        return Array.isArray(raw) ? JSON.stringify(raw) : "";
    }, [(siteConfig as any).friendsCategories]);

    const configuredCategories = useMemo(
        () => normalizeFriendsCategories((siteConfig as any).friendsCategories),
        [rawFriendsCategoriesKey],
    );
    const [categories, setCategories] = useState<string[]>(configuredCategories);
    const [isManageCategoriesOpen, setIsManageCategoriesOpen] = useState(false);

    useEffect(() => {
        setCategories(configuredCategories);
    }, [configuredCategories]);

    const [allFriends, setAllFriends] = useState<FriendItem[]>([]);
    const [status, setStatus] = useState<"idle" | "loading">("loading");
    const [activeCategory, setActiveCategory] = useState<string>("全部");
    const [searchKeyword, setSearchKeyword] = useState<string>("");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [viewStyle, setViewStyle] = useState<FriendViewStyle>(readSavedViewStyle);
    const [editingFriend, setEditingFriend] = useState<FriendItem | null>(null);
    const [isBatchRefreshing, setIsBatchRefreshing] = useState(false);
    const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
    const [isMirroringAllAvatars, setIsMirroringAllAvatars] = useState(false);

    const initialLoadRef = useRef(false);
    const { showAlert, AlertUI } = useAlert();
    const { showConfirm, ConfirmUI } = useConfirm();

    const reloadFriends = useCallback(() => {
        setStatus("loading");
        client.friend
            .list()
            .then(({ data }) => {
                if (data?.friend_list) {
                    setAllFriends(data.friend_list);
                }
                setStatus("idle");
            })
            .catch((err) => {
                console.warn("Failed to reload friends:", err);
                setStatus("idle");
            });
    }, []);

    useEffect(() => {
        if (!initialLoadRef.current) {
            initialLoadRef.current = true;
            reloadFriends();
        }
    }, [reloadFriends]);

    const approvedFriends = useMemo(() => allFriends.filter((f) => f.accepted === 1), [allFriends]);
    const pendingFriends = useMemo(() => allFriends.filter((f) => f.accepted === 0), [allFriends]);

    const filteredFriends = useMemo(() => {
        let list = approvedFriends;
        if (activeCategory !== "全部") {
            list = list.filter((f) => parseFriendCategory(f.desc, f.url, f.name, f.avatar).category === activeCategory);
        }
        if (searchKeyword.trim()) {
            const kw = searchKeyword.toLowerCase().trim();
            list = list.filter((f) => {
                const parsed = parseFriendCategory(f.desc, f.url, f.name, f.avatar);
                return (
                    f.name.toLowerCase().includes(kw) ||
                    f.url.toLowerCase().includes(kw) ||
                    (f.desc && f.desc.toLowerCase().includes(kw)) ||
                    parsed.cleanDesc.toLowerCase().includes(kw) ||
                    parsed.category.toLowerCase().includes(kw)
                );
            });
        }
        return list;
    }, [approvedFriends, activeCategory, searchKeyword]);

    const handleViewStyleChange = (style: FriendViewStyle) => {
        setViewStyle(style);
        try {
            localStorage.setItem(FRIEND_LIST_STYLE_STORAGE_KEY, style);
        } catch (err) {
            console.warn("Failed to persist friends view style:", err);
        }
    };

    const handleApprove = async (id: number) => {
        const { error } = await client.friend.update(id, { accepted: 1 });
        if (error) {
            showAlert(typeof error.value === "string" ? error.value : "审核通过失败");
            return;
        }
        emitToast("友链已审核通过", "success");
        reloadFriends();
    };

    const handleReject = async (id: number) => {
        const { error } = await client.friend.update(id, { accepted: -1 });
        if (error) {
            showAlert(typeof error.value === "string" ? error.value : "拒绝失败");
            return;
        }
        emitToast("已拒绝该友链申请", "success");
        reloadFriends();
    };

    const handleDelete = (id: number, name?: string) => {
        showConfirm("删除友链确认", `确定要删除友链${name ? ` “${name}” ` : ""}吗？此操作无法撤销。`, async () => {
            const { error } = await client.friend.delete(id);
            if (error) {
                showAlert(typeof error.value === "string" ? error.value : "删除失败");
                return;
            }
            emitToast(`已删除友链${name ? `「${name}」` : ""}`, "success");
            reloadFriends();
        });
    };

    const externalAvatarFriendIds = useMemo(() => {
        return allFriends
            .filter((f) => {
                const parsed = parseFriendCategory(f.desc, f.url, f.name, f.avatar);
                return (
                    Boolean(f.avatar && !isR2MediaPath(f.avatar)) ||
                    Boolean(parsed.nsAvatar && !isR2MediaPath(parsed.nsAvatar)) ||
                    Boolean(parsed.siteAvatar && !isR2MediaPath(parsed.siteAvatar))
                );
            })
            .map((f) => f.id);
    }, [allFriends]);

    const handleMirrorAllAvatarsToR2 = async () => {
        if (isMirroringAllAvatars || externalAvatarFriendIds.length === 0) return;
        setIsMirroringAllAvatars(true);
        try {
            const firstPass = await postFriendApiJson<{
                success?: boolean;
                migrated?: number;
                failed?: number;
                failedItems?: Array<{ id: number; name: string; avatar: string; nsUid?: string }>;
                error?: string;
            }>("/api/friend/mirror-avatars", { friendIds: externalAvatarFriendIds });

            if (!firstPass.ok) {
                showAlert(firstPass.data?.error || `镜像头像失败 (${firstPass.status})`);
                return;
            }

            let totalMigrated = firstPass.data?.migrated || 0;
            let remainingFailed = firstPass.data?.failedItems || [];

            // Retry NodeSeek items via browser avatar fetch if Cloudflare edge request was blocked
            const nsRetryItems = remainingFailed.filter((item) => item.nsUid);
            if (nsRetryItems.length > 0) {
                const clientImages: Record<string, string> = {};
                await Promise.all(
                    nsRetryItems.map(async (item) => {
                        if (!item.nsUid) return;
                        const b64 = await fetchClientAvatarBase64(item.nsUid);
                        if (b64) clientImages[String(item.id)] = b64;
                    }),
                );
                if (Object.keys(clientImages).length > 0) {
                    const secondPass = await postFriendApiJson<{
                        migrated?: number;
                        failedItems?: Array<{ id: number; name: string; avatar: string; nsUid?: string }>;
                    }>("/api/friend/mirror-avatars", {
                        friendIds: nsRetryItems.map((item) => item.id),
                        clientImages,
                    });
                    if (secondPass.ok) {
                        totalMigrated += secondPass.data?.migrated || 0;
                        const nonNsFailed = remainingFailed.filter((item) => !item.nsUid);
                        remainingFailed = [...nonNsFailed, ...(secondPass.data?.failedItems || [])];
                    }
                }
            }

            reloadFriends();
            if (remainingFailed.length > 0 && totalMigrated === 0) {
                emitToast(`仍有 ${remainingFailed.length} 个外链头像源站拒绝访问`, "info");
            } else if (remainingFailed.length > 0) {
                emitToast(`已转存 ${totalMigrated} 枚头像至 R2（${remainingFailed.length} 枚源站不可达）`, "info");
            } else {
                emitToast(`已成功转存 ${totalMigrated} 枚外链头像至 R2 并更新链接`, "success");
            }
        } catch (err: any) {
            showAlert(err?.message || "批量转存头像异常");
        } finally {
            setIsMirroringAllAvatars(false);
        }
    };

    const handleBatchRefreshAll = async () => {
        const nsFriends = allFriends.filter((f) => {
            const parsed = parseFriendCategory(f.desc, f.url, f.name, f.avatar);
            return Boolean(extractFriendNodeSeekUid(f, parsed));
        });
        if (nsFriends.length === 0) {
            showAlert("当前友链列表中没有发现包含 NodeSeek 空间地址或 UID 的站点！请先在友链空间地址中填入如 https://www.nodeseek.com/space/27361");
            return;
        }

        setIsBatchRefreshing(true);
        setBatchProgress({ current: 0, total: nsFriends.length });
        let successCount = 0;

        for (let i = 0; i < nsFriends.length; i++) {
            const f = nsFriends[i];
            setBatchProgress({ current: i + 1, total: nsFriends.length });
            try {
                const parsed = parseFriendCategory(f.desc, f.url, f.name, f.avatar);
                const uid = extractFriendNodeSeekUid(f, parsed);
                const res = await postFriendApiJson<Record<string, any>>("/api/friend/extract-source-avatar", {
                    sourceUrl: parsed.spaceUrl || (uid ? `https://www.nodeseek.com/space/${uid}#/general` : f.url),
                    name: f.name,
                });
                const data = res.ok ? res.data : null;
                if (data?.nsDetail || uid || data?.avatarUrl) {
                    const updatePayload = buildSyncedFriendUpdate({
                        friend: f,
                        parsed,
                        uid,
                        nsDetail: data?.nsDetail,
                        serverData: data,
                    });
                    await client.friend.update(f.id, updatePayload);
                    successCount++;
                }
            } catch (err) {
                console.warn(`Batch refresh failed for friend ${f.id}:`, err);
            }
        }

        setIsBatchRefreshing(false);
        setBatchProgress(null);
        reloadFriends();
        emitToast(`批量更正完成：已同步 ${successCount} / ${nsFriends.length} 位坛友数据`, "success");
    };

    const handleQuickMoveCategory = async (friend: FriendItem, newCat: string) => {
        const parsed = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
        const formatted = formatFriendDesc(newCat, parsed.cleanDesc, {
            spaceUrl: parsed.spaceUrl,
            probeUrl: parsed.probeUrl,
            nodeCount: parsed.nodeCount,
            avatarMode: parsed.avatarMode,
            siteAvatar: parsed.siteAvatar,
            nsAvatar: parsed.nsAvatar,
            nsData: parsed.nsData,
        });
        const { error } = await client.friend.update(friend.id, { desc: formatted });
        if (error) {
            showAlert(typeof error.value === "string" ? error.value : "切换分类失败");
            return;
        }
        emitToast(`已移动至「${newCat}」`, "success");
        reloadFriends();
    };

    const handleQuickReorder = async (friendId: number, newSortOrder: number) => {
        const { error } = await client.friend.update(friendId, { sort_order: newSortOrder });
        if (error) {
            showAlert(typeof error.value === "string" ? error.value : "排序更新失败");
            return;
        }
        emitToast("排序已更新", "success");
        reloadFriends();
    };

    const applyLocalCategoryRenames = useCallback(
        (renames: ReadonlyArray<CategoryRenameRule>) => {
            if (renames.length === 0) return;
            const renameMap = new Map<string, string>();
            for (const rule of renames) {
                const from = rule.from.trim();
                const to = rule.to.trim();
                if (!from || !to || from === to || to === "全部") continue;
                renameMap.set(from, to);
                const normFrom = normalizeCategory(from);
                if (normFrom && normFrom !== from && !renameMap.has(normFrom)) {
                    renameMap.set(normFrom, to);
                }
            }
            if (renameMap.size === 0) return;

            setAllFriends((prev) =>
                prev.map((friend) => {
                    const parsed = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
                    const targetCat = renameMap.get(parsed.category);
                    if (!targetCat || targetCat === parsed.category) {
                        return friend;
                    }
                    const nextDesc = formatFriendDesc(targetCat, parsed.cleanDesc, {
                        spaceUrl: parsed.spaceUrl,
                        probeUrl: parsed.probeUrl,
                        nodeCount: parsed.nodeCount,
                        avatarMode: parsed.avatarMode,
                        siteAvatar: parsed.siteAvatar,
                        nsAvatar: parsed.nsAvatar,
                        nsData: parsed.nsData,
                    });
                    return { ...friend, desc: nextDesc };
                }),
            );

            setActiveCategory((curr) => renameMap.get(curr) ?? curr);
        },
        [],
    );

    const orphanedCategories = useMemo(() => {
        const categorySet = new Set(categories);
        const orphanCounts = new Map<string, number>();
        for (const friend of allFriends) {
            const parsed = parseFriendCategory(friend.desc, friend.url, friend.name, friend.avatar);
            if (parsed.category && parsed.category !== "全部" && !categorySet.has(parsed.category)) {
                orphanCounts.set(parsed.category, (orphanCounts.get(parsed.category) || 0) + 1);
            }
        }
        return Array.from(orphanCounts.entries()).map(([name, count]) => ({ name, count }));
    }, [allFriends, categories]);

    const sharedCardProps = (friend: FriendItem, index: number) => ({
        friend,
        index,
        categories,
        onEdit: () => setEditingFriend(friend),
        onDelete: () => handleDelete(friend.id, friend.name),
        onApprove: () => handleApprove(friend.id),
        onReject: () => handleReject(friend.id),
        onUpdate: reloadFriends,
        onError: showAlert,
        onMoveCategory: handleQuickMoveCategory,
        onReorder: handleQuickReorder,
    });

    const isAdmin = Boolean(profile?.permission);

    return (
        <main className={`${GALLERY_CONTAINER_CLASS} py-6 sm:py-8 mb-14 ani-show`}>
            <SeoHead
                title={`${t("friends.starlight_title", { defaultValue: "星邻" })} - ${siteConfig.name}`}
                description={siteConfig.description || "星邻友链"}
                canonicalPath="/friends"
                ogTitle={t("friends.starlight_title", { defaultValue: "星邻" })}
            />
            <AlertUI />
            <ConfirmUI />

            <PageHeader
                eyebrow={`STARLIGHT NEIGHBORS · ${approvedFriends.length}`}
                title={t("friends.starlight_title", { defaultValue: "星邻" })}
                mode={siteConfig.pageHeaderMode}
                titleFont={siteConfig.themeTitleFont as any}
                titleEffect={siteConfig.themeTitleEffect}
                bannerUrl={siteConfig.pageHeaderBannerUrl}
                actions={
                    <>
                        {isAdmin && externalAvatarFriendIds.length > 0 ? (
                            <button
                                type="button"
                                onClick={handleMirrorAllAvatarsToR2}
                                disabled={isMirroringAllAvatars}
                                className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-theme/45 hover:text-theme transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                                title="将所有外链/论坛头像批量转存至 R2 存储并替换链接"
                            >
                                <i
                                    className={`text-sm shrink-0 ${
                                        isMirroringAllAvatars ? "ri-loader-4-line animate-spin text-theme" : "ri-upload-cloud-2-line text-theme"
                                    }`}
                                    aria-hidden="true"
                                />
                                <span>
                                    {isMirroringAllAvatars
                                        ? "转存 R2 中..."
                                        : `外链头像转 R2 (${externalAvatarFriendIds.length})`}
                                </span>
                            </button>
                        ) : null}
                        {isAdmin ? (
                            <button
                                type="button"
                                onClick={handleBatchRefreshAll}
                                disabled={isBatchRefreshing}
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface text-ink-muted hover:border-theme/45 hover:text-theme transition cursor-pointer disabled:opacity-50"
                                title={
                                    isBatchRefreshing
                                        ? `刷新中 (${batchProgress?.current}/${batchProgress?.total})`
                                        : t("friends.refresh_data", { defaultValue: "刷新友链数据" })
                                }
                                aria-label={t("friends.refresh_data", { defaultValue: "刷新友链数据" })}
                            >
                                <i className={`ri-refresh-line text-sm ${isBatchRefreshing ? "animate-spin text-theme" : ""}`} />
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={() => setIsAddModalOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-theme px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-theme-hover transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                        >
                            <i className="ri-add-line text-sm shrink-0" />
                            <span>
                                {isAdmin
                                    ? t("friends.add_site", { defaultValue: "收录星标站点" })
                                    : t("friends.apply_site", { defaultValue: "申请加入星标" })}
                            </span>
                        </button>
                    </>
                }
            />

            <FriendsToolbar
                categories={categories}
                activeCategory={activeCategory}
                onSelectCategory={setActiveCategory}
                isAdmin={isAdmin}
                onOpenManageCategories={() => setIsManageCategoriesOpen(true)}
                searchKeyword={searchKeyword}
                onSearchChange={setSearchKeyword}
                viewStyle={viewStyle}
                onViewStyleChange={handleViewStyleChange}
            />

            {isAdmin ? (
                <PendingApplicationsBanner
                    pendingFriends={pendingFriends}
                    onApprove={handleApprove}
                    onReject={handleReject}
                />
            ) : null}

            {status === "loading" && allFriends.length === 0 ? (
                <div className="py-20 flex justify-center">
                    <Waiting />
                </div>
            ) : filteredFriends.length === 0 ? (
                <div className="py-24 text-center">
                    <i className="ri-inbox-line text-4xl text-ink-muted/45" />
                    <p className="mt-3 text-sm text-ink-muted">暂无匹配的友链或星标站点</p>
                </div>
            ) : viewStyle === "compact" ? (
                <div
                    data-friend-view="compact"
                    className="max-w-5xl mx-auto rounded-xl border border-hairline bg-surface divide-y divide-hairline overflow-hidden"
                >
                    {filteredFriends.map((friend, idx) => (
                        <CompactFriendRow key={friend.id} {...sharedCardProps(friend, idx)} />
                    ))}
                </div>
            ) : (
                <div
                    data-friend-view={viewStyle}
                    className={
                        viewStyle === "polaroid"
                            ? "columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-3.5"
                            : "columns-1 md:columns-2 xl:columns-3 gap-3.5"
                    }
                >
                    {filteredFriends.map((friend, idx) => {
                        const CardComponent = viewStyle === "polaroid" ? PolaroidFriendCard : FriendCard;
                        return (
                            <div key={friend.id} className="break-inside-avoid mb-3.5">
                                <CardComponent {...sharedCardProps(friend, idx)} />
                            </div>
                        );
                    })}
                </div>
            )}

            <AddFriendModal
                isOpen={isAddModalOpen}
                onClose={() => setIsAddModalOpen(false)}
                categories={categories}
                isAdmin={isAdmin}
                onSuccess={reloadFriends}
            />

            {editingFriend ? (
                <EditFriendModal
                    friend={editingFriend}
                    categories={categories}
                    onClose={() => setEditingFriend(null)}
                    onError={showAlert}
                    onSuccess={() => {
                        setEditingFriend(null);
                        emitToast("友链信息已更新", "success");
                        reloadFriends();
                    }}
                />
            ) : null}

            {isManageCategoriesOpen ? (
                <ManageCategoriesModal
                    isOpen={isManageCategoriesOpen}
                    onClose={() => setIsManageCategoriesOpen(false)}
                    currentCategories={categories}
                    orphanedCategories={orphanedCategories}
                    onMigrateOrphans={async (renames) => {
                        const migrateRes = await postFriendApiJson<{
                            success?: boolean;
                            updatedCount?: number;
                            error?: string;
                        }>("/api/friend/rename-categories", { renames });
                        if (!migrateRes.ok) {
                            showAlert(migrateRes.data?.error || `迁移历史分组失败 (${migrateRes.status})`);
                            return false;
                        }
                        applyLocalCategoryRenames(renames);
                        reloadFriends();
                        const count = migrateRes.data?.updatedCount ?? 0;
                        emitToast(
                            count > 0 ? `已将 ${count} 个星邻站点迁入「${renames[0]?.to}」` : "历史分组已同步完成",
                            "success",
                        );
                        return true;
                    }}
                    onSave={async (newCats, renames) => {
                        const normalizedCats = normalizeFriendsCategories(newCats);
                        const resolvedRenames = renames
                            .map((r) => ({ from: r.from.trim(), to: normalizeCategory(r.to) }))
                            .filter((r) => r.from && r.to && r.from !== r.to && r.to !== "全部");
                        const { error } = await client.config.update("client", {
                            "friends.categories": JSON.stringify(normalizedCats),
                        });
                        if (error) {
                            showAlert(typeof error.value === "string" ? error.value : "保存分类失败");
                            return false;
                        }
                        setCategories(normalizedCats);
                        if (activeCategory !== "全部" && !normalizedCats.includes(activeCategory)) {
                            const renamedTarget = resolvedRenames.find((r) => r.from === activeCategory)?.to;
                            setActiveCategory(renamedTarget && normalizedCats.includes(renamedTarget) ? renamedTarget : "全部");
                        }

                        if (resolvedRenames.length > 0) {
                            const migrateRes = await postFriendApiJson<{
                                success?: boolean;
                                updatedCount?: number;
                                error?: string;
                            }>("/api/friend/rename-categories", { renames: resolvedRenames });
                            if (!migrateRes.ok) {
                                showAlert(
                                    migrateRes.data?.error ||
                                        `分类配置已保存，但原有站点同步迁移失败 (${migrateRes.status})`,
                                );
                                return false;
                            }
                            applyLocalCategoryRenames(resolvedRenames);
                            reloadFriends();
                            const count = migrateRes.data?.updatedCount ?? 0;
                            emitToast(
                                count > 0
                                    ? `星廊分类已保存，并自动迁移 ${count} 个星邻站点至新分组`
                                    : "星廊分类配置已保存",
                                "success",
                            );
                        } else {
                            emitToast("星廊分类配置已保存", "success");
                        }
                        return true;
                    }}
                />
            ) : null}
        </main>
    );
}
