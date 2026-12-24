import { and, desc, eq, or } from "drizzle-orm";
import type { CacheImpl, DB } from "../core/hono-types";
import { feedHashtags, feeds, friends, hashtags, moments } from "../db/schema";
import { path_join } from "../utils/path";
import { isSafePublicUrl } from "../utils/security";

export const SEO_AUTO_PUSH_KEY = "seo.auto_push_enabled";
export const SEO_INDEXNOW_KEY = "seo.indexnow_key";
export const SEO_BAIDU_SITE_KEY = "seo.baidu_site";
export const SEO_BAIDU_TOKEN_KEY = "seo.baidu_token";
export const SEO_LAST_PUSH_KEY = "seo.last_push_summary";

export const WEBSUB_HUB_URL = "https://pubsubhubbub.appspot.com/";
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const BAIDU_PUSH_ENDPOINT = "http://data.zz.baidu.com/urls";

export interface SeoEngineResult {
  engine: "indexnow" | "websub" | "baidu";
  label: string;
  ok: boolean;
  skipped?: boolean;
  status: number;
  message: string;
  remain?: number;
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
  lastPush: SeoPushSummary | null;
}

/**
 * Resolves canonical site base URL from `FRONTEND_URL` or current request origin.
 */
export function resolveSeoBaseUrl(env: Env, requestUrl?: string): string {
  if (env.FRONTEND_URL?.trim()) {
    return env.FRONTEND_URL.trim().replace(/\/+$/, "");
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
): Promise<{
  baseUrl: string;
  urls: string[];
  feedRows: Array<{ id: number; alias: string | null; updatedAt: Date | null }>;
  momentUpdatedAt?: Date | null;
  friendUpdatedAt?: Date | null;
  hashtagRows: Array<{ name: string; updatedAt: Date | null }>;
}> {
  const baseUrl = resolveSeoBaseUrl(env, requestUrl);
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

/**
 * Reads current SEO status, keys, and latest push telemetry for AdminOpsHub.
 */
export async function buildSeoStatusPayload(
  env: Env,
  db: DB,
  serverConfig: CacheImpl,
  requestUrl?: string,
): Promise<SeoStatusPayload> {
  const [indexnowKey, autoPushRaw, baiduSiteRaw, baiduTokenRaw, lastPushRaw, indexable] =
    await Promise.all([
      ensureIndexNowKey(serverConfig, false),
      serverConfig.getOrDefault<unknown>(SEO_AUTO_PUSH_KEY, true),
      serverConfig.get(SEO_BAIDU_SITE_KEY),
      serverConfig.get(SEO_BAIDU_TOKEN_KEY),
      serverConfig.get(SEO_LAST_PUSH_KEY),
      collectIndexableSiteUrls(env, db, requestUrl, 500),
    ]);

  const baseUrl = indexable.baseUrl;
  const autoPushEnabled = autoPushRaw !== false && autoPushRaw !== "false";

  return {
    baseUrl,
    isPublicHost: isPublicIndexableBaseUrl(baseUrl),
    sitemapUrl: baseUrl ? `${baseUrl}/sitemap.xml` : "/sitemap.xml",
    robotsUrl: baseUrl ? `${baseUrl}/robots.txt` : "/robots.txt",
    rssUrl: baseUrl ? `${baseUrl}/rss.xml` : "/rss.xml",
    indexableCount: indexable.urls.length,
    indexnowKey,
    indexnowKeyUrl: baseUrl ? `${baseUrl}/${indexnowKey}.txt` : `/${indexnowKey}.txt`,
    autoPushEnabled,
    baiduSite: String(baiduSiteRaw || baseUrl || "").trim(),
    baiduTokenConfigured: Boolean(String(baiduTokenRaw || "").trim()),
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
  const collected = await collectIndexableSiteUrls(env, db, requestUrl, 500);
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

  const indexnowPromise: Promise<SeoEngineResult> = (async () => {
    try {
      const res = await fetchWithTimeout(INDEXNOW_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          host: parsedHost,
          key: indexnowKey,
          keyLocation,
          urlList: uniqueUrls,
        }),
      });
      const ok = res.status === 200 || res.status === 202;
      const bodyText = ok ? "" : (await res.text().catch(() => "")).slice(0, 120);
      return {
        engine: "indexnow",
        label: "Bing / IndexNow",
        ok,
        status: res.status,
        message: ok
          ? `已送达 IndexNow（覆盖 Bing / Yandex / Naver，${uniqueUrls.length} 条）`
          : `HTTP ${res.status}${bodyText ? `: ${bodyText}` : ""}`,
      };
    } catch (err) {
      return {
        engine: "indexnow",
        label: "Bing / IndexNow",
        ok: false,
        status: 0,
        message: err instanceof Error ? err.message : "网络请求失败",
      };
    }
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

  const baseUrl = resolveSeoBaseUrl(env, requestUrl);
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
