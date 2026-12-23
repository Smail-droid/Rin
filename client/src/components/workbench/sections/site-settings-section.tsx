import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from "react";
import { SITE_CONFIG_KEYS } from "../../../hooks/useSiteConfig";
import { HairlineIcon } from "../../hairline-icons";
import { SchemaForm, type FormGroupSchema } from "../schema-form";
import {
  PAGE_HEADER_MODE_OPTIONS,
  ToggleSwitch,
  WEBHOOK_METHODS,
  WEBHOOK_TEMPLATE_VARS,
  type PageHeaderModeOption,
} from "../workbench-shared";

export const SITE_BASIC_GROUPS: FormGroupSchema[] = [
  {
    id: "site-basic",
    title: "站点基本信息",
    description: "配置对外展示的站点名称、每页文章数、站点简介与站长头像",
    badge: "高频配置",
    defaultOpen: true,
    layout: "2-col",
    fields: [
      {
        key: SITE_CONFIG_KEYS.name,
        label: "站点名称",
        type: "text",
        placeholder: "输入站点名称",
      },
      {
        key: SITE_CONFIG_KEYS.pageSize,
        label: "每页文章数量",
        type: "number",
        min: 1,
        max: 100,
        required: true,
        placeholder: "5",
      },
      {
        key: SITE_CONFIG_KEYS.description,
        label: "站点简介",
        type: "textarea",
        rows: 2,
        colSpan: 2,
        placeholder: "输入站点一句话简介",
      },
      {
        key: SITE_CONFIG_KEYS.avatar,
        label: "站长头像 URL",
        type: "url",
        colSpan: 2,
        allowRelative: true,
        placeholder: "https://example.com/avatar.webp 或 /api/blob/images/...",
      },
    ],
  },
];

export const SITE_FOOTER_GROUPS: FormGroupSchema[] = [
  {
    id: "site-footer-features",
    title: "页脚署名与核心开关",
    description: "自定义页脚版权署名，并按服务缓存与互动友邻分类管理全站功能开关",
    badge: "Footer & Features",
    defaultOpen: true,
    layout: "2-col",
    fields: [
      {
        key: "footer.by_text",
        label: "页脚署名文字",
        type: "text",
        placeholder: "例如 80hou",
      },
      {
        key: "footer.by_url",
        label: "页脚署名链接",
        type: "url",
        allowRelative: true,
        placeholder: "https://example.com 或 /about",
      },
    ],
  },
];

export const SITE_HEADER_BANNER_GROUPS: FormGroupSchema[] = [
  {
    id: "site-header-banner",
    title: "横幅背景图",
    defaultOpen: true,
    layout: "1-col",
    fields: [
      {
        key: SITE_CONFIG_KEYS.pageHeaderBannerUrl,
        label: "页眉横幅背景图 URL",
        hint: "留空则显示主题渐变微光，支持站内 /api/blob/... 路径",
        type: "url",
        allowRelative: true,
        placeholder: "https://example.com/banner.webp 或 /api/blob/images/...",
      },
    ],
  },
];

export const SITE_WEBHOOK_GROUPS: FormGroupSchema[] = [
  {
    id: "site-webhook-fields",
    title: "推送端点与报文模板",
    defaultOpen: true,
    layout: "2-col",
    fields: [
      {
        key: "webhook_url",
        label: "Webhook URL",
        type: "url",
        colSpan: 2,
        placeholder: "https://example.com/webhook",
      },
      {
        key: "webhook.method",
        label: "HTTP 方法",
        type: "select",
        options: WEBHOOK_METHODS.map((method) => ({ value: method, label: method })),
      },
      {
        key: "webhook.content_type",
        label: "Content-Type（可选）",
        type: "text",
        placeholder: "application/json",
      },
      {
        key: "webhook.headers",
        label: "自定义请求头 JSON（可选）",
        type: "json",
        rows: 2,
        colSpan: 2,
        placeholder: '{"Authorization": "Bearer ..."}',
        validate: (raw) => {
          if (typeof raw !== "string" || !raw.trim()) return null;
          try {
            const parsed: unknown = JSON.parse(raw.trim());
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              return "自定义请求头必须为 JSON 对象（例如 {\"Authorization\": \"Bearer ...\"}）";
            }
            return null;
          } catch (err) {
            console.warn("[site-settings] Invalid webhook headers JSON:", err);
            return "JSON 格式不正确，请检查引号与括号";
          }
        },
      },
      {
        key: "webhook.body_template",
        label: "Body 模板",
        type: "textarea",
        rows: 3,
        colSpan: 2,
        placeholder: '{"content": "${message}"}',
      },
    ],
  },
];

export const SITE_VALIDATION_GROUPS: FormGroupSchema[] = [
  ...SITE_BASIC_GROUPS,
  ...SITE_FOOTER_GROUPS,
  ...SITE_HEADER_BANNER_GROUPS,
  ...SITE_WEBHOOK_GROUPS,
];

export interface SiteSettingsSectionProps {
  siteName: string;
  siteDescription: string;
  siteAvatar: string;
  sitePageSize: number | string;
  pageHeaderMode: PageHeaderModeOption;
  pageHeaderBannerUrl: string;
  footerByText: string;
  footerByUrl: string;
  rssEnabled: boolean;
  loginEnabled: boolean;
  aiSummaryEnabled: boolean;
  cacheEnabled: boolean;
  commentEnabled: boolean;
  counterEnabled: boolean;
  friendApplyEnabled: boolean;
  friendAutoAccept: boolean;
  friendCrontab: boolean;
  clearingCache: boolean;
  serverConfigLoading: boolean;
  serverConfigLoaded: boolean;
  webhookUrl: string;
  webhookMethod: string;
  webhookContentType: string;
  webhookHeaders: string;
  webhookBodyTemplate: string;
  webhookTestMessage: string;
  testingWebhook: boolean;
  faviconKey: number;
  uploadingFavicon: boolean;
  faviconSaved: boolean;
  importingWp: boolean;
  wpImportNotice: string;
  errors: Record<string, string>;
  faviconInputRef: RefObject<HTMLInputElement>;
  wpInputRef: RefObject<HTMLInputElement>;
  onSchemaFieldChange: (key: string, value: unknown) => void;
  onChangePageHeaderMode: (mode: PageHeaderModeOption) => void;
  onToggleRss: (next: boolean) => void;
  onToggleLogin: (next: boolean) => void;
  onToggleAiSummary: (next: boolean) => void;
  onToggleCache: (next: boolean) => void;
  onToggleComment: (next: boolean) => void;
  onToggleCounter: (next: boolean) => void;
  onToggleFriendApply: (next: boolean) => void;
  onToggleFriendAutoAccept: (next: boolean) => void;
  onToggleFriendCrontab: (next: boolean) => void;
  onClearEdgeCache: () => void;
  onChangeWebhookTestMessage: (msg: string) => void;
  onInsertWebhookVar: (variable: string) => void;
  onTestWebhook: () => void;
  onFaviconFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onWordPressFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
}

export function SiteSettingsSection({
  siteName,
  siteDescription,
  siteAvatar,
  sitePageSize,
  pageHeaderMode,
  pageHeaderBannerUrl,
  footerByText,
  footerByUrl,
  rssEnabled,
  loginEnabled,
  aiSummaryEnabled,
  cacheEnabled,
  commentEnabled,
  counterEnabled,
  friendApplyEnabled,
  friendAutoAccept,
  friendCrontab,
  clearingCache,
  serverConfigLoading,
  serverConfigLoaded,
  webhookUrl,
  webhookMethod,
  webhookContentType,
  webhookHeaders,
  webhookBodyTemplate,
  webhookTestMessage,
  testingWebhook,
  faviconKey,
  uploadingFavicon,
  faviconSaved,
  importingWp,
  wpImportNotice,
  errors,
  faviconInputRef,
  wpInputRef,
  onSchemaFieldChange,
  onChangePageHeaderMode,
  onToggleRss,
  onToggleLogin,
  onToggleAiSummary,
  onToggleCache,
  onToggleComment,
  onToggleCounter,
  onToggleFriendApply,
  onToggleFriendAutoAccept,
  onToggleFriendCrontab,
  onClearEdgeCache,
  onChangeWebhookTestMessage,
  onInsertWebhookVar,
  onTestWebhook,
  onFaviconFileChange,
  onWordPressFileChange,
}: SiteSettingsSectionProps) {
  const [headerDisclosureOpen, setHeaderDisclosureOpen] = useState<boolean>(false);
  const [wpDisclosureOpen, setWpDisclosureOpen] = useState<boolean>(false);
  const [webhookDisclosureOpen, setWebhookDisclosureOpen] = useState<boolean>(() =>
    Boolean(webhookUrl.trim())
  );
  const webhookAutoExpandedRef = useRef<boolean>(Boolean(webhookUrl.trim()));

  // Auto-expand Webhook disclosure once when loaded server config has a configured webhookUrl
  useEffect(() => {
    if (serverConfigLoaded && webhookUrl.trim() && !webhookAutoExpandedRef.current) {
      webhookAutoExpandedRef.current = true;
      setWebhookDisclosureOpen(true);
    }
  }, [serverConfigLoaded, webhookUrl]);

  // Auto-expand disclosures if validation errors exist inside them
  const hasHeaderError = Boolean(errors[SITE_CONFIG_KEYS.pageHeaderBannerUrl]);
  const webhookErrorCount =
    (errors["webhook_url"] ? 1 : 0) +
    (errors["webhook.method"] ? 1 : 0) +
    (errors["webhook.content_type"] ? 1 : 0) +
    (errors["webhook.headers"] ? 1 : 0) +
    (errors["webhook.body_template"] ? 1 : 0);

  useEffect(() => {
    if (hasHeaderError) setHeaderDisclosureOpen(true);
  }, [hasHeaderError]);

  useEffect(() => {
    if (webhookErrorCount > 0) setWebhookDisclosureOpen(true);
  }, [webhookErrorCount]);

  const formValues: Record<string, unknown> = {
    [SITE_CONFIG_KEYS.name]: siteName,
    [SITE_CONFIG_KEYS.pageSize]: sitePageSize,
    [SITE_CONFIG_KEYS.description]: siteDescription,
    [SITE_CONFIG_KEYS.avatar]: siteAvatar,
    "footer.by_text": footerByText,
    "footer.by_url": footerByUrl,
    [SITE_CONFIG_KEYS.pageHeaderBannerUrl]: pageHeaderBannerUrl,
    webhook_url: webhookUrl,
    "webhook.method": webhookMethod,
    "webhook.content_type": webhookContentType,
    "webhook.headers": webhookHeaders,
    "webhook.body_template": webhookBodyTemplate,
  };

  return (
    <div className="space-y-4">
      {/* Hidden file inputs for Favicon upload & WordPress WXR XML migration */}
      <input
        ref={faviconInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/svg+xml,image/x-icon,image/webp"
        onChange={onFaviconFileChange}
        className="hidden"
      />
      <input
        ref={wpInputRef}
        type="file"
        accept=".xml,application/xml,text/xml"
        onChange={onWordPressFileChange}
        className="hidden"
      />

      {/* Compact Identity Preview Banner */}
      <section className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-hairline bg-surface shadow-sm">
            {siteAvatar.trim() ? (
              <img
                src={siteAvatar.trim()}
                alt={siteName}
                className="h-full w-full object-cover"
              />
            ) : (
              <HairlineIcon
                name="user"
                size={18}
                strokeWidth={1.45}
                className="text-ink-muted"
              />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-ink">
              {siteName || "未命名站点"}
            </h3>
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {siteDescription || "基本信息、站点身份与页面页眉展示形态"}
            </p>
          </div>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-theme/10 px-2.5 py-0.5 text-xs font-medium text-theme">
          全站配置
        </span>
      </section>

      {/* High-Frequency Group 1: Site Basic Info (SchemaForm) */}
      <SchemaForm
        groups={SITE_BASIC_GROUPS}
        values={formValues}
        errors={errors}
        onChange={onSchemaFieldChange}
        idPrefix="wb-site-basic"
      />

      {/* High-Frequency Group 2: Footer Attribution + 2 Semantic Sub-Groups (9 Core Switches) */}
      <SchemaForm
        groups={SITE_FOOTER_GROUPS}
        values={formValues}
        errors={errors}
        onChange={onSchemaFieldChange}
        idPrefix="wb-site-footer"
        renderGroupExtra={(groupId) =>
          groupId === "site-footer-features" ? (
            <div className="space-y-4 border-t border-hairline/70 pt-3.5">
              {/* Sub-Group 1: Core Services & Edge Cache (2x2 Balanced Grid) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold tracking-wide text-ink-muted">
                    核心服务与缓存
                  </h4>
                  <span className="text-xs text-ink-muted/80">订阅、鉴权、AI 与边缘加速</span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">开启原生 RSS 订阅源</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        对外提供 /feed 与 /rss.xml 订阅入口
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={rssEnabled}
                      onChange={onToggleRss}
                      label="开启原生 RSS 订阅源"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">开放访客登录</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        控制前台登录入口是否对普通访客开放
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={loginEnabled}
                      onChange={onToggleLogin}
                      label="开放访客登录"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">发布时自动生成 AI 导读</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        文章发布或队列回填时自动提炼导读摘要
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={aiSummaryEnabled}
                      onChange={onToggleAiSummary}
                      label="发布时自动生成 AI 导读"
                    />
                  </div>

                  <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-ink">开启边缘页面渲染缓存</p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          加速文章与首页边缘响应，随时手动刷新
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={cacheEnabled}
                        onChange={onToggleCache}
                        label="开启边缘页面渲染缓存"
                      />
                    </div>
                    <div className="flex justify-end border-t border-hairline/50 pt-2">
                      <button
                        type="button"
                        onClick={onClearEdgeCache}
                        disabled={clearingCache}
                        className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-muted hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                      >
                        <i
                          className={
                            clearingCache ? "ri-loader-4-line animate-spin" : "ri-delete-bin-line"
                          }
                        />
                        <span>{clearingCache ? "清理中..." : "清空缓存"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sub-Group 2: Engagement & Friends (Balanced 2-col Grid + Intentional Schedule Bar) */}
              <div className="space-y-2.5 border-t border-hairline/60 pt-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold tracking-wide text-ink-muted">
                    互动评论与友邻
                  </h4>
                  <span className="text-xs text-ink-muted/80">留言统计与星邻申请自动化</span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">开启文章评论</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        允许访客在文章手记与画廊页面发表互动留言
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={commentEnabled}
                      onChange={onToggleComment}
                      label="开启文章评论"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">文章阅读统计</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        记录并展示每篇文章的独立访客与累计阅读次数
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={counterEnabled}
                      onChange={onToggleCounter}
                      label="文章阅读统计"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">开放友链申请</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        允许友邻在星邻页面自助提交友链收录申请
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={friendApplyEnabled}
                      onChange={onToggleFriendApply}
                      label="开放友链申请"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">友链申请自动通过</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        开启后访客提交友链申请将自动审核上线
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={friendAutoAccept}
                      onChange={onToggleFriendAutoAccept}
                      label="友链申请自动通过"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/55 px-3.5 py-3 sm:col-span-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-theme">
                        <HairlineIcon name="timeline" size={16} strokeWidth={1.5} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[13px] font-semibold text-ink">友链定期巡检</p>
                          <span className="rounded-full bg-theme/10 px-2 py-0.5 font-mono text-xs font-medium text-theme">
                            CRON
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          由边缘定时任务自动检测友邻站点可达性与头像状态
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={friendCrontab}
                      onChange={onToggleFriendCrontab}
                      label="友链定期巡检"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null
        }
      />

      {/* Compact Favicon Upload Card */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => faviconInputRef.current?.click()}
            title="点击上传更换站点图标"
            className="group relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-hairline bg-canvas"
          >
            <img
              key={faviconKey}
              src={`/favicon?t=${faviconKey}`}
              alt="Favicon"
              className="h-7 w-7 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100">
              <i className="ri-upload-cloud-2-line" />
            </span>
          </button>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink">站点图标 (Favicon)</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              推荐 512x512 透明底 PNG 或 SVG，自动生成多规格浏览器图标适配
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={uploadingFavicon}
          onClick={() => faviconInputRef.current?.click()}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
            faviconSaved ? "bg-emerald-600" : "bg-theme hover:bg-theme-hover"
          }`}
        >
          <i
            className={
              uploadingFavicon
                ? "ri-loader-4-line animate-spin"
                : faviconSaved
                ? "ri-check-line"
                : "ri-upload-cloud-2-line"
            }
          />
          <span>{uploadingFavicon ? "上传中..." : faviconSaved ? "已更新" : "上传图标"}</span>
        </button>
      </section>

      {/* Low-Frequency Disclosure 1: Sub-Page Header Mode */}
      <details
        data-site-disclosure="header-mode"
        open={headerDisclosureOpen}
        onToggle={(e) => setHeaderDisclosureOpen(e.currentTarget.open)}
        className="group rounded-xl border border-hairline bg-canvas/40 transition-colors open:bg-surface"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 select-none [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">子页面页眉形态微调</span>
              <span className="rounded-full bg-theme/10 px-2.5 py-0.5 font-mono text-xs font-medium text-theme">
                {pageHeaderMode}
              </span>
              {hasHeaderError ? (
                <span className="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  1 项待修正
                </span>
              ) : null}
            </div>
            <p className="text-xs text-ink-muted">
              切换内页极简文字、微光横幅或彻底隐藏页眉形态，支持自定义横幅背景图
            </p>
          </div>
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-transform duration-150 group-open:rotate-180"
          >
            <HairlineIcon name="chevronDown" size={15} />
          </span>
        </summary>

        <div className="space-y-3.5 border-t border-hairline/70 px-4 py-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {PAGE_HEADER_MODE_OPTIONS.map((modeOpt) => {
              const selected = pageHeaderMode === modeOpt.id;
              return (
                <button
                  key={modeOpt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangePageHeaderMode(modeOpt.id)}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all ${
                    selected
                      ? "border-theme bg-theme/[0.10] text-theme ring-1 ring-theme/20 shadow-sm"
                      : "border-hairline bg-canvas/40 text-ink-muted hover:text-ink"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm ${
                      selected ? "bg-theme text-white" : "bg-surface text-ink-muted"
                    }`}
                  >
                    <i className={modeOpt.icon} />
                  </span>
                  <div className="min-w-0">
                    <span className="block whitespace-nowrap text-xs font-semibold">
                      {modeOpt.label}
                    </span>
                    <span className="block truncate text-xs opacity-80">{modeOpt.desc}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {pageHeaderMode === "banner" ? (
            <SchemaForm
              groups={SITE_HEADER_BANNER_GROUPS}
              values={formValues}
              errors={errors}
              onChange={onSchemaFieldChange}
              idPrefix="wb-site-header"
            />
          ) : null}
        </div>
      </details>

      {/* Low-Frequency Disclosure 2: WordPress WXR XML Migration */}
      <details
        data-site-disclosure="wordpress"
        open={wpDisclosureOpen}
        onToggle={(e) => setWpDisclosureOpen(e.currentTarget.open)}
        className="group rounded-xl border border-hairline bg-canvas/40 transition-colors open:bg-surface"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 select-none [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">WordPress WXR XML 数据迁移</span>
              <span className="rounded-full bg-ink/[0.06] px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                批量导入
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              选择 WordPress WXR (.xml) 导出文件一键导入历史文章与标签
            </p>
          </div>
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-transform duration-150 group-open:rotate-180"
          >
            <HairlineIcon name="chevronDown" size={15} />
          </span>
        </summary>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline/70 px-4 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-ink-muted">
              导入过程保留原始发布时间、标题正文与分类标签，不会覆盖已有文章。
            </p>
            {wpImportNotice ? (
              <p className="mt-1.5 truncate text-xs font-medium text-theme">{wpImportNotice}</p>
            ) : null}
          </div>
          <button
            type="button"
            disabled={importingWp}
            onClick={() => wpInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3.5 py-2 text-xs font-semibold text-ink hover:border-theme/60 hover:text-theme whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
          >
            <i
              className={
                importingWp ? "ri-loader-4-line animate-spin" : "ri-file-upload-line"
              }
            />
            <span>{importingWp ? "正在导入..." : "导入 WordPress XML"}</span>
          </button>
        </div>
      </details>

      {/* Low-Frequency Disclosure 3: Webhook Push & Custom Headers JSON */}
      <details
        data-site-disclosure="webhook"
        open={webhookDisclosureOpen}
        onToggle={(e) => setWebhookDisclosureOpen(e.currentTarget.open)}
        className="group rounded-xl border border-hairline bg-canvas/40 transition-colors open:bg-surface"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 select-none [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">
                Webhook 通知推送与自定义请求头 JSON
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold whitespace-nowrap shrink-0 ${
                  webhookUrl.trim()
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "bg-ink/[0.06] text-ink-muted"
                }`}
              >
                {webhookUrl.trim() ? "已配置" : "未启用"}
              </span>
              {webhookErrorCount > 0 ? (
                <span className="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {webhookErrorCount} 项待修正
                </span>
              ) : null}
              {serverConfigLoading ? (
                <span className="inline-flex items-center gap-1 text-xs text-ink-muted whitespace-nowrap">
                  <i className="ri-loader-4-line animate-spin text-theme" />
                  <span>读取中...</span>
                </span>
              ) : null}
            </div>
            <p className="text-xs text-ink-muted">
              文章发布、友链申请与评论实时推送，支持自定义 HTTP 请求头与 Body 模板变量
            </p>
          </div>
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-transform duration-150 group-open:rotate-180"
          >
            <HairlineIcon name="chevronDown" size={15} />
          </span>
        </summary>

        <div className="space-y-3.5 border-t border-hairline/70 px-4 py-4">
          <SchemaForm
            groups={SITE_WEBHOOK_GROUPS}
            values={formValues}
            errors={errors}
            onChange={onSchemaFieldChange}
            idPrefix="wb-site-webhook"
            renderGroupExtra={(groupId) =>
              groupId === "site-webhook-fields" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted">
                      快速插入模板变量
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {WEBHOOK_TEMPLATE_VARS.map((variable) => (
                        <button
                          key={variable}
                          type="button"
                          onClick={() => onInsertWebhookVar(variable)}
                          className="rounded-lg bg-theme/10 px-2 py-0.5 font-mono text-xs font-semibold text-theme hover:bg-theme/20 whitespace-nowrap shrink-0 transition-colors"
                        >
                          {variable}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 border-t border-hairline/70 pt-3 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={webhookTestMessage}
                      onChange={(e) => onChangeWebhookTestMessage(e.target.value)}
                      placeholder="输入可选测试消息，点击右侧实时验证推送..."
                      className="rin-field flex-1"
                    />
                    <button
                      type="button"
                      onClick={onTestWebhook}
                      disabled={testingWebhook || !webhookUrl.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-theme/40 bg-theme/[0.10] px-3.5 py-2 text-xs font-semibold text-theme hover:bg-theme hover:text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                    >
                      <i
                        className={
                          testingWebhook
                            ? "ri-loader-4-line animate-spin"
                            : "ri-send-plane-line"
                        }
                      />
                      <span>{testingWebhook ? "发送中..." : "测试推送"}</span>
                    </button>
                  </div>
                </div>
              ) : null
            }
          />
        </div>
      </details>

      {/* Unified Save Validation Hint (saved via Workbench bottom bar) */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas/40 px-4 py-2.5 text-xs text-ink-muted">
        <span>
          保存前将自动校验链接格式、分页范围（1-100）与 JSON 请求头，点击底部「保存到全站」统一同步至云端 D1
        </span>
      </div>
    </div>
  );
}
