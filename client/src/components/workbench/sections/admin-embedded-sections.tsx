import { Suspense, lazy } from "react";
import { HairlineIcon } from "../../hairline-icons";
import {
  EmbeddedPanelFallback,
  ToggleSwitch,
  type OpsSubTab,
  type SaveState,
  type SecuritySubTab,
} from "../workbench-shared";

// Lazy-loaded real admin views (kept out of visitor initial bundle)
const LazyAdminDashboardPage = lazy(() =>
  import("../../../page/admin-dashboard").then((m) => ({ default: m.AdminDashboardPage }))
);
const LazyAdminAIPage = lazy(() =>
  import("../../../page/admin-ai").then((m) => ({ default: m.AdminAIPage }))
);
const LazyAdminAccessPage = lazy(() =>
  import("../../../page/admin-access").then((m) => ({ default: m.AdminAccessPage }))
);
const LazyAdminTokensPage = lazy(() =>
  import("../../../page/admin-tokens").then((m) => ({ default: m.AdminTokensPage }))
);
const LazyAdminOpsHubPage = lazy(() =>
  import("../../../page/admin-ops").then((m) => ({ default: m.AdminOpsHubPage }))
);
const LazyQueueStatusPage = lazy(() =>
  import("../../../page/queue-status").then((m) => ({ default: m.QueueStatusPage }))
);

export function AdminDashboardSection() {
  return (
    <div className="rin-workbench-embedded">
      <Suspense fallback={<EmbeddedPanelFallback label="正在加载内容总览..." />}>
        <LazyAdminDashboardPage />
      </Suspense>
    </div>
  );
}

export function AdminAISection() {
  return (
    <div className="rin-workbench-embedded">
      <Suspense fallback={<EmbeddedPanelFallback label="正在加载智能助手工作台..." />}>
        <LazyAdminAIPage />
      </Suspense>
    </div>
  );
}

export interface AdminSecuritySectionProps {
  securitySubTab: SecuritySubTab;
  allowPublicUpload: boolean;
  savingPublicUpload: boolean;
  onChangeSecuritySubTab: (tab: SecuritySubTab) => void;
  onToggleAllowPublicUpload: (next: boolean) => void;
}

export function AdminSecuritySection({
  securitySubTab,
  allowPublicUpload,
  savingPublicUpload,
  onChangeSecuritySubTab,
  onToggleAllowPublicUpload,
}: AdminSecuritySectionProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/50 px-3.5 py-2.5">
        <div
          role="tablist"
          aria-label="安全访问模块"
          className="inline-flex rounded-xl border border-hairline bg-surface p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={securitySubTab === "access"}
            onClick={() => onChangeSecuritySubTab("access")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              securitySubTab === "access"
                ? "bg-theme text-white shadow-sm"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <i className="ri-lock-2-line text-xs" />
            <span>内容加锁</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={securitySubTab === "tokens"}
            onClick={() => onChangeSecuritySubTab("tokens")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              securitySubTab === "tokens"
                ? "bg-theme text-white shadow-sm"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <i className="ri-key-2-line text-xs" />
            <span>图床口令</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <span className="whitespace-nowrap text-xs font-medium text-ink">
            允许访客上传图床
          </span>
          <ToggleSwitch
            checked={allowPublicUpload}
            disabled={savingPublicUpload}
            onChange={onToggleAllowPublicUpload}
            label="允许访客上传图床"
          />
        </div>
      </div>

      <div className="rin-workbench-embedded">
        {securitySubTab === "access" ? (
          <Suspense fallback={<EmbeddedPanelFallback label="正在加载内容加锁控制台..." />}>
            <LazyAdminAccessPage />
          </Suspense>
        ) : (
          <Suspense fallback={<EmbeddedPanelFallback label="正在加载图床口令管理..." />}>
            <LazyAdminTokensPage />
          </Suspense>
        )}
      </div>
    </div>
  );
}

export interface AdminOpenListSectionProps {
  openlistWorkerUrl: string;
  openlistNavTitle: string;
  openlistShowInNav: boolean;
  saveState: SaveState;
  onChangeWorkerUrl: (url: string) => void;
  onChangeNavTitle: (title: string) => void;
  onToggleShowInNav: (next: boolean) => void;
  onSaveGlobal: () => void;
}

export function AdminOpenListSection({
  openlistWorkerUrl,
  openlistNavTitle,
  openlistShowInNav,
  saveState,
  onChangeWorkerUrl,
  onChangeNavTitle,
  onToggleShowInNav,
  onSaveGlobal,
}: AdminOpenListSectionProps) {
  const isValidExternalUrl = /^https?:\/\//i.test(openlistWorkerUrl.trim());

  return (
    <section className="space-y-4 rounded-xl border border-hairline bg-canvas/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-[13px] font-semibold text-ink">OpenList 边缘存储挂载</h3>
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap shrink-0 ${
              openlistWorkerUrl.trim()
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "bg-ink/[0.06] text-ink-muted"
            }`}
          >
            {openlistWorkerUrl.trim() ? "已绑定 Worker" : "未挂载"}
          </span>
        </div>

        {isValidExternalUrl ? (
          <a
            href={openlistWorkerUrl.trim()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:border-theme/50 hover:text-theme whitespace-nowrap shrink-0 transition-colors"
          >
            <HairlineIcon name="external" size={12} strokeWidth={1.5} />
            <span>访问网盘</span>
          </a>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wb-openlist-url" className="block text-[13px] font-medium text-ink">
          OpenList Worker 地址
        </label>
        <input
          id="wb-openlist-url"
          type="url"
          value={openlistWorkerUrl}
          onChange={(e) => onChangeWorkerUrl(e.target.value)}
          placeholder="https://your-openlist.workers.dev"
          className="rin-field font-mono"
        />
        <p className="text-xs text-ink-muted">
          填写在 Cloudflare Workers 上独立部署的 OpenList 路由完整访问地址
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="wb-openlist-title" className="block text-[13px] font-medium text-ink">
          导航展示名称
        </label>
        <input
          id="wb-openlist-title"
          type="text"
          value={openlistNavTitle}
          onChange={(e) => onChangeNavTitle(e.target.value)}
          placeholder="资源列表"
          className="rin-field"
        />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">在导航栏展示网盘入口</p>
          <p className="text-xs text-ink-muted">
            开启后将在站点导航区显示 OpenList 挂载目录链接
          </p>
        </div>
        <ToggleSwitch
          checked={openlistShowInNav}
          onChange={onToggleShowInNav}
          label="在导航栏展示网盘入口"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-2">
        <a
          href="https://doc.oplist.org/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-ink-muted hover:text-theme transition-colors"
        >
          <HairlineIcon name="external" size={13} strokeWidth={1.5} />
          <span>OpenList 官方文档</span>
        </a>
        <button
          type="button"
          onClick={onSaveGlobal}
          disabled={saveState === "saving"}
          className="inline-flex items-center gap-1.5 rounded-lg bg-theme px-4 py-2 text-xs font-semibold text-white hover:bg-theme-hover whitespace-nowrap shrink-0 disabled:opacity-60 transition-colors"
        >
          <i
            className={
              saveState === "saving"
                ? "ri-loader-4-line animate-spin"
                : saveState === "saved"
                ? "ri-check-line"
                : "ri-save-3-line"
            }
          />
          <span>
            {saveState === "saving"
              ? "保存中..."
              : saveState === "saved"
              ? "已保存网盘配置"
              : "保存网盘配置"}
          </span>
        </button>
      </div>
    </section>
  );
}

export interface AdminOpsSectionProps {
  opsSubTab: OpsSubTab;
  onChangeOpsSubTab: (tab: OpsSubTab) => void;
}

export function AdminOpsSection({ opsSubTab, onChangeOpsSubTab }: AdminOpsSectionProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/50 px-3.5 py-2.5">
        <div
          role="tablist"
          aria-label="系统运维模块"
          className="inline-flex rounded-xl border border-hairline bg-surface p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={opsSubTab === "health"}
            onClick={() => onChangeOpsSubTab("health")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              opsSubTab === "health"
                ? "bg-theme text-white shadow-sm"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <i className="ri-heart-pulse-line text-xs" />
            <span>健康与 SEO</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={opsSubTab === "queue"}
            onClick={() => onChangeOpsSubTab("queue")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              opsSubTab === "queue"
                ? "bg-theme text-white shadow-sm"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <i className="ri-stack-line text-xs" />
            <span>任务队列</span>
          </button>
        </div>

        <span className="whitespace-nowrap text-xs text-ink-muted">
          边缘运行诊断 · 离线回填 · 分布式队列
        </span>
      </div>

      <div className="rin-workbench-embedded">
        {opsSubTab === "health" ? (
          <Suspense fallback={<EmbeddedPanelFallback label="正在加载健康与 SEO 诊断..." />}>
            <LazyAdminOpsHubPage />
          </Suspense>
        ) : (
          <Suspense fallback={<EmbeddedPanelFallback label="正在加载异步任务队列..." />}>
            <LazyQueueStatusPage />
          </Suspense>
        )}
      </div>
    </div>
  );
}
