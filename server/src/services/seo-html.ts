import { and, desc, eq, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { CLIENT_CONFIG_DEFAULTS, CLIENT_CONFIG_ENV_DEFAULTS } from "@rin/config";
import * as schema from "../db/schema";
import { stripMarkdown } from "../utils/markdown";
import { SEO_CANONICAL_URL_KEY, normalizeSeoOrigin } from "./seo";

const PRIVATE_ROUTE_PREFIXES = [
  "/admin",
  "/writing",
  "/profile",
  "/login",
  "/callback",
  "/search",
];

const RESERVED_SINGLE_SEGMENTS = new Set([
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
  "rss.json",
  "feed.json",
  "feed.xml",
  "sw.js",
]);

const STATIC_NAV_LINKS: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/", label: "星廊" },
  { href: "/articles", label: "手记" },
  { href: "/moments", label: "片刻" },
  { href: "/timeline", label: "纪年" },
  { href: "/hashtags", label: "索引" },
  { href: "/gallery", label: "影集" },
  { href: "/music", label: "音廊" },
  { href: "/friends", label: "星邻" },
  { href: "/about", label: "自述" },
];

export interface EdgeSeoPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: "website" | "article";
  ogTitle: string;
  ogImage: string;
  siteName: string;
  noindex: boolean;
  keywords?: string;
  publishedTime?: string;
  modifiedTime?: string;
  jsonLd?: Record<string, unknown>;
  ssrBodyHtml: string;
}

interface ResolvedSiteMetadata {
  siteName: string;
  siteDescription: string;
  siteAvatar: string;
  canonicalOrigin: string;
  isDuplicateHost: boolean;
  aboutHeadline: string;
  aboutBio: string;
}

interface LockedFeedInfo {
  lockedIds: Set<number>;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function serializeSafeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

function deserializeCacheValue(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export function resolveAbsoluteSeoUrl(rawUrl: string | null | undefined, origin: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("/")) return `${origin}${trimmed}`;
  return "";
}

export function buildSeoPlainExcerpt(
  raw: string | null | undefined,
  fallback: string,
  maxLength = 160,
): string {
  const stripped = stripMarkdown(String(raw || ""))
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const source = stripped || String(fallback || "").replace(/\s+/g, " ").trim();
  if (!source) return "";
  if (source.length <= maxLength) return source;
  return `${source.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

export function stripFriendMetaText(raw: string | null | undefined): string {
  return String(raw || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!--[\s\S]*$/g, "")
    .replace(/^\s*\[[^\]]+\]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractFirstCleanImage(
  markdownContent: string,
  canonicalOrigin: string,
  fallbackImage: string,
): string {
  const match = /!\[[^\]]*\]\((\S+?)(?:\s+"[^"]*")?\)/.exec(markdownContent || "");
  if (!match || !match[1]) return fallbackImage;
  const rawUrl = match[1].trim().split("#")[0];
  const resolved = resolveAbsoluteSeoUrl(rawUrl, canonicalOrigin);
  return resolved || fallbackImage;
}

function buildContentParagraphsHtml(content: string, maxChars = 6000): string {
  const plain = stripMarkdown(content || "");
  if (!plain) return "";
  const blocks = plain
    .split(/\r?\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  let usedChars = 0;
  const parts: string[] = [];
  for (const block of blocks) {
    if (usedChars >= maxChars) break;
    const slice = block.slice(0, maxChars - usedChars);
    usedChars += slice.length;
    parts.push(`<p>${escapeHtml(slice)}</p>`);
  }
  return parts.join("\n");
}

function buildFeedHref(feed: { id: number; alias: string | null }): string {
  return feed.alias ? `/${encodeURIComponent(feed.alias)}` : `/feed/${feed.id}`;
}

function buildNavHtml(): string {
  const links = STATIC_NAV_LINKS.map(
    (item) => `<a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`,
  ).join(" · ");
  return `<nav aria-label="站点导航">${links}</nav>`;
}

function formatIsoDate(value: Date | number | null | undefined): string | undefined {
  if (value == null) return undefined;
  const date = value instanceof Date ? value : new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

async function loadSiteMetadata(
  db: ReturnType<typeof drizzle<typeof schema>>,
  env: Env,
  requestUrl: string,
): Promise<ResolvedSiteMetadata> {
  const configRows = await db
    .select({
      key: schema.cache.key,
      value: schema.cache.value,
      type: schema.cache.type,
    })
    .from(schema.cache)
    .where(inArray(schema.cache.type, ["client.config", "server.config"]));

  const clientMap = new Map<string, unknown>(CLIENT_CONFIG_DEFAULTS);
  const serverMap = new Map<string, unknown>();

  for (const row of configRows) {
    const parsed = deserializeCacheValue(row.value);
    if (row.type === "client.config") {
      clientMap.set(row.key, parsed);
    } else if (row.type === "server.config") {
      serverMap.set(row.key, parsed);
    }
  }

  for (const [configKey, envKey] of Object.entries(CLIENT_CONFIG_ENV_DEFAULTS)) {
    const existing = clientMap.get(configKey);
    if (existing === undefined || existing === "") {
      const envVal = env[envKey as keyof Env];
      if (envVal) {
        clientMap.set(configKey, envVal);
      }
    }
  }

  const parsedReqUrl = new URL(requestUrl);
  const envOrigin = normalizeSeoOrigin(env.FRONTEND_URL);
  const storedOrigin = normalizeSeoOrigin(
    typeof serverMap.get(SEO_CANONICAL_URL_KEY) === "string"
      ? String(serverMap.get(SEO_CANONICAL_URL_KEY))
      : "",
  );
  const explicitOrigin = envOrigin || storedOrigin;
  const canonicalOrigin = explicitOrigin || parsedReqUrl.origin;

  let isDuplicateHost = false;
  if (explicitOrigin) {
    try {
      isDuplicateHost = new URL(explicitOrigin).hostname !== parsedReqUrl.hostname;
    } catch {
      isDuplicateHost = false;
    }
  }

  const readOptionalEnvString = (key: string): string => {
    const raw = (env as unknown as Record<string, unknown>)[key];
    return typeof raw === "string" ? raw : "";
  };

  const rawName = String(clientMap.get("site.name") || readOptionalEnvString("NAME") || "Rin").trim();
  const rawDesc = String(clientMap.get("site.description") || readOptionalEnvString("DESCRIPTION") || "").trim();
  const rawAvatar = String(clientMap.get("site.avatar") || readOptionalEnvString("AVATAR") || "").trim();

  let aboutHeadline = "";
  let aboutBio = "";
  const rawAboutProfile = clientMap.get("about.profile_config");
  if (rawAboutProfile) {
    try {
      const parsedAbout =
        typeof rawAboutProfile === "string"
          ? (JSON.parse(rawAboutProfile) as Record<string, unknown>)
          : (rawAboutProfile as Record<string, unknown>);
      if (parsedAbout && typeof parsedAbout === "object") {
        aboutHeadline = String(parsedAbout.headline || "").trim();
        aboutBio = String(parsedAbout.bio || "").trim();
      }
    } catch (err) {
      console.warn(
        "[seo-html] Failed to parse about.profile_config:",
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  return {
    siteName: rawName || "Rin",
    siteDescription: rawDesc,
    siteAvatar: resolveAbsoluteSeoUrl(rawAvatar, canonicalOrigin),
    canonicalOrigin,
    isDuplicateHost,
    aboutHeadline,
    aboutBio,
  };
}

async function loadLockedFeedIds(
  db: ReturnType<typeof drizzle<typeof schema>>,
): Promise<LockedFeedInfo> {
  const rows = await db
    .select({ key: schema.cache.key, value: schema.cache.value })
    .from(schema.cache)
    .where(eq(schema.cache.type, "article_lock"));

  const lockedIds = new Set<number>();
  for (const row of rows) {
    const id = Number.parseInt(row.key, 10);
    if (!Number.isInteger(id) || id <= 0) continue;
    try {
      const parsed = JSON.parse(row.value) as { mode?: string };
      if (parsed?.mode && parsed.mode !== "public") {
        lockedIds.add(id);
      }
    } catch (err) {
      console.warn(
        `[seo-html] Failed to parse article_lock for feed ${row.key}:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  return { lockedIds };
}

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

function isPrivateOrNonIndexableRoute(pathname: string): boolean {
  return PRIVATE_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

async function resolveArticleDetailSeo(
  db: ReturnType<typeof drizzle<typeof schema>>,
  meta: ResolvedSiteMetadata,
  lockedInfo: LockedFeedInfo,
  lookup: { id?: number; alias?: string },
  forceCanonicalPath?: string,
): Promise<EdgeSeoPayload> {
  const whereClause =
    lookup.id !== undefined
      ? eq(schema.feeds.id, lookup.id)
      : eq(schema.feeds.alias, lookup.alias || "");

  const feed = await db.query.feeds.findFirst({
    where: whereClause,
    with: {
      hashtags: {
        columns: {},
        with: {
          hashtag: { columns: { id: true, name: true } },
        },
      },
      user: {
        columns: { username: true },
      },
    },
  });

  if (!feed || feed.draft !== 0) {
    return {
      title: `未找到页面 - ${meta.siteName}`,
      description: meta.siteDescription,
      canonicalUrl: `${meta.canonicalOrigin}/`,
      ogType: "website",
      ogTitle: meta.siteName,
      ogImage: meta.siteAvatar,
      siteName: meta.siteName,
      noindex: true,
      ssrBodyHtml: `<main><h1>页面不存在</h1><p><a href="/">返回 ${escapeHtml(meta.siteName)}</a></p>${buildNavHtml()}</main>`,
    };
  }

  const canonicalPath = forceCanonicalPath || buildFeedHref(feed);
  const canonicalUrl = `${meta.canonicalOrigin}${canonicalPath}`;
  const title = feed.title?.trim() || "未命名手记";
  const isLocked = lockedInfo.lockedIds.has(feed.id);
  const isUnlistedPrivate = feed.listed === 0 && feed.alias !== "about";

  if (isLocked) {
    return {
      title: `${title} - ${meta.siteName}`,
      description: "该文章已开启访问保护。",
      canonicalUrl,
      ogType: "article",
      ogTitle: title,
      ogImage: meta.siteAvatar,
      siteName: meta.siteName,
      noindex: true,
      ssrBodyHtml: `<main><article><h1>${escapeHtml(title)}</h1><p>该文章已开启访问保护，请在页面中输入口令查看。</p></article>${buildNavHtml()}</main>`,
    };
  }

  const rawSummary = feed.summary?.trim() || feed.ai_summary?.trim() || "";
  const description = buildSeoPlainExcerpt(
    rawSummary || feed.content,
    meta.siteDescription,
    160,
  );
  const tagNames = (feed.hashtags || [])
    .map((h) => h.hashtag?.name)
    .filter((n): n is string => Boolean(n && n.trim()));
  const ogImage = extractFirstCleanImage(feed.content, meta.canonicalOrigin, meta.siteAvatar);
  const publishedTime = formatIsoDate(feed.createdAt);
  const modifiedTime = formatIsoDate(feed.updatedAt);

  const tagLinksHtml = tagNames
    .map(
      (tag) =>
        `<a href="/hashtag/${encodeURIComponent(tag)}">#${escapeHtml(tag)}</a>`,
    )
    .join(" ");

  const paragraphsHtml = buildContentParagraphsHtml(feed.content, 6000);
  const summaryHtml = rawSummary
    ? `<p><strong>${escapeHtml(buildSeoPlainExcerpt(rawSummary, "", 240))}</strong></p>`
    : "";

  const ssrBodyHtml = [
    `<main>`,
    `<article>`,
    `<header><h1>${escapeHtml(title)}</h1>${
      feed.user?.username ? `<p>作者：${escapeHtml(feed.user.username)}</p>` : ""
    }</header>`,
    summaryHtml,
    paragraphsHtml ? `<section>${paragraphsHtml}</section>` : "",
    tagLinksHtml ? `<footer><p>${tagLinksHtml}</p></footer>` : "",
    `</article>`,
    buildNavHtml(),
    `</main>`,
  ]
    .filter(Boolean)
    .join("\n");

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    url: canonicalUrl,
    mainEntityOfPage: canonicalUrl,
    ...(ogImage ? { image: [ogImage] } : {}),
    ...(publishedTime ? { datePublished: publishedTime } : {}),
    ...(modifiedTime ? { dateModified: modifiedTime } : {}),
    ...(feed.user?.username
      ? { author: { "@type": "Person", name: feed.user.username } }
      : {}),
    publisher: { "@type": "Organization", name: meta.siteName },
    ...(tagNames.length > 0 ? { keywords: tagNames.join(", ") } : {}),
  };

  return {
    title: `${title} - ${meta.siteName}`,
    description,
    canonicalUrl,
    ogType: "article",
    ogTitle: title,
    ogImage,
    siteName: meta.siteName,
    noindex: meta.isDuplicateHost || isUnlistedPrivate,
    keywords: tagNames.length > 0 ? tagNames.join(", ") : undefined,
    publishedTime,
    modifiedTime,
    jsonLd,
    ssrBodyHtml,
  };
}

async function resolveCollectionSeo(
  db: ReturnType<typeof drizzle<typeof schema>>,
  meta: ResolvedSiteMetadata,
  lockedInfo: LockedFeedInfo,
  pathname: string,
): Promise<EdgeSeoPayload> {
  const listedFeeds = await db
    .select({
      id: schema.feeds.id,
      alias: schema.feeds.alias,
      title: schema.feeds.title,
      summary: schema.feeds.summary,
      ai_summary: schema.feeds.ai_summary,
      content: schema.feeds.content,
      updatedAt: schema.feeds.updatedAt,
    })
    .from(schema.feeds)
    .where(and(eq(schema.feeds.draft, 0), eq(schema.feeds.listed, 1)))
    .orderBy(desc(schema.feeds.top), desc(schema.feeds.createdAt))
    .limit(20);

  const feedListItems = listedFeeds
    .map((item) => {
      const href = buildFeedHref(item);
      const itemTitle = escapeHtml(item.title?.trim() || "未命名手记");
      const excerpt = lockedInfo.lockedIds.has(item.id)
        ? "已开启访问保护"
        : buildSeoPlainExcerpt(
            item.summary?.trim() || item.ai_summary?.trim() || item.content,
            "",
            120,
          );
      return `<li><a href="${escapeHtml(href)}">${itemTitle}</a>${
        excerpt ? `<p>${escapeHtml(excerpt)}</p>` : ""
      }</li>`;
    })
    .join("\n");

  const sectionHeading =
    pathname === "/articles"
      ? `手记 - ${meta.siteName}`
      : pathname === "/timeline"
        ? `纪年 - ${meta.siteName}`
        : pathname === "/gallery"
          ? `影集 - ${meta.siteName}`
          : pathname === "/music"
            ? `音廊 - ${meta.siteName}`
            : meta.siteName;

  const isRoot = pathname === "/";
  const canonicalUrl = isRoot
    ? `${meta.canonicalOrigin}/`
    : `${meta.canonicalOrigin}${pathname}`;
  const ogTitle = isRoot
    ? meta.siteName
    : pathname === "/articles"
      ? "手记"
      : pathname === "/timeline"
        ? "纪年"
        : pathname === "/gallery"
          ? "影集"
          : "音廊";

  const jsonLd: Record<string, unknown> = isRoot
    ? {
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: meta.siteName,
        description: meta.siteDescription,
        url: canonicalUrl,
      }
    : {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: ogTitle,
        description: meta.siteDescription,
        url: canonicalUrl,
      };

  const ssrBodyHtml = [
    `<main>`,
    `<header><h1>${escapeHtml(isRoot ? meta.siteName : ogTitle)}</h1>${
      meta.siteDescription ? `<p>${escapeHtml(meta.siteDescription)}</p>` : ""
    }</header>`,
    buildNavHtml(),
    feedListItems
      ? `<section aria-label="近期手记"><h2>最新手记</h2><ul>${feedListItems}</ul></section>`
      : "",
    `</main>`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    title: sectionHeading,
    description: buildSeoPlainExcerpt(meta.siteDescription, meta.siteName, 160),
    canonicalUrl,
    ogType: "website",
    ogTitle,
    ogImage: meta.siteAvatar,
    siteName: meta.siteName,
    noindex: meta.isDuplicateHost,
    jsonLd,
    ssrBodyHtml,
  };
}

async function resolveMomentsSeo(
  db: ReturnType<typeof drizzle<typeof schema>>,
  meta: ResolvedSiteMetadata,
): Promise<EdgeSeoPayload> {
  const recentMoments = await db
    .select({
      id: schema.moments.id,
      content: schema.moments.content,
      createdAt: schema.moments.createdAt,
    })
    .from(schema.moments)
    .orderBy(desc(schema.moments.createdAt))
    .limit(20);

  const itemsHtml = recentMoments
    .map((m) => {
      const text = buildSeoPlainExcerpt(m.content, "", 220);
      return text ? `<li><article><p>${escapeHtml(text)}</p></article></li>` : "";
    })
    .filter(Boolean)
    .join("\n");

  const canonicalUrl = `${meta.canonicalOrigin}/moments`;
  return {
    title: `片刻 - ${meta.siteName}`,
    description: buildSeoPlainExcerpt(
      recentMoments[0]?.content,
      meta.siteDescription || "日常随想与片刻灵感记录",
      160,
    ),
    canonicalUrl,
    ogType: "website",
    ogTitle: "片刻",
    ogImage: meta.siteAvatar,
    siteName: meta.siteName,
    noindex: meta.isDuplicateHost,
    ssrBodyHtml: `<main><h1>片刻</h1>${buildNavHtml()}${
      itemsHtml ? `<section><ul>${itemsHtml}</ul></section>` : ""
    }</main>`,
  };
}

async function resolveFriendsSeo(
  db: ReturnType<typeof drizzle<typeof schema>>,
  meta: ResolvedSiteMetadata,
): Promise<EdgeSeoPayload> {
  const acceptedFriends = await db
    .select({
      name: schema.friends.name,
      url: schema.friends.url,
      desc: schema.friends.desc,
    })
    .from(schema.friends)
    .where(eq(schema.friends.accepted, 1))
    .orderBy(schema.friends.sort_order, schema.friends.id)
    .limit(80);

  const itemsHtml = acceptedFriends
    .map((f) => {
      const cleanDesc = stripFriendMetaText(f.desc);
      const safeUrl = /^https?:\/\//i.test(f.url || "") ? f.url.trim() : "";
      const label = escapeHtml(f.name || safeUrl);
      const anchor = safeUrl
        ? `<a href="${escapeHtml(safeUrl)}" rel="noopener noreferrer">${label}</a>`
        : label;
      return `<li>${anchor}${cleanDesc ? ` — ${escapeHtml(cleanDesc)}` : ""}</li>`;
    })
    .join("\n");

  const canonicalUrl = `${meta.canonicalOrigin}/friends`;
  return {
    title: `星邻 - ${meta.siteName}`,
    description: buildSeoPlainExcerpt(meta.siteDescription, "友邻博客与星系漫游目录", 160),
    canonicalUrl,
    ogType: "website",
    ogTitle: "星邻",
    ogImage: meta.siteAvatar,
    siteName: meta.siteName,
    noindex: meta.isDuplicateHost,
    ssrBodyHtml: `<main><h1>星邻</h1>${buildNavHtml()}${
      itemsHtml ? `<section><ul>${itemsHtml}</ul></section>` : ""
    }</main>`,
  };
}

async function resolveHashtagsIndexSeo(
  db: ReturnType<typeof drizzle<typeof schema>>,
  meta: ResolvedSiteMetadata,
): Promise<EdgeSeoPayload> {
  const tagRows = await db
    .selectDistinct({ name: schema.hashtags.name })
    .from(schema.hashtags)
    .innerJoin(schema.feedHashtags, eq(schema.feedHashtags.hashtagId, schema.hashtags.id))
    .innerJoin(schema.feeds, eq(schema.feedHashtags.feedId, schema.feeds.id))
    .where(
      and(
        eq(schema.feeds.draft, 0),
        or(eq(schema.feeds.listed, 1), eq(schema.feeds.alias, "about")),
      ),
    )
    .limit(120);

  const tagLinks = tagRows
    .map(
      (tag) =>
        `<li><a href="/hashtag/${encodeURIComponent(tag.name)}">#${escapeHtml(tag.name)}</a></li>`,
    )
    .join("\n");

  const canonicalUrl = `${meta.canonicalOrigin}/hashtags`;
  return {
    title: `索引 - ${meta.siteName}`,
    description: buildSeoPlainExcerpt(meta.siteDescription, "全站话题标签索引与手记归档", 160),
    canonicalUrl,
    ogType: "website",
    ogTitle: "索引",
    ogImage: meta.siteAvatar,
    siteName: meta.siteName,
    noindex: meta.isDuplicateHost,
    ssrBodyHtml: `<main><h1>索引</h1>${buildNavHtml()}${
      tagLinks ? `<section><ul>${tagLinks}</ul></section>` : ""
    }</main>`,
  };
}

async function resolveSingleHashtagSeo(
  db: ReturnType<typeof drizzle<typeof schema>>,
  meta: ResolvedSiteMetadata,
  lockedInfo: LockedFeedInfo,
  encodedName: string,
): Promise<EdgeSeoPayload> {
  let tagName = encodedName;
  try {
    tagName = decodeURIComponent(encodedName);
  } catch {
    tagName = encodedName;
  }

  const tagRow = await db.query.hashtags.findFirst({
    where: eq(schema.hashtags.name, tagName),
  });

  if (!tagRow) {
    return {
      title: `${tagName} - ${meta.siteName}`,
      description: meta.siteDescription,
      canonicalUrl: `${meta.canonicalOrigin}/hashtag/${encodeURIComponent(tagName)}`,
      ogType: "website",
      ogTitle: tagName,
      ogImage: meta.siteAvatar,
      siteName: meta.siteName,
      noindex: true,
      ssrBodyHtml: `<main><h1>#${escapeHtml(tagName)}</h1>${buildNavHtml()}</main>`,
    };
  }

  const matchingFeeds = await db
    .select({
      id: schema.feeds.id,
      alias: schema.feeds.alias,
      title: schema.feeds.title,
      summary: schema.feeds.summary,
      ai_summary: schema.feeds.ai_summary,
      content: schema.feeds.content,
    })
    .from(schema.feeds)
    .innerJoin(schema.feedHashtags, eq(schema.feedHashtags.feedId, schema.feeds.id))
    .where(
      and(
        eq(schema.feedHashtags.hashtagId, tagRow.id),
        eq(schema.feeds.draft, 0),
        eq(schema.feeds.listed, 1),
      ),
    )
    .orderBy(desc(schema.feeds.createdAt))
    .limit(40);

  const itemsHtml = matchingFeeds
    .map((item) => {
      const href = buildFeedHref(item);
      const itemTitle = escapeHtml(item.title?.trim() || "未命名手记");
      const excerpt = lockedInfo.lockedIds.has(item.id)
        ? ""
        : buildSeoPlainExcerpt(item.summary || item.ai_summary || item.content, "", 120);
      return `<li><a href="${escapeHtml(href)}">${itemTitle}</a>${
        excerpt ? `<p>${escapeHtml(excerpt)}</p>` : ""
      }</li>`;
    })
    .join("\n");

  const canonicalUrl = `${meta.canonicalOrigin}/hashtag/${encodeURIComponent(tagName)}`;
  return {
    title: `${tagName} - ${meta.siteName}`,
    description: buildSeoPlainExcerpt(
      matchingFeeds.map((f) => f.title).filter(Boolean).join(" · "),
      `关于 ${tagName} 的手记归档`,
      160,
    ),
    canonicalUrl,
    ogType: "website",
    ogTitle: `#${tagName}`,
    ogImage: meta.siteAvatar,
    siteName: meta.siteName,
    noindex: meta.isDuplicateHost,
    ssrBodyHtml: `<main><h1>#${escapeHtml(tagName)}</h1>${buildNavHtml()}${
      itemsHtml ? `<section><ul>${itemsHtml}</ul></section>` : ""
    }</main>`,
  };
}

async function resolveAboutSeo(
  db: ReturnType<typeof drizzle<typeof schema>>,
  meta: ResolvedSiteMetadata,
  lockedInfo: LockedFeedInfo,
): Promise<EdgeSeoPayload> {
  const aboutFeed = await db.query.feeds.findFirst({
    where: and(eq(schema.feeds.alias, "about"), eq(schema.feeds.draft, 0)),
  });

  if (aboutFeed && !lockedInfo.lockedIds.has(aboutFeed.id)) {
    return resolveArticleDetailSeo(db, meta, lockedInfo, { alias: "about" }, "/about");
  }

  const canonicalUrl = `${meta.canonicalOrigin}/about`;
  const combinedAboutText = [meta.aboutHeadline, meta.aboutBio].filter(Boolean).join(" · ");
  const description = buildSeoPlainExcerpt(
    combinedAboutText || meta.siteDescription,
    meta.siteName,
    160,
  );
  return {
    title: `自述 · ${meta.siteName}`,
    description,
    canonicalUrl,
    ogType: "website",
    ogTitle: `自述 · ${meta.siteName}`,
    ogImage: meta.siteAvatar,
    siteName: meta.siteName,
    noindex: meta.isDuplicateHost,
    ssrBodyHtml: `<main><h1>自述 · ${escapeHtml(meta.siteName)}</h1>${
      description ? `<p>${escapeHtml(description)}</p>` : ""
    }${buildNavHtml()}</main>`,
  };
}

export type SeoHtmlDb = ReturnType<typeof drizzle<typeof schema>>;

export async function resolveEdgeSeoPayload(
  requestUrl: string,
  env: Env,
  dbOverride?: SeoHtmlDb,
): Promise<EdgeSeoPayload | null> {
  if (!dbOverride && !env?.DB) return null;

  const db = dbOverride ?? drizzle(env.DB, { schema });
  const parsedUrl = new URL(requestUrl);
  const pathname = normalizePathname(parsedUrl.pathname);

  const [meta, lockedInfo] = await Promise.all([
    loadSiteMetadata(db, env, requestUrl),
    loadLockedFeedIds(db),
  ]);

  if (isPrivateOrNonIndexableRoute(pathname)) {
    return {
      title: meta.siteName,
      description: meta.siteDescription,
      canonicalUrl: `${meta.canonicalOrigin}${pathname}`,
      ogType: "website",
      ogTitle: meta.siteName,
      ogImage: meta.siteAvatar,
      siteName: meta.siteName,
      noindex: true,
      ssrBodyHtml: `<main><h1>${escapeHtml(meta.siteName)}</h1>${buildNavHtml()}</main>`,
    };
  }

  if (
    pathname === "/" ||
    pathname === "/articles" ||
    pathname === "/timeline" ||
    pathname === "/gallery" ||
    pathname === "/music"
  ) {
    return resolveCollectionSeo(db, meta, lockedInfo, pathname);
  }

  if (pathname === "/moments") {
    return resolveMomentsSeo(db, meta);
  }

  if (pathname === "/friends") {
    return resolveFriendsSeo(db, meta);
  }

  if (pathname === "/hashtags") {
    return resolveHashtagsIndexSeo(db, meta);
  }

  if (pathname === "/about") {
    return resolveAboutSeo(db, meta, lockedInfo);
  }

  const hashtagMatch = /^\/hashtag\/([^/]+)$/.exec(pathname);
  if (hashtagMatch?.[1]) {
    return resolveSingleHashtagSeo(db, meta, lockedInfo, hashtagMatch[1]);
  }

  const feedMatch = /^\/feed\/([1-9]\d*)$/.exec(pathname);
  if (feedMatch?.[1]) {
    const idNum = Number.parseInt(feedMatch[1], 10);
    return resolveArticleDetailSeo(db, meta, lockedInfo, { id: idNum });
  }

  const singleSegMatch = /^\/([^/]+)$/.exec(pathname);
  if (singleSegMatch?.[1]) {
    let decodedSeg = singleSegMatch[1];
    try {
      decodedSeg = decodeURIComponent(singleSegMatch[1]);
    } catch {
      decodedSeg = "";
    }
    const normalizedSeg = decodedSeg.trim().toLowerCase();
    if (decodedSeg && !RESERVED_SINGLE_SEGMENTS.has(normalizedSeg)) {
      return resolveArticleDetailSeo(db, meta, lockedInfo, { alias: decodedSeg });
    }
  }

  return {
    title: `未找到页面 - ${meta.siteName}`,
    description: meta.siteDescription,
    canonicalUrl: `${meta.canonicalOrigin}/`,
    ogType: "website",
    ogTitle: meta.siteName,
    ogImage: meta.siteAvatar,
    siteName: meta.siteName,
    noindex: true,
    ssrBodyHtml: `<main><h1>未找到页面</h1>${buildNavHtml()}</main>`,
  };
}

export function injectSeoPayloadIntoHtml(baseHtml: string, payload: EdgeSeoPayload): string {
  const headTags = [
    `<title>${escapeHtml(payload.title)}</title>`,
    payload.description
      ? `<meta name="description" content="${escapeHtml(payload.description)}" />`
      : "",
    `<meta name="robots" content="${payload.noindex ? "noindex, nofollow" : "index, follow"}" />`,
    `<link rel="canonical" href="${escapeHtml(payload.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(payload.siteName)}" />`,
    `<meta property="og:type" content="${payload.ogType}" />`,
    `<meta property="og:title" content="${escapeHtml(payload.ogTitle)}" />`,
    payload.description
      ? `<meta property="og:description" content="${escapeHtml(payload.description)}" />`
      : "",
    `<meta property="og:url" content="${escapeHtml(payload.canonicalUrl)}" />`,
    payload.ogImage
      ? `<meta property="og:image" content="${escapeHtml(payload.ogImage)}" />`
      : "",
    `<meta name="twitter:card" content="${payload.ogImage ? "summary_large_image" : "summary"}" />`,
    `<meta name="twitter:title" content="${escapeHtml(payload.ogTitle)}" />`,
    payload.description
      ? `<meta name="twitter:description" content="${escapeHtml(payload.description)}" />`
      : "",
    payload.keywords
      ? `<meta name="keywords" content="${escapeHtml(payload.keywords)}" />`
      : "",
    payload.publishedTime
      ? `<meta property="article:published_time" content="${escapeHtml(payload.publishedTime)}" />`
      : "",
    payload.modifiedTime
      ? `<meta property="article:modified_time" content="${escapeHtml(payload.modifiedTime)}" />`
      : "",
    payload.jsonLd
      ? `<script type="application/ld+json">${serializeSafeJsonLd(payload.jsonLd)}</script>`
      : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  let html = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/gi, "")
    .replace(/<meta\s+name=["']description["'][^>]*>/gi, "")
    .replace(/<meta\s+name=["']robots["'][^>]*>/gi, "")
    .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, "");

  html = html.replace(/<\/head>/i, () => `    ${headTags}\n  </head>`);

  if (payload.ssrBodyHtml) {
    html = html.replace(/<div\s+id=["']root["']\s*>\s*<\/div>/i, () => {
      const safeNoScriptBody = payload.ssrBodyHtml.replace(/<\/noscript/gi, "&lt;/noscript");
      return `<div id="root"></div>\n    <noscript id="rin-ssr-seo">${safeNoScriptBody}</noscript>`;
    });
  }

  return html;
}

/**
 * Enhances static SPA HTML responses with route-specific SEO metadata, canonical link,
 * and semantic pre-render fallback markup without blocking fallback when DB is unavailable.
 */
export async function enhanceSpaHtmlWithSeo(
  request: Request,
  env: Env,
  indexResponse: Response,
  dbOverride?: SeoHtmlDb,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return indexResponse;
  }

  const contentType = indexResponse.headers.get("content-type") || "";
  if (indexResponse.status !== 200 || !contentType.toLowerCase().includes("text/html")) {
    return indexResponse;
  }

  if (!dbOverride && !env?.DB) {
    return indexResponse;
  }

  try {
    const payload = await resolveEdgeSeoPayload(request.url, env, dbOverride);
    if (!payload) {
      return indexResponse;
    }

    const baseHtml = await indexResponse.text();
    const enhancedHtml = injectSeoPayloadIntoHtml(baseHtml, payload);
    const headers = new Headers(indexResponse.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    headers.delete("etag");
    headers.delete("last-modified");
    headers.set("content-type", "text/html; charset=utf-8");
    if (payload.noindex) {
      headers.set("x-robots-tag", "noindex, nofollow");
    }

    return new Response(request.method === "HEAD" ? null : enhancedHtml, {
      status: indexResponse.status,
      headers,
    });
  } catch (err) {
    console.warn(
      "[seo-html] Failed to enhance SPA HTML with edge SEO metadata:",
      err instanceof Error ? err.message : String(err),
    );
    return indexResponse;
  }
}
