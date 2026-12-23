import type { ReactNode } from "react";
import { lazy, Suspense, useContext, useEffect, useRef } from "react";
import type { DefaultParams, PathPattern } from "wouter";
import { Redirect, Route, Switch, useLocation } from "wouter";
import Footer from "../components/footer";
import { Padding } from "../components/padding";
import { SidebarShell } from "../components/sidebar-nav";
import { GlobalReadingProgress } from "../components/global-reading-progress";
import { Tips, TipsPage } from "../components/tips";
import { TOCHeader } from "../components/toc-header";
import type { WorkbenchSectionId } from "../components/workbench";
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

// Dedicated full-screen / media pages (admin settings consolidated into unified Floating Workbench)
const WritingPage = lazy(() => import("../page/writing").then((m) => ({ default: m.WritingPage })));
const AdminFilesPage = lazy(() => import("../page/admin-files").then((m) => ({ default: m.AdminFilesPage })));
const AdminMusicPage = lazy(() => import("../page/admin-music").then((m) => ({ default: m.AdminMusicPage })));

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

function WorkbenchRedirectRoute({
  section,
  subTab,
}: {
  section: WorkbenchSectionId;
  subTab?: string;
}) {
  const profile = useContext(ProfileContext);
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const dispatchedRef = useRef(false);

  useEffect(() => {
    if (!profile?.permission || dispatchedRef.current) return;
    dispatchedRef.current = true;
    setLocation("/", { replace: true });
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("rin:open-workbench", {
          detail: subTab ? { section, subTab } : { section },
        })
      );
    }, 50);
  }, [profile?.permission, section, subTab, setLocation]);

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
    <div className="flex flex-col items-center justify-center py-24 ani-show">
      <i className="ri-loader-4-line animate-spin text-3xl text-theme mb-3" />
    </div>
  );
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

      <AppRoute path="/hashtags" hideFooter>
        <HashtagsPage />
      </AppRoute>

      <AppRoute path="/hashtag/:name">
        {(params) => <HashtagPage name={params.name || ""} />}
      </AppRoute>

      <AppRoute path="/search/:keyword">
        {(params) => <SearchPage keyword={params.keyword || ""} />}
      </AppRoute>

      {/* Unified Floating macOS Workbench routes — eliminates dual backend UX */}
      <Route path="/admin">
        {() => <WorkbenchRedirectRoute section="dashboard" />}
      </Route>

      <Route path="/admin/dashboard">
        {() => <WorkbenchRedirectRoute section="dashboard" />}
      </Route>

      <Route path="/admin/settings">
        {() => <WorkbenchRedirectRoute section="site" />}
      </Route>

      <Route path="/admin/ai">
        {() => <WorkbenchRedirectRoute section="ai" />}
      </Route>

      <Route path="/admin/access">
        {() => <WorkbenchRedirectRoute section="security" subTab="access" />}
      </Route>

      <Route path="/admin/tokens">
        {() => <WorkbenchRedirectRoute section="security" subTab="tokens" />}
      </Route>

      <Route path="/admin/openlist">
        {() => <WorkbenchRedirectRoute section="openlist" />}
      </Route>

      <Route path="/admin/ops">
        {() => <WorkbenchRedirectRoute section="ops" subTab="health" />}
      </Route>

      <Route path="/admin/health">
        {() => <WorkbenchRedirectRoute section="ops" subTab="health" />}
      </Route>

      <Route path="/admin/seo">
        {() => <WorkbenchRedirectRoute section="ops" subTab="health" />}
      </Route>

      <Route path="/admin/compat-tasks">
        {() => <WorkbenchRedirectRoute section="ops" subTab="health" />}
      </Route>

      <Route path="/admin/queue-status">
        {() => <WorkbenchRedirectRoute section="ops" subTab="queue" />}
      </Route>

      <Route path="/admin/files">
        {() => <Redirect to="/gallery" />}
      </Route>

      <Route path="/admin/music">
        {() => <Redirect to="/music" />}
      </Route>

      <Route path="/admin/tags">
        {() => <Redirect to="/hashtags" />}
      </Route>

      <Route path="/admin/writing">
        {() => <Redirect to="/writing" />}
      </Route>

      <Route path="/admin/writing/:id">
        {({ id }) => <Redirect to={`/writing/${id}`} />}
      </Route>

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
