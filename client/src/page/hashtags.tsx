import { Modal, Spinner } from "@rin/ui";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { client } from "../app/runtime";
import { useAlert, useConfirm } from "../components/dialog";
import { Waiting } from "../components/loading";
import { GALLERY_CONTAINER_CLASS, PageHeader } from "../components/page-header";
import { getTagColorTheme } from "../components/hashtag";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { ProfileContext } from "../state/profile";
import { siteName } from "../utils/constants";
import { normalizeTitleFont } from "../utils/theme-color";
import { emitToast } from "../utils/toast";

type Hashtag = {
  id: number;
  name: string;
  count?: number;
  feeds?: number;
  createdAt: string | Date;
  updatedAt: string | Date;
  singleFeedId?: number | null;
};

type CloudStyle = "washi" | "matte" | "hairline" | "minimal";

const CLOUD_STYLE_OPTIONS: Array<{ id: CloudStyle; label: string }> = [
  { id: "washi", label: "水晶书签" },
  { id: "matte", label: "哑光色块" },
  { id: "hairline", label: "素雅描边" },
  { id: "minimal", label: "极简排印" },
];

const getTagFeeds = (t: Hashtag): number => t.feeds ?? t.count ?? 0;

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

const CLOUD_VERTICAL_OFFSETS = ["mt-0", "mt-3", "mt-1.5", "mt-5", "mt-2", "mt-4"] as const;

function getTagCloudSeed(name: string, index: number): number {
  let hash = (index + 1) * 31;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 33 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function getMeTagHueClass(meTagClass: string): string {
  return meTagClass.split(/\s+/).find((cls) => cls.startsWith("me-tag--")) || "me-tag--blue";
}

function getMinimalTypographyClass(feedCount: number, maxFeedCount: number): string {
  if (feedCount <= 0) return "text-[13.5px] font-normal";
  const ratio =
    maxFeedCount <= 1
      ? 0.5
      : Math.min(1, Math.log1p(feedCount) / Math.log1p(maxFeedCount));
  if (ratio >= 0.85) return "text-[18px] font-bold tracking-[-0.02em]";
  if (ratio >= 0.62) return "text-[16.5px] font-semibold tracking-[-0.015em]";
  if (ratio >= 0.38) return "text-[15px] font-medium tracking-[-0.01em]";
  return "text-[13.5px] font-medium";
}

export function HashtagsPage({ embeddedInAdmin = false }: { embeddedInAdmin?: boolean }) {
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const profile = useContext(ProfileContext);
  const isAdmin = Boolean(profile?.permission);
  const { showAlert, AlertUI } = useAlert();
  const { showConfirm, ConfirmUI } = useConfirm();

  const [hashtags, setHashtags] = useState<Hashtag[]>();

  // 视图模式：云图 (cloud) / 表格 (datagrid)
  const [viewMode, setViewMode] = useState<"cloud" | "datagrid">("cloud");

  // 云图风格：默认水晶书签 (washi) / 哑光色块 (matte) / 素雅描边 (hairline) / 极简排印 (minimal)
  const [cloudStyle, setCloudStyle] = useState<CloudStyle>(() => {
    try {
      const saved = localStorage.getItem("rin_tag_cloud_style");
      if (saved === "washi" || saved === "matte" || saved === "hairline" || saved === "minimal") {
        return saved;
      }
      if (saved === "pill") {
        return "matte";
      }
      return "washi";
    } catch {
      return "washi";
    }
  });

  const handleCloudStyleChange = (style: CloudStyle) => {
    setCloudStyle(style);
    try {
      localStorage.setItem("rin_tag_cloud_style", style);
    } catch (storageErr: unknown) {
      console.warn("保存标签云风格偏好失败:", storageErr);
    }
  };

  // 排序与筛选状态
  const [sortBy, setSortBy] = useState<"latest" | "popular">("latest");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "linked" | "unlinked">("all");
  const [isCleaning, setIsCleaning] = useState(false);

  // 新建与编辑状态
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingTag, setEditingTag] = useState<{ id: number; name: string } | null>(null);
  const [editingName, setEditingName] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);

  // 表格多选与排序
  const [sortField, setSortField] = useState<"id" | "name" | "feeds">("id");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // 关联文章弹窗状态
  const [associatingTag, setAssociatingTag] = useState<Hashtag | null>(null);
  const [allFeeds, setAllFeeds] = useState<Array<{ id: number; title: string; createdAt: string }>>([]);
  const [associatedFeedIds, setAssociatedFeedIds] = useState<Set<number>>(new Set());
  const [loadingFeeds, setLoadingFeeds] = useState(false);
  const [savingAssociation, setSavingAssociation] = useState(false);
  const [feedSearchQuery, setFeedSearchQuery] = useState("");

  const loadTags = useCallback(async () => {
    try {
      const { data } = await client.tag.list();
      if (data && Array.isArray(data)) {
        const list = [...(data as Hashtag[])];
        try {
          const savedOrderStr = localStorage.getItem("rin_admin_tags_order");
          if (savedOrderStr) {
            const orderIds: number[] = JSON.parse(savedOrderStr);
            const orderMap = new Map<number, number>();
            orderIds.forEach((id, idx) => orderMap.set(id, idx));
            list.sort((a, b) => {
              const idxA = orderMap.has(a.id) ? orderMap.get(a.id)! : 999999;
              const idxB = orderMap.has(b.id) ? orderMap.get(b.id)! : 999999;
              return idxA - idxB;
            });
          }
        } catch (storageErr: unknown) {
          console.warn("读取本地标签排序缓存失败:", storageErr);
        }
        setHashtags(list);
      }
    } catch (err: unknown) {
      console.error("加载标签列表失败:", err);
    }
  }, []);

  useEffect(() => {
    void loadTags();
  }, [loadTags]);

  const effectiveViewMode = isAdmin ? viewMode : "cloud";

  // 统计数据
  const unlinkedCount = useMemo(() => {
    return hashtags?.filter((h) => getTagFeeds(h) === 0).length || 0;
  }, [hashtags]);

  const totalFeedsCount = useMemo(() => {
    return hashtags?.reduce((acc, h) => acc + getTagFeeds(h), 0) || 0;
  }, [hashtags]);

  // 新建标签
  const handleCreateTag = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const formEl = e?.currentTarget || (e?.target as HTMLFormElement | null);
    const domVal = formEl?.querySelector?.("input")?.value || "";
    const trimmed = newTagName.trim() || domVal.trim();
    if (!trimmed) {
      showAlert("请输入想要添加的标签名称");
      return;
    }
    setCreating(true);
    try {
      const { data, error } = await client.tag.create(trimmed);
      if (data) {
        setNewTagName("");
        setIsCreateOpen(false);
        await loadTags();
        emitToast(`标签 “#${trimmed}” 添加成功`, "success");
      } else if (error) {
        showAlert(String(error.value || "创建标签失败"));
      }
    } catch (err: unknown) {
      showAlert(getErrorMessage(err, "创建标签异常"));
    } finally {
      setCreating(false);
    }
  };

  // 编辑重命名
  const handleStartEdit = (tag: Hashtag) => {
    setEditingTag({ id: tag.id, name: tag.name });
    setEditingName(tag.name);
  };

  const handleSaveEdit = async () => {
    if (!editingTag) return;
    const trimmed = editingName.trim();
    if (!trimmed) {
      showAlert("标签名称不能为空");
      return;
    }
    if (trimmed === editingTag.name) {
      setEditingTag(null);
      return;
    }
    setSavingId(editingTag.id);
    try {
      const { data, error } = await client.tag.update(editingTag.id, trimmed);
      if (data) {
        setHashtags((prev) =>
          prev ? prev.map((item) => (item.id === editingTag.id ? { ...item, name: trimmed } : item)) : []
        );
        setEditingTag(null);
        emitToast(`标签已重命名为 “#${trimmed}”`, "success");
      } else if (error) {
        showAlert(String(error.value || "更新标签失败"));
      }
    } catch (err: unknown) {
      showAlert(getErrorMessage(err, "更新标签异常"));
    } finally {
      setSavingId(null);
    }
  };

  // 单个删除
  const handleDeleteTag = (id: number, name: string) => {
    showConfirm(
      `删除标签 “#${name}” 确认`,
      "删除后关联文章的该标签将被解除，文章本身不受影响。",
      async () => {
        setSavingId(id);
        try {
          const { error } = await client.tag.delete(id);
          if (error) {
            showAlert(String(error.value || "删除标签失败"));
          } else {
            emitToast(`已删除标签 #${name}`, "success");
            await loadTags();
          }
        } catch (err: unknown) {
          showAlert(getErrorMessage(err, "删除标签异常"));
        } finally {
          setSavingId(null);
        }
      }
    );
  };

  // 批量删除
  const handleBatchDelete = () => {
    if (selectedIds.size === 0) return;
    const targetCount = selectedIds.size;
    showConfirm(
      `批量删除 ${targetCount} 个标签确认`,
      "将批量永久移除选中的标签体系，关联文章的该标签将被同步解除。",
      async () => {
        try {
          await Promise.all(Array.from(selectedIds).map((id) => client.tag.delete(id)));
          setSelectedIds(new Set());
          emitToast(`已批量删除 ${targetCount} 个标签`, "success");
          await loadTags();
        } catch (err: unknown) {
          showAlert(getErrorMessage(err, "批量删除标签异常"));
        }
      }
    );
  };

  // 一键清理孤儿空标签
  const handleCleanUnlinkedTags = () => {
    if (!unlinkedCount) return;
    showConfirm(
      `确认一键清理 ${unlinkedCount} 个空标签吗？`,
      "该操作将从数据库中安全删除未关联任何文章的孤儿标签，关联有文章的标签不受影响。",
      async () => {
        setIsCleaning(true);
        try {
          const res = await client.tag.deleteUnlinked();
          if (res.data?.success) {
            emitToast(`已清理 ${res.data.count} 个空标签`, "success");
          } else {
            emitToast("空标签清理完成", "success");
          }
          await loadTags();
        } catch (err: unknown) {
          showAlert("清理失败: " + getErrorMessage(err, "未知错误"));
        } finally {
          setIsCleaning(false);
        }
      }
    );
  };

  // 直接按数字输入调序
  const handleMoveTagToIndex = (fromIndex: number, targetNumStr: string) => {
    if (!hashtags) return;
    const targetNum = parseInt(targetNumStr.trim(), 10);
    if (isNaN(targetNum) || targetNum < 1) return;
    const targetIdx = Math.min(hashtags.length, targetNum) - 1;
    if (targetIdx === fromIndex) return;

    const list = [...hashtags];
    const [moved] = list.splice(fromIndex, 1);
    list.splice(targetIdx, 0, moved);
    setHashtags(list);

    try {
      localStorage.setItem("rin_admin_tags_order", JSON.stringify(list.map((t) => t.id)));
      emitToast(`标签已调至第 ${targetNum} 位`, "success");
    } catch (storageErr: unknown) {
      console.warn("保存本地标签排序缓存失败:", storageErr);
      emitToast(`标签已调至第 ${targetNum} 位`, "info");
    }
  };

  // 关联文章弹窗
  const handleOpenAssociation = async (tag: Hashtag) => {
    setAssociatingTag(tag);
    setLoadingFeeds(true);
    setFeedSearchQuery("");
    try {
      const [feedsRes, associatedRes] = await Promise.all([
        client.feed.list({ limit: 100 }),
        fetch(`/api/tag/${tag.id}/feeds`)
          .then((r) => r.json())
          .catch((fetchErr: unknown) => {
            console.warn("获取标签关联文章列表失败:", fetchErr);
            return [];
          }),
      ]);
      if (Array.isArray(feedsRes.data?.data)) {
        setAllFeeds(
          feedsRes.data.data.map((f) => ({
            id: f.id,
            title: f.title || "无标题文章",
            createdAt: typeof f.createdAt === "string" ? f.createdAt : new Date(f.createdAt).toISOString(),
          }))
        );
      }
      if (Array.isArray(associatedRes)) {
        setAssociatedFeedIds(new Set(associatedRes));
      } else {
        setAssociatedFeedIds(new Set());
      }
    } catch (err: unknown) {
      showAlert(getErrorMessage(err, "加载文章关联数据失败"));
    } finally {
      setLoadingFeeds(false);
    }
  };

  const handleSaveAssociation = async () => {
    if (!associatingTag) return;
    setSavingAssociation(true);
    try {
      const res = await fetch(`/api/tag/${associatingTag.id}/feeds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedIds: Array.from(associatedFeedIds) }),
      });
      if (res.ok) {
        emitToast(`标签「${associatingTag.name}」文章关联已更新`, "success");
        setAssociatingTag(null);
        await loadTags();
      } else {
        showAlert("保存关联失败，请稍后重试");
      }
    } catch (err: unknown) {
      showAlert(getErrorMessage(err, "保存关联出现异常"));
    } finally {
      setSavingAssociation(false);
    }
  };

  const toggleFeedAssociation = (feedId: number) => {
    const next = new Set(associatedFeedIds);
    if (next.has(feedId)) {
      next.delete(feedId);
    } else {
      next.add(feedId);
    }
    setAssociatedFeedIds(next);
  };

  const handleSortField = (field: "id" | "name" | "feeds") => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder(field === "feeds" ? "desc" : "asc");
    }
  };

  // 云图模式下的过滤与排序（统一复用 searchQuery 与 filterMode）
  const sortedHashtagsForCloud = useMemo(() => {
    if (!hashtags) return [];
    let list = [...hashtags];

    if (isAdmin) {
      if (filterMode === "linked") {
        list = list.filter((h) => getTagFeeds(h) > 0);
      } else if (filterMode === "unlinked") {
        list = list.filter((h) => getTagFeeds(h) === 0);
      }
    } else {
      list = list.filter((h) => getTagFeeds(h) > 0);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (h) => h.name.toLowerCase().includes(q) || String(h.id).includes(q)
      );
    }

    return list.sort((a, b) => {
      if (sortBy === "popular") {
        const feedsA = getTagFeeds(a);
        const feedsB = getTagFeeds(b);
        if (feedsB !== feedsA) return feedsB - feedsA;
      }
      if (sortBy === "latest") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return 0;
    });
  }, [hashtags, isAdmin, filterMode, searchQuery, sortBy]);

  const maxCloudFeeds = useMemo(() => {
    return sortedHashtagsForCloud.reduce((max, h) => Math.max(max, getTagFeeds(h)), 1);
  }, [sortedHashtagsForCloud]);

  // 数据表格模式下的过滤与分页
  const sortedAndFilteredTags = useMemo(() => {
    if (!hashtags) return [];
    let result = [...hashtags];

    if (filterMode === "linked") {
      result = result.filter((t) => getTagFeeds(t) > 0);
    } else if (filterMode === "unlinked") {
      result = result.filter((t) => getTagFeeds(t) === 0);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (t) => t.name.toLowerCase().includes(q) || String(t.id).includes(q)
      );
    }

    result.sort((a, b) => {
      if (sortField === "id") {
        return sortOrder === "asc" ? a.id - b.id : b.id - a.id;
      }
      if (sortField === "feeds") {
        const feedsA = getTagFeeds(a);
        const feedsB = getTagFeeds(b);
        return sortOrder === "asc" ? feedsA - feedsB : feedsB - feedsA;
      }
      return sortOrder === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
    });

    return result;
  }, [hashtags, searchQuery, filterMode, sortField, sortOrder]);

  const totalItems = sortedAndFilteredTags.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedTags = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return sortedAndFilteredTags.slice(start, start + pageSize);
  }, [sortedAndFilteredTags, safeCurrentPage, pageSize]);

  const toggleSelectAll = () => {
    if (selectedIds.size === paginatedTags.length && paginatedTags.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(paginatedTags.map((t) => t.id)));
    }
  };

  const toggleSelectOne = (id: number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const startItem = totalItems === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const endItem = Math.min(safeCurrentPage * pageSize, totalItems);

  return (
    <>
      <Helmet>
        <title>{`${t("hashtags.index_title", { defaultValue: "索引" })} - ${siteConfig.name}`}</title>
        <meta property="og:site_name" content={siteName} />
        <meta property="og:title" content={t("hashtags.index_title", { defaultValue: "索引" })} />
        <meta property="og:image" content={siteConfig.avatar} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={document.URL} />
      </Helmet>
      <AlertUI />
      <ConfirmUI />

      <Waiting for={hashtags}>
        <main className={embeddedInAdmin ? "w-full ani-show" : `${GALLERY_CONTAINER_CLASS} py-4 sm:py-5 mb-12 ani-show`}>
          {!embeddedInAdmin ? (
            <PageHeader
              eyebrow={`TOPIC INDEX · ${hashtags?.length || 0}`}
              title={t("hashtags.index_title", { defaultValue: "索引" })}
              subtitle={`按话题聚合全站随想 · 共 ${hashtags?.length || 0} 个标签，关联 ${totalFeedsCount} 篇次`}
              mode={siteConfig.pageHeaderMode}
              titleFont={normalizeTitleFont(siteConfig.themeTitleFont)}
              titleEffect={siteConfig.themeTitleEffect}
              bannerUrl={siteConfig.pageHeaderBannerUrl}
              className="!pb-3 !mb-3"
            />
          ) : null}

          {/* 紧凑单行控制工具栏 (h-11 / min-h-[44px]) */}
          <section
            data-hashtags-toolbar="true"
            className="w-full mb-4 rounded-xl border border-hairline/80 bg-surface/80 min-h-[44px] py-1.5 px-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 min-h-[32px]">
              {/* 左侧：检索 + 分段筛选/排序 */}
              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                <div className="relative w-full sm:w-44 md:w-48 shrink-0">
                  <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted text-xs pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="搜索标签或 ID..."
                    className="w-full h-8 rounded-lg border border-hairline bg-canvas/70 pl-7 pr-6 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme/60 transition-colors"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setCurrentPage(1);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                      aria-label="清空搜索"
                    >
                      <i className="ri-close-circle-line text-xs" />
                    </button>
                  ) : null}
                </div>

                {isAdmin ? (
                  <>
                    <div className="inline-flex items-center h-8 rounded-lg border border-hairline bg-canvas/70 p-0.5 text-xs shrink-0">
                      {[
                        { id: "all" as const, label: "全部" },
                        { id: "linked" as const, label: "有文章" },
                        { id: "unlinked" as const, label: "空标签" },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setFilterMode(f.id);
                            setCurrentPage(1);
                          }}
                          className={`rounded-md px-2.5 h-full inline-flex items-center text-[11px] transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 ${
                            filterMode === f.id
                              ? "bg-theme text-white font-medium"
                              : "text-ink-muted hover:text-ink"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {effectiveViewMode === "cloud" ? (
                      <div className="inline-flex items-center h-8 rounded-lg border border-hairline bg-canvas/70 p-0.5 text-xs shrink-0">
                        <button
                          type="button"
                          onClick={() => setSortBy("latest")}
                          className={`rounded-md px-2.5 h-full inline-flex items-center text-[11px] transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 ${
                            sortBy === "latest"
                              ? "bg-theme/15 text-theme font-medium"
                              : "text-ink-muted hover:text-ink"
                          }`}
                        >
                          {t("sort_latest", { defaultValue: "最新" })}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSortBy("popular")}
                          className={`rounded-md px-2.5 h-full inline-flex items-center text-[11px] transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 ${
                            sortBy === "popular"
                              ? "bg-theme/15 text-theme font-medium"
                              : "text-ink-muted hover:text-ink"
                          }`}
                        >
                          {t("sort_popular", { defaultValue: "热门" })}
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="inline-flex items-center h-8 rounded-lg border border-hairline bg-canvas/70 p-0.5 text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => setSortBy("latest")}
                      className={`rounded-md px-2.5 h-full text-[11px] transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                        sortBy === "latest"
                          ? "bg-theme text-white font-medium"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <i className="ri-time-line text-xs shrink-0" />
                      <span className="whitespace-nowrap">{t("sort_latest", { defaultValue: "最新" })}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortBy("popular")}
                      className={`rounded-md px-2.5 h-full text-[11px] transition-colors cursor-pointer select-none whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                        sortBy === "popular"
                          ? "bg-theme text-white font-medium"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <i className="ri-fire-line text-xs shrink-0" />
                      <span className="whitespace-nowrap">{t("sort_popular", { defaultValue: "热门" })}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* 右侧：4 风格分段选择器（云图态）+ 视图切换与管理员操作组 / 访客话题计数 */}
              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                {effectiveViewMode === "cloud" ? (
                  <div
                    role="group"
                    aria-label="标签云风格"
                    data-cloud-style-switcher="true"
                    className="inline-flex items-center h-8 rounded-lg border border-hairline bg-canvas/70 p-0.5 text-xs max-w-full overflow-x-auto scrollbar-none shrink-0"
                  >
                    {CLOUD_STYLE_OPTIONS.map((opt) => {
                      const active = cloudStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          data-style-option={opt.id}
                          onClick={() => handleCloudStyleChange(opt.id)}
                          className={`rounded-md px-2.5 h-full inline-flex items-center text-[11px] transition-all cursor-pointer select-none whitespace-nowrap shrink-0 ${
                            active
                              ? "bg-surface text-theme font-semibold shadow-sm ring-1 ring-hairline/70"
                              : "text-ink-muted hover:text-ink"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {isAdmin ? (
                  <>
                    <div className="inline-flex items-center h-8 rounded-lg border border-hairline bg-canvas/70 p-0.5 text-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => setViewMode("cloud")}
                        className={`rounded-md px-2.5 h-full text-[11px] transition-colors cursor-pointer select-none inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          viewMode === "cloud"
                            ? "bg-theme text-white font-medium"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        <i className="ri-bookmark-3-line text-xs shrink-0" />
                        <span className="whitespace-nowrap">{t("hashtags_view_cloud_short", { defaultValue: "云图" })}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("datagrid")}
                        className={`rounded-md px-2.5 h-full text-[11px] transition-colors cursor-pointer select-none inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          viewMode === "datagrid"
                            ? "bg-theme text-white font-medium"
                            : "text-ink-muted hover:text-ink"
                        }`}
                      >
                        <i className="ri-table-line text-xs shrink-0" />
                        <span className="whitespace-nowrap">{t("hashtags_view_table_short", { defaultValue: "表格" })}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsCreateOpen((prev) => !prev)}
                      aria-expanded={isCreateOpen}
                      className={`inline-flex items-center gap-1 h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isCreateOpen
                          ? "border-theme/50 bg-theme/10 text-theme"
                          : "border-hairline bg-surface text-ink hover:border-theme/50 hover:text-theme"
                      }`}
                    >
                      <span className="whitespace-nowrap">{isCreateOpen ? "收起新建" : "+ 新建标签"}</span>
                    </button>

                    {unlinkedCount > 0 ? (
                      <button
                        type="button"
                        onClick={handleCleanUnlinkedTags}
                        disabled={isCleaning}
                        className="inline-flex items-center gap-1 h-8 rounded-lg border border-rose-300/60 dark:border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 px-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                        title="一键彻底清理未关联任何文章的孤儿标签"
                      >
                        <i className={`ri-delete-bin-line text-xs shrink-0 ${isCleaning ? "animate-spin" : ""}`} />
                        <span className="whitespace-nowrap">{isCleaning ? "清理中..." : `清理空标签 (${unlinkedCount})`}</span>
                      </button>
                    ) : null}

                    {selectedIds.size > 0 ? (
                      <button
                        type="button"
                        onClick={handleBatchDelete}
                        className="inline-flex items-center gap-1 h-8 rounded-lg bg-rose-600 text-white hover:bg-rose-700 px-2.5 text-xs font-semibold active:scale-95 transition cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <i className="ri-delete-bin-6-line text-xs shrink-0" />
                        <span className="whitespace-nowrap">批量删除 ({selectedIds.size})</span>
                      </button>
                    ) : null}
                  </>
                ) : (
                  <span className="px-1.5 text-[11px] font-mono text-ink-muted tabular-nums whitespace-nowrap shrink-0">
                    {sortedHashtagsForCloud.length} 个话题
                  </span>
                )}
              </div>
            </div>

            {/* 管理员按需展开的紧凑内联新建条 */}
            {isAdmin && isCreateOpen ? (
              <form
                onSubmit={handleCreateTag}
                className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t border-hairline/70 text-xs ani-show-fast"
              >
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <i className="ri-hashtag absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted text-xs pointer-events-none" />
                  <input
                    type="text"
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="输入新标签名称（回车创建）..."
                    autoFocus
                    className="w-full h-8 rounded-lg border border-hairline bg-canvas/70 pl-7 pr-3 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme/60"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-8 rounded-lg bg-theme px-3 text-xs font-semibold text-white hover:bg-theme-hover active:scale-95 disabled:opacity-40 transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  {creating ? <i className="ri-loader-4-line animate-spin text-xs shrink-0" /> : <i className="ri-check-line text-xs shrink-0" />}
                  <span className="whitespace-nowrap">{creating ? "创建中..." : "确认创建"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateOpen(false);
                    setNewTagName("");
                  }}
                  className="h-8 rounded-lg px-2.5 text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  取消
                </button>
              </form>
            ) : null}
          </section>

          {/* 视图 1：四风格漂浮有机标签云 (Cloud View: 水晶书签 / 哑光色块 / 素雅描边 / 极简排印) */}
          {effectiveViewMode === "cloud" ? (
            <div className="w-full pb-10">
              {sortedHashtagsForCloud.length === 0 ? (
                <div className="rounded-2xl border border-hairline bg-surface/60 py-16 text-center text-sm text-ink-muted">
                  暂无匹配的标签
                </div>
              ) : (
                <div
                  data-cloud-style={cloudStyle}
                  className="rounded-2xl border border-hairline bg-surface/60 backdrop-blur-sm px-5 py-7 sm:px-9 sm:py-9"
                >
                  <div className="flex flex-wrap items-start justify-center gap-x-4 gap-y-4">
                    {sortedHashtagsForCloud.map((hashtag, index) => {
                      const feedCount = getTagFeeds(hashtag);
                      const isSingleArticle = feedCount === 1 && Boolean(hashtag.singleFeedId);
                      const isEmptyTag = feedCount === 0;
                      const targetHref = isSingleArticle
                        ? `/feed/${hashtag.singleFeedId}`
                        : `/hashtag/${encodeURIComponent(hashtag.name)}`;
                      const tagTheme = getTagColorTheme(hashtag.name);
                      const meTagHueClass = getMeTagHueClass(tagTheme.meTagClass);
                      const cloudSeed = getTagCloudSeed(hashtag.name, index);
                      const offsetClass = CLOUD_VERTICAL_OFFSETS[cloudSeed % CLOUD_VERTICAL_OFFSETS.length];
                      const driftClass = cloudSeed % 2 === 0 ? "tag-cloud-drift-a" : "tag-cloud-drift-b";
                      const driftDuration = `${(6.5 + (cloudSeed % 9) * 0.5).toFixed(1)}s`;
                      const driftDelay = `${-((cloudSeed % 11) * 0.65).toFixed(2)}s`;
                      const tagTitle = isSingleArticle
                        ? "包含 1 篇文章，点击直达正文"
                        : `包含 ${feedCount} 篇文章`;

                      /* 风格 2：哑光色块 (me.niubi.online 莫兰迪纯色圆润胶囊) */
                      if (cloudStyle === "matte") {
                        return (
                          <Link
                            key={hashtag.id || index}
                            href={targetHref}
                            data-tag-style="matte"
                            className={`${
                              isEmptyTag
                                ? "me-tag border border-dashed border-hairline bg-surface text-ink-muted opacity-70"
                                : `${tagTheme.meTagClass} border-0`
                            } ${offsetClass} ${driftClass} hover:[animation-play-state:paused] hover:[translate:0_-2px] hover:shadow-[0_6px_16px_-6px_rgba(15,23,42,0.18)] dark:hover:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.45)] !min-h-[2rem] !px-3.5 !py-1 !text-[13px] !font-medium transition-[filter,box-shadow,translate,opacity] duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 select-none cursor-pointer`}
                            style={
                              isEmptyTag
                                ? { animationDuration: driftDuration, animationDelay: driftDelay }
                                : {
                                    backgroundColor: "var(--me-tag-bg)",
                                    color: "var(--me-tag-fg)",
                                    animationDuration: driftDuration,
                                    animationDelay: driftDelay,
                                  }
                            }
                            title={tagTitle}
                          >
                            <span className="whitespace-nowrap">{hashtag.name}</span>
                            <span className="opacity-70 font-mono text-[11px] ml-1.5 tabular-nums whitespace-nowrap">
                              {feedCount}
                            </span>
                          </Link>
                        );
                      }

                      /* 风格 3：素雅描边 (独立画廊展签芯片，左 2.5px 建筑色条 + 细描边) */
                      if (cloudStyle === "hairline") {
                        return (
                          <Link
                            key={hashtag.id || index}
                            href={targetHref}
                            data-tag-style="hairline"
                            className={`group inline-flex items-center gap-2.5 rounded-lg border border-l-[2.5px] bg-surface/95 hover:bg-elevated px-3 py-1.5 min-h-[2.05rem] shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_16px_-6px_rgba(15,23,42,0.12)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.22)] dark:hover:shadow-[0_8px_20px_-6px_rgba(0,0,0,0.48)] transition-[box-shadow,border-color,background-color,translate] duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 select-none cursor-pointer ${offsetClass} ${driftClass} hover:[animation-play-state:paused] hover:[translate:0_-2px] ${
                              isEmptyTag
                                ? "border-dashed border-hairline opacity-65"
                                : `${meTagHueClass} border-hairline [border-color:color-mix(in_srgb,var(--me-tag-fg)_20%,rgb(var(--rin-hairline-rgb)))] hover:[border-color:color-mix(in_srgb,var(--me-tag-fg)_45%,rgb(var(--rin-hairline-rgb)))]`
                            }`}
                            style={
                              isEmptyTag
                                ? { animationDuration: driftDuration, animationDelay: driftDelay }
                                : {
                                    borderLeftColor: "var(--me-tag-fg)",
                                    animationDuration: driftDuration,
                                    animationDelay: driftDelay,
                                  }
                            }
                            title={tagTitle}
                          >
                            <span
                              className={`text-[13px] font-medium whitespace-nowrap transition-colors ${
                                isEmptyTag ? "text-ink-muted" : "text-ink group-hover:text-theme"
                              }`}
                            >
                              {hashtag.name}
                            </span>
                            <span className="inline-flex items-center justify-center min-w-[1.3rem] h-[1.15rem] px-1.5 rounded bg-canvas/90 border border-hairline/75 font-mono text-[10.5px] leading-none text-ink-muted tabular-nums whitespace-nowrap">
                              {feedCount}
                            </span>
                          </Link>
                        );
                      }

                      /* 风格 4：极简排印 (杂志社论分级字阶 + 浅晕井号 + 轻盈上标计数) */
                      if (cloudStyle === "minimal") {
                        const typoClass = getMinimalTypographyClass(feedCount, maxCloudFeeds);
                        return (
                          <Link
                            key={hashtag.id || index}
                            href={targetHref}
                            data-tag-style="minimal"
                            className={`group inline-flex items-baseline gap-0.5 rounded-lg px-2.5 py-1 hover:bg-canvas/80 transition-[background-color,color,translate] duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 select-none cursor-pointer ${offsetClass} ${driftClass} hover:[animation-play-state:paused] hover:[translate:0_-2px] ${
                              isEmptyTag ? "opacity-60" : meTagHueClass
                            }`}
                            style={{ animationDuration: driftDuration, animationDelay: driftDelay }}
                            title={tagTitle}
                          >
                            <span
                              className={`font-mono font-semibold text-[0.88em] mr-0.5 transition-opacity whitespace-nowrap ${
                                isEmptyTag ? "text-ink-muted opacity-60" : "text-theme opacity-85 group-hover:opacity-100"
                              }`}
                              style={isEmptyTag ? undefined : { color: "var(--me-tag-fg)" }}
                            >
                              #
                            </span>
                            <span
                              className={`relative whitespace-nowrap transition-colors after:absolute after:left-0 after:right-0 after:-bottom-0.5 after:h-[1.5px] after:rounded-full after:bg-theme/60 after:scale-x-0 group-hover:after:scale-x-100 after:origin-left after:transition-transform after:duration-200 ${typoClass} ${
                                isEmptyTag ? "text-ink-muted" : "text-ink group-hover:text-theme"
                              }`}
                            >
                              {hashtag.name}
                            </span>
                            <sup className="text-[10px] font-mono font-normal -top-1 relative ml-0.5 opacity-65 text-ink-muted tabular-nums whitespace-nowrap">
                              {feedCount}
                            </sup>
                          </Link>
                        );
                      }

                      /* 风格 1（默认）：水晶书签 (半透明海玻璃磨砂书签 + 顶部微光折射 + 莹润色点 + 磨砂计数胶囊) */
                      return (
                        <Link
                          key={hashtag.id || index}
                          href={targetHref}
                          data-tag-style="washi"
                          className={`group relative inline-flex items-center gap-2 rounded-xl border backdrop-blur-md px-3.5 py-1.5 min-h-[2.15rem] bg-gradient-to-b from-white/35 via-white/10 to-transparent dark:from-white/[0.08] dark:via-white/[0.02] dark:to-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_10px_-3px_rgba(15,23,42,0.07)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_14px_-4px_rgba(0,0,0,0.38)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.68),0_8px_20px_-6px_rgba(15,23,42,0.14)] dark:hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_24px_-6px_rgba(0,0,0,0.52)] transition-[box-shadow,border-color,background-color,translate] duration-200 active:scale-[0.98] whitespace-nowrap shrink-0 select-none cursor-pointer ${offsetClass} ${driftClass} hover:[animation-play-state:paused] hover:[translate:0_-2px] ${
                            isEmptyTag
                              ? "border-dashed border-hairline bg-surface/70 text-ink-muted opacity-70"
                              : `${meTagHueClass} bg-surface/75 [background-color:color-mix(in_srgb,var(--me-tag-bg)_30%,rgb(var(--rin-surface-rgb)/0.72))] dark:[background-color:color-mix(in_srgb,var(--me-tag-fg)_15%,rgb(var(--rin-surface-rgb)/0.64))] border-hairline/80 [border-color:color-mix(in_srgb,var(--me-tag-fg)_26%,transparent)] hover:[border-color:color-mix(in_srgb,var(--me-tag-fg)_48%,transparent)] dark:[border-color:color-mix(in_srgb,var(--me-tag-fg)_28%,transparent)] dark:hover:[border-color:color-mix(in_srgb,var(--me-tag-fg)_54%,transparent)]`
                          }`}
                          style={
                            isEmptyTag
                              ? { animationDuration: driftDuration, animationDelay: driftDelay }
                              : {
                                  color: "var(--me-tag-fg)",
                                  animationDuration: driftDuration,
                                  animationDelay: driftDelay,
                                }
                          }
                          title={tagTitle}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                              isEmptyTag ? "bg-hairline" : tagTheme.dotClass
                            }`}
                            style={
                              isEmptyTag
                                ? undefined
                                : {
                                    backgroundColor: "var(--me-tag-fg)",
                                    boxShadow:
                                      "0 0 0 2.5px color-mix(in srgb, var(--me-tag-fg) 18%, transparent), 0 0 8px color-mix(in srgb, var(--me-tag-fg) 42%, transparent)",
                                  }
                            }
                          />
                          <span className="text-[13px] font-medium whitespace-nowrap tracking-[0.005em]">
                            {hashtag.name}
                          </span>
                          <span
                            className={`inline-flex items-center justify-center min-w-[1.35rem] h-[1.25rem] px-1.5 rounded-full font-mono text-[11px] leading-none tabular-nums whitespace-nowrap border ${
                              isEmptyTag
                                ? "bg-canvas/70 border-hairline/60 text-ink-muted"
                                : "bg-surface/55 dark:bg-white/[0.09] border-white/55 dark:border-white/[0.12] opacity-85"
                            }`}
                          >
                            {feedCount}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* 视图 2：管理数据表格 (DataGrid View) */
            <div className="w-full pb-14">
              <div className="rounded-2xl border border-hairline bg-surface overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-hairline/80 bg-canvas/60 text-ink-muted font-semibold select-none">
                        <th className="py-2.5 px-3.5 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={selectedIds.size === paginatedTags.length && paginatedTags.length > 0}
                            onChange={toggleSelectAll}
                            className="rounded accent-theme cursor-pointer"
                            aria-label="全选当前页标签"
                          />
                        </th>
                        <th
                          className="py-2.5 px-3 w-16 cursor-pointer hover:text-theme"
                          onClick={() => handleSortField("id")}
                        >
                          <div className="flex items-center gap-1 font-mono">
                            <span>ID</span>
                            {sortField === "id" ? <i className={sortOrder === "asc" ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line"} /> : null}
                          </div>
                        </th>
                        <th
                          className="py-2.5 px-3 cursor-pointer hover:text-theme"
                          onClick={() => handleSortField("name")}
                        >
                          <div className="flex items-center gap-1">
                            <span>标签名称</span>
                            {sortField === "name" ? <i className={sortOrder === "asc" ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line"} /> : null}
                          </div>
                        </th>
                        <th
                          className="py-2.5 px-3 w-28 text-center cursor-pointer hover:text-theme"
                          onClick={() => handleSortField("feeds")}
                        >
                          <div className="flex items-center justify-center gap-1">
                            <span>关联文章</span>
                            {sortField === "feeds" ? <i className={sortOrder === "asc" ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line"} /> : null}
                          </div>
                        </th>
                        <th className="py-2.5 px-3 w-28 text-center">次序调优</th>
                        <th className="py-2.5 px-4 w-36 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline/60">
                      {paginatedTags.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-xs text-ink-muted">
                            暂无匹配的标签记录
                          </td>
                        </tr>
                      ) : (
                        paginatedTags.map((tag, idx) => {
                          const globalIndex = (safeCurrentPage - 1) * pageSize + idx + 1;
                          const isChecked = selectedIds.has(tag.id);
                          const isEditingThis = editingTag?.id === tag.id;
                          const feedCount = getTagFeeds(tag);
                          const tagTheme = getTagColorTheme(tag.name);

                          return (
                            <tr
                              key={tag.id}
                              className={`hover:bg-canvas/60 transition-colors ${
                                isChecked ? "bg-theme/[0.06]" : ""
                              }`}
                            >
                              <td className="py-2.5 px-3.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleSelectOne(tag.id)}
                                  className="rounded accent-theme cursor-pointer"
                                />
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[11px] text-ink-muted">
                                #{tag.id}
                              </td>
                              <td className="py-2.5 px-3">
                                {isEditingThis ? (
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={editingName}
                                      onChange={(e) => setEditingName(e.target.value)}
                                      className="rounded-lg border border-theme px-2 py-0.5 text-xs outline-none bg-surface text-ink"
                                      autoFocus
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") handleSaveEdit();
                                        if (e.key === "Escape") setEditingTag(null);
                                      }}
                                    />
                                    <button
                                      type="button"
                                      onClick={handleSaveEdit}
                                      disabled={savingId === tag.id}
                                      className="text-theme font-semibold hover:underline cursor-pointer"
                                    >
                                      保存
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingTag(null)}
                                      className="text-ink-muted hover:text-ink cursor-pointer"
                                    >
                                      取消
                                    </button>
                                  </div>
                                ) : (
                                  <Link
                                    href={`/hashtag/${encodeURIComponent(tag.name)}`}
                                    className="inline-flex items-center gap-2 transition-opacity hover:opacity-80"
                                  >
                                    <span className={tagTheme.meTagClass}>{tag.name}</span>
                                    {feedCount === 0 ? (
                                      <span className="text-[10px] text-ink-muted font-normal">
                                        (空)
                                      </span>
                                    ) : null}
                                  </Link>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                    feedCount > 0
                                      ? "bg-theme/10 text-theme"
                                      : "bg-canvas text-ink-muted"
                                  }`}
                                >
                                  {feedCount} 篇
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="number"
                                  defaultValue={globalIndex}
                                  onBlur={(e) => handleMoveTagToIndex(globalIndex - 1, e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      handleMoveTagToIndex(globalIndex - 1, (e.target as HTMLInputElement).value);
                                    }
                                  }}
                                  className="w-14 rounded-md border border-hairline px-1.5 py-0.5 text-center font-mono text-[11px] outline-none focus:border-theme bg-surface text-ink"
                                  title="输入目标数字回车直接调序"
                                />
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEdit(tag)}
                                    className="p-1 rounded-md text-ink-muted hover:text-theme hover:bg-theme/10 transition-colors cursor-pointer"
                                    title="重命名"
                                  >
                                    <i className="ri-edit-line text-sm" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenAssociation(tag)}
                                    className="p-1 rounded-md text-ink-muted hover:text-theme hover:bg-theme/10 transition-colors cursor-pointer"
                                    title="管理关联文章"
                                  >
                                    <i className="ri-link text-sm" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTag(tag.id, tag.name)}
                                    className="p-1 rounded-md text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                    title="删除标签"
                                  >
                                    <i className="ri-delete-bin-line text-sm" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* 底部统一分页脚注栏 */}
                <div
                  data-hashtags-pagination-footer="true"
                  className="px-3 sm:px-4 py-2.5 border-t border-hairline/80 bg-canvas/60 flex flex-wrap items-center justify-between text-xs select-none gap-2"
                >
                  <div className="text-[11px] text-ink-muted font-mono">
                    {totalItems === 0
                      ? "共 0 项"
                      : `显示第 ${startItem} - ${endItem} 项 (共 ${totalItems} 项)`}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setCurrentPage(1);
                      }}
                      aria-label="每页条数"
                      className="rounded-lg border border-hairline bg-surface text-ink px-2 py-1 text-xs outline-none focus:border-theme cursor-pointer"
                    >
                      <option value={15}>15 条/页</option>
                      <option value={20}>20 条/页</option>
                      <option value={50}>50 条/页</option>
                      <option value={100}>100 条/页</option>
                    </select>

                    <div className="flex items-center gap-1 font-mono shrink-0">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={safeCurrentPage <= 1}
                        className="px-2 sm:px-2.5 py-1 rounded-lg border border-hairline bg-surface text-ink hover:border-theme disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center gap-0.5 text-xs cursor-pointer"
                        title="上一页"
                      >
                        <i className="ri-arrow-left-s-line" />
                        <span className="hidden sm:inline">上一页</span>
                      </button>
                      <span className="px-1.5 sm:px-2 text-ink-muted text-[11px] sm:text-xs whitespace-nowrap">
                        {safeCurrentPage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        disabled={safeCurrentPage >= totalPages}
                        className="px-2 sm:px-2.5 py-1 rounded-lg border border-hairline bg-surface text-ink hover:border-theme disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center gap-0.5 text-xs cursor-pointer"
                        title="下一页"
                      >
                        <span className="hidden sm:inline">下一页</span>
                        <i className="ri-arrow-right-s-line" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </Waiting>

      {/* 关联/解绑文章弹窗 */}
      {associatingTag ? (
        <Modal
          isOpen={!!associatingTag}
          onRequestClose={() => setAssociatingTag(null)}
          contentLabel={`管理标签「${associatingTag.name}」关联文章`}
          panelClassName="p-6 max-w-xl w-full bg-elevated border border-hairline rounded-2xl shadow-2xl"
        >
          <div className="flex flex-col gap-3.5 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-hairline/70">
              <div>
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <span>管理关联文章:</span>
                  <span className={getTagColorTheme(associatingTag.name).meTagClass}>
                    {associatingTag.name}
                  </span>
                </h3>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  勾选文章即挂载此标签，取消勾选即从该文章解绑
                </p>
              </div>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-theme/10 text-theme">
                已选 {associatedFeedIds.size} 篇
              </span>
            </div>

            {/* 搜索框 */}
            <div className="relative">
              <input
                type="text"
                value={feedSearchQuery}
                onChange={(e) => setFeedSearchQuery(e.target.value)}
                placeholder="快速筛选文章标题..."
                className="w-full rounded-lg border border-hairline bg-surface text-ink placeholder:text-ink-muted py-1.5 pl-8 pr-3 text-xs outline-none focus:border-theme"
              />
              <i className="ri-search-line absolute left-2.5 top-2 text-ink-muted" />
            </div>

            {/* 文章列表 */}
            {loadingFeeds ? (
              <div className="flex items-center justify-center py-12">
                <Spinner />
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-1 pr-1 divide-y divide-hairline/50">
                {allFeeds
                  .filter(
                    (f) =>
                      !feedSearchQuery.trim() ||
                      f.title.toLowerCase().includes(feedSearchQuery.trim().toLowerCase())
                  )
                  .map((feed) => {
                    const isChecked = associatedFeedIds.has(feed.id);
                    return (
                      <label
                        key={feed.id}
                        className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors select-none ${
                          isChecked ? "bg-theme/[0.07]" : "hover:bg-canvas/70"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleFeedAssociation(feed.id)}
                            className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
                          />
                          <span
                            className={`font-medium truncate ${
                              isChecked ? "text-theme font-semibold" : "text-ink"
                            }`}
                          >
                            {feed.title}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-ink-muted shrink-0 ml-2">
                          {new Date(feed.createdAt).toLocaleDateString()}
                        </span>
                      </label>
                    );
                  })}
              </div>
            )}

            {/* 弹窗底部操作条 */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline/70">
              <button
                type="button"
                onClick={() => setAssociatingTag(null)}
                className="px-3.5 py-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas font-medium transition-colors cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveAssociation}
                disabled={savingAssociation}
                className="px-4 py-1.5 rounded-lg bg-theme text-white font-semibold hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition cursor-pointer"
              >
                {savingAssociation ? "保存中..." : "保存关联"}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
