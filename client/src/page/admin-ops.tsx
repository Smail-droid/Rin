import { useCallback, useEffect, useMemo, useState } from "react";
import { Helmet } from "react-helmet";
import { useTranslation } from "react-i18next";
import { client } from "../app/runtime";
import { useAlert } from "../components/dialog";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { useApiResource } from "../hooks/use-api-resource";
import { enrichMarkdownImageMetadata } from "../utils/image-upload";
import { emitToast } from "../utils/toast";
import type { ConfigHealthResponse, SeoEngineResult, SeoStatusPayload } from "../api/client";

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

  // 3. SEO 自动化推送与收录状态
  const [seoStatus, setSeoStatus] = useState<SeoStatusPayload | null>(null);
  const [seoLoading, setSeoLoading] = useState(false);
  const [seoPushing, setSeoPushing] = useState(false);
  const [seoSavingConfig, setSeoSavingConfig] = useState(false);
  const [baiduSiteDraft, setBaiduSiteDraft] = useState("");
  const [baiduTokenDraft, setBaiduTokenDraft] = useState("");

  const loadSeoStatus = useCallback(() => {
    if (typeof client.config.getSeoStatus !== "function") return;
    setSeoLoading(true);
    client.config
      .getSeoStatus()
      .then(({ data }) => {
        if (data) {
          setSeoStatus(data);
          setBaiduSiteDraft(data.baiduSite || "");
        }
      })
      .catch((err) => {
        console.warn("[admin-ops] Failed to load SEO status:", err);
      })
      .finally(() => {
        setSeoLoading(false);
      });
  }, []);

  useEffect(() => {
    loadSeoStatus();
  }, [loadSeoStatus]);

  const handleToggleAutoPush = async (nextEnabled: boolean) => {
    if (typeof client.config.updateSeoConfig !== "function") return;
    setSeoSavingConfig(true);
    try {
      const { data, error } = await client.config.updateSeoConfig({ autoPushEnabled: nextEnabled });
      if (error) {
        showAlert(String(error.value));
        return;
      }
      if (data) {
        setSeoStatus(data);
        emitToast(
          nextEnabled
            ? "已开启发文自动推送（IndexNow + WebSub + 百度）"
            : "已暂停文章发布后的自动推送",
          "success",
        );
      }
    } finally {
      setSeoSavingConfig(false);
    }
  };

  const handleRegenerateIndexNowKey = async () => {
    if (typeof client.config.updateSeoConfig !== "function") return;
    setSeoSavingConfig(true);
    try {
      const { data, error } = await client.config.updateSeoConfig({ regenerateIndexNowKey: true });
      if (error) {
        showAlert(String(error.value));
        return;
      }
      if (data) {
        setSeoStatus(data);
        emitToast("已重新生成 IndexNow 验证密钥并同步挂载 /{key}.txt", "success");
      }
    } finally {
      setSeoSavingConfig(false);
    }
  };

  const handleSaveBaiduConfig = async (clearToken = false) => {
    if (typeof client.config.updateSeoConfig !== "function") return;
    setSeoSavingConfig(true);
    try {
      const { data, error } = await client.config.updateSeoConfig({
        baiduSite: baiduSiteDraft.trim(),
        ...(clearToken
          ? { clearBaiduToken: true }
          : baiduTokenDraft.trim()
          ? { baiduToken: baiduTokenDraft.trim() }
          : {}),
      });
      if (error) {
        showAlert(String(error.value));
        return;
      }
      if (data) {
        setSeoStatus(data);
        setBaiduTokenDraft("");
        emitToast(clearToken ? "已清空百度推送 Token" : "百度主动推送配置已保存", "success");
      }
    } finally {
      setSeoSavingConfig(false);
    }
  };

  const handlePushSeoNow = async () => {
    if (typeof client.config.pushSeoUrls !== "function") return;
    setSeoPushing(true);
    try {
      const { data, error } = await client.config.pushSeoUrls({ mode: "all" });
      if (error) {
        showAlert(String(error.value));
        return;
      }
      if (data?.summary) {
        const summary = data.summary;
        setSeoStatus((prev) => (prev ? { ...prev, lastPush: summary } : prev));
        const okCount = Object.values(summary.engines).filter((e) => e.ok).length;
        if (okCount > 0) {
          emitToast(`已向 ${okCount} 个搜索通道推送 ${summary.urlCount} 条收录 URL`, "success");
        } else if (summary.engines.indexnow.skipped) {
          emitToast(summary.engines.indexnow.message, "info");
        } else {
          emitToast("推送已执行，请展开回执查看各引擎详情", "info");
        }
      }
    } finally {
      setSeoPushing(false);
    }
  };

  const siteUrl = seoStatus?.baseUrl || (typeof window !== "undefined" ? window.location.origin : "https://你的域名");
  const sitemapUrl = seoStatus?.sitemapUrl || `${siteUrl}/sitemap.xml`;

  const copyToClipboard = (text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    emitToast(`已复制 ${label} 到剪贴板`, "success");
  };

  const renderEngineBadgeTone = (res?: SeoEngineResult) => {
    if (!res) return "bg-canvas text-ink-muted border-hairline";
    if (res.ok) return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25";
    if (res.skipped) return "bg-canvas text-ink-muted border-hairline";
    return "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25";
  };

  return (
    <div className="flex w-full flex-col gap-4 ani-show select-none">
      {!embeddedInWorkbench ? (
        <Helmet>
          <title>{`运维与巡检监控台 - ${siteConfig.name}`}</title>
        </Helmet>
      ) : null}
      <AlertUI />

      {/* 第 1 层：顶部通栏 SEO 自动化推送与收录引擎 + 站长指南 */}
      <section
        data-ops-seo-card="true"
        className="rounded-2xl border border-hairline bg-surface p-4 shadow-sm flex flex-col gap-3.5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start sm:items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-theme/10 text-theme text-lg">
              <i className="ri-search-eye-line" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[13px] text-ink whitespace-nowrap">
                  SEO 引擎与全网收录广播
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap shrink-0 ${
                    seoStatus?.autoPushEnabled !== false
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {seoStatus?.autoPushEnabled !== false ? "发文自动推送" : "自动推送已暂停"}
                </span>
                {typeof seoStatus?.indexableCount === "number" ? (
                  <span className="inline-flex items-center rounded-full border border-hairline bg-canvas px-2 py-0.5 font-mono text-xs text-ink-muted whitespace-nowrap shrink-0">
                    {seoStatus.indexableCount} URL
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-ink-muted leading-relaxed">
                发文/更新时自动推送 <span className="font-mono text-ink">Bing / Yandex (IndexNow)</span>、
                <span className="font-mono text-ink">Google WebSub</span>
                {seoStatus?.baiduTokenConfigured ? (
                  <>
                    {" "}
                    与 <span className="font-mono text-ink">百度站长直推</span>
                  </>
                ) : null}
                ，并同步刷新 <span className="font-mono text-ink">/sitemap.xml</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas/50 px-2.5 py-1.5 text-xs font-medium text-ink cursor-pointer whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={seoStatus?.autoPushEnabled !== false}
                disabled={seoSavingConfig || seoLoading}
                onChange={(e) => handleToggleAutoPush(e.target.checked)}
                aria-label="发布文章时自动推送搜索引擎"
                className="h-3.5 w-3.5 rounded accent-theme cursor-pointer"
              />
              <span>自动推送</span>
            </label>
            <button
              type="button"
              onClick={handlePushSeoNow}
              disabled={seoPushing || seoLoading}
              className="inline-flex items-center gap-1 rounded-lg bg-theme px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-theme-hover disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <i
                className={seoPushing ? "ri-loader-4-line animate-spin text-xs" : "ri-send-plane-line text-xs"}
                aria-hidden="true"
              />
              <span>{seoPushing ? "推送中..." : "立即推送全站"}</span>
            </button>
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
              title="前往 Google 站长提交 Sitemap（仅需首次绑定一次）"
            >
              <i className="ri-google-fill" aria-hidden="true" />
              <span>Google</span>
            </a>
            <a
              href="https://www.bing.com/webmasters"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
              title="前往 Bing 必应站长工具（IndexNow 已自动推送）"
            >
              <i className="ri-microsoft-fill" aria-hidden="true" />
              <span>Bing</span>
            </a>
            <a
              href="https://ziyuan.baidu.com/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors whitespace-nowrap shrink-0"
              title="前往百度搜索资源平台获取推送 Token"
            >
              <i className="ri-baidu-fill" aria-hidden="true" />
              <span>百度</span>
            </a>
          </div>
        </div>

        {/* 3 引擎自动化通道实时状态条 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <div className={`rounded-xl border px-3 py-2 text-xs ${renderEngineBadgeTone(seoStatus?.lastPush?.engines.indexnow)}`}>
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span>Bing / Yandex (IndexNow)</span>
              <span className="font-mono">{seoStatus?.lastPush?.engines.indexnow ? (seoStatus.lastPush.engines.indexnow.ok ? "已送达" : seoStatus.lastPush.engines.indexnow.skipped ? "待公网" : `HTTP ${seoStatus.lastPush.engines.indexnow.status}`) : "全自动"}</span>
            </div>
            <p className="mt-0.5 opacity-90 truncate" title={seoStatus?.lastPush?.engines.indexnow.message || "已托管验证文件，发文自动通知必应/Yandex/Naver"}>
              {seoStatus?.lastPush?.engines.indexnow.message || "已托管密钥文件，发文即触发秒级主动推送"}
            </p>
          </div>

          <div className={`rounded-xl border px-3 py-2 text-xs ${renderEngineBadgeTone(seoStatus?.lastPush?.engines.websub)}`}>
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span>Google (WebSub + Sitemap)</span>
              <span className="font-mono">{seoStatus?.lastPush?.engines.websub ? (seoStatus.lastPush.engines.websub.ok ? "已广播" : seoStatus.lastPush.engines.websub.skipped ? "待公网" : `HTTP ${seoStatus.lastPush.engines.websub.status}`) : "RSS 枢纽"}</span>
            </div>
            <p className="mt-0.5 opacity-90 truncate" title={seoStatus?.lastPush?.engines.websub.message || "已内建 WebSub 实时枢纽，GSC 绑定一次长期自动收录"}>
              {seoStatus?.lastPush?.engines.websub.message || "WebSub 实时通知 + GSC 首次绑定即长期自动巡检"}
            </p>
          </div>

          <div className={`rounded-xl border px-3 py-2 text-xs ${renderEngineBadgeTone(seoStatus?.lastPush?.engines.baidu)}`}>
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span>百度站长 API 直推</span>
              <span className="font-mono">{seoStatus?.baiduTokenConfigured ? (seoStatus?.lastPush?.engines.baidu.ok ? "已推送" : "Token 已配") : "未配置"}</span>
            </div>
            <p className="mt-0.5 opacity-90 truncate" title={seoStatus?.lastPush?.engines.baidu.message || "填入百度推送 Token 后随发文自动提交"}>
              {seoStatus?.lastPush?.engines.baidu.message || (seoStatus?.baiduTokenConfigured ? "发文时自动直推 data.zz.baidu.com" : "下方展开填入 16 位 Token 即可开启全自动直推")}
            </p>
          </div>
        </div>

        {/* 可折叠：IndexNow 密钥 · 百度 Token 配置 · 搜索引擎自动收录指南 */}
        <details className="rounded-xl border border-hairline bg-canvas/45 px-3.5 py-2.5 text-xs">
          <summary className="cursor-pointer font-semibold text-ink flex items-center justify-between gap-2 select-none">
            <span className="inline-flex items-center gap-1.5">
              <i className="ri-compass-3-line text-theme" aria-hidden="true" />
              <span>自动收录配置与搜索引擎引导指南（IndexNow 密钥 / 百度 Token / Google 原理）</span>
            </span>
            <span className="font-mono text-xs text-ink-muted">
              {seoStatus?.lastPush
                ? `上次推送：${new Date(seoStatus.lastPush.timestamp).toLocaleString()} (${seoStatus.lastPush.urlCount} 条)`
                : "展开配置与指南"}
            </span>
          </summary>

          <div className="mt-3 pt-3 border-t border-hairline/75 space-y-3">
            {/* 1. IndexNow Key Management */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-hairline bg-surface p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">1. Bing / IndexNow 自动验签密钥</span>
                  <button
                    type="button"
                    onClick={handleRegenerateIndexNowKey}
                    disabled={seoSavingConfig}
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas px-2 py-1 text-xs font-medium text-ink-muted hover:border-theme hover:text-theme transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <i className="ri-refresh-line text-xs" aria-hidden="true" />
                    <span>轮换密钥</span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={seoStatus?.indexnowKeyUrl || `${siteUrl}/<key>.txt`}
                    aria-label="IndexNow 验证文件地址"
                    className="rin-field font-mono flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      seoStatus?.indexnowKeyUrl &&
                      copyToClipboard(seoStatus.indexnowKeyUrl, "IndexNow 验证地址")
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas px-2.5 py-2 text-xs font-medium text-ink hover:border-theme hover:text-theme whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <i className="ri-file-copy-line text-xs" aria-hidden="true" />
                    <span>复制</span>
                  </button>
                </div>
                <p className="text-ink-muted leading-relaxed">
                  边缘 Worker 已自动托管此验证文件，无需向 GitHub 或 R2 手动上传。发表/更新文章或点击「立即推送全站」时会自动推送至 Bing、Yandex、Naver 与 Seznam。
                </p>
              </div>

              {/* 2. Baidu Push Config */}
              <div className="rounded-xl border border-hairline bg-surface p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">2. 百度普通收录 API 自动推送（可选）</span>
                  {seoStatus?.baiduTokenConfigured ? (
                    <button
                      type="button"
                      onClick={() => handleSaveBaiduConfig(true)}
                      disabled={seoSavingConfig}
                      className="text-xs text-rose-500 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      清空 Token
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={baiduSiteDraft}
                    onChange={(e) => setBaiduSiteDraft(e.target.value)}
                    placeholder={siteUrl}
                    aria-label="百度站长站点域名"
                    className="rin-field font-mono"
                  />
                  <input
                    type="password"
                    value={baiduTokenDraft}
                    onChange={(e) => setBaiduTokenDraft(e.target.value)}
                    placeholder={seoStatus?.baiduTokenConfigured ? "已配置（留空保持不变）" : "粘贴百度 16 位推送 token"}
                    aria-label="百度推送 Token"
                    className="rin-field font-mono"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-ink-muted">在百度搜索资源平台「普通收录 → API 提交」获取准入密钥</span>
                  <button
                    type="button"
                    onClick={() => handleSaveBaiduConfig(false)}
                    disabled={seoSavingConfig}
                    className="inline-flex items-center gap-1 rounded-lg bg-theme px-3 py-1.5 text-xs font-semibold text-white hover:bg-theme-hover disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>保存配置</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 3. Honest Search Engine Automation Guide */}
            <div className="rounded-xl border border-hairline bg-surface p-3 space-y-1.5 text-ink-muted leading-relaxed">
              <p className="font-semibold text-ink">3. 为什么以前 CMS 会“自动 ping Google”而现在不同？（全自动最佳实践）</p>
              <p>
                • <strong className="text-ink">Google 搜索（一次性绑定后全自动）</strong>：Google 已于 2023 年正式下线匿名 <span className="font-mono text-ink">/ping?sitemap</span> 接口（老插件继续发 ping 实际均返回 404）。本博客已通过 <span className="font-mono text-ink">/robots.txt</span> 暴露 <span className="font-mono text-ink">Sitemap</span> 精准 <span className="font-mono text-ink">lastmod</span> 时间戳，并在 <span className="font-mono text-ink">/rss.xml</span> 嵌入 Google WebSub 枢纽且每次发文自动广播。你只需首次点击上方「Google」按钮完成一次站点验证并提交 <span className="font-mono text-ink">sitemap.xml</span>，此后无需再手工提交。
              </p>
              <p>
                • <strong className="text-ink">Bing / Yandex（真·零操作全自动）</strong>：已全面内置 IndexNow 协议，发表或修改文章自动瞬时通知收录；也可将域名接入 Cloudflare 并开启 Crawler Hints 进一步加速边缘感知。
              </p>
            </div>
          </div>
        </details>
      </section>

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
