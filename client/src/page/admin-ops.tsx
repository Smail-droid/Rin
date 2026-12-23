import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import { useTranslation } from "react-i18next";
import { client } from "../app/runtime";
import { useAlert } from "../components/dialog";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { useApiResource } from "../hooks/use-api-resource";
import { enrichMarkdownImageMetadata } from "../utils/image-upload";
import { emitToast } from "../utils/toast";
import type { ConfigHealthResponse } from "../api/client";

function getFixTarget(id: string): { section: "site" | "ai"; label: string } {
  if (id.includes("ai")) return { section: "ai", label: "前往配置" };
  return { section: "site", label: "前往配置" };
}

export function AdminOpsHubPage({
  embeddedInWorkbench = false,
}: {
  embeddedInWorkbench?: boolean;
} = {}) {
  const { t } = useTranslation();
  const siteConfig = useSiteConfig();
  const { showAlert, AlertUI } = useAlert();

  // 1. 健康诊断探针状态
  const loadHealth = useCallback(() => client.config.getHealth(), []);
  const { data: healthData, loading: healthLoading, reload: reloadHealth } = useApiResource<ConfigHealthResponse>(loadHealth);
  const healthItems = Array.isArray(healthData?.items) ? healthData.items : [];
  const healthSummary = healthData?.summary ?? { success: 0, warning: 0, danger: 0 };

  const orderedHealthItems = useMemo(() => {
    const score = { danger: 0, warning: 1, success: 2 } as const;
    return [...healthItems].sort((left, right) => score[left.status] - score[right.status]);
  }, [healthItems]);

  // 2. 增量补偿回填状态
  const [compatGeneratedAt, setCompatGeneratedAt] = useState("");
  const [compatStatus, setCompatStatus] = useState<{
    aiSummary: { enabled: boolean; queueConfigured: boolean; eligible: number; forceEligible: number };
    blurhash: { eligible: number };
  }>({
    aiSummary: { enabled: false, queueConfigured: false, eligible: 0, forceEligible: 0 },
    blurhash: { eligible: 0 },
  });
  const [runningTask, setRunningTask] = useState<"ai-summary" | "blurhash" | null>(null);

  const loadCompatStatus = () => {
    client.config
      .getCompatTasks()
      .then(({ data }) => {
        if (data) {
          setCompatGeneratedAt(data.generatedAt);
          setCompatStatus(data);
        }
      })
      .catch((err) => {
        console.warn("[admin-ops] Failed to load compat tasks:", err);
      });
  };

  useEffect(() => {
    loadCompatStatus();
  }, []);

  const runAISummaryBackfill = async (force = false) => {
    setRunningTask("ai-summary");
    try {
      const { data, error } = await client.config.runCompatAISummary(force);
      if (error) {
        showAlert(String(error.value));
        return;
      }
      if (data) {
        emitToast(
          t(
            data.forced ? "compat_tasks.ai_summary.result_force" : "compat_tasks.ai_summary.result",
            { queued: data.queued, skipped: data.skipped },
          ),
          "success",
        );
        loadCompatStatus();
      }
    } finally {
      setRunningTask(null);
    }
  };

  const runBlurhashBackfill = async () => {
    setRunningTask("blurhash");
    try {
      const { data, error } = await client.config.getCompatBlurhashCandidates();
      if (error) {
        showAlert(String(error.value));
        return;
      }

      const items = Array.isArray(data?.items) ? data.items : [];
      let updated = 0;
      let failed = 0;

      for (const item of items) {
        try {
          const result = await enrichMarkdownImageMetadata(item.content);
          if (result.updated > 0 && result.content !== item.content) {
            const response = await client.config.applyCompatBlurhash(item.id, result.content);
            if (response.error) failed += 1;
            else updated += 1;
          }
          failed += result.failed > 0 ? 1 : 0;
        } catch {
          failed += 1;
        }
      }

      emitToast(t("compat_tasks.blurhash.result", { updated, failed, total: items.length }), "success");
      loadCompatStatus();
    } catch {
      showAlert("执行 Blurhash 回填异常");
    } finally {
      setRunningTask(null);
    }
  };

  // 3. SEO 基础信息与复制
  const siteUrl = typeof window !== "undefined" ? window.location.origin : "https://你的域名";
  const sitemapUrl = `${siteUrl}/sitemap.xml`;

  const copyToClipboard = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    emitToast(`已复制 ${label} 到剪贴板`, "success");
  };

  return (
    <div className="flex w-full flex-col gap-4 ani-show select-none">
      {!embeddedInWorkbench ? (
        <Helmet>
          <title>{`运维与巡检监控台 - ${siteConfig.name}`}</title>
        </Helmet>
      ) : null}
      <AlertUI />

      {/* 第 1 层：顶部通栏 SEO 引擎卡片 + Sitemap 快速操作 */}
      <div className="rounded-2xl border border-hairline bg-surface p-4 shadow-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start sm:items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-theme/10 text-theme text-lg">
            <i className="ri-search-eye-line" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[13px] text-ink whitespace-nowrap">
                SEO 引擎与全网收录广播
              </span>
              <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                Sitemap 自动更新
              </span>
            </div>
            <p className="mt-1 text-xs text-ink-muted leading-relaxed">
              自动暴露 <span className="font-mono text-ink">/sitemap.xml</span> 与{" "}
              <span className="font-mono text-ink">/robots.txt</span>，支持 Cloudflare Crawler Hints (IndexNow) 边缘主动推送
            </p>
          </div>
        </div>

        {/* 三大站长直达胶囊与复制 */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => copyToClipboard(sitemapUrl, "Sitemap 地址")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas/50 px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-theme hover:text-theme transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <i className="ri-file-copy-line text-theme" aria-hidden="true" />
            <span>复制 Sitemap</span>
          </button>
          <a
            href="https://search.google.com/search-console"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 transition-colors whitespace-nowrap shrink-0"
            title="前往 Google 站长提交 Sitemap"
          >
            <i className="ri-google-fill" aria-hidden="true" />
            <span>Google</span>
          </a>
          <a
            href="https://www.bing.com/webmasters"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
            title="前往 Bing 必应站长提交 Sitemap"
          >
            <i className="ri-microsoft-fill" aria-hidden="true" />
            <span>Bing</span>
          </a>
          <a
            href="https://ziyuan.baidu.com/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors whitespace-nowrap shrink-0"
            title="前往百度搜索资源平台提交"
          >
            <i className="ri-baidu-fill" aria-hidden="true" />
            <span>百度</span>
          </a>
        </div>
      </div>

      {/* 第 2 层：系统健康诊断与增量补偿控制台（工作台内强制上下堆叠，独立页面仅超宽屏并排） */}
      <div
        data-ops-layout={embeddedInWorkbench ? "vertical" : "responsive"}
        className={
          embeddedInWorkbench
            ? "flex flex-col gap-4"
            : "grid grid-cols-1 2xl:grid-cols-2 gap-4 items-start"
        }
      >
        {/* 面板 1：系统健康与运行环境诊断 */}
        <section className="rounded-2xl border border-hairline bg-surface overflow-hidden shadow-sm flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-canvas/50 px-4 py-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <i className="ri-heart-pulse-line shrink-0 text-theme" aria-hidden="true" />
              <h3 className="truncate font-semibold text-[13px] sm:text-sm text-ink">
                系统健康与运行环境诊断 ({healthItems.length})
              </h3>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap shrink-0 ${
                  healthSummary.danger > 0
                    ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    : healthSummary.warning > 0
                    ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {healthSummary.danger > 0
                  ? `${healthSummary.danger} 项异常`
                  : healthSummary.warning > 0
                  ? `${healthSummary.warning} 项关注`
                  : "全部就绪"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => reloadHealth()}
              aria-label="重新探测健康状态"
              title="重新探测健康状态"
              className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-theme transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <i className="ri-refresh-line text-xs" aria-hidden="true" />
              <span>刷新</span>
            </button>
          </div>

          <div className={embeddedInWorkbench ? "overflow-x-auto" : "overflow-x-auto max-h-[calc(100vh-270px)]"}>
            <table className="w-full text-left text-xs sm:text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-hairline bg-canvas/60 select-none text-ink-muted font-mono text-xs sticky top-0 z-10">
                  <th className="py-2.5 px-3 w-24 text-center whitespace-nowrap">状态</th>
                  <th className="py-2.5 px-3 w-44 whitespace-nowrap">巡检项目</th>
                  <th className="py-2.5 px-3 min-w-[220px] whitespace-nowrap">现状诊断摘要</th>
                  <th className="py-2.5 px-3 w-28 text-right pr-4 whitespace-nowrap">调控</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline/70">
                {healthLoading ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-ink-muted text-xs">
                      <div className="flex items-center justify-center gap-2">
                        <i className="ri-loader-4-line animate-spin text-theme text-base" aria-hidden="true" />
                        <span>正在进行全站探针诊断…</span>
                      </div>
                    </td>
                  </tr>
                ) : orderedHealthItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-ink-muted text-xs">
                      暂无探针诊断记录
                    </td>
                  </tr>
                ) : (
                  orderedHealthItems.map((item) => (
                    <tr key={item.id} className="hover:bg-ink/[0.02] transition-colors">
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap shrink-0 ${
                            item.status === "danger"
                              ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
                              : item.status === "warning"
                              ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {item.status === "danger" ? "异常" : item.status === "warning" ? "需关注" : "正常"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-ink whitespace-nowrap">
                        {t(item.title.key, item.title.values)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-ink-muted leading-relaxed">
                        {item.summary ? (
                          <span className="font-mono">{t(item.summary.key, item.summary.values)}</span>
                        ) : (
                          <span>正常</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right pr-4 whitespace-nowrap">
                        {item.status !== "success" ? (
                          <button
                            type="button"
                            onClick={() => {
                              const target = getFixTarget(item.id);
                              window.dispatchEvent(
                                new CustomEvent("rin:open-workbench", {
                                  detail: { section: target.section },
                                }),
                              );
                            }}
                            className="inline-flex items-center gap-0.5 rounded-lg bg-theme/10 hover:bg-theme/20 px-2.5 py-1 text-xs font-semibold text-theme transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>前往</span>
                            <i className="ri-arrow-right-s-line text-xs" aria-hidden="true" />
                          </button>
                        ) : (
                          <span className="text-xs font-mono text-ink-muted whitespace-nowrap">已闭环</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 面板 2：增量补偿与离线数据回填控制台 */}
        <section className="rounded-2xl border border-hairline bg-surface overflow-hidden shadow-sm flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-canvas/50 px-4 py-3">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <i className="ri-history-line shrink-0 text-theme" aria-hidden="true" />
              <h3 className="truncate font-semibold text-[13px] sm:text-sm text-ink">
                增量补偿与离线数据回填控制台
              </h3>
              <span className="rounded-full border border-hairline bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted whitespace-nowrap shrink-0">
                {compatGeneratedAt ? new Date(compatGeneratedAt).toLocaleTimeString() : "--:--"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => loadCompatStatus()}
              aria-label="重新获取回填指标"
              title="重新获取回填指标"
              className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-theme transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <i className="ri-refresh-line text-xs" aria-hidden="true" />
              <span>刷新</span>
            </button>
          </div>

          <div className={embeddedInWorkbench ? "overflow-x-auto" : "overflow-x-auto max-h-[calc(100vh-270px)]"}>
            <table className="w-full text-left text-xs sm:text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-hairline bg-canvas/60 select-none text-ink-muted font-mono text-xs sticky top-0 z-10">
                  <th className="py-2.5 px-3 w-24 text-center whitespace-nowrap">状态</th>
                  <th className="py-2.5 px-3 w-48 whitespace-nowrap">回填任务</th>
                  <th className="py-2.5 px-3 min-w-[220px] whitespace-nowrap">待处理 / 说明</th>
                  <th className="py-2.5 px-3 w-44 text-right pr-4 whitespace-nowrap">执行通道</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline/70">
                {/* 任务 1: AI 导读生成 */}
                <tr className="hover:bg-ink/[0.02] transition-colors">
                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap shrink-0 ${
                        compatStatus.aiSummary.eligible > 0
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {compatStatus.aiSummary.eligible > 0 ? "待补偿" : "已就绪"}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="font-semibold text-ink whitespace-nowrap">AI 智能导读回填</span>
                      <span className="text-xs text-ink-muted font-mono whitespace-nowrap">CF Queue AI</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="text-xs font-mono font-semibold text-theme whitespace-nowrap">
                      {compatStatus.aiSummary.eligible} 篇待处理
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-muted leading-relaxed">
                      为未生成导读的文章增量补充 AI 摘要
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right pr-4 whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={runningTask !== null || compatStatus.aiSummary.eligible === 0}
                        onClick={() => runAISummaryBackfill(false)}
                        className="inline-flex items-center gap-1 rounded-lg bg-theme px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:bg-theme-hover disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {runningTask === "ai-summary" ? (
                          <i className="ri-loader-4-line animate-spin text-xs" aria-hidden="true" />
                        ) : null}
                        <span>增量回填</span>
                      </button>
                      <button
                        type="button"
                        disabled={runningTask !== null}
                        onClick={() => runAISummaryBackfill(true)}
                        className="inline-flex items-center rounded-lg border border-hairline bg-canvas/50 px-2.5 py-1 text-xs font-semibold text-ink hover:border-theme hover:text-theme disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                        title="全量重刷"
                      >
                        重刷
                      </button>
                    </div>
                  </td>
                </tr>

                {/* 任务 2: Blurhash 占位图生成 */}
                <tr className="hover:bg-ink/[0.02] transition-colors">
                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap shrink-0 ${
                        compatStatus.blurhash.eligible > 0
                          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {compatStatus.blurhash.eligible > 0 ? "待补偿" : "已就绪"}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span className="font-semibold text-ink whitespace-nowrap">图片 Blurhash 计算</span>
                      <span className="text-xs text-ink-muted font-mono whitespace-nowrap">AST Pre-render</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                      {compatStatus.blurhash.eligible} 篇待处理
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-muted leading-relaxed">
                      为 Markdown 插图自动生成模糊渐变微占位
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right pr-4 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={runningTask !== null || compatStatus.blurhash.eligible === 0}
                      onClick={runBlurhashBackfill}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {runningTask === "blurhash" ? (
                        <i className="ri-loader-4-line animate-spin text-xs" aria-hidden="true" />
                      ) : null}
                      <span>执行生成</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
