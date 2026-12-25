import { and, desc, eq, or } from "drizzle-orm";
import type { CacheImpl, DB } from "../core/hono-types";
import { feedHashtags, feeds, friends, hashtags, moments } from "../db/schema";
import { path_join } from "../utils/path";
import { isSafePublicUrl } from "../utils/security";

export const SEO_AUTO_PUSH_KEY = "seo.auto_push_enabled";
export const SEO_CANONICAL_URL_KEY = "seo.canonical_url";
export const SEO_INDEXNOW_KEY = "seo.indexnow_key";
export const SEO_BAIDU_SITE_KEY = "seo.baidu_site";
export const SEO_BAIDU_TOKEN_KEY = "seo.baidu_token";
export const SEO_LAST_PUSH_KEY = "seo.last_push_summary";
export const SEO_INDEXNOW_COOLDOWN_KEY = "seo.indexnow_cooldown_until";

export const WEBSUB_HUB_URL = "https://pubsubhubbub.appspot.com/";
export const INDEXNOW_ENDPOINTS = [
  "https://api.indexnow.org/indexnow",
  "https://www.bing.com/indexnow",
] as const;
export const INDEXNOW_ENDPOINT = INDEXNOW_ENDPOINTS[0];
export const BAIDU_PUSH_ENDPOINT = "http://data.zz.baidu.com/urls";

export interface SeoEngineResult {
  engine: "indexnow" | "websub" | "baidu";
  label: string;
  ok: boolean;
  skipped?: boolean;
  status: number;
  message: string;
  remain?: number;
  endpoint?: string;
  fallbackUrl?: string;
}

export interface SeoDiagnosticCheck {
  id: "frontend_url" | "sitemap" | "robots" | "rss" | "indexnow_key";
  label: string;
  ok: boolean;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface SeoDiagnosticsPayload {
  checkedAt: string;
  baseUrl: string;
  frontendUrlConfigured: boolean;
  hostMatchesFrontendUrl: boolean;
  indexnowCooldownUntil: string | null;
  checks: SeoDiagnosticCheck[];
  gscHints: string[];
}

export interface SeoPushSummary {
  timestamp: string;
  trigger: "auto" | "manual";
  mode: "recent" | "all";
  baseUrl: string;
  urlCount: number;
  sampleUrls: string[];
  engines: {
    indexnow: SeoEngineResult;
    websub: SeoEngineResult;
    baidu: SeoEngineResult;
  };
}

export interface SeoStatusPayload {
  baseUrl: string;
  canonicalUrl?: string;
  frontendUrlConfigured?: boolean;
  frontendUrlEnvConfigured?: boolean;
  isPublicHost: boolean;
  sitemapUrl: string;
  robotsUrl: string;
  rssUrl: string;
  indexableCount: number;
  indexnowKey: string;
  indexnowKeyUrl: string;
  autoPushEnabled: boolean;
  baiduSite: string;
  baiduTokenConfigured: boolean;
  indexnowCooldownUntil?: string | null;
  directBingPingUrl?: string;
  lastPush: SeoPushSummary | null;
}

/**
 * Normalizes a canonical domain input into a clean `https://host` origin (no trailing slash/path).
 */
export function normalizeSeoOrigin(raw?: string | null): string {
  const configured = typeof raw === "string" ? raw.trim() : "";
  if (!configured) return "";
  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(configured)
    ? configured
    : `https://${configured}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return withScheme.replace(/\/+$/, "");
  }
}

/**
 * Resolves configured canonical origin from `FRONTEND_URL` env or persistent `seo.canonical_url` config.
 */
export async function getConfiguredCanonicalOrigin(
  env: Env,
  serverConfig?: CacheImpl,
): Promise<{ origin: string; source: "env" | "config" | "none" }> {
  const envOrigin = normalizeSeoOrigin(env.FRONTEND_URL);
  if (envOrigin) {
    return { origin: envOrigin, source: "env" };
  }
  if (serverConfig) {
    const stored = await serverConfig.get(SEO_CANONICAL_URL_KEY);
    const configOrigin = normalizeSeoOrigin(typeof stored === "string" ? stored : String(stored || ""));
    if (configOrigin) {
      return { origin: configOrigin, source: "config" };
    }
  }
  return { origin: "", source: "none" };
}

/**
 * Resolves canonical site base URL from `FRONTEND_URL`, saved `seo.canonical_url`, or current request origin.
 */
export function resolveSeoBaseUrl(
  env: Env,
  requestUrl?: string,
  canonicalUrl?: string | null,
): string {
  const envOrigin = normalizeSeoOrigin(env.FRONTEND_URL);
  if (envOrigin) {
    return envOrigin;
  }
  const savedOrigin = normalizeSeoOrigin(canonicalUrl);
  if (savedOrigin) {
    return savedOrigin;
  }
  if (requestUrl) {
    try {
      return new URL(requestUrl).origin;
    } catch {
      return "";
    }
  }
  return "";
}

/**
 * Checks whether a resolved base URL is a genuine public HTTP(S) origin safe for external SEO submission.
 */
export function isPublicIndexableBaseUrl(baseUrl?: string | null): boolean {
  if (!baseUrl) return false;
  if (!isSafePublicUrl(baseUrl)) return false;
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function generateCryptoHexKey(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Reads or cryptographically provisions a persistent IndexNow verification key in serverConfig.
 */
export async function ensureIndexNowKey(
  serverConfig: CacheImpl,
  forceRegenerate = false,
): Promise<string> {
  if (!forceRegenerate) {
    const existing = String((await serverConfig.get(SEO_INDEXNOW_KEY)) || "").trim();
    if (/^[a-f0-9]{16,64}$/i.test(existing)) {
      return existing;
    }
  }

  const nextKey = generateCryptoHexKey(16);
  await serverConfig.set(SEO_INDEXNOW_KEY, nextKey, true);
  return nextKey;
}

/**
 * Collects canonical indexable URLs matching sitemap.xml exposure rules.
 */
export async function collectIndexableSiteUrls(
  env: Env,
  db: DB,
  requestUrl?: string,
  maxUrls = 500,
  canonicalUrl?: string | null,
): Promise<{
  baseUrl: string;
  urls: string[];
  feedRows: Array<{ id: number; alias: string | null; updatedAt: Date | null }>;
  momentUpdatedAt?: Date | null;
  friendUpdatedAt?: Date | null;
  hashtagRows: Array<{ name: string; updatedAt: Date | null }>;
}> {
  const baseUrl = resolveSeoBaseUrl(env, requestUrl, canonicalUrl);
  const [feedRows, momentRows, friendRows, hashtagRows] = await Promise.all([
    db
      .select({ id: feeds.id, alias: feeds.alias, updatedAt: feeds.updatedAt })
      .from(feeds)
      .where(and(eq(feeds.draft, 0), or(eq(feeds.listed, 1), eq(feeds.alias, "about"))))
      .orderBy(desc(feeds.updatedAt)),
    db
      .select({ updatedAt: moments.updatedAt })
      .from(moments)
      .orderBy(desc(moments.updatedAt))
      .limit(1),
    db
      .select({ updatedAt: friends.updatedAt })
      .from(friends)
      .orderBy(desc(friends.updatedAt))
      .limit(1),
    db
      .selectDistinct({ name: hashtags.name, updatedAt: hashtags.updatedAt })
      .from(hashtags)
      .innerJoin(feedHashtags, eq(feedHashtags.hashtagId, hashtags.id))
      .innerJoin(feeds, eq(feedHashtags.feedId, feeds.id))
      .where(and(eq(feeds.draft, 0), or(eq(feeds.listed, 1), eq(feeds.alias, "about")))),
  ]);

  const seen = new Set<string>();
  const urls: string[] = [];
  const pushUrl = (path: string) => {
    if (!baseUrl || urls.length >= maxUrls) return;
    const full = path === "/" ? baseUrl : `${baseUrl}${path}`;
    if (!seen.has(full)) {
      seen.add(full);
      urls.push(full);
    }
  };

  pushUrl("/");
  pushUrl("/timeline");
  pushUrl("/moments");
  pushUrl("/friends");
  pushUrl("/hashtags");

  for (const feed of feedRows) {
    pushUrl(feed.alias ? `/${encodeURIComponent(feed.alias)}` : `/feed/${feed.id}`);
  }
  for (const tag of hashtagRows) {
    pushUrl(`/hashtag/${encodeURIComponent(tag.name)}`);
  }

  return {
    baseUrl,
    urls,
    feedRows,
    momentUpdatedAt: momentRows[0]?.updatedAt,
    friendUpdatedAt: friendRows[0]?.updatedAt,
    hashtagRows,
  };
}

/**
 * Invalidates pre-generated sitemap and RSS/Atom feed cache artifacts in object storage when posts change.
 */
export async function invalidateSitemapAndRssCache(env: Env): Promise<void> {
  if (!env?.R2_BUCKET || typeof env.R2_BUCKET.delete !== "function") {
    return;
  }
  const folder = env.S3_CACHE_FOLDER || "cache/";
  const keys = [
    path_join(folder, "sitemap.xml"),
    path_join(folder, "rss.xml"),
    path_join(folder, "atom.xml"),
    path_join(folder, "rss.json"),
  ];
  try {
    await env.R2_BUCKET.delete(keys);
  } catch (err) {
    console.warn(
      "[seo] Failed to invalidate sitemap/RSS cache objects:",
      err instanceof Error ? err.message : String(err),
    );
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 4500,
): Promise<Response> {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(tid);
  }
}

function parseStoredLastPush(raw: unknown): SeoPushSummary | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as SeoPushSummary;
    if (parsed && parsed.timestamp && parsed.engines) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function parseRetryAfterSeconds(headerVal: string | null): number {
  const DEFAULT_COOLDOWN_SECONDS = 600;
  const MAX_COOLDOWN_SECONDS = 3600;
  if (!headerVal) return DEFAULT_COOLDOWN_SECONDS;
  const numeric = Number(headerVal.trim());
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(MAX_COOLDOWN_SECONDS, Math.max(60, Math.ceil(numeric)));
  }
  const targetMs = Date.parse(headerVal);
  if (Number.isFinite(targetMs)) {
    const deltaSec = Math.ceil((targetMs - Date.now()) / 1000);
    if (deltaSec > 0) {
      return Math.min(MAX_COOLDOWN_SECONDS, Math.max(60, deltaSec));
    }
  }
  return DEFAULT_COOLDOWN_SECONDS;
}

function buildDirectBingPingUrl(baseUrl: string, indexnowKey: string): string {
  if (!baseUrl || !indexnowKey) return "";
  return `https://www.bing.com/indexnow?url=${encodeURIComponent(baseUrl)}&key=${encodeURIComponent(indexnowKey)}`;
}

/**
 * Reads current SEO status, keys, and latest push telemetry for AdminOpsHub.
 */
export async function buildSeoStatusPayload(
  env: Env,
  db: DB,
  serverConfig: CacheImpl,
  requestUrl?: string,
): Promise<SeoStatusPayload> {
  const [
    indexnowKey,
    autoPushRaw,
    canonicalUrlRaw,
    baiduSiteRaw,
    baiduTokenRaw,
    lastPushRaw,
    cooldownRaw,
  ] = await Promise.all([
    ensureIndexNowKey(serverConfig, false),
    serverConfig.getOrDefault<unknown>(SEO_AUTO_PUSH_KEY, true),
    serverConfig.get(SEO_CANONICAL_URL_KEY),
    serverConfig.get(SEO_BAIDU_SITE_KEY),
    serverConfig.get(SEO_BAIDU_TOKEN_KEY),
    serverConfig.get(SEO_LAST_PUSH_KEY),
    serverConfig.get(SEO_INDEXNOW_COOLDOWN_KEY),
  ]);

  const canonicalUrl = normalizeSeoOrigin(typeof canonicalUrlRaw === "string" ? canonicalUrlRaw : String(canonicalUrlRaw || ""));
  const envConfigured = Boolean(normalizeSeoOrigin(env.FRONTEND_URL));
  const indexable = await collectIndexableSiteUrls(env, db, requestUrl, 500, canonicalUrl);
  const baseUrl = indexable.baseUrl;
  const isPublic = isPublicIndexableBaseUrl(baseUrl);
  const autoPushEnabled = autoPushRaw !== false && autoPushRaw !== "false";
  const cooldownMs = Number(cooldownRaw || 0);
  const indexnowCooldownUntil =
    Number.isFinite(cooldownMs) && cooldownMs > Date.now()
      ? new Date(cooldownMs).toISOString()
      : null;

  return {
    baseUrl,
    canonicalUrl,
    frontendUrlConfigured: envConfigured || Boolean(canonicalUrl),
    frontendUrlEnvConfigured: envConfigured,
    isPublicHost: isPublic,
    sitemapUrl: baseUrl ? `${baseUrl}/sitemap.xml` : "/sitemap.xml",
    robotsUrl: baseUrl ? `${baseUrl}/robots.txt` : "/robots.txt",
    rssUrl: baseUrl ? `${baseUrl}/rss.xml` : "/rss.xml",
    indexableCount: indexable.urls.length,
    indexnowKey,
    indexnowKeyUrl: baseUrl ? `${baseUrl}/${indexnowKey}.txt` : `/${indexnowKey}.txt`,
    autoPushEnabled,
    // 未配置百度站点时不预设站点域名，避免浏览器密码管理器将其误判为登录表单自动填充密码
    baiduSite: String(baiduSiteRaw || "").trim(),
    baiduTokenConfigured: Boolean(String(baiduTokenRaw || "").trim()),
    indexnowCooldownUntil,
    directBingPingUrl: isPublic ? buildDirectBingPingUrl(baseUrl, indexnowKey) : "",
    lastPush: parseStoredLastPush(lastPushRaw),
  };
}

/**
 * Executes multi-engine SEO URL notification across IndexNow (Bing/Yandex/Naver),
 * Google WebSub RSS Hub, and optional Baidu Webmaster Push API.
 */
export async function executeSeoPush(params: {
  env: Env;
  db: DB;
  serverConfig: CacheImpl;
  trigger: "auto" | "manual";
  mode?: "recent" | "all";
  urls?: string[];
  requestUrl?: string;
}): Promise<SeoPushSummary> {
  const { env, db, serverConfig, trigger, requestUrl } = params;
  const mode: "recent" | "all" = params.mode === "recent" ? "recent" : "all";
  const canonicalRaw = await serverConfig.get(SEO_CANONICAL_URL_KEY);
  const canonicalUrl = normalizeSeoOrigin(typeof canonicalRaw === "string" ? canonicalRaw : String(canonicalRaw || ""));
  const collected = await collectIndexableSiteUrls(env, db, requestUrl, 500, canonicalUrl);
  const baseUrl = collected.baseUrl;
  const isPublic = isPublicIndexableBaseUrl(baseUrl);

  const candidateUrls =
    Array.isArray(params.urls) && params.urls.length > 0
      ? params.urls.filter((u) => typeof u === "string" && u.trim().length > 0)
      : mode === "recent"
      ? collected.urls.slice(0, 20)
      : collected.urls;

  const uniqueUrls = Array.from(new Set(candidateUrls)).slice(0, 500);
  const indexnowKey = await ensureIndexNowKey(serverConfig, false);
  const baiduToken = String((await serverConfig.get(SEO_BAIDU_TOKEN_KEY)) || "").trim();
  const baiduSite = String((await serverConfig.get(SEO_BAIDU_SITE_KEY)) || baseUrl || "").trim();

  if (!isPublic) {
    const summary: SeoPushSummary = {
      timestamp: new Date().toISOString(),
      trigger,
      mode,
      baseUrl: baseUrl || "localhost",
      urlCount: uniqueUrls.length,
      sampleUrls: uniqueUrls.slice(0, 5),
      engines: {
        indexnow: {
          engine: "indexnow",
          label: "Bing / IndexNow",
          ok: false,
          skipped: true,
          status: 0,
          message: "本地预览或非公网域名不触发外部引擎推送",
        },
        websub: {
          engine: "websub",
          label: "Google WebSub",
          ok: false,
          skipped: true,
          status: 0,
          message: "本地预览或非公网域名不触发外部引擎推送",
        },
        baidu: {
          engine: "baidu",
          label: "百度搜索",
          ok: false,
          skipped: true,
          status: 0,
          message: baiduToken ? "本地预览不触发百度推送" : "未配置百度推送 Token（可选）",
        },
      },
    };
    await serverConfig.set(SEO_LAST_PUSH_KEY, JSON.stringify(summary), true);
    return summary;
  }

  const parsedHost = new URL(baseUrl).host;
  const rssUrl = `${baseUrl}/rss.xml`;
  const keyLocation = `${baseUrl}/${indexnowKey}.txt`;
  const directBingPingUrl = buildDirectBingPingUrl(baseUrl, indexnowKey);
  const cooldownUntilMs = Number((await serverConfig.get(SEO_INDEXNOW_COOLDOWN_KEY)) || 0);

  const indexnowPromise: Promise<SeoEngineResult> = (async () => {
    if (
      trigger === "auto" &&
      Number.isFinite(cooldownUntilMs) &&
      cooldownUntilMs > Date.now()
    ) {
      return {
        engine: "indexnow",
        label: "Bing / IndexNow",
        ok: false,
        skipped: true,
        status: 429,
        fallbackUrl: directBingPingUrl,
        message: "Cloudflare 出口 IP 限流冷却中（暂跳过自动推送），可直接点击「本机直 Ping」提交",
      };
    }

    const payload = JSON.stringify({
      host: parsedHost,
      key: indexnowKey,
      keyLocation,
      urlList: uniqueUrls,
    });

    let lastStatus = 0;
    let lastBodyText = "";
    let lastEndpoint: string = INDEXNOW_ENDPOINTS[0];
    let maxRetrySeconds = 0;

    for (let i = 0; i < INDEXNOW_ENDPOINTS.length; i += 1) {
      const endpoint = INDEXNOW_ENDPOINTS[i];
      lastEndpoint = endpoint;
      try {
        const res = await fetchWithTimeout(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": "Rin-SEO-Notifier/1.0",
          },
          body: payload,
        });

        const ok = res.status === 200 || res.status === 202;
        if (ok) {
          if (cooldownUntilMs > 0) {
            await serverConfig.set(SEO_INDEXNOW_COOLDOWN_KEY, "", false);
          }
          return {
            engine: "indexnow",
            label: "Bing / IndexNow",
            ok: true,
            status: res.status,
            endpoint,
            message:
              i === 0
                ? `已送达 IndexNow（覆盖 Bing / Yandex / Naver，${uniqueUrls.length} 条）`
                : `api.indexnow.org 限流，已自动切换 Bing 官方直连接口送达（${uniqueUrls.length} 条）`,
          };
        }

        lastStatus = res.status;
        lastBodyText = (await res.text().catch(() => "")).slice(0, 120);
        if (res.status === 429) {
          maxRetrySeconds = Math.max(
            maxRetrySeconds,
            parseRetryAfterSeconds(res.headers.get("Retry-After")),
          );
        }

        const shouldTryFallbackEndpoint =
          i < INDEXNOW_ENDPOINTS.length - 1 &&
          (res.status === 429 || res.status === 403 || res.status >= 500);
        if (shouldTryFallbackEndpoint) {
          continue;
        }
        break;
      } catch (err) {
        lastStatus = 0;
        lastBodyText = err instanceof Error ? err.message : "网络请求失败";
        if (i < INDEXNOW_ENDPOINTS.length - 1) {
          continue;
        }
      }
    }

    if (lastStatus === 429) {
      const cooldownSec = maxRetrySeconds || 600;
      await serverConfig.set(
        SEO_INDEXNOW_COOLDOWN_KEY,
        String(Date.now() + cooldownSec * 1000),
        true,
      );
      return {
        engine: "indexnow",
        label: "Bing / IndexNow",
        ok: false,
        status: 429,
        endpoint: lastEndpoint,
        fallbackUrl: directBingPingUrl,
        message: `Cloudflare 共享出口 IP 触发 IndexNow/Bing 限流 (429，冷却 ${Math.round(cooldownSec / 60)} 分钟)，可点右侧「本机直 Ping」绕过`,
      };
    }

    return {
      engine: "indexnow",
      label: "Bing / IndexNow",
      ok: false,
      status: lastStatus,
      endpoint: lastEndpoint,
      fallbackUrl: directBingPingUrl,
      message:
        lastStatus > 0
          ? `HTTP ${lastStatus}${lastBodyText ? `: ${lastBodyText}` : ""}`
          : lastBodyText || "网络请求失败",
    };
  })();

  const websubPromise: Promise<SeoEngineResult> = (async () => {
    try {
      const formBody = new URLSearchParams({
        "hub.mode": "publish",
        "hub.url": rssUrl,
      }).toString();
      const res = await fetchWithTimeout(WEBSUB_HUB_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formBody,
      });
      const ok = res.status >= 200 && res.status < 300;
      return {
        engine: "websub",
        label: "Google WebSub",
        ok,
        status: res.status,
        message: ok
          ? "已向 Google WebSub 枢纽广播 RSS 变更信号"
          : `HTTP ${res.status}（请在 GSC 完成一次 Sitemap 绑定）`,
      };
    } catch (err) {
      return {
        engine: "websub",
        label: "Google WebSub",
        ok: false,
        status: 0,
        message: err instanceof Error ? err.message : "WebSub 通知失败",
      };
    }
  })();

  const baiduPromise: Promise<SeoEngineResult> = (async () => {
    if (!baiduToken) {
      return {
        engine: "baidu",
        label: "百度搜索",
        ok: false,
        skipped: true,
        status: 0,
        message: "未配置百度推送 Token（可选）",
      };
    }
    try {
      const siteParam = baiduSite || baseUrl;
      const endpoint = `${BAIDU_PUSH_ENDPOINT}?site=${encodeURIComponent(siteParam)}&token=${encodeURIComponent(baiduToken)}`;
      const res = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: uniqueUrls.join("\n"),
      });
      const json = (await res.json().catch(() => null)) as {
        success?: number;
        remain?: number;
        message?: string;
      } | null;
      const ok = res.ok && typeof json?.success === "number";
      return {
        engine: "baidu",
        label: "百度搜索",
        ok,
        status: res.status,
        remain: json?.remain,
        message: ok
          ? `成功推送 ${json?.success ?? 0} 条，今日剩余配额 ${json?.remain ?? "-"}`
          : json?.message || `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        engine: "baidu",
        label: "百度搜索",
        ok: false,
        status: 0,
        message: err instanceof Error ? err.message : "百度推送请求失败",
      };
    }
  })();

  const [indexnow, websub, baidu] = await Promise.all([
    indexnowPromise,
    websubPromise,
    baiduPromise,
  ]);

  const summary: SeoPushSummary = {
    timestamp: new Date().toISOString(),
    trigger,
    mode,
    baseUrl,
    urlCount: uniqueUrls.length,
    sampleUrls: uniqueUrls.slice(0, 5),
    engines: { indexnow, websub, baidu },
  };

  await serverConfig.set(SEO_LAST_PUSH_KEY, JSON.stringify(summary), true);
  return summary;
}

/**
 * Fires automatic SEO cache invalidation + incremental URL notification when a public article changes.
 */
export async function triggerFeedPublishSeoSync(params: {
  env: Env;
  db: DB;
  serverConfig: CacheImpl;
  feedId: number;
  alias?: string | null;
  requestUrl?: string;
}): Promise<void> {
  const { env, db, serverConfig, feedId, alias, requestUrl } = params;
  await invalidateSitemapAndRssCache(env);

  const canonicalRaw = await serverConfig.get(SEO_CANONICAL_URL_KEY);
  const canonicalUrl = normalizeSeoOrigin(typeof canonicalRaw === "string" ? canonicalRaw : String(canonicalRaw || ""));
  const baseUrl = resolveSeoBaseUrl(env, requestUrl, canonicalUrl);
  if (!isPublicIndexableBaseUrl(baseUrl)) {
    return;
  }

  const autoPushRaw = await serverConfig.getOrDefault<unknown>(SEO_AUTO_PUSH_KEY, true);
  if (autoPushRaw === false || autoPushRaw === "false") {
    return;
  }

  const articleUrl = alias
    ? `${baseUrl}/${encodeURIComponent(alias)}`
    : `${baseUrl}/feed/${feedId}`;

  await executeSeoPush({
    env,
    db,
    serverConfig,
    trigger: "auto",
    mode: "recent",
    urls: [articleUrl, baseUrl, `${baseUrl}/timeline`],
    requestUrl,
  });
}

/**
 * Runs deterministic server-side diagnostics for sitemap/robots/rss/IndexNow & GSC reachability hints.
 */
export async function runSeoDiagnostics(params: {
  env: Env;
  db: DB;
  serverConfig: CacheImpl;
  requestUrl?: string;
}): Promise<SeoDiagnosticsPayload> {
  const { env, db, serverConfig, requestUrl } = params;
  const canonicalRaw = await serverConfig.get(SEO_CANONICAL_URL_KEY);
  const canonicalUrl = normalizeSeoOrigin(typeof canonicalRaw === "string" ? canonicalRaw : String(canonicalRaw || ""));
  const envConfigured = Boolean(normalizeSeoOrigin(env.FRONTEND_URL));
  const collected = await collectIndexableSiteUrls(env, db, requestUrl, 500, canonicalUrl);
  const baseUrl = collected.baseUrl;
  const isPublic = isPublicIndexableBaseUrl(baseUrl);
  const indexnowKey = await ensureIndexNowKey(serverConfig, false);
  const cooldownRaw = await serverConfig.get(SEO_INDEXNOW_COOLDOWN_KEY);
  const cooldownMs = Number(cooldownRaw || 0);
  const indexnowCooldownUntil =
    Number.isFinite(cooldownMs) && cooldownMs > Date.now()
      ? new Date(cooldownMs).toISOString()
      : null;

  const frontendUrlConfigured = envConfigured || Boolean(canonicalUrl);
  let reqOrigin = "";
  if (requestUrl) {
    try {
      reqOrigin = new URL(requestUrl).origin;
    } catch {
      reqOrigin = "";
    }
  }
  const hostMatchesFrontendUrl = !frontendUrlConfigured || !reqOrigin || reqOrigin === baseUrl;

  const checks: SeoDiagnosticCheck[] = [
    {
      id: "frontend_url",
      label: "规范域名与环境变量",
      ok: frontendUrlConfigured && hostMatchesFrontendUrl && isPublic,
      status:
        !isPublic
          ? "warn"
          : !frontendUrlConfigured || !hostMatchesFrontendUrl
          ? "warn"
          : "pass",
      detail: !isPublic
        ? `当前站点地址 (${baseUrl || "未解析"}) 非公网 HTTPS 域名，搜索引擎无法抓取`
        : !frontendUrlConfigured
        ? `未显式配置 FRONTEND_URL 或规范域名（当前回退为 ${baseUrl}），Cron 预缓存将跳过；可在下方设置「规范站点域名」或于 GitHub Variables 添加 FRONTEND_URL`
        : !hostMatchesFrontendUrl
        ? `当前访问来源 (${reqOrigin}) 与规范域名 (${baseUrl}) 不一致，GSC 请按规范域名提交`
        : envConfigured
        ? `FRONTEND_URL 已对齐当前公网 HTTPS 源站 (${baseUrl})`
        : `已通过站点配置绑定规范域名 (${baseUrl})，Cron 预缓存与 GSC 前缀已就绪（如需覆盖 OAuth 跨域回调，可再于 GitHub Variables 添加 FRONTEND_URL）`,
    },
    {
      id: "sitemap",
      label: "Sitemap 站点地图链路",
      ok: isPublic && collected.urls.length > 0,
      status: !isPublic || collected.urls.length === 0 ? "warn" : "pass",
      detail:
        collected.urls.length > 0
          ? `已就绪 ${collected.urls.length} 条去重规范 URL（${baseUrl ? `${baseUrl}/sitemap.xml` : "/sitemap.xml"}），已跳过静态 fallback 直连边缘函数`
          : "当前无可索引 URL（至少存在首页等基础路径才会收录）",
    },
    {
      id: "robots",
      label: "Robots.txt 放行规则",
      ok: Boolean(baseUrl),
      status: baseUrl ? "pass" : "warn",
      detail: baseUrl
        ? `允许全站公开路径抓取，已宣言 Sitemap: ${baseUrl}/sitemap.xml`
        : "缺少站点 Base URL，无法声明完整 Sitemap 地址",
    },
    {
      id: "rss",
      label: "RSS & Google WebSub 枢纽",
      ok: collected.feedRows.length > 0,
      status: collected.feedRows.length > 0 ? "pass" : "warn",
      detail:
        collected.feedRows.length > 0
          ? `/rss.xml 含 ${collected.feedRows.length} 篇公开文章并嵌入 WebSub Hub，GSC 无法抓取 sitemap.xml 时也可暂代提交 /rss.xml`
          : "尚无已发布的公开列表文章，发布后 RSS 与 WebSub 将自动携带更新信号",
    },
    {
      id: "indexnow_key",
      label: "IndexNow 密钥文件路由",
      ok: /^[a-f0-9]{16,64}$/i.test(indexnowKey) && !indexnowCooldownUntil,
      status: indexnowCooldownUntil ? "warn" : "pass",
      detail: indexnowCooldownUntil
        ? `密钥路由 /${indexnowKey}.txt 已直通 Hono 响应 text/plain；当前 Cloudflare 出口处于 429 冷却期（至 ${new Date(indexnowCooldownUntil).toLocaleTimeString()}），可先用本机直 Ping`
        : `已动态托管 /${indexnowKey}.txt（text/plain 纯文本直通，不被 SPA HTML 拦截）`,
    },
  ];

  const gscHints = [
    "若 Google Search Console 提示「无法抓取」，首选检查 Cloudflare 控制台「安全性 → 机器人（Bot Fight Mode / 超级机器人对抗）」或「WAF 质询」是否误拦截了 Googlebot。",
    "在 GSC 确认资源属性前缀（https:// 域名，无多余 www/http 跳转）与站点完全一致，并在「网址检查」点击「实时测试网址」检查 /sitemap.xml 是否返回 200 XML（而非 Cloudflare 人机验证页）。",
    "若 GSC 因早期失败缓存了「无法抓取」，可先在 GSC 删除旧记录后重新提交 /sitemap.xml，或先提交 /rss.xml 作为临时站点地图。",
    "当 GSC 显示无法抓取时：Bing / Yandex (IndexNow) 与百度推送依然独立生效；Google WebSub 虽会正常发信号，但仍依赖 Cloudflare 不拦截 Googlebot 回访。",
  ];

  return {
    checkedAt: new Date().toISOString(),
    baseUrl,
    frontendUrlConfigured,
    hostMatchesFrontendUrl,
    indexnowCooldownUntil,
    checks,
    gscHints,
  };
}
