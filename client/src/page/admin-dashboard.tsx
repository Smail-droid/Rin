import { useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import type { FeedListResponse } from "../api/client";
import { client } from "../app/runtime";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { useAlert, useConfirm } from "../components/dialog";
import { Modal } from "@rin/ui";
import { normalizeBlobUrl } from "../utils/url";
import { R2MediaPickerModal } from "../components/r2-media-picker-modal";
import { getAuthToken } from "../utils/auth";
import { emitToast } from "../utils/toast";
import { fetchR2StorageStats, type R2StorageStats } from "../services/music-api";

type PermissionMode = "public" | "password" | "token";

interface FeedPermissionSummary {
  mode: string;
  tip: string;
  hasPassword: boolean;
}

interface FeedPermissionDetail {
  mode?: PermissionMode;
  password?: string;
  tip?: string;
}

type FeedListItem = FeedListResponse["data"][number];

interface DashboardFeedItem extends FeedListItem {
  draft?: number;
  top?: number;
  listed?: number;
  content?: string;
  coverImage?: string | null;
  ai_summary?: string | null;
  ai_summary_status?: string | null;
}

const PERMISSION_MODES: ReadonlyArray<{
  id: PermissionMode;
  label: string;
  icon: string;
  desc: string;
}> = [
  { id: "public", label: "公开访问", icon: "ri-global-line", desc: "所有人可读" },
  { id: "password", label: "独立密码锁", icon: "ri-lock-line", desc: "专属密码解锁" },
  { id: "token", label: "口令通行证", icon: "ri-key-2-line", desc: "特约口令查阅" },
];

function formatFileSize(bytes: number): string {
  if (bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
}

interface RealtimeStats {
  feedsTotal: number;
  feedsPublished: number;
  feedsDraft: number;
  momentsTotal: number;
  commentsTotal: number;
  commentsPending: number;
  storageCount: number;
  storageBytes: number;
  loading: boolean;
}

export function AdminDashboardPage() {
  const siteConfig = useSiteConfig();
  const { showAlert, AlertUI } = useAlert();
  const { showConfirm, ConfirmUI } = useConfirm();

  const [stats, setStats] = useState<RealtimeStats>({
    feedsTotal: 0,
    feedsPublished: 0,
    feedsDraft: 0,
    momentsTotal: 0,
    commentsTotal: 0,
    commentsPending: 0,
    storageCount: 0,
    storageBytes: 0,
    loading: true,
  });

  const [r2Stats, setR2Stats] = useState<R2StorageStats | null>(null);

  // 文章全量数据与筛选状态 (对齐图 3 调度超级表单全套交互)
  const [allFeeds, setAllFeeds] = useState<DashboardFeedItem[]>([]);
  const [loadingFeeds, setLoadingFeeds] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft" | "top" | "locked">("all");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [permissionsMap, setPermissionsMap] = useState<Record<string, FeedPermissionSummary>>({});

  // 分页状态
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [jumpPageInput, setJumpPageInput] = useState<string>("");

  // 排序字段与方向 (表头点击切换正反序)
  const [sortField, setSortField] = useState<"createdAt" | "id" | "title">("createdAt");
  const [sortDirection, setSortDirection] = useState<"desc" | "asc">("desc");

  // 行内标题重命名状态
  const [inlineEditingFeedId, setInlineEditingFeedId] = useState<number | null>(null);
  const [inlineTitleValue, setInlineTitleValue] = useState("");

  // AI 导读重新生成中状态
  const [regeneratingAiFeedId, setRegeneratingAiFeedId] = useState<number | null>(null);
  const [coverTarget, setCoverTarget] = useState<DashboardFeedItem | null>(null);
  const [newCoverUrl, setNewCoverUrl] = useState<string>("");
  const [isUploadingCover, setIsUploadingCover] = useState<boolean>(false);
  const [isR2PickerOpen, setIsR2PickerOpen] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 就地快速编辑状态 (无需跳回后台，零额外重型分包开销)
  const [editingTarget, setEditingTarget] = useState<DashboardFeedItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // 权限锁定管理状态
  const [permissionTarget, setPermissionTarget] = useState<DashboardFeedItem | null>(null);
  const [currentPermMode, setCurrentPermMode] = useState<PermissionMode>("public");
  const [currentPassword, setCurrentPassword] = useState("");
  const [currentTip, setCurrentTip] = useState("");

  const loadDashboardData = async () => {
    try {
      const token = getAuthToken() || "";
      const [statsRes, feedsRes, r2Res, permsRes] = await Promise.allSettled([
        client.config.getDashboardStats(),
        client.feed.list({ limit: 500, page: 1 }),
        fetchR2StorageStats(),
        fetch("/api/feed/permissions", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          credentials: "include",
        }).then((r) => (r.ok ? (r.json() as Promise<Record<string, FeedPermissionSummary>>) : {})),
      ]);

      let total = 0, pub = 0, drt = 0, mom = 0, comTot = 0, comPend = 0;
      let r2Count = 0, r2Bytes = 0;

      if (statsRes.status === "fulfilled" && statsRes.value.data) {
        const d = statsRes.value.data;
        total = d.feeds?.total || 0;
        pub = d.feeds?.published || 0;
        drt = d.feeds?.draft || 0;
        mom = d.moments || 0;
        comTot = d.comments?.total || 0;
        comPend = d.comments?.pending || 0;
        r2Count = d.storage?.count || 0;
        r2Bytes = d.storage?.totalBytes || 0;
      }

      if (r2Res.status === "fulfilled" && r2Res.value) {
        setR2Stats(r2Res.value);
      }

      if (permsRes.status === "fulfilled" && permsRes.value) {
        setPermissionsMap(permsRes.value);
      }

      let feedsList: DashboardFeedItem[] = [];
      if (feedsRes.status === "fulfilled" && feedsRes.value.data?.data) {
        feedsList = feedsRes.value.data.data;
      }

      setStats({
        feedsTotal: total,
        feedsPublished: pub,
        feedsDraft: drt,
        momentsTotal: mom,
        commentsTotal: comTot,
        commentsPending: comPend,
        storageCount: r2Count,
        storageBytes: r2Bytes,
        loading: false,
      });

      setAllFeeds(feedsList);
    } catch (err) {
      console.warn("[AdminDashboard] Failed to load dashboard data:", err);
      setStats((prev) => ({ ...prev, loading: false }));
    } finally {
      setLoadingFeeds(false);
    }
  };

  useEffect(() => {
    void loadDashboardData();
  }, []);

  // 过滤后的文章列表
  const filteredFeeds = useMemo(() => {
    let list = [...allFeeds];

    if (statusFilter === "published") {
      list = list.filter((f) => f.draft === 0);
    } else if (statusFilter === "draft") {
      list = list.filter((f) => f.draft === 1);
    } else if (statusFilter === "top") {
      list = list.filter((f) => (f.top ?? 0) > 0);
    } else if (statusFilter === "locked") {
      list = list.filter((f) => {
        const perm = permissionsMap[String(f.id)];
        return Boolean(perm?.mode && perm.mode !== "public");
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (f) =>
          String(f.id).includes(q) ||
          (f.title && f.title.toLowerCase().includes(q)) ||
          (f.summary && f.summary.toLowerCase().includes(q))
      );
    }

    list.sort((a, b) => {
      // 默认置顶排前
      if ((b.top ?? 0) !== (a.top ?? 0)) return (b.top ?? 0) - (a.top ?? 0);

      if (sortField === "createdAt") {
        const valA = new Date(a.createdAt || 0).getTime();
        const valB = new Date(b.createdAt || 0).getTime();
        return sortDirection === "asc" ? valA - valB : valB - valA;
      }

      if (sortField === "title") {
        const valA = a.title ?? "";
        const valB = b.title ?? "";
        return sortDirection === "asc" ? valA.localeCompare(valB) : valB.localeCompare(valA);
      }

      return sortDirection === "asc" ? a.id - b.id : b.id - a.id;
    });

    return list;
  }, [allFeeds, statusFilter, searchQuery, sortField, sortDirection, permissionsMap]);

  // 分页计算
  const totalPages = Math.max(1, Math.ceil(filteredFeeds.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedFeeds = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredFeeds.slice(start, start + pageSize);
  }, [filteredFeeds, safeCurrentPage, pageSize]);

  // 全选 / 取消全选
  const isAllCurrentSelected = paginatedFeeds.length > 0 && paginatedFeeds.every((f) => selectedIds.has(f.id));
  const toggleSelectAll = () => {
    if (isAllCurrentSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        paginatedFeeds.forEach((f) => next.delete(f.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        paginatedFeeds.forEach((f) => next.add(f.id));
        return next;
      });
    }
  };

  // 置顶 / 取消置顶
  const handleToggleTop = async (feed: DashboardFeedItem) => {
    const nextTop = (feed.top ?? 0) > 0 ? 0 : 1;
    try {
      const { error } = await client.feed.setTop(feed.id, nextTop);
      if (error) {
        showAlert(typeof error === "string" ? error : error.value || "置顶状态更新失败");
      } else {
        setAllFeeds((prev) =>
          prev.map((f) => (f.id === feed.id ? { ...f, top: nextTop } : f))
        );
        emitToast(nextTop > 0 ? `文章 #${feed.id} 已置顶` : `文章 #${feed.id} 已取消置顶`, "success");
      }
    } catch (e: unknown) {
      showAlert(getErrorMessage(e, "更新失败"));
    }
  };

  // 表头排序切换
  const toggleSort = (field: "createdAt" | "id" | "title") => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDirection(field === "createdAt" ? "desc" : "asc");
    }
  };

  // 原地切换 公开 ↔ 草稿
  const handleToggleDraft = async (feed: DashboardFeedItem) => {
    const nextDraft = feed.draft === 1 ? 0 : 1;
    try {
      const { error } = await client.feed.update(feed.id, {
        draft: nextDraft === 1,
        listed: feed.listed !== 0,
      });
      if (error) {
        showAlert(typeof error === "string" ? error : error.value || "状态切换失败");
      } else {
        setAllFeeds((prev) =>
          prev.map((f) => (f.id === feed.id ? { ...f, draft: nextDraft } : f))
        );
        setStats((prev) => ({
          ...prev,
          feedsPublished: nextDraft === 0 ? prev.feedsPublished + 1 : Math.max(0, prev.feedsPublished - 1),
          feedsDraft: nextDraft === 1 ? prev.feedsDraft + 1 : Math.max(0, prev.feedsDraft - 1),
        }));
        emitToast(`文章 #${feed.id} 状态已变更为：${nextDraft === 1 ? "草稿箱" : "已公开"}`, "success");
      }
    } catch (e: unknown) {
      showAlert(getErrorMessage(e, "切换失败"));
    }
  };

  // 重新触发 AI 智能导读提炼
  const handleRegenerateAISummary = async (feed: DashboardFeedItem) => {
    setRegeneratingAiFeedId(feed.id);
    try {
      const { data, error } = await client.config.runAIPipeline({
        content: feed.content || feed.summary || "",
        stages: ["summary"],
      });
      if (error || (data && !data.success && data.error)) {
        const rawErr = String(error?.value || data?.error || "");
        if (rawErr.includes("User location is not supported") || rawErr.includes("FAILED_PRECONDITION") || rawErr.includes("Google Gemini 地区限制")) {
          showAlert("Google Gemini 地区限制：当前服务端 IP（如中国香港/大陆或部分边缘节点）不受 Google 官方直接支持。\n\n解决办法：请前往「AI 助手」页面：\n1. 将 Provider 切换为原生免翻墙的 Cloudflare Workers AI（如 llama-3.1-8b / deepseek-coder）或 DeepSeek；\n2. 或为 Gemini 配置可用的反向代理/中转 API URL。");
        } else {
          showAlert(rawErr || "AI导读生成失败");
        }
      } else if (data && data.summary) {
        const nextSummary = data.summary;
        await client.feed.update(feed.id, {
          summary: nextSummary,
          listed: feed.listed !== 0,
        });
        setAllFeeds((prev) =>
          prev.map((f) => (f.id === feed.id ? { ...f, ai_summary: nextSummary, summary: nextSummary, ai_summary_status: "done" } : f))
        );
        emitToast(`文章 #${feed.id} AI 智能导读重新生成成功！`, "success");
      }
    } catch (e: unknown) {
      showAlert(getErrorMessage(e, "生成异常"));
    } finally {
      setRegeneratingAiFeedId(null);
    }
  };

  // 行内标题重命名保存
  const handleSaveInlineTitle = async (id: number) => {
    if (!inlineTitleValue.trim()) {
      setInlineEditingFeedId(null);
      return;
    }
    const targetFeed = allFeeds.find((f) => f.id === id);
    try {
      const { error } = await client.feed.update(id, {
        title: inlineTitleValue.trim(),
        listed: targetFeed?.listed !== 0,
      });
      if (error) {
        showAlert(String(error.value || "重命名失败"));
      } else {
        setAllFeeds((prev) =>
          prev.map((f) => (f.id === id ? { ...f, title: inlineTitleValue.trim() } : f))
        );
        setInlineEditingFeedId(null);
        emitToast("文章标题已成功更新！", "success");
      }
    } catch (e: unknown) {
      showAlert(getErrorMessage(e, "重命名异常"));
    }
  };

  const handleDeleteFeed = (feed: DashboardFeedItem) => {
    showConfirm(
      "删除文章确认",
      `确定要永久删除文章 #${feed.id}「${feed.title || "无标题"}」吗？此操作不可逆！`,
      async () => {
        try {
          const { error } = await client.feed.delete(feed.id);
          if (error) {
            showAlert(typeof error === "string" ? error : error.value || "删除失败");
          } else {
            setAllFeeds((prev) => prev.filter((f) => f.id !== feed.id));
            emitToast("文章已永久删除！", "success");
          }
        } catch (e: unknown) {
          showAlert(getErrorMessage(e, "删除失败"));
        }
      }
    );
  };

  // 批量删除
  const handleBatchDelete = () => {
    if (selectedIds.size === 0) return;
    showConfirm(
      "批量删除确认",
      `确定要批量删除已选中的 ${selectedIds.size} 篇文章吗？`,
      async () => {
        let count = 0;
        for (const id of Array.from(selectedIds)) {
          const { error } = await client.feed.delete(id);
          if (!error) count++;
        }
        emitToast(`批量删除完成，已移除 ${count} 篇文章！`, "success");
        setSelectedIds(new Set());
        void loadDashboardData();
      }
    );
  };

  // 快捷更换封面
  const handleSaveCover = async () => {
    if (!coverTarget || !newCoverUrl.trim()) return;
    try {
      const { error } = await client.feed.setCover(coverTarget.id, newCoverUrl.trim());
      if (error) {
        showAlert(typeof error === "string" ? error : error?.value || "更换封面失败");
      } else {
        emitToast(`文章 #${coverTarget.id} 封面已成功置换！`, "success");
        setAllFeeds((prev) =>
          prev.map((f) =>
            f.id === coverTarget.id
              ? { ...f, coverImage: newCoverUrl.trim(), avatar: newCoverUrl.trim() }
              : f
          )
        );
        setCoverTarget(null);
        setNewCoverUrl("");
      }
    } catch (e: unknown) {
      showAlert(getErrorMessage(e, "更换异常"));
    }
  };

  // 本地图片上传
  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingCover(true);
    try {
      const { data, error } = await client.storage.upload(file);
      if (data && data.url) {
        setNewCoverUrl(data.url);
      } else {
        showAlert(typeof error === "string" ? error : error?.value || "上传失败");
      }
    } catch (err: unknown) {
      showAlert(getErrorMessage(err, "上传异常"));
    } finally {
      setIsUploadingCover(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // 就地快速编辑打开
  const openQuickEdit = (feed: DashboardFeedItem) => {
    setEditingTarget(feed);
    setEditTitle(feed.title || "");
    setEditContent(feed.content || "");
  };

  // 保存就地编辑
  const handleSaveQuickEdit = async () => {
    if (!editingTarget) return;
    setIsSavingEdit(true);
    try {
      const { error } = await client.feed.update(editingTarget.id, {
        title: editTitle,
        content: editContent,
        listed: true,
      });
      if (error) {
        showAlert(typeof error === "string" ? error : error.value || "更新失败");
      } else {
        setAllFeeds((prev) =>
          prev.map((f) =>
            f.id === editingTarget.id
              ? { ...f, title: editTitle, content: editContent }
              : f
          )
        );
        setEditingTarget(null);
        emitToast("文章就地修改成功！", "success");
      }
    } catch (e: unknown) {
      showAlert(getErrorMessage(e, "更新失败"));
    } finally {
      setIsSavingEdit(false);
    }
  };

  // 打开权限配置并从服务端拉取真实锁定状态
  const openPermissionForFeed = async (feed: DashboardFeedItem) => {
    setPermissionTarget(feed);
    setCurrentPermMode("public");
    setCurrentPassword("");
    setCurrentTip("");
    try {
      const token = getAuthToken() || "";
      const res = await fetch(`/api/feed/permission/${feed.id}`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        credentials: "include",
      });
      if (res.ok) {
        const data = (await res.json()) as FeedPermissionDetail;
        setCurrentPermMode(data.mode || "public");
        setCurrentPassword(data.password || "");
        setCurrentTip(data.tip || "");
      }
    } catch (err) {
      console.warn(`[AdminDashboard] Failed to fetch permission for feed #${feed.id}:`, err);
    }
  };

  // 保存权限设置至 D1 数据库
  const handleSavePermission = async () => {
    if (!permissionTarget) return;
    try {
      const token = getAuthToken() || "";
      const res = await fetch(`/api/feed/permission/${permissionTarget.id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({
          mode: currentPermMode,
          password: currentPassword.trim(),
          tip: currentTip.trim(),
        }),
      });
      if (res.ok) {
        setPermissionsMap((prev) => {
          const next = { ...prev };
          const key = String(permissionTarget.id);
          if (currentPermMode === "public" || !currentPermMode) {
            delete next[key];
          } else {
            next[key] = {
              mode: currentPermMode,
              tip: currentTip.trim(),
              hasPassword: Boolean(currentPassword.trim()),
            };
          }
          return next;
        });
        emitToast(`文章 #${permissionTarget.id} 权限配置已保存并即时生效！`, "success");
        setPermissionTarget(null);
      } else {
        showAlert("保存权限策略失败，请检查登录凭证");
      }
    } catch (e: unknown) {
      showAlert(getErrorMessage(e, "权限设置异常"));
    }
  };

  return (
    <div className="flex w-full flex-col gap-4 ani-show select-none">
      <Helmet>
        <title>{`概览 · 全站运行与管理中枢 - ${siteConfig.name}`}</title>
      </Helmet>
      <AlertUI />
      <ConfirmUI />

      {/* 隐藏的封面本地上传 input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleCoverUpload}
        className="hidden"
      />

      {/* ====================================================================
          第 1 层：Bento Grid 全站核心资产概览 (画廊语义令牌 · 模块化展卡)
          ==================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Bento Card 1: 作品与随笔 */}
        <div className="p-4 sm:p-5 rounded-2xl border border-hairline bg-surface shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-ink-muted">
              作品与随笔
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-base">
              <i className="ri-article-line" />
            </span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-bold tracking-tight text-ink font-mono">
              {stats.loading ? "..." : stats.feedsPublished}
            </span>
            <span className="text-xs text-ink-muted">篇公开文章</span>
          </div>
          <div className="flex items-center gap-3 pt-2 border-t border-hairline/70 text-xs font-mono">
            <span className={stats.feedsDraft > 0 ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-ink-muted"}>
              草稿 {stats.loading ? "..." : stats.feedsDraft}
            </span>
            <span className="text-hairline">·</span>
            <span className="text-ink-muted">
              动态 {stats.loading ? "..." : stats.momentsTotal}
            </span>
          </div>
        </div>

        {/* Bento Card 2: 互动与留言 */}
        <div className="p-4 sm:p-5 rounded-2xl border border-hairline bg-surface shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-ink-muted">
              互动与留言
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-500/10 text-pink-500 text-base">
              <i className="ri-chat-3-line" />
            </span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-bold tracking-tight text-ink font-mono">
              {stats.loading ? "..." : stats.commentsTotal}
            </span>
            <span className="text-xs text-ink-muted">条画廊留言</span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-hairline/70 text-xs">
            <span className={stats.commentsPending > 0 ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-ink-muted"}>
              {stats.commentsPending > 0 ? `${stats.commentsPending} 条待审核` : "全部已审核"}
            </span>
            <Link href="/admin/ops" className="text-xs text-theme hover:underline font-medium">
              运维巡检
            </Link>
          </div>
        </div>

        {/* Bento Card 3: 媒体图床与音廊 */}
        <div className="p-4 sm:p-5 rounded-2xl border border-hairline bg-surface shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-ink-muted">
              云端媒体与音廊
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500 text-base">
              <i className="ri-gallery-line" />
            </span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-bold tracking-tight text-ink font-mono">
              {r2Stats ? r2Stats.imageCount : stats.storageCount}
            </span>
            <span className="text-xs text-ink-muted">
              张媒体 {r2Stats ? `(${formatFileSize(r2Stats.imageBytes)})` : ""}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-hairline/70 text-xs font-mono">
            <span className="text-ink-muted">
              音廊 {r2Stats ? `${r2Stats.musicCount} 首 (${formatFileSize(r2Stats.musicBytes)})` : "0 首"}
            </span>
            <Link href="/admin/music" className="text-xs font-sans text-theme hover:underline font-medium">
              进入音廊
            </Link>
          </div>
        </div>

        {/* Bento Card 4: R2 存储配额与快捷入口 */}
        <div className="p-4 sm:p-5 rounded-2xl border border-hairline bg-surface shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-ink-muted">
              存储配额 · 10 GB
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-base">
              <i className="ri-hard-drive-2-line" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 font-mono">
              {r2Stats ? `${(r2Stats.remainingBytes / (1024 * 1024 * 1024)).toFixed(2)}` : "10.00"}
            </span>
            <span className="text-xs text-ink-muted">GB 剩余可用</span>
          </div>
          <div className="flex items-center flex-wrap gap-2 pt-2 border-t border-hairline/70 text-xs font-medium">
            <Link href="/writing" className="px-2.5 py-0.5 rounded-lg bg-theme/10 text-theme hover:bg-theme/15 transition">
              撰写
            </Link>
            <Link href="/admin/files" className="px-2.5 py-0.5 rounded-lg bg-canvas border border-hairline/80 text-ink hover:text-theme hover:border-theme/40 transition">
              图床
            </Link>
            <Link href="/admin/settings" className="px-2.5 py-0.5 rounded-lg bg-canvas border border-hairline/80 text-ink hover:text-theme hover:border-theme/40 transition">
              外观
            </Link>
            <Link href="/admin/ai" className="px-2.5 py-0.5 rounded-lg bg-canvas border border-hairline/80 text-ink hover:text-theme hover:border-theme/40 transition">
              AI
            </Link>
          </div>
        </div>
      </div>

      {/* ====================================================================
          第 2 层：文章内容巡检超级表格 (双行清爽工具栏 · 语义令牌 · 高可读字阶)
          ==================================================================== */}
      <div className="p-4 sm:p-5 rounded-2xl border border-hairline bg-surface shadow-sm space-y-3.5">
        {/* 响应式双行工具栏：第 1 行状态筛选与主操作，第 2 行检索与紧凑分页 */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="文章状态筛选">
              {[
                { key: "all" as const, label: `全部 (${allFeeds.length})`, icon: null },
                { key: "published" as const, label: `已公开 (${stats.feedsPublished})`, icon: null },
                { key: "draft" as const, label: `草稿箱 (${stats.feedsDraft})`, icon: null },
                { key: "top" as const, label: "已置顶", icon: "ri-pushpin-2-line" },
                { key: "locked" as const, label: `已加锁 (${Object.keys(permissionsMap).length})`, icon: "ri-lock-line" },
              ].map((tab) => {
                const isActive = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setStatusFilter(tab.key);
                      setCurrentPage(1);
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                      isActive
                        ? "bg-theme text-white shadow-sm"
                        : "bg-canvas border border-hairline text-ink-muted hover:text-ink hover:border-theme/40"
                    }`}
                  >
                    {tab.icon ? <i className={`${tab.icon} text-xs`} /> : null}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.size > 0 ? (
                <button
                  type="button"
                  onClick={handleBatchDelete}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500 text-white text-xs font-bold shadow-sm hover:bg-rose-600 whitespace-nowrap shrink-0 transition"
                >
                  <i className="ri-delete-bin-line text-xs" />
                  <span>批量删除 ({selectedIds.size})</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={loadDashboardData}
                aria-label="刷新数据"
                title="刷新数据"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-hairline bg-canvas text-ink-muted hover:text-theme hover:border-theme/40 shrink-0 transition"
              >
                <i className="ri-refresh-line text-sm" />
              </button>

              <Link
                href="/writing"
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-theme text-white text-xs font-bold shadow-sm hover:bg-theme-hover active:scale-95 whitespace-nowrap shrink-0 transition"
              >
                <i className="ri-add-line text-sm" />
                <span>撰写新文章</span>
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-hairline/70">
            <div className="relative w-full sm:w-72 md:w-80">
              <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted text-xs pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label="搜索文章标题或ID"
                placeholder="搜索文章标题或ID..."
                className="w-full rounded-xl border border-hairline bg-canvas pl-8 pr-8 py-1.5 text-[13px] text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                  aria-label="清空搜索"
                  title="清空搜索"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink transition"
                >
                  <i className="ri-close-line text-xs" />
                </button>
              ) : null}
            </div>

            {/* 顶栏紧凑分页微控制器 */}
            <div className="flex items-center gap-2 ml-auto select-none">
              <span className="text-xs text-ink-muted font-mono whitespace-nowrap">
                共 {filteredFeeds.length} 篇
              </span>
              <div className="flex items-center gap-1 font-mono text-xs">
                <button
                  type="button"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, Math.min(totalPages, p) - 1))}
                  aria-label="上一页"
                  title="上一页"
                  className="h-8 w-8 rounded-lg border border-hairline bg-canvas flex items-center justify-center text-ink-muted hover:text-theme hover:border-theme/40 disabled:opacity-35 transition"
                >
                  <i className="ri-arrow-left-s-line text-sm" />
                </button>
                <span className="px-2.5 py-1 rounded-lg border border-hairline bg-canvas text-ink font-semibold whitespace-nowrap">
                  {safeCurrentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="下一页"
                  title="下一页"
                  className="h-8 w-8 rounded-lg border border-hairline bg-canvas flex items-center justify-center text-ink-muted hover:text-theme hover:border-theme/40 disabled:opacity-35 transition"
                >
                  <i className="ri-arrow-right-s-line text-sm" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 超级数据表格 (字体升级为 13px/14px，加入 44x44 封面预览与快捷更换、置顶、权限联动) */}
        <div className="overflow-x-auto rounded-2xl border border-hairline bg-surface">
          <table className="w-full text-left text-[13px] sm:text-sm border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-hairline bg-canvas/70 select-none text-ink-muted font-mono text-xs">
                <th className="py-3 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={isAllCurrentSelected}
                    onChange={toggleSelectAll}
                    aria-label="全选当前页文章"
                    className="accent-theme cursor-pointer"
                  />
                </th>
                <th
                  onClick={() => toggleSort("id")}
                  className="py-3 px-2 w-16 text-center cursor-pointer hover:text-theme transition"
                  title="点击切换 ID 升降序"
                >
                  <span className="inline-flex items-center gap-0.5">
                    ID
                    {sortField === "id" ? (
                      <i className={sortDirection === "asc" ? "ri-arrow-up-s-fill text-theme" : "ri-arrow-down-s-fill text-theme"} />
                    ) : (
                      <i className="ri-arrow-up-down-line opacity-45 text-xs" />
                    )}
                  </span>
                </th>
                <th
                  onClick={() => toggleSort("title")}
                  className="py-3 px-3 cursor-pointer hover:text-theme transition"
                  title="点击按标题字母排序"
                >
                  <span className="inline-flex items-center gap-0.5">
                    文章标题与摘要
                    {sortField === "title" ? (
                      <i className={sortDirection === "asc" ? "ri-arrow-up-s-fill text-theme" : "ri-arrow-down-s-fill text-theme"} />
                    ) : (
                      <i className="ri-arrow-up-down-line opacity-45 text-xs" />
                    )}
                  </span>
                </th>
                <th className="py-3 px-3 min-w-[88px] whitespace-nowrap text-center">状态</th>
                <th className="py-3 px-3 min-w-[88px] whitespace-nowrap text-center">访问权限</th>
                <th className="py-3 px-3 min-w-[88px] whitespace-nowrap text-center">AI导读</th>
                <th
                  onClick={() => toggleSort("createdAt")}
                  className="py-3 px-3 w-32 whitespace-nowrap cursor-pointer hover:text-theme transition"
                  title="点击切换时间最新/最旧排序"
                >
                  <span className="inline-flex items-center gap-0.5">
                    更新时间
                    {sortField === "createdAt" ? (
                      <i className={sortDirection === "asc" ? "ri-arrow-up-s-fill text-theme" : "ri-arrow-down-s-fill text-theme"} />
                    ) : (
                      <i className="ri-arrow-up-down-line opacity-45 text-xs" />
                    )}
                  </span>
                </th>
                <th className="py-3 px-3 text-right pr-4 whitespace-nowrap w-52">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/70">
              {loadingFeeds ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-[13px] text-ink-muted">
                    <i className="ri-loader-4-line animate-spin text-xl block mb-1 text-theme" />
                    <span>正在读取文章数据...</span>
                  </td>
                </tr>
              ) : paginatedFeeds.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-[13px] text-ink-muted">
                    未检索到任何符合条件的文章
                  </td>
                </tr>
              ) : (
                paginatedFeeds.map((feed) => {
                  const isDraft = feed.draft === 1;
                  const isTop = (feed.top ?? 0) > 0;
                  const isSelected = selectedIds.has(feed.id);
                  const cover = normalizeBlobUrl(feed.avatar || feed.coverImage) || "";

                  return (
                    <tr
                      key={feed.id}
                      className={`transition ${
                        isSelected ? "bg-theme/[0.05]" : "hover:bg-canvas/70"
                      }`}
                    >
                      {/* 复选框 */}
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          aria-label={`选择文章 ${feed.title || `#${feed.id}`}`}
                          onChange={() => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(feed.id)) next.delete(feed.id);
                              else next.add(feed.id);
                              return next;
                            });
                          }}
                          className="accent-theme cursor-pointer"
                        />
                      </td>

                      {/* ID */}
                      <td className="py-2.5 px-2 text-center font-mono font-semibold text-ink-muted text-xs">
                        #{feed.id}
                      </td>

                      {/* 封面 44x44 预览 + 文章标题与摘要 (对齐图 3) */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-3 min-w-0 max-w-xl">
                          {/* 44x44 圆角封面与快捷更换 */}
                          <div
                            onClick={() => {
                              setCoverTarget(feed);
                              setNewCoverUrl(cover);
                            }}
                            className="relative h-11 w-11 rounded-xl bg-canvas overflow-hidden shrink-0 border border-hairline group cursor-pointer"
                            title="快捷更换此文章封面"
                          >
                            {cover ? (
                              <img
                                src={cover}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            ) : (
                              <div className="h-full w-full flex items-center justify-center text-ink-muted">
                                <i className="ri-image-line text-lg" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs">
                              <i className="ri-image-edit-line" />
                            </div>
                          </div>

                          <div className="truncate flex-1 min-w-0">
                            {inlineEditingFeedId === feed.id ? (
                              <div className="flex items-center gap-1.5 my-1" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="text"
                                  value={inlineTitleValue}
                                  onChange={(e) => setInlineTitleValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleSaveInlineTitle(feed.id);
                                    if (e.key === "Escape") setInlineEditingFeedId(null);
                                  }}
                                  autoFocus
                                  aria-label="编辑文章标题"
                                  className="rin-field flex-1 px-2.5 py-1 text-[13px] font-bold"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveInlineTitle(feed.id)}
                                  className="p-1.5 rounded-lg bg-theme text-white text-xs hover:bg-theme-hover shrink-0 transition"
                                  aria-label="保存标题"
                                  title="保存标题"
                                >
                                  <i className="ri-check-line" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineEditingFeedId(null)}
                                  className="p-1.5 rounded-lg border border-hairline bg-canvas text-ink-muted hover:text-ink text-xs shrink-0 transition"
                                  aria-label="取消"
                                  title="取消"
                                >
                                  <i className="ri-close-line" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 truncate group/title">
                                {isTop ? (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold border border-amber-500/30 whitespace-nowrap shrink-0 select-none">
                                    <i className="ri-pushpin-2-line text-xs" />
                                    <span>置顶</span>
                                  </span>
                                ) : null}
                                <Link
                                  href={`/feed/${feed.id}`}
                                  className="font-bold text-ink hover:text-theme transition truncate text-[13px] sm:text-sm"
                                  title={feed.title ?? undefined}
                                >
                                  {feed.title || "无标题文章"}
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInlineEditingFeedId(feed.id);
                                    setInlineTitleValue(feed.title || "");
                                  }}
                                  className="opacity-0 group-hover/title:opacity-100 focus:opacity-100 text-ink-muted hover:text-theme transition p-0.5 shrink-0"
                                  aria-label="快速重命名标题"
                                  title="点击快速重命名标题"
                                >
                                  <i className="ri-edit-line text-xs" />
                                </button>
                              </div>
                            )}
                            <p className="text-xs text-ink-muted truncate mt-0.5">
                              {feed.summary || "暂无摘要描述"}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* 状态徽章 (点击原地一键切换 公开 ↔ 草稿) */}
                      <td className="py-2.5 px-3 text-center whitespace-nowrap min-w-[88px]">
                        <button
                          type="button"
                          onClick={() => handleToggleDraft(feed)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold text-xs whitespace-nowrap shrink-0 transition cursor-pointer select-none hover:scale-105 active:scale-95 ${
                            isDraft
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 border border-amber-500/20"
                              : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20"
                          }`}
                          title={isDraft ? "当前为草稿，点击立即转为公开" : "当前已公开，点击立即下架为草稿"}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${isDraft ? "bg-amber-500" : "bg-emerald-500"}`} />
                          <span>{isDraft ? "草稿" : "已公开"}</span>
                        </button>
                      </td>

                      {/* 访问权限微光状态胶囊 (可直接点击呼出抽屉快速配置) */}
                      <td className="py-2.5 px-3 text-center whitespace-nowrap min-w-[88px]">
                        {(() => {
                          const perm = permissionsMap[String(feed.id)];
                          if (perm?.mode === "password") {
                            return (
                              <button
                                type="button"
                                onClick={() => openPermissionForFeed(feed)}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-theme/10 text-theme font-bold text-xs whitespace-nowrap shrink-0 border border-theme/20 hover:bg-theme/20 hover:scale-105 active:scale-95 transition cursor-pointer select-none"
                                title={`独立密码锁 · 提示: ${perm.tip || "无"}`}
                              >
                                <i className="ri-lock-line text-xs" />
                                <span>密码锁</span>
                              </button>
                            );
                          }
                          if (perm?.mode === "token") {
                            return (
                              <button
                                type="button"
                                onClick={() => openPermissionForFeed(feed)}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 font-bold text-xs whitespace-nowrap shrink-0 border border-purple-500/20 hover:bg-purple-500/20 hover:scale-105 active:scale-95 transition cursor-pointer select-none"
                                title={`口令通行证 · 提示: ${perm.tip || "无"}`}
                              >
                                <i className="ri-key-2-line text-xs" />
                                <span>口令证</span>
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={() => openPermissionForFeed(feed)}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-ink-muted hover:text-theme hover:bg-canvas border border-transparent hover:border-hairline font-medium text-xs whitespace-nowrap shrink-0 transition cursor-pointer select-none"
                              title="点击为此文章配置密码锁或口令"
                            >
                              <i className="ri-global-line text-xs" />
                              <span>公开</span>
                            </button>
                          );
                        })()}
                      </td>

                      {/* AI 导读 (点击由 AI 智能重新生成摘要) */}
                      <td className="py-2.5 px-3 text-center font-mono whitespace-nowrap min-w-[88px]">
                        <button
                          type="button"
                          onClick={() => handleRegenerateAISummary(feed)}
                          disabled={regeneratingAiFeedId === feed.id}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer select-none hover:scale-105 active:scale-95 ${
                            feed.ai_summary || feed.ai_summary_status === "done"
                              ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 border border-purple-500/20"
                              : "bg-canvas border border-hairline text-ink-muted hover:text-theme hover:border-theme/40"
                          }`}
                          title="点击由 AI 智能重新提炼核心导读摘要"
                        >
                          {regeneratingAiFeedId === feed.id ? (
                            <i className="ri-loader-4-line animate-spin text-xs" />
                          ) : (
                            <i className="ri-sparkling-fill text-xs" />
                          )}
                          <span>
                            {regeneratingAiFeedId === feed.id
                              ? "生成中..."
                              : feed.ai_summary || feed.ai_summary_status === "done"
                              ? "已就绪"
                              : "生成导读"}
                          </span>
                        </button>
                      </td>

                      {/* 更新时间 */}
                      <td className="py-2.5 px-3 text-ink-muted font-mono text-xs whitespace-nowrap">
                        {new Date(feed.updatedAt || feed.createdAt).toLocaleDateString()}
                      </td>

                      {/* 操作列 (对齐图 3：置顶、编辑弹窗、权限、删除) */}
                      <td className="py-2.5 px-3 text-right pr-4 whitespace-nowrap">
                        <div className="inline-flex flex-nowrap items-center gap-1.5 text-xs whitespace-nowrap">
                          {/* 置顶/取消置顶按钮 */}
                          <button
                            type="button"
                            onClick={() => handleToggleTop(feed)}
                            className={`px-2 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 transition ${
                              isTop
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
                                : "text-ink-muted hover:text-theme hover:bg-canvas"
                            }`}
                            title={isTop ? "取消置顶" : "置顶到首页首位"}
                          >
                            <span>{isTop ? "取消置顶" : "置顶"}</span>
                          </button>

                          {/* 就地快速编辑弹窗 (Modal) */}
                          <button
                            type="button"
                            onClick={() => openQuickEdit(feed)}
                            className="px-2 py-1 rounded-lg text-theme hover:bg-theme/10 font-semibold whitespace-nowrap shrink-0 transition"
                            title="就地编辑此文章"
                          >
                            <span>编辑</span>
                          </button>

                          {/* 权限锁定管理 */}
                          <button
                            type="button"
                            onClick={() => openPermissionForFeed(feed)}
                            className="px-2 py-1 rounded-lg text-ink-muted hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-500/10 font-semibold whitespace-nowrap shrink-0 transition cursor-pointer"
                            title="权限与密码锁设置"
                          >
                            <span>权限</span>
                          </button>

                          {/* 删除 */}
                          <button
                            type="button"
                            onClick={() => handleDeleteFeed(feed)}
                            aria-label="删除文章"
                            className="p-1.5 rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 whitespace-nowrap shrink-0 transition"
                            title="删除"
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

        {/* 标准工业级分页控制器 (对齐图 3) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-hairline/70 text-xs text-ink-muted">
          <div className="flex items-center gap-3">
            <span>共 {filteredFeeds.length} 篇文章</span>
            <div className="flex items-center gap-1.5">
              <span>每页</span>
              <select
                value={pageSize}
                aria-label="每页显示条数"
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="rin-field w-auto px-2.5 py-1 text-xs"
              >
                <option value={10} className="bg-surface text-ink">10 条</option>
                <option value={20} className="bg-surface text-ink">20 条</option>
                <option value={50} className="bg-surface text-ink">50 条</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, Math.min(totalPages, p) - 1))}
              disabled={safeCurrentPage <= 1}
              className="px-2.5 py-1 rounded-lg border border-hairline bg-canvas text-ink-muted hover:text-ink hover:border-theme/40 disabled:opacity-35 transition"
            >
              上一页
            </button>

            <span className="px-2 font-mono font-bold text-ink">
              {safeCurrentPage} / {totalPages}
            </span>

            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safeCurrentPage >= totalPages}
              className="px-2.5 py-1 rounded-lg border border-hairline bg-canvas text-ink-muted hover:text-ink hover:border-theme/40 disabled:opacity-35 transition"
            >
              下一页
            </button>

            {/* 跳转页面 */}
            <div className="flex items-center gap-1 ml-2">
              <input
                type="number"
                min={1}
                max={totalPages}
                value={jumpPageInput}
                aria-label="跳转到页码"
                onChange={(e) => setJumpPageInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const p = parseInt(jumpPageInput.trim(), 10);
                    if (!isNaN(p) && p >= 1 && p <= totalPages) setCurrentPage(p);
                    setJumpPageInput("");
                  }
                }}
                placeholder="跳转"
                className="rin-field w-14 text-center px-1.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const p = parseInt(jumpPageInput.trim(), 10);
                  if (!isNaN(p) && p >= 1 && p <= totalPages) setCurrentPage(p);
                  setJumpPageInput("");
                }}
                className="px-2.5 py-1 rounded-lg border border-hairline bg-canvas text-ink hover:bg-theme hover:text-white hover:border-theme transition font-semibold"
              >
                前往
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 快捷更换文章封面弹窗 (对齐前台就地置换统一规范) */}
      {coverTarget ? (
        <Modal
          isOpen={Boolean(coverTarget)}
          onRequestClose={() => !isUploadingCover && setCoverTarget(null)}
          contentLabel="快捷更换文章封面"
          panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-md w-full bg-surface border border-hairline text-ink rounded-2xl shadow-2xl"
        >
          <div className="flex flex-col gap-4 text-xs font-sans">
            <div className="flex items-center justify-between pb-2.5 border-b border-hairline/70">
              <div>
                <h3 className="text-sm font-bold text-ink">快捷更换文章封面</h3>
                <p className="text-xs text-ink-muted truncate max-w-xs mt-0.5">
                  #{coverTarget.id} {coverTarget.title || "无标题文章"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCoverTarget(null)}
                disabled={isUploadingCover}
                aria-label="关闭"
                className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition"
              >
                <i className="ri-close-line text-lg" />
              </button>
            </div>

            {/* 封面实时预览区 */}
            <div className="flex flex-col items-center justify-center p-3 rounded-xl border border-dashed border-hairline bg-canvas/70">
              {newCoverUrl.trim() ? (
                <div className="relative h-36 w-full rounded-lg overflow-hidden group/img">
                  <img
                    src={normalizeBlobUrl(newCoverUrl.trim()) || newCoverUrl.trim()}
                    alt="cover preview"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover rounded-lg shadow-inner"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 transition flex items-center justify-center">
                    <span className="text-white text-xs font-bold">封面实时预览</span>
                  </div>
                </div>
              ) : (
                <div className="py-8 flex flex-col items-center justify-center text-xs text-ink-muted">
                  <i className="ri-image-line text-3xl mb-1 opacity-40" />
                  <span>暂无封面，请输入网络链接或选择媒体图片</span>
                </div>
              )}
            </div>

            {/* 图片链接输入 */}
            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">
                图片网络 URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCoverUrl}
                  onChange={(e) => setNewCoverUrl(e.target.value)}
                  placeholder="https://example.com/cover.jpg"
                  className="flex-1 rounded-xl border border-hairline bg-canvas px-3 py-1.5 text-[13px] text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
                />
                <button
                  type="button"
                  onClick={() => setIsR2PickerOpen(true)}
                  disabled={isUploadingCover}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-theme/10 hover:bg-theme/20 text-theme text-xs font-semibold whitespace-nowrap shrink-0 transition"
                  title="从图库相册中挑选已有图片"
                >
                  <i className="ri-folder-image-line" />
                  <span>图库相册</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingCover}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-hairline bg-canvas hover:border-theme/40 text-ink text-xs font-semibold whitespace-nowrap shrink-0 transition"
                >
                  {isUploadingCover ? (
                    <>
                      <i className="ri-loader-4-line animate-spin" />
                      <span>上传中...</span>
                    </>
                  ) : (
                    <>
                      <i className="ri-upload-cloud-line" />
                      <span>本地图床</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 底部按钮 */}
            <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-hairline/70">
              <button
                type="button"
                onClick={() => setCoverTarget(null)}
                disabled={isUploadingCover}
                className="px-3.5 py-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas font-semibold transition"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveCover}
                disabled={isUploadingCover || !newCoverUrl.trim()}
                className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition"
              >
                更新封面
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 就地快速编辑文章弹窗 (Modal) */}
      {editingTarget ? (
        <Modal
          isOpen={Boolean(editingTarget)}
          onRequestClose={() => !isSavingEdit && setEditingTarget(null)}
          contentLabel="就地快速编辑文章"
          panelClassName="p-5 sm:p-6 max-w-3xl w-full bg-surface border border-hairline text-ink rounded-3xl shadow-2xl"
        >
          <div className="flex flex-col gap-3.5 max-h-[85vh]">
            <div className="flex items-center justify-between pb-2.5 border-b border-hairline/70">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-theme/10 text-theme text-base shadow-sm">
                  <i className="ri-quill-pen-line" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-ink">就地编辑文章 · #{editingTarget.id}</h3>
                  <p className="text-xs text-ink-muted">原地即时修改标题与正文，保存后秒级生效，无需跳转后台</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                disabled={isSavingEdit}
                aria-label="关闭"
                className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition"
              >
                <i className="ri-close-line text-lg" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] font-semibold text-ink">文章标题</label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm font-bold text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
                placeholder="输入文章标题..."
              />
            </div>

            <div className="space-y-1.5 flex-1 flex flex-col min-h-0">
              <label className="text-[13px] font-semibold text-ink">Markdown 正文内容</label>
              <textarea
                rows={12}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full flex-1 rounded-xl border border-hairline bg-canvas p-3 text-[13px] font-mono text-ink placeholder:text-ink-muted outline-none focus:border-theme resize-none scrollbar-thin transition"
                placeholder="在此输入或粘贴 Markdown 正文..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-hairline/70 text-xs">
              <div className="flex items-center gap-3">
                <Link
                  href={`/writing/${editingTarget.id}`}
                  className="inline-flex items-center gap-1 text-ink-muted hover:text-theme transition"
                >
                  <span>前往完整撰写工坊</span>
                  <i className="ri-arrow-right-line text-xs" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    const target = editingTarget;
                    setEditingTarget(null);
                    openPermissionForFeed(target);
                  }}
                  className="text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                >
                  <i className="ri-lock-line text-xs" />
                  <span>管理访问口令</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTarget(null)}
                  disabled={isSavingEdit}
                  className="px-4 py-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas font-semibold transition"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSaveQuickEdit}
                  disabled={isSavingEdit || !editTitle.trim()}
                  className="px-5 py-1.5 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 disabled:opacity-50 transition flex items-center gap-1"
                >
                  {isSavingEdit ? <i className="ri-loader-4-line animate-spin" /> : null}
                  <span>{isSavingEdit ? "保存中..." : "保存并即时生效"}</span>
                </button>
              </div>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 权限与密码锁配置抽屉 (Slide-over Drawer) */}
      {permissionTarget ? (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm transition-opacity ani-show"
            onClick={() => setPermissionTarget(null)}
          />
          <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-surface border-l border-hairline text-ink shadow-2xl p-6 flex flex-col justify-between select-none">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-hairline/70">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-theme/10 text-theme text-lg">
                    <i className="ri-shield-keyhole-line" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-ink">文章访问控制 · #{permissionTarget.id}</h3>
                    <p className="text-xs text-ink-muted truncate max-w-[240px]">{permissionTarget.title}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPermissionTarget(null)}
                  aria-label="关闭"
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-canvas transition"
                >
                  <i className="ri-close-line text-lg" />
                </button>
              </div>

              {/* 三态模式卡片 */}
              <div className="space-y-2">
                <label className="text-[13px] font-semibold text-ink">访问控制模式</label>
                <div className="grid grid-cols-3 gap-2">
                  {PERMISSION_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCurrentPermMode(m.id)}
                      className={`p-3 rounded-2xl border text-left flex flex-col justify-between transition-all ${
                        currentPermMode === m.id
                          ? "border-theme bg-theme/10 ring-2 ring-theme/30 text-theme shadow-sm"
                          : "border-hairline bg-canvas hover:border-theme/40 text-ink"
                      }`}
                    >
                      <i className={`${m.icon} text-base mb-2`} />
                      <span className="font-bold text-[13px]">{m.label}</span>
                      <span className="text-xs text-ink-muted mt-0.5">{m.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {currentPermMode !== "public" ? (
                <div className="space-y-3.5 pt-2 ani-show">
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-semibold text-ink">
                      {currentPermMode === "password" ? "访问查看密码" : "通行证口令"}
                    </label>
                    <input
                      type="text"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={currentPermMode === "password" ? "设置独立解锁密码..." : "设置特约口令..."}
                      className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-[13px] text-ink placeholder:text-ink-muted outline-none focus:border-theme font-mono font-bold transition"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[13px] font-semibold text-ink">读者端解锁提示词 (选填)</label>
                    <input
                      type="text"
                      value={currentTip}
                      onChange={(e) => setCurrentTip(e.target.value)}
                      placeholder="如：密码为博主生日，或加微信获取..."
                      className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-[13px] text-ink placeholder:text-ink-muted outline-none focus:border-theme transition"
                    />
                  </div>

                  <div className="p-3 rounded-2xl bg-canvas border border-hairline text-xs text-ink-muted leading-relaxed flex items-start gap-2">
                    <i className="ri-shield-check-line text-theme text-sm shrink-0 mt-0.5" />
                    <span>
                      <strong>真实物理脱敏保护</strong>：当设置为密码锁或口令时，Cloudflare Worker 在边缘端将对未授权访客<strong>物理置空正文（0 字节传输）</strong>，无论通过 DevTools 还是网络抓包均无法获取原文。
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="pt-4 border-t border-hairline/70 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPermissionTarget(null)}
                className="px-4 py-2 rounded-xl text-ink-muted hover:text-ink hover:bg-canvas font-semibold transition"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSavePermission}
                className="px-5 py-2 rounded-xl bg-theme text-white font-bold shadow-sm hover:bg-theme-hover active:scale-95 transition"
              >
                保存权限并即时生效
              </button>
            </div>
          </div>
        </>
      ) : null}

      {/* R2 媒体库相册挑选器 */}
      {isR2PickerOpen ? (
        <R2MediaPickerModal
          isOpen={isR2PickerOpen}
          onClose={() => setIsR2PickerOpen(false)}
          onSelect={(url) => {
            setNewCoverUrl(url);
            setIsR2PickerOpen(false);
          }}
          title="从媒体相册挑选文章封面"
        />
      ) : null}
    </div>
  );
}
