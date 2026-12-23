import { Modal, Spinner } from "@rin/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "wouter";
import type { QueueStatusItem, QueueStatusResponse } from "../api/client";
import { client } from "../app/runtime";
import { useAlert, useConfirm } from "../components/dialog";
import { SegmentedTabs, type SegmentedTabItem } from "../components/segmented-tabs";
import { useApiResource } from "../hooks/use-api-resource";
import { useSiteConfig } from "../hooks/useSiteConfig";

type QueueFilterKey = "all" | "completed" | "processing" | "pending" | "failed";

// 探针微波动 SVG 折线组件
function ProbeSparkline({
  tone = "success",
  active = false,
}: {
  tone?: "success" | "warning" | "danger" | "neutral";
  active?: boolean;
}) {
  const strokeColor =
    tone === "success"
      ? "#10b981"
      : tone === "warning"
      ? "#f59e0b"
      : tone === "danger"
      ? "#f43f5e"
      : "#6366f1";

  return (
    <div className="relative w-full h-8 overflow-hidden select-none">
      <svg viewBox="0 0 100 24" className="w-full h-full preserve-3d" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`grad-${tone}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.3" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <path
          d="M0,18 Q15,4 30,16 T60,8 T85,14 L100,10 L100,24 L0,24 Z"
          fill={`url(#grad-${tone})`}
        />
        <path
          d="M0,18 Q15,4 30,16 T60,8 T85,14 L100,10"
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.5"
          className={active ? "animate-pulse" : ""}
        />
      </svg>
    </div>
  );
}

export function QueueStatusPage({
  embeddedInWorkbench = false,
}: {
  embeddedInWorkbench?: boolean;
} = {}) {
  const siteConfig = useSiteConfig();
  const emptySummary: QueueStatusResponse["summary"] = {
    idle: 0,
    pending: 0,
    processing: 0,
    completed: 0,
    failed: 0,
  };

  const loadQueueStatus = useCallback(() => client.config.getQueueStatus(), []);
  const { data, loading, reload } = useApiResource<QueueStatusResponse>(loadQueueStatus);
  const queueConfigured = data?.queueConfigured ?? false;
  const generatedAt = data?.generatedAt ?? "";
  const summary = data?.summary ?? emptySummary;
  const items = Array.isArray(data?.items) ? data.items : [];

  const [actingId, setActingId] = useState<number | null>(null);
  const [actingType, setActingType] = useState<"retry" | "cancel" | "delete" | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);

  // 状态筛选与排序状态
  const [statusFilter, setStatusFilter] = useState<QueueFilterKey>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortField, setSortField] = useState<"id" | "updatedAt">("updatedAt");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // 分页控制状态 (默认 20 条/页)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [jumpPageInput, setJumpPageInput] = useState<string>("");

  // 状态详情清单弹窗 (Modal)
  const [statusModalType, setStatusModalType] = useState<"pending" | "processing" | "completed" | "failed" | null>(null);

  const { showAlert, AlertUI } = useAlert();
  const { showConfirm, ConfirmUI } = useConfirm();

  // 切换表头排序
  const handleToggleSort = (field: "id" | "updatedAt") => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  };

  // 排序与过滤计算
  const filteredAndSortedItems = useMemo(() => {
    let list = items;

    if (statusFilter !== "all") {
      list = list.filter((item) => item.aiSummaryStatus === statusFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((item) => {
        const titleMatch = (item.title || "").toLowerCase().includes(q);
        const idMatch = item.id.toString().includes(q);
        return titleMatch || idMatch;
      });
    }

    return [...list].sort((a, b) => {
      if (sortField === "id") {
        return sortOrder === "asc" ? a.id - b.id : b.id - a.id;
      }

      const timeA = new Date(a.updatedAt).getTime();
      const timeB = new Date(b.updatedAt).getTime();
      return sortOrder === "asc" ? timeA - timeB : timeB - timeA;
    });
  }, [items, statusFilter, searchQuery, sortField, sortOrder]);

  // 切换筛选 Tab 或搜索时自动重置页码为 1
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery, sortField, sortOrder]);

  const totalCount = filteredAndSortedItems.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  // 当前分页切片数据
  const paginatedItems = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredAndSortedItems.slice(start, start + pageSize);
  }, [filteredAndSortedItems, safeCurrentPage, pageSize]);

  // 动态生成页码列表（带省略号）
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    if (safeCurrentPage <= 4) {
      return [1, 2, 3, 4, 5, "...", totalPages];
    }
    if (safeCurrentPage >= totalPages - 3) {
      return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, "...", safeCurrentPage - 1, safeCurrentPage, safeCurrentPage + 1, "...", totalPages];
  }, [safeCurrentPage, totalPages]);

  const filterTabs: ReadonlyArray<SegmentedTabItem<QueueFilterKey>> = useMemo(
    () => [
      { id: "all", label: `全部 (${items.length})` },
      { id: "completed", label: `已完成 (${summary.completed})` },
      { id: "processing", label: `处理中 (${summary.processing})` },
      { id: "pending", label: `排队中 (${summary.pending})` },
      { id: "failed", label: `失败 (${summary.failed})` },
    ],
    [items.length, summary.completed, summary.processing, summary.pending, summary.failed],
  );

  // 前往指定页码
  const handleJumpPage = () => {
    const p = parseInt(jumpPageInput.trim(), 10);
    if (!isNaN(p) && p >= 1 && p <= totalPages) {
      setCurrentPage(p);
    }
    setJumpPageInput("");
  };

  // 全选 / 取消全选（针对当前分页数据）
  const isAllCurrentPageSelected = paginatedItems.length > 0 && paginatedItems.every((item) => selectedIds.has(item.id));
  const toggleSelectAll = () => {
    const next = new Set(selectedIds);
    if (isAllCurrentPageSelected) {
      paginatedItems.forEach((item) => next.delete(item.id));
    } else {
      paginatedItems.forEach((item) => next.add(item.id));
    }
    setSelectedIds(next);
  };

  // 单选
  const toggleSelectOne = (id: number) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  // 取消/中止排队或处理中的任务
  const handleCancelTask = (item: QueueStatusItem) => {
    showConfirm(
      "中止任务确认",
      `确定要中止文章 #${item.id}「${item.title || "无标题"}」正在执行的任务吗？中止后将重置为已就绪空闲状态。`,
      async () => {
        setActingId(item.id);
        setActingType("cancel");
        try {
          const { error } = await client.config.cancelQueueTask(item.id);
          if (error) {
            showAlert(typeof error === "string" ? error : (error.value as string) || "中止失败");
          } else {
            showAlert("任务已成功中止并移出队列！", () => void reload());
          }
        } catch (e: unknown) {
          showAlert(e instanceof Error ? e.message : "中止失败");
        } finally {
          setActingId(null);
          setActingType(null);
        }
      },
    );
  };

  // 单项重试/重新生成
  const handleSingleRetry = async (item: QueueStatusItem) => {
    setActingId(item.id);
    setActingType("retry");
    try {
      const { error } = await client.config.retryQueueTask(item.id);
      if (error) {
        showAlert(typeof error === "string" ? error : (error.value as string) || "重试失败");
      } else {
        showAlert("已重新加入队列！后台 Worker 正在调度生成中...", () => void reload());
      }
    } catch (e: unknown) {
      showAlert(e instanceof Error ? e.message : "重试失败");
    } finally {
      setActingId(null);
      setActingType(null);
    }
  };

  // 单项重置状态为空闲 (清空异常报错并移出队列监控，绝不影响文章内容)
  const handleResetTaskStatus = (item: QueueStatusItem) => {
    showConfirm(
      "重置任务状态确认",
      `确定要将文章 #${item.id}「${item.title || "无标题"}」的任务调度状态重置为空闲吗？\n\n注意：此操作仅清空队列调度状态与错误标记，绝不会删除文章本身或正文内容。`,
      async () => {
        setActingId(item.id);
        setActingType("delete");
        try {
          const { error } = await client.config.deleteQueueTask(item.id);
          if (error) {
            showAlert(typeof error === "string" ? error : (error.value as string) || "重置失败");
          } else {
            showAlert("任务调度状态已重置为空闲！", () => void reload());
          }
        } catch (e: unknown) {
          showAlert(e instanceof Error ? e.message : "重置失败");
        } finally {
          setActingId(null);
          setActingType(null);
        }
      },
    );
  };

  // 批量重新生成
  const handleBatchRetry = async () => {
    if (selectedIds.size === 0) return;
    setBatchLoading(true);
    let successCount = 0;
    try {
      for (const id of Array.from(selectedIds)) {
        const { error: err } = await client.config.retryQueueTask(id);
        if (!err) successCount++;
      }
      showAlert(`批量重试完成：成功加入队列 ${successCount} 个任务！`);
      setSelectedIds(new Set());
      void reload();
    } finally {
      setBatchLoading(false);
    }
  };

  // 批量重置状态为空闲
  const handleBatchResetStatus = () => {
    if (selectedIds.size === 0) return;
    showConfirm(
      "批量重置确认",
      `确定要将选中的 ${selectedIds.size} 项任务调度状态重置为空闲吗？\n\n注意：此操作仅清空后台队列调度记录，绝不会删除或修改文章正文。`,
      async () => {
        setBatchLoading(true);
        let count = 0;
        try {
          for (const id of Array.from(selectedIds)) {
            const { error: err } = await client.config.deleteQueueTask(id);
            if (!err) count++;
          }
          showAlert(`批量重置完成，已重置 ${count} 项任务状态为空闲！`);
          setSelectedIds(new Set());
          void reload();
        } finally {
          setBatchLoading(false);
        }
      },
    );
  };

  // 详情弹窗中的任务列表
  const modalTasks = useMemo(() => {
    if (!statusModalType) return [];
    return items.filter((item) => item.aiSummaryStatus === statusModalType);
  }, [items, statusModalType]);

  return (
    <div className="flex w-full flex-col gap-4 ani-show">
      {!embeddedInWorkbench ? (
        <Helmet>
          <title>{`异步流水线与 AI 队列调度看板 - ${siteConfig.name}`}</title>
        </Helmet>
      ) : null}

      <AlertUI />
      <ConfirmUI />

      {/* 职责隔离引导横幅：明确队列与内容总览的分工界限 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-hairline bg-canvas/50 px-4 py-3 text-xs select-none">
        <div className="flex min-w-0 items-start sm:items-center gap-2 text-ink-muted leading-relaxed">
          <i className="ri-information-line text-theme text-sm shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <span>
            专职监控 <strong className="font-semibold text-ink">Cloudflare Queue 异步流水线</strong> 与 AI 导读调度状态。
          </span>
        </div>

        {embeddedInWorkbench ? (
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent("rin:open-workbench", {
                  detail: { section: "dashboard" },
                }),
              );
            }}
            className="inline-flex items-center gap-1 self-start sm:self-auto rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-semibold text-theme hover:border-theme/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>前往「内容总览」</span>
            <i className="ri-arrow-right-line" aria-hidden="true" />
          </button>
        ) : (
          <Link
            href="/admin/dashboard"
            className="inline-flex items-center gap-1 self-start sm:self-auto text-theme hover:underline font-semibold whitespace-nowrap shrink-0"
          >
            <span>前往「内容总览」管理文章</span>
            <i className="ri-arrow-right-line" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* 1. 顶部 5 大探针任务看板卡片 */}
      <div
        data-queue-kpi-grid={embeddedInWorkbench ? "embedded" : "standalone"}
        className={
          embeddedInWorkbench
            ? "grid gap-3 grid-cols-2 sm:grid-cols-6 select-none"
            : "grid gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 select-none"
        }
      >
        {/* 卡片 1: 队列绑定状态 */}
        <div
          className={`relative flex flex-col justify-between p-3.5 sm:p-4 rounded-2xl border border-hairline bg-surface shadow-sm overflow-hidden ${
            embeddedInWorkbench ? "sm:col-span-2" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0">
              <span className={`h-2 w-2 rounded-full shrink-0 ${queueConfigured ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
              <span>队列绑定</span>
            </span>
            <span className="rounded-md bg-ink/[0.06] px-1.5 py-0.5 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0">
              ENV
            </span>
          </div>
          <div className="my-2">
            <span className="text-2xl font-extrabold text-ink font-mono whitespace-nowrap">
              {queueConfigured ? "已绑定" : "未配置"}
            </span>
            <p className="mt-0.5 text-xs text-ink-muted truncate whitespace-nowrap">
              {queueConfigured ? "Cloudflare Queue 正常" : "请在 Worker 绑定队列"}
            </p>
          </div>
          <ProbeSparkline tone={queueConfigured ? "success" : "danger"} active={queueConfigured} />
        </div>

        {/* 卡片 2: 排队任务 */}
        <div
          onClick={() => setStatusFilter("pending")}
          className={`relative flex flex-col justify-between p-3.5 sm:p-4 rounded-2xl border bg-surface shadow-sm cursor-pointer transition-all duration-200 overflow-hidden group hover:-translate-y-0.5 ${
            embeddedInWorkbench ? "sm:col-span-2" : ""
          } ${
            statusFilter === "pending"
              ? "border-amber-500 ring-2 ring-amber-500/20 shadow-amber-500/10 shadow-md"
              : "border-hairline hover:border-amber-500/40"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0">
              <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
              <span>排队任务</span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setStatusModalType("pending");
              }}
              className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 hover:bg-amber-500 px-1.5 py-0.5 text-xs font-mono font-semibold text-amber-700 hover:text-white dark:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="查看排队任务实时清单"
            >
              <i className="ri-list-check text-xs" aria-hidden="true" />
              <span>清单</span>
            </button>
          </div>
          <div className="my-2">
            <span className="text-2xl font-extrabold font-mono text-amber-600 dark:text-amber-400 whitespace-nowrap">
              {summary.pending}
            </span>
            <p className="mt-0.5 text-xs text-ink-muted truncate whitespace-nowrap">等待 Worker 调度</p>
          </div>
          <ProbeSparkline tone="warning" active={summary.pending > 0} />
        </div>

        {/* 卡片 3: 处理中任务 */}
        <div
          onClick={() => setStatusFilter("processing")}
          className={`relative flex flex-col justify-between p-3.5 sm:p-4 rounded-2xl border bg-surface shadow-sm cursor-pointer transition-all duration-200 overflow-hidden group hover:-translate-y-0.5 ${
            embeddedInWorkbench ? "sm:col-span-2" : ""
          } ${
            statusFilter === "processing"
              ? "border-sky-500 ring-2 ring-sky-500/20 shadow-sky-500/10 shadow-md"
              : "border-hairline hover:border-sky-500/40"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0">
              <span className="h-2 w-2 rounded-full bg-sky-500 animate-spin shrink-0" />
              <span>处理中任务</span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setStatusModalType("processing");
              }}
              className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 hover:bg-sky-500 px-1.5 py-0.5 text-xs font-mono font-semibold text-sky-700 hover:text-white dark:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="查看处理中任务实时清单"
            >
              <i className="ri-list-check text-xs" aria-hidden="true" />
              <span>清单</span>
            </button>
          </div>
          <div className="my-2">
            <span className="text-2xl font-extrabold font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">
              {summary.processing}
            </span>
            <p className="mt-0.5 text-xs text-ink-muted truncate whitespace-nowrap">AI 正在深度分析中</p>
          </div>
          <ProbeSparkline tone="neutral" active={summary.processing > 0} />
        </div>

        {/* 卡片 4: 已完成任务 */}
        <div
          onClick={() => setStatusFilter("completed")}
          className={`relative flex flex-col justify-between p-3.5 sm:p-4 rounded-2xl border bg-surface shadow-sm cursor-pointer transition-all duration-200 overflow-hidden group hover:-translate-y-0.5 ${
            embeddedInWorkbench ? "sm:col-span-3" : ""
          } ${
            statusFilter === "completed"
              ? "border-emerald-500 ring-2 ring-emerald-500/20 shadow-emerald-500/10 shadow-md"
              : "border-hairline hover:border-emerald-500/40"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
              <span>已完成任务</span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setStatusModalType("completed");
              }}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 hover:bg-emerald-500 px-1.5 py-0.5 text-xs font-mono font-semibold text-emerald-700 hover:text-white dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="查看已完成任务清单"
            >
              <i className="ri-list-check text-xs" aria-hidden="true" />
              <span>清单</span>
            </button>
          </div>
          <div className="my-2">
            <span className="text-2xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              {summary.completed}
            </span>
            <p className="mt-0.5 text-xs text-ink-muted truncate whitespace-nowrap">导读与摘要正常交付</p>
          </div>
          <ProbeSparkline tone="success" active={false} />
        </div>

        {/* 卡片 5: 失败任务 */}
        <div
          onClick={() => setStatusFilter("failed")}
          className={`relative flex flex-col justify-between p-3.5 sm:p-4 rounded-2xl border bg-surface shadow-sm cursor-pointer transition-all duration-200 overflow-hidden group hover:-translate-y-0.5 ${
            embeddedInWorkbench ? "col-span-2 sm:col-span-3" : "col-span-2 sm:col-span-1"
          } ${
            statusFilter === "failed"
              ? "border-rose-500 ring-2 ring-rose-500/20 shadow-rose-500/10 shadow-md"
              : "border-hairline hover:border-rose-500/40"
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink-muted whitespace-nowrap shrink-0">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  summary.failed > 0 ? "bg-rose-500 animate-ping" : "bg-ink-muted/60"
                }`}
              />
              <span>失败任务</span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setStatusModalType("failed");
              }}
              className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 hover:bg-rose-500 px-1.5 py-0.5 text-xs font-mono font-semibold text-rose-700 hover:text-white dark:text-rose-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="查看失败任务清单与报错"
            >
              <i className="ri-list-check text-xs" aria-hidden="true" />
              <span>清单</span>
            </button>
          </div>
          <div className="my-2">
            <span
              className={`text-2xl font-extrabold font-mono whitespace-nowrap ${
                summary.failed > 0 ? "text-rose-600 dark:text-rose-400" : "text-ink"
              }`}
            >
              {summary.failed}
            </span>
            <p className="mt-0.5 text-xs text-ink-muted truncate whitespace-nowrap">
              {summary.failed > 0 ? "需人工排查或一键重试" : "无异常报错"}
            </p>
          </div>
          <ProbeSparkline tone={summary.failed > 0 ? "danger" : "neutral"} active={summary.failed > 0} />
        </div>
      </div>

      {/* 2. 控制工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface p-3.5 sm:p-4 shadow-sm select-none">
        <SegmentedTabs<QueueFilterKey>
          items={filterTabs}
          value={statusFilter}
          onChange={setStatusFilter}
          ariaLabel="按任务状态筛选"
          tone="theme"
          className="max-w-full"
        />

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex flex-1 sm:flex-initial items-center">
            <i className="ri-search-line pointer-events-none absolute left-2.5 text-ink-muted text-xs" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索文章标题或ID..."
              className="w-full sm:w-52 rounded-xl border border-hairline bg-canvas/50 py-1.5 pl-8 pr-7 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-theme transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 text-ink-muted hover:text-ink cursor-pointer"
              >
                <i className="ri-close-circle-fill text-xs" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => reload()}
            aria-label="手动刷新队列数据"
            title="手动刷新队列数据"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-hairline bg-canvas/50 text-ink-muted hover:text-theme hover:border-theme transition-colors cursor-pointer"
          >
            <i className={`ri-refresh-line text-sm ${loading ? "animate-spin text-theme" : ""}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 批量操作工具条 */}
      {selectedIds.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-theme/10 border border-theme/20 text-xs text-theme ani-show">
          <div className="flex items-center gap-2 font-semibold whitespace-nowrap">
            <i className="ri-checkbox-circle-fill text-base" aria-hidden="true" />
            <span>已选中 {selectedIds.size} 项任务</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleBatchRetry}
              disabled={batchLoading}
              className="px-3 py-1.5 rounded-xl bg-theme text-white font-semibold hover:bg-theme-hover transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {batchLoading ? "处理中..." : "批量重新生成"}
            </button>
            <button
              type="button"
              onClick={handleBatchResetStatus}
              disabled={batchLoading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-hairline bg-surface text-ink font-semibold hover:border-theme/50 hover:text-theme transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              title="仅重置任务调度状态为空闲，绝不删除文章"
            >
              <i className="ri-eraser-line text-xs" aria-hidden="true" />
              <span>批量重置为空闲</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* 3. 异步任务调度明细表 */}
      <div className="rounded-2xl border border-hairline bg-surface overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-canvas/60 select-none text-ink-muted font-mono">
                <th className="py-3 px-3 w-10 text-center whitespace-nowrap">
                  <input
                    type="checkbox"
                    aria-label="选择当前页全部任务"
                    checked={isAllCurrentPageSelected}
                    onChange={toggleSelectAll}
                    className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
                  />
                </th>

                <th
                  onClick={() => handleToggleSort("id")}
                  className="py-3 px-3 whitespace-nowrap cursor-pointer hover:text-theme transition-colors"
                  title="点击切换 ID 升降序"
                >
                  <div className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span>任务ID</span>
                    {sortField === "id" ? (
                      <i
                        className={sortOrder === "asc" ? "ri-arrow-up-s-line text-theme text-sm" : "ri-arrow-down-s-line text-theme text-sm"}
                        aria-hidden="true"
                      />
                    ) : (
                      <i className="ri-arrow-up-down-line opacity-40 text-xs" aria-hidden="true" />
                    )}
                  </div>
                </th>

                <th className="py-3 px-3 min-w-[160px] whitespace-nowrap">关联文章</th>

                <th className="py-3 px-3 text-center whitespace-nowrap">任务流水线</th>

                <th className="py-3 px-3 text-center whitespace-nowrap">调度状态</th>

                <th className="py-3 px-3 min-w-[160px] whitespace-nowrap">诊断与调度日志</th>

                <th
                  onClick={() => handleToggleSort("updatedAt")}
                  className="py-3 px-3 whitespace-nowrap cursor-pointer hover:text-theme transition-colors"
                  title="点击切换最后更新时间升降序"
                >
                  <div className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span>调度时间</span>
                    {sortField === "updatedAt" ? (
                      <i
                        className={sortOrder === "asc" ? "ri-arrow-up-s-line text-theme text-sm" : "ri-arrow-down-s-line text-theme text-sm"}
                        aria-hidden="true"
                      />
                    ) : (
                      <i className="ri-arrow-up-down-line opacity-40 text-xs" aria-hidden="true" />
                    )}
                  </div>
                </th>

                <th className="py-3 px-3 text-right pr-4 whitespace-nowrap">流水线操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/70 text-ink">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-ink-muted">
                    <div className="inline-flex items-center gap-2">
                      <Spinner label="正在读取数据..." />
                      <span>正在从边缘加载任务调度队列…</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-ink-muted">
                    <i className="ri-checkbox-circle-line text-2xl block mb-1 opacity-60 text-emerald-500" aria-hidden="true" />
                    <span>暂无符合条件的流水线任务</span>
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const isSelected = selectedIds.has(item.id);
                  const isActing = actingId === item.id;
                  const isTop = Boolean(item.top && item.top > 0);
                  const statusClass =
                    item.aiSummaryStatus === "completed"
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : item.aiSummaryStatus === "failed"
                      ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                      : item.aiSummaryStatus === "processing"
                      ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                      : item.aiSummaryStatus === "pending"
                      ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : "bg-ink/[0.06] text-ink-muted";

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-ink/[0.02] transition-colors ${
                        isTop ? "bg-amber-500/[0.03]" : ""
                      } ${isSelected ? "bg-theme/[0.04]" : ""}`}
                    >
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <input
                          type="checkbox"
                          aria-label={`选择任务 #${item.id}`}
                          checked={isSelected}
                          onChange={() => toggleSelectOne(item.id)}
                          className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
                        />
                      </td>

                      <td className="py-3 px-3 font-mono font-bold text-ink-muted whitespace-nowrap">
                        #{item.id}
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Link
                            href={`/feed/${item.id}`}
                            target="_blank"
                            className="text-xs font-semibold truncate text-ink hover:text-theme cursor-pointer transition-colors max-w-[200px] sm:max-w-[240px]"
                            title="在新窗口查看前台文章"
                          >
                            {item.title ? String(item.title).trim() : "无标题文章"}
                          </Link>
                          <i className="ri-external-link-line text-ink-muted text-xs shrink-0" aria-hidden="true" />
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-ink/[0.05] font-mono text-xs text-ink-muted whitespace-nowrap shrink-0">
                          <i className="ri-sparkling-line text-theme" aria-hidden="true" />
                          <span>AI 导读摘要</span>
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap shrink-0 ${statusClass}`}
                        >
                          {item.aiSummaryStatus === "completed"
                            ? "已完成"
                            : item.aiSummaryStatus === "processing"
                            ? "处理中"
                            : item.aiSummaryStatus === "pending"
                            ? "排队中"
                            : item.aiSummaryStatus === "failed"
                            ? "失败"
                            : "空闲"}
                        </span>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        {item.aiSummaryError ? (
                          <div className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-mono text-xs" title={item.aiSummaryError}>
                            <i className="ri-error-warning-line shrink-0" aria-hidden="true" />
                            <span className="truncate max-w-[200px]">{item.aiSummaryError}</span>
                          </div>
                        ) : item.aiSummaryStatus === "processing" ? (
                          <div className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400 font-mono text-xs whitespace-nowrap">
                            <i className="ri-loader-4-line animate-spin shrink-0" aria-hidden="true" />
                            <span>Worker 正在消费生成...</span>
                          </div>
                        ) : item.aiSummaryStatus === "pending" ? (
                          <div className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-mono text-xs whitespace-nowrap">
                            <i className="ri-time-line shrink-0" aria-hidden="true" />
                            <span>队列等待消费...</span>
                          </div>
                        ) : item.aiSummaryStatus === "completed" ? (
                          <span className="text-xs text-ink-muted font-mono whitespace-nowrap">
                            摘要生成完成 · 已同步前台
                          </span>
                        ) : (
                          <span className="text-xs text-ink-muted font-mono whitespace-nowrap">
                            就绪空闲
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                        {new Date(item.updatedAt).toLocaleString()}
                      </td>

                      <td className="py-3 px-3 text-right pr-4 whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {(item.aiSummaryStatus === "pending" || item.aiSummaryStatus === "processing") ? (
                            <button
                              type="button"
                              onClick={() => handleCancelTask(item)}
                              disabled={isActing && actingType === "cancel"}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-700 hover:text-white dark:text-rose-300 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              title="中止此任务并移出队列"
                            >
                              <i className="ri-stop-circle-line" aria-hidden="true" />
                              <span>中止</span>
                            </button>
                          ) : null}

                          {(item.aiSummaryStatus === "failed" || item.aiSummaryStatus === "completed") ? (
                            <button
                              type="button"
                              onClick={() => handleSingleRetry(item)}
                              disabled={isActing || batchLoading}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-colors text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                                item.aiSummaryStatus === "failed"
                                  ? "bg-rose-500/10 hover:bg-rose-500 text-rose-700 hover:text-white dark:text-rose-300"
                                  : "bg-theme/10 hover:bg-theme/20 text-theme"
                              }`}
                              title={item.aiSummaryStatus === "failed" ? "立即重新加入队列重试" : "重新触发摘要生成"}
                            >
                              <i className={`ri-refresh-line ${isActing && actingType === "retry" ? "animate-spin" : ""}`} aria-hidden="true" />
                              <span>{item.aiSummaryStatus === "failed" ? "重试" : "重新生成"}</span>
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => handleResetTaskStatus(item)}
                            disabled={isActing || batchLoading}
                            aria-label={`重置任务 #${item.id} 为空闲`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-500/10 transition-colors disabled:opacity-50 cursor-pointer"
                            title="重置此任务调度状态为空闲 (不影响文章正文)"
                          >
                            <i className="ri-eraser-line text-xs" aria-hidden="true" />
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

        {/* 表格底部标准分页栏 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-hairline bg-canvas/40 text-xs select-none">
          <div className="flex items-center justify-between sm:justify-start gap-3 w-full sm:w-auto">
            <span className="text-ink-muted font-medium inline-flex items-center gap-1.5 whitespace-nowrap">
              <span>
                共 <span className="font-mono font-bold text-ink">{totalCount}</span> 条
              </span>
              {generatedAt ? (
                <span className="text-xs text-ink-muted font-mono hidden lg:inline whitespace-nowrap">
                  (同步于 {new Date(generatedAt).toLocaleTimeString()})
                </span>
              ) : null}
            </span>

            <div className="relative flex items-center">
              <select
                aria-label="每页显示条数"
                value={pageSize}
                onChange={(e) => {
                  const newSize = Number(e.target.value);
                  setPageSize(newSize);
                  setCurrentPage(1);
                }}
                className="appearance-none rounded-lg border border-hairline bg-surface py-1 pl-2.5 pr-7 text-xs font-medium text-ink outline-none focus:border-theme cursor-pointer transition-colors"
              >
                <option value={10}>10 条/页</option>
                <option value={20}>20 条/页</option>
                <option value={50}>50 条/页</option>
              </select>
              <i className="ri-arrow-down-s-line absolute right-2 pointer-events-none text-ink-muted text-xs" aria-hidden="true" />
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-center sm:justify-end w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              disabled={safeCurrentPage <= 1}
              aria-label="上一页"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:border-theme hover:text-theme disabled:opacity-30 disabled:pointer-events-none transition-colors text-xs cursor-pointer"
              title="上一页"
            >
              <i className="ri-arrow-left-s-line" aria-hidden="true" />
            </button>

            {pageNumbers.map((p, idx) => {
              if (p === "...") {
                return (
                  <span key={`ellipsis-${idx}`} className="flex h-7 w-5 items-center justify-center text-ink-muted text-xs">
                    ...
                  </span>
                );
              }
              const pageNum = p as number;
              const isActive = pageNum === safeCurrentPage;
              return (
                <button
                  key={`page-${pageNum}`}
                  type="button"
                  onClick={() => setCurrentPage(pageNum)}
                  className={`flex h-7 min-w-[28px] px-2 items-center justify-center rounded-lg text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "bg-theme text-white font-bold shadow-sm shadow-theme/20"
                      : "border border-hairline bg-surface text-ink hover:border-theme hover:text-theme"
                  }`}
                >
                  {pageNum}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
              disabled={safeCurrentPage >= totalPages}
              aria-label="下一页"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:border-theme hover:text-theme disabled:opacity-30 disabled:pointer-events-none transition-colors text-xs cursor-pointer"
              title="下一页"
            >
              <i className="ri-arrow-right-s-line" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-1.5 ml-2 text-ink-muted whitespace-nowrap">
              <span>前往</span>
              <input
                type="number"
                aria-label="跳转页码"
                min={1}
                max={totalPages}
                value={jumpPageInput}
                onChange={(e) => setJumpPageInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleJumpPage();
                  }
                }}
                onBlur={handleJumpPage}
                placeholder={String(safeCurrentPage)}
                className="h-7 w-12 rounded-lg border border-hairline bg-surface text-center font-mono text-xs text-ink outline-none focus:border-theme"
              />
              <span>页</span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. 状态任务实时清单弹窗 (Modal) */}
      {statusModalType ? (
        <Modal
          isOpen={!!statusModalType}
          onRequestClose={() => setStatusModalType(null)}
          contentLabel={`${statusModalType.toUpperCase()} 状态任务清单`}
          panelClassName="p-4 sm:p-6 max-w-[94vw] sm:max-w-2xl w-full"
        >
          <div className="flex flex-col gap-4 text-xs">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-3 w-3 rounded-full shrink-0 ${
                    statusModalType === "completed"
                      ? "bg-emerald-500"
                      : statusModalType === "processing"
                      ? "bg-sky-500 animate-spin"
                      : statusModalType === "pending"
                      ? "bg-amber-500"
                      : "bg-rose-500"
                  }`}
                />
                <h3 className="text-sm font-bold text-ink truncate">
                  {statusModalType === "completed"
                    ? "已完成任务清单"
                    : statusModalType === "processing"
                    ? "正在处理中任务清单"
                    : statusModalType === "pending"
                    ? "正在排队中任务清单"
                    : "失败任务清单与报错诊断"}
                </h3>
                <span className="font-mono text-xs text-ink-muted shrink-0">({modalTasks.length})</span>
              </div>
              <button
                type="button"
                aria-label="关闭任务清单"
                onClick={() => setStatusModalType(null)}
                className="p-1 rounded-md text-ink-muted hover:text-ink cursor-pointer"
              >
                <i className="ri-close-line text-lg" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto space-y-2 pr-1">
              {modalTasks.length === 0 ? (
                <div className="py-12 text-center text-ink-muted">
                  <i className="ri-checkbox-circle-line text-2xl block mb-1 opacity-50" aria-hidden="true" />
                  <span>当前分类下暂无运行中的任务</span>
                </div>
              ) : (
                modalTasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-hairline bg-canvas/50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono font-bold text-ink-muted shrink-0">#{task.id}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-ink truncate">{task.title || "无标题文章"}</p>
                        <p className="text-xs text-ink-muted font-mono mt-0.5 whitespace-nowrap">
                          更新于: {new Date(task.updatedAt).toLocaleString()}
                        </p>
                        {task.aiSummaryError ? (
                          <p className="mt-1 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400">
                            <i className="ri-error-warning-line shrink-0" aria-hidden="true" />
                            <span>报错: {task.aiSummaryError}</span>
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {(statusModalType === "pending" || statusModalType === "processing") ? (
                        <button
                          type="button"
                          onClick={() => {
                            handleCancelTask(task);
                            setStatusModalType(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500 text-rose-700 hover:text-white dark:text-rose-300 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <i className="ri-stop-circle-line" aria-hidden="true" />
                          <span>取消/中止</span>
                        </button>
                      ) : null}

                      {(statusModalType === "failed" || statusModalType === "completed") ? (
                        <button
                          type="button"
                          onClick={() => {
                            void handleSingleRetry(task);
                            setStatusModalType(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-theme/10 hover:bg-theme text-theme hover:text-white font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <i className="ri-refresh-line" aria-hidden="true" />
                          <span>重试</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-hairline">
              <button
                type="button"
                onClick={() => setStatusModalType(null)}
                className="px-4 py-1.5 rounded-xl border border-hairline bg-surface hover:border-theme/50 text-ink font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                关闭
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
