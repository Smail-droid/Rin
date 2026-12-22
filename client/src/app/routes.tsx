import type { ReactNode } from "react";
import { lazy, Suspense, useContext } from "react";
import type { DefaultParams, PathPattern } from "wouter";
import { Redirect, Route, Switch } from "wouter";
import { AdminLayout } from "../components/admin-layout";
import Footer from "../components/footer";
import { Padding } from "../components/padding";
import { SidebarShell } from "../components/sidebar-nav";
import { GlobalReadingProgress } from "../components/global-reading-progress";
import { Tips, TipsPage } from "../components/tips";
import { TOCHeader } from "../components/toc-header";
import { useSiteConfig } from "../hooks/useSiteConfig";
import useTableOfContents from "../hooks/useTableOfContents";
import { ErrorPage } from "../page/error";
import { ProfileContext } from "../state/profile";
import { tryInt } from "../utils/int";
import { useTranslation } from "react-i18next";

// Route-level code splitting & lazy loading
const HomeHubPage = lazy(() => import("../page/home-hub").then((m) => ({ default: m.HomeHubPage })));
const AboutPage = lazy(() => import("../page/about").then((m) => ({ default: m.AboutPage })));
const FeedsPage = lazy(() => import("../page/feeds").then((m) => ({ default: m.FeedsPage })));
const TimelinePage = lazy(() => import("../page/timeline").then((m) => ({ default: m.TimelinePage })));
const MomentsPage = lazy(() => import("../page/moments").then((m) => ({ default: m.MomentsPage })));
const FriendsPage = lazy(() => import("../page/friends").then((m) => ({ default: m.FriendsPage })));
const HashtagsPage = lazy(() => import("../page/hashtags").then((m) => ({ default: m.HashtagsPage })));
const HashtagPage = lazy(() => import("../page/hashtag").then((m) => ({ default: m.HashtagPage })));
const SearchPage = lazy(() => import("../page/search").then((m) => ({ default: m.SearchPage })));
const FeedPage = lazy(() => import("../page/feed").then((m) => ({ default: m.FeedPage })));
const LoginPage = lazy(() => import("../page/login").then((m) => ({ default: m.LoginPage })));
const ProfilePage = lazy(() => import("../page/profile").then((m) => ({ default: m.ProfilePage })));
const CallbackPage = lazy(() => import("../page/callback").then((m) => ({ default: m.CallbackPage })));

// Admin routes lazy loading (monaco editor, charts & management utilities decoupled)
const Settings = lazy(() => import("../page/settings").then((m) => ({ default: m.Settings })));
const AdminOpsHubPage = lazy(() => import("../page/admin-ops").then((m) => ({ default: m.AdminOpsHubPage })));
const AdminAIPage = lazy(() => import("../page/admin-ai").then((m) => ({ default: m.AdminAIPage })));
const QueueStatusPage = lazy(() => import("../page/queue-status").then((m) => ({ default: m.QueueStatusPage })));
const WritingPage = lazy(() => import("../page/writing").then((m) => ({ default: m.WritingPage })));
const AdminFilesPage = lazy(() => import("../page/admin-files").then((m) => ({ default: m.AdminFilesPage })));
const AdminDashboardPage = lazy(() => import("../page/admin-dashboard").then((m) => ({ default: m.AdminDashboardPage })));
const AdminOpenListPage = lazy(() => import("../page/admin-openlist").then((m) => ({ default: m.AdminOpenListPage })));
const AdminMusicPage = lazy(() => import("../page/admin-music").then((m) => ({ default: m.AdminMusicPage })));
const AdminTokensPage = lazy(() => import("../page/admin-tokens").then((m) => ({ default: m.AdminTokensPage })));
const AdminAccessPage = lazy(() => import("../page/admin-access").then((m) => ({ default: m.AdminAccessPage })));

const RESERVED_ALIAS_SEGMENTS = new Set([
  "api",
  "assets",
  "admin",
  "static",
  "cdn-cgi",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  "manifest.json",
  "rss.xml",
  "atom.xml",
  "feed.xml",
  "sw.js",
]);

function isValidFeedAlias(rawAlias: string | undefined): boolean {
  if (!rawAlias) return false;
  let decoded = rawAlias;
  try {
    decoded = decodeURIComponent(rawAlias);
  } catch (err) {
    console.warn("[routes] Invalid URL-encoded alias segment:", rawAlias, err);
    return false;
  }
  const trimmed = decoded.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") return false;
  const normalized = trimmed.toLowerCase();
  if (
    RESERVED_ALIAS_SEGMENTS.has(normalized) ||
    normalized.startsWith("api/") ||
    normalized.startsWith("assets/") ||
    normalized.startsWith("admin/")
  ) {
    return false;
  }
  if (/[\\/]/.test(trimmed)) return false;
  return true;
}

function RouteLoadingFallback() {
  return (
    <div className="flex flex-col items-center justify-center py-24 ani-show min-h-[300px]" role="status" aria-label="Loading page">
      <i className="ri-loader-4-line animate-spin text-3xl text-theme mb-3" />
    </div>
  );
}

function GalleryPageWithAuth() {
  const profile = useContext(ProfileContext);
  return <AdminFilesPage readOnly={!profile?.permission} />;
}

function HomeSwitchPage() {
  const siteConfig = useSiteConfig();
  return siteConfig.homepageMode === "articles" ? <FeedsPage /> : <HomeHubPage />;
}

export function AppRoutes() {
  const { t } = useTranslation();
  const profile = useContext(ProfileContext);
  const siteConfig = useSiteConfig();

  return (
    <Switch>
      <AppRoute path="/" hideFooter={siteConfig.homepageMode !== "articles"}>
        <HomeSwitchPage />
      </AppRoute>

      <AppRoute path="/articles">
        <FeedsPage />
      </AppRoute>

      <AppRoute path="/about">
        <AboutPage />
      </AppRoute>

      <AppRoute path="/timeline">
        <TimelinePage />
      </AppRoute>

      <AppRoute path="/moments">
        <MomentsPage />
      </AppRoute>

      <AppRoute path="/friends">
        <FriendsPage />
      </AppRoute>

      <AppRoute path="/hashtags">
        <HashtagsPage />
      </AppRoute>

      <AppRoute path="/hashtag/:name">
        {(params) => <HashtagPage name={params.name || ""} />}
      </AppRoute>

      <AppRoute path="/search/:keyword">
        {(params) => <SearchPage keyword={params.keyword || ""} />}
      </AppRoute>

      <AdminRoute path="/admin" requirePermission title="画廊概览" description="系统核心资产统计 · 边缘运行健康指标 · 常用业务快捷中枢">
        <AdminDashboardPage />
      </AdminRoute>

      <AdminRoute path="/admin/dashboard" requirePermission title="概览" description="系统核心资产统计 · 边缘运行健康指标 · 常用业务快捷中枢">
        <AdminDashboardPage />
      </AdminRoute>

      <AdminRoute path="/admin/openlist" requirePermission title="资源" description="OpenList 边缘存储目录索引挂载 · 支持网盘聚合与前台按需展示">
        <AdminOpenListPage />
      </AdminRoute>

      <AdminRoute path="/admin/music" requirePermission title="音廊电台" description="全站沉浸式音乐电台与 R2 云端资产中枢">
        <AdminMusicPage />
      </AdminRoute>

      <AdminRoute path="/admin/access" requirePermission title="内容加锁" description="文章隐私与特定内容保护 · 一键加锁与授权验证">
        <AdminAccessPage />
      </AdminRoute>

      <AdminRoute path="/admin/tokens" requirePermission title="图床口令" description="开放图床 API 上传口令与外部客户端接入凭证">
        <AdminTokensPage />
      </AdminRoute>

      <AdminRoute path="/admin/settings" requirePermission title="站点设置" description={t("admin.settings_description")}>
        <Settings />
      </AdminRoute>

      <AdminRoute path="/admin/tags" requirePermission title="标签整理" description="管理与重命名全站标签体系">
        <HashtagsPage embeddedInAdmin />
      </AdminRoute>

      <AdminRoute path="/admin/ops" requirePermission title="运维" description="系统健康巡检 · 离线增量数据回填 · SEO全网收录中枢">
        <AdminOpsHubPage />
      </AdminRoute>

      <AdminRoute path="/admin/health" requirePermission title="诊断" description={t("admin.health_description")}>
        <AdminOpsHubPage />
      </AdminRoute>

      <AdminRoute path="/admin/seo" requirePermission title="SEO" description="各大搜索引擎收录指南 · 自动化Sitemap与Robots检测 · Cloudflare IndexNow主动推送">
        <AdminOpsHubPage />
      </AdminRoute>

      <AdminRoute path="/admin/compat-tasks" requirePermission title="回填" description={t("admin.compat_tasks_description")}>
        <AdminOpsHubPage />
      </AdminRoute>

      <AdminRoute path="/admin/ai" requirePermission title="AI" description="配置大模型提供商与核心系统指令提示词">
        <AdminAIPage />
      </AdminRoute>

      <AdminRoute path="/admin/queue-status" requirePermission title="队列" description="Cloudflare 边缘分布式队列总线 · 实时探针指标 · 异步任务调度与错误自愈治理">
        <QueueStatusPage />
      </AdminRoute>

      <AdminRoute path="/admin/writing" requirePermission title="撰写" description={t("admin.writing_description")}>
        <Redirect to="/writing" />
      </AdminRoute>

      <AdminRoute path="/admin/writing/:id" requirePermission title="撰写" description={t("admin.writing_description")}>
        {({ id }) => <Redirect to={`/writing/${id}`} />}
      </AdminRoute>

      <Route path="/writing">
        {() => {
          if (profile === undefined) {
            return (
              <div className="flex flex-col items-center justify-center py-24 ani-show">
                <i className="ri-loader-4-line animate-spin text-3xl text-theme mb-3" />
              </div>
            );
          }
          if (!profile?.permission) {
            return <ErrorPage error={t("error.permission_denied")} />;
          }
          return (
            <div className="min-h-screen bg-canvas text-ink transition-colors">
              <Suspense fallback={<RouteLoadingFallback />}>
                <WritingPage />
              </Suspense>
            </div>
          );
        }}
      </Route>

      <Route path="/writing/:id">
        {({ id }) => {
          if (profile === undefined) {
            return (
              <div className="flex flex-col items-center justify-center py-24 ani-show">
                <i className="ri-loader-4-line animate-spin text-3xl text-theme mb-3" />
              </div>
            );
          }
          if (!profile?.permission) {
            return <ErrorPage error={t("error.permission_denied")} />;
          }
          return (
            <div className="min-h-screen bg-canvas text-ink transition-colors">
              <Suspense fallback={<RouteLoadingFallback />}>
                <WritingPage id={tryInt(0, id)} />
              </Suspense>
            </div>
          );
        }}
      </Route>

      <AdminRoute path="/admin/files" requirePermission title="图床画廊" description={t("admin_files.description")}>
        <AdminFilesPage readOnly={false} />
      </AdminRoute>

      <AppRoute path="/gallery">
        <GalleryPageWithAuth />
      </AppRoute>

      <AppRoute path="/music">
        <AdminMusicPage />
      </AppRoute>

      <AppRoute path="/callback">
        <CallbackPage />
      </AppRoute>

      <AppRoute path="/login">
        <LoginPage />
      </AppRoute>

      <AppRoute path="/profile">
        <ProfilePage />
      </AppRoute>

      <AppRoute path="/user/github">
        <TipsPage>
          <Tips value={t("error.api_url")} type="error" />
        </TipsPage>
      </AppRoute>

      <AppRoute path="/*/user/github">
        <TipsPage>
          <Tips value={t("error.api_url_slash")} type="error" />
        </TipsPage>
      </AppRoute>

      <AppRoute path="/user/github/callback">
        <TipsPage>
          <Tips value={t("error.github_callback")} type="error" />
        </TipsPage>
      </AppRoute>

      <AppRoute path="/api/*">
        <ErrorPage error={t("error.not_found")} />
      </AppRoute>

      <AppRoute path="/assets/*">
        <ErrorPage error={t("error.not_found")} />
      </AppRoute>

      <AppRoute path="/admin/*">
        <ErrorPage error={t("error.not_found")} />
      </AppRoute>

      <TocRoute path="/feed/:id">
        {(params, toc, cleanup) =>
          params.id && params.id.trim() ? (
            <FeedPage id={params.id} TOC={toc} clean={cleanup} />
          ) : (
            <ErrorPage error={t("error.not_found")} />
          )
        }
      </TocRoute>

      <TocRoute path="/:alias">
        {(params, toc, cleanup) =>
          isValidFeedAlias(params.alias) ? (
            <FeedPage id={params.alias!} TOC={toc} clean={cleanup} />
          ) : (
            <ErrorPage error={t("error.not_found")} />
          )
        }
      </TocRoute>

      <AppRoute>
        <ErrorPage error={t("error.not_found")} />
      </AppRoute>
    </Switch>
  );
}

function AppRoute({
  path,
  children,
  headerComponent,
  paddingClassName,
  requirePermission,
  hideFooter = false,
}: {
  path?: PathPattern;
  children: ReactNode | ((params: DefaultParams) => ReactNode);
  headerComponent?: ReactNode;
  paddingClassName?: string;
  requirePermission?: boolean;
  hideFooter?: boolean;
}) {
  const profile = useContext(ProfileContext);
  const { t } = useTranslation();

  return (
    <Route path={path}>
      {(params) => {
        if (requirePermission && profile === undefined) {
          return (
            <div className="flex flex-col items-center justify-center py-24 ani-show">
              <i className="ri-loader-4-line animate-spin text-3xl text-theme mb-3" />
            </div>
          );
        }

        if (requirePermission && !profile?.permission) {
          return <ErrorPage error={t("error.permission_denied")} />;
        }

        const resolvedContent = typeof children === "function" ? children(params) : children;

        return (
          <>
            <GlobalReadingProgress />
            <SidebarShell>
              {headerComponent ? (
                <div className="fixed top-3 right-3 z-40 lg:hidden">{headerComponent}</div>
              ) : null}
              <Padding className={paddingClassName}>
                <Suspense fallback={<RouteLoadingFallback />}>
                  {resolvedContent}
                </Suspense>
              </Padding>
              {!hideFooter ? <Footer /> : null}
            </SidebarShell>
          </>
        );
      }}
    </Route>
  );
}

function AdminRoute({
  path,
  children,
  requirePermission,
  title,
  description,
}: {
  path: PathPattern;
  children: ReactNode | ((params: DefaultParams) => ReactNode);
  requirePermission?: boolean;
  title: string;
  description: string;
}) {
  const profile = useContext(ProfileContext);
  const { t } = useTranslation();
  return (
    <Route path={path}>
      {(params) => {
        if (requirePermission && profile === undefined) {
          return (
            <AdminLayout title={title} description={description}>
              <div className="flex flex-col items-center justify-center py-24 ani-show">
                <i className="ri-loader-4-line animate-spin text-3xl text-theme mb-3" />
                <p className="text-sm text-ink-muted">
                  {t("loading") || "Loading..."}
                </p>
              </div>
            </AdminLayout>
          );
        }

        if (requirePermission && !profile?.permission) {
          return <ErrorPage error={t("error.permission_denied")} />;
        }

        const resolvedContent = typeof children === "function" ? children(params) : children;
        return (
          <AdminLayout title={title} description={description}>
            <Suspense fallback={<RouteLoadingFallback />}>
              {resolvedContent}
            </Suspense>
          </AdminLayout>
        );
      }}
    </Route>
  );
}

function TocRoute({
  path,
  children,
}: {
  path: PathPattern;
  children: (params: DefaultParams, toc: () => JSX.Element, cleanup: (id: string) => void) => ReactNode;
}) {
  const { TOC, cleanup } = useTableOfContents(".toc-content");

  return (
    <AppRoute path={path} headerComponent={TOCHeader({ TOC })} paddingClassName="w-full">
      {(params) => children(params, TOC, cleanup)}
    </AppRoute>
  );
}
