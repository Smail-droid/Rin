import { Hono } from 'hono';
import { eq, sql } from 'drizzle-orm';
import type { AppContext, CacheImpl, DB } from '../core/hono-types';
import { friends } from '../db/schema';
import { notify } from '../utils/webhook';
import { resolveWebhookConfig } from './config-helpers';
import { isValidHttpUrl, isValidSafeMediaUrl, isSafePublicUrl } from '../utils/security';
import { profileAsync } from '../core/server-timing';
import { DEFAULT_PROMPT_FRIEND_REFINE } from '@rin/config';
import { executeAIChat } from '../utils/ai';
import { getAIConfig } from '../utils/db-config';
import {
    hasMirrorStorageConfigured,
    isLocalMirroredMediaUrl,
    mirrorExternalImageUrl,
    storeMediaBufferToR2,
    validateAndDetectImageBuffer,
} from '../utils/media-mirror';

export interface FriendPageContext {
    url: string;
    domain: string;
    origin: string;
    title: string;
    description: string;
    headings: string[];
    bodySnippet: string;
    iconUrl: string;
    fetched: boolean;
}

const VALID_FRIEND_CATEGORIES = [
    "博客",
    "主机",
    "探针",
    "工具",
    "社区",
    "灵感",
] as const;

function normalizeServerFriendCategory(cat: string): string {
    const raw = (cat || "").trim();
    if (raw === "友友们" || raw === "友邻博客" || raw === "博客") return "博客";
    if (raw === "VPS/基础设施" || raw === "VPS" || raw === "基础设施" || raw === "主机算力" || raw === "主机") {
        return "主机";
    }
    if (
        raw === "测速/探针监控" ||
        raw === "网络测速/路由" ||
        raw === "买鸡/探针监控" ||
        raw === "测速" ||
        raw === "探针监控" ||
        raw === "探针测速" ||
        raw === "探针"
    ) {
        return "探针";
    }
    if (raw === "极客常用工具" || raw === "常用工具" || raw === "极客工具" || raw === "工具") return "工具";
    if (raw === "技术极客社区" || raw === "极客社区" || raw === "技术社区" || raw === "社区") return "社区";
    if (raw === "其他灵感" || raw === "漫游灵感" || raw === "灵感") return "灵感";
    return raw || "博客";
}

function decodeBasicHtmlEntities(input: string): string {
    if (!input) return "";
    return input
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, "\"")
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&nbsp;/gi, " ")
        .replace(/&#(\d+);/g, (_match, dec) => {
            const code = Number.parseInt(dec, 10);
            return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
        })
        .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => {
            const code = Number.parseInt(hex, 16);
            return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
        })
        .replace(/\s+/g, " ")
        .trim();
}

export function hasChineseText(text: string): boolean {
    return /[\u4e00-\u9fa5]/.test(text);
}

const MAX_FRIEND_DESC_LEN = 120;

function sanitizeSingleRefinedLine(raw: string): string {
    return raw
        .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-z]*\s*/gi, "").replace(/```/g, ""))
        .replace(/\*\*|__/g, "")
        .replace(/`/g, "")
        .replace(/["'“”‘’「」『』]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^(?:站点简介|精炼简介|一句话简介|中文简介|简介|描述|介绍|说明|摘要|desc)\s*[:：]\s*/i, "")
        .replace(/[。；;!！]+$/g, "")
        .trim();
}

function isIntroPreambleLine(line: string): boolean {
    return /[：:]\s*$/.test(line) || /^(?:好的|以下是|为您提炼|这是|简介如下|输出结果)/i.test(line);
}

export function cleanAIRefinedDesc(raw: string): string {
    if (!raw) return "";

    // If the model wrapped its answer in JSON (e.g. {"desc": "..."}), extract desc directly
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
        try {
            const parsed = JSON.parse(jsonMatch[0]) as { desc?: unknown };
            if (typeof parsed?.desc === "string" && parsed.desc.trim()) {
                return sanitizeSingleRefinedLine(parsed.desc).slice(0, MAX_FRIEND_DESC_LEN);
            }
        } catch {
            // Fall through to plain-text line extraction when braces are not valid JSON
        }
    }

    const lines = raw
        .split(/\r?\n/)
        .map((line) => sanitizeSingleRefinedLine(line.replace(/^[-*•\d.]+\s+/, "")))
        .filter(Boolean);

    if (lines.length > 1) {
        const substantiveChineseLine = lines.find((line) => hasChineseText(line) && !isIntroPreambleLine(line));
        if (substantiveChineseLine) {
            return substantiveChineseLine.slice(0, MAX_FRIEND_DESC_LEN);
        }
        const chineseLine = lines.find((line) => hasChineseText(line));
        if (chineseLine) {
            return chineseLine.slice(0, MAX_FRIEND_DESC_LEN);
        }
    }

    return sanitizeSingleRefinedLine(raw).slice(0, MAX_FRIEND_DESC_LEN);
}

export function buildChineseFallbackDesc(params: {
    url: string;
    domain: string;
    title: string;
    scrapedDesc: string;
    category: string;
    nsMemberName?: string;
}): string {
    const cleanScraped = params.scrapedDesc.replace(/\s+/g, " ").trim();
    const resolveRaw = (): string => {
        if (cleanScraped && hasChineseText(cleanScraped)) {
            return cleanScraped;
        }

        const ghRepoMatch = params.url.match(/github\.com\/([^/?#]+)\/([^/?#]+)/i);
        if (ghRepoMatch && ghRepoMatch[1] && ghRepoMatch[2]) {
            const repoLabel = `${ghRepoMatch[1]}/${ghRepoMatch[2].replace(/\.git$/i, "")}`;
            return `GitHub 开源项目 ${repoLabel} 仓库`;
        }
        if (params.domain.includes("github.com")) {
            return "GitHub 开源项目与代码协作平台";
        }

        const normalizedCategory = normalizeServerFriendCategory(params.category);
        if (normalizedCategory === "探针") {
            return `服务器节点状态监控与网络测速面板 (${params.domain})`;
        }
        if (normalizedCategory === "主机") {
            return `云服务器与算力基础设施服务 (${params.domain})`;
        }
        if (normalizedCategory === "工具") {
            return `实用在线效率工具与开发辅助服务 (${params.domain})`;
        }
        if (normalizedCategory === "社区") {
            return `开发者技术交流社区与讨论空间 (${params.domain})`;
        }
        if (normalizedCategory === "灵感") {
            return `视觉设计灵感与创意内容画廊 (${params.domain})`;
        }
        if (params.nsMemberName) {
            return `${params.nsMemberName} 的个人技术与生活空间`;
        }
        if (params.title && hasChineseText(params.title)) {
            return `${params.title.slice(0, 28)} 的个人数字空间`;
        }
        return `独立技术分享与数字创作空间 (${params.domain})`;
    };

    return resolveRaw().slice(0, MAX_FRIEND_DESC_LEN);
}

function inferServerFallbackCategory(url: string, text: string): string {
    const combined = `${url} ${text}`.toLowerCase();
    if (
        combined.includes("vps") ||
        combined.includes("cloud") ||
        combined.includes("host") ||
        combined.includes("server") ||
        combined.includes("idc") ||
        combined.includes("机房") ||
        combined.includes("云服务器") ||
        combined.includes("主机")
    ) {
        return "主机";
    }
    if (
        combined.includes("speedtest") ||
        combined.includes("looking glass") ||
        combined.includes("probe") ||
        combined.includes("ping") ||
        combined.includes("bgp") ||
        combined.includes("测速") ||
        combined.includes("路由") ||
        combined.includes("回程") ||
        combined.includes("traceroute") ||
        combined.includes("探针") ||
        combined.includes("nezha") ||
        combined.includes("uptime") ||
        combined.includes("serverstatus")
    ) {
        return "探针";
    }
    if (
        combined.includes("github") ||
        combined.includes("tool") ||
        combined.includes("api") ||
        combined.includes("docker") ||
        combined.includes("dev") ||
        combined.includes("toolbox") ||
        combined.includes("工具") ||
        combined.includes("转换")
    ) {
        return "工具";
    }
    if (
        combined.includes("nodeseek") ||
        combined.includes("v2ex") ||
        combined.includes("linux.do") ||
        combined.includes("hostloc") ||
        combined.includes("community") ||
        combined.includes("forum") ||
        combined.includes("论坛") ||
        combined.includes("社区")
    ) {
        return "社区";
    }
    if (
        combined.includes("design") ||
        combined.includes("art") ||
        combined.includes("灵感") ||
        combined.includes("画廊") ||
        combined.includes("美学")
    ) {
        return "灵感";
    }
    return "博客";
}

/**
 * Rewrites a friend's stored description prefix according to single-pass category rename rules
 * while preserving leading HTML metadata comments verbatim.
 */
export function renameFriendDescCategories(params: {
    desc: string | null | undefined;
    url: string;
    renameMap: ReadonlyMap<string, string>;
}): { updated: boolean; nextDesc: string } {
    const raw = params.desc || "";
    if (params.renameMap.size === 0) {
        return { updated: false, nextDesc: raw };
    }

    const commentMatches = raw.match(/<!--[\s\S]*?-->/g) || [];
    const commentsPrefix = commentMatches.join(" ").trim();
    const stripped = raw
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<!--[\s\S]*$/g, "")
        .trim();

    const explicitMatch = stripped.match(/^\[([^\]]+)\]\s*([\s\S]*)$/) || stripped.match(/^【([^】]+)】\s*([\s\S]*)$/);
    if (explicitMatch) {
        const rawCat = explicitMatch[1].trim();
        const body = explicitMatch[2].trim();
        const normalizedCat = normalizeServerFriendCategory(rawCat);
        const targetCat = params.renameMap.get(rawCat) ?? params.renameMap.get(normalizedCat);
        if (!targetCat || targetCat === rawCat) {
            return { updated: false, nextDesc: raw };
        }
        const combined = `[${targetCat}]${body ? ` ${body}` : ""}`;
        const nextDesc = commentsPrefix ? `${commentsPrefix} ${combined}` : combined;
        return { updated: nextDesc !== raw, nextDesc };
    }

    const heuristicCat = inferServerFallbackCategory(params.url || "", stripped);
    const targetCat = params.renameMap.get(heuristicCat);
    if (!targetCat || targetCat === heuristicCat) {
        return { updated: false, nextDesc: raw };
    }
    const combined = `[${targetCat}]${stripped ? ` ${stripped}` : ""}`;
    const nextDesc = commentsPrefix ? `${commentsPrefix} ${combined}` : combined;
    return { updated: nextDesc !== raw, nextDesc };
}

function classifyFriendCategoryHeuristic(combinedRaw: string, currentCategory: string): string {
    const normalizedCurrent = normalizeServerFriendCategory(currentCategory);
    if (normalizedCurrent !== "博客" && normalizedCurrent !== "灵感") {
        return normalizedCurrent;
    }

    const combinedContent = combinedRaw.toLowerCase();
    if (
        combinedContent.includes("speedtest") ||
        combinedContent.includes("looking glass") ||
        combinedContent.includes("probe") ||
        combinedContent.includes("ping") ||
        combinedContent.includes("bgp") ||
        combinedContent.includes("测速") ||
        combinedContent.includes("路由") ||
        combinedContent.includes("回程") ||
        combinedContent.includes("traceroute") ||
        combinedContent.includes("探针") ||
        combinedContent.includes("nezha") ||
        combinedContent.includes("uptime") ||
        combinedContent.includes("serverstatus")
    ) {
        return "探针";
    }
    if (
        combinedContent.includes("vps") ||
        combinedContent.includes("cloud") ||
        combinedContent.includes("host") ||
        combinedContent.includes("server") ||
        combinedContent.includes("idc") ||
        combinedContent.includes("机房") ||
        combinedContent.includes("云服务器") ||
        combinedContent.includes("主机")
    ) {
        return "主机";
    }
    if (
        combinedContent.includes("github") ||
        combinedContent.includes("tool") ||
        combinedContent.includes("api") ||
        combinedContent.includes("docker") ||
        combinedContent.includes("dev") ||
        combinedContent.includes("toolbox") ||
        combinedContent.includes("工具") ||
        combinedContent.includes("转换")
    ) {
        return "工具";
    }
    if (
        combinedContent.includes("nodeseek") ||
        combinedContent.includes("v2ex") ||
        combinedContent.includes("linux.do") ||
        combinedContent.includes("hostloc") ||
        combinedContent.includes("community") ||
        combinedContent.includes("forum") ||
        combinedContent.includes("论坛") ||
        combinedContent.includes("社区")
    ) {
        return "社区";
    }
    if (
        combinedContent.includes("design") ||
        combinedContent.includes("art") ||
        combinedContent.includes("灵感") ||
        combinedContent.includes("画廊") ||
        combinedContent.includes("美学")
    ) {
        return "灵感";
    }
    return "博客";
}

export async function fetchFriendPageContext(rawUrl: string, timeoutMs = 4000): Promise<FriendPageContext> {
    const parsed = new URL(rawUrl);
    const domain = parsed.hostname;
    const origin = parsed.origin;
    const defaultFavicon = `https://icon.horse/icon/${domain}`;

    const fallback: FriendPageContext = {
        url: rawUrl,
        domain,
        origin,
        title: domain,
        description: "",
        headings: [],
        bodySnippet: "",
        iconUrl: defaultFavicon,
        fetched: false,
    };

    if (!isSafePublicUrl(rawUrl)) {
        return fallback;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const resp = await fetch(rawUrl, {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            },
            signal: controller.signal,
        });

        if (!resp.ok) {
            return fallback;
        }

        const html = (await resp.text()).slice(0, 120000);
        let siteTitle = domain;
        let siteDesc = "";
        let iconUrl = `${origin}/favicon.ico`;

        const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch?.[1]) {
            const decodedTitle = decodeBasicHtmlEntities(titleMatch[1]);
            if (decodedTitle) {
                siteTitle = decodedTitle.slice(0, 60);
            }
        }

        const descMatch = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)
            || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']description["']/i)
            || html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i)
            || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:description["']/i)
            || html.match(/<meta[^>]*name=["']twitter:description["'][^>]*content=["']([^"']+)["']/i);
        if (descMatch?.[1]) {
            siteDesc = decodeBasicHtmlEntities(descMatch[1]).slice(0, 300);
        }

        let foundIconHref: string | null = null;
        const linkRegex = /<link\b[^>]*>/gi;
        let m: RegExpExecArray | null;
        while ((m = linkRegex.exec(html)) !== null) {
            const linkTag = m[0];
            const relMatch = linkTag.match(/\brel=["']([^"']+)["']/i);
            const hrefMatch = linkTag.match(/\bhref=["']([^"']+)["']/i);
            if (relMatch && hrefMatch) {
                const rel = relMatch[1].toLowerCase();
                if (rel.includes("icon")) {
                    foundIconHref = hrefMatch[1].trim();
                    if (rel === "icon" || rel.includes("shortcut")) break;
                }
            }
        }

        if (foundIconHref) {
            try {
                iconUrl = new URL(foundIconHref, rawUrl).toString();
            } catch {
                iconUrl = foundIconHref.startsWith("http")
                    ? foundIconHref
                    : `${origin}/${foundIconHref.replace(/^\//, "")}`;
            }
        }

        const cleanedHtml = html
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
            .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
            .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
            .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
            .replace(/<!--[\s\S]*?-->/g, " ");

        const headings: string[] = [];
        const headingRegex = /<(h1|h2)\b[^>]*>([\s\S]*?)<\/\1>/gi;
        let hm: RegExpExecArray | null;
        while ((hm = headingRegex.exec(cleanedHtml)) !== null && headings.length < 6) {
            const cleanHeading = decodeBasicHtmlEntities(hm[2].replace(/<[^>]+>/g, " "));
            if (cleanHeading && !headings.includes(cleanHeading)) {
                headings.push(cleanHeading.slice(0, 80));
            }
        }

        const bodyRegion = cleanedHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? cleanedHtml;
        const bodySnippet = decodeBasicHtmlEntities(bodyRegion.replace(/<[^>]+>/g, " ")).slice(0, 1000);

        return {
            url: rawUrl,
            domain,
            origin,
            title: siteTitle,
            description: siteDesc,
            headings,
            bodySnippet,
            iconUrl,
            fetched: true,
        };
    } catch {
        return fallback;
    } finally {
        clearTimeout(timeoutId);
    }
}

const METADATA_COMMENT_RE = /<!--([\s\S]*?)-->/;

function rewriteFriendDescMetaAvatarFields(
    desc: string,
    updates: { nsAvatar?: string; siteAvatar?: string },
): string {
    if (!desc) return desc;
    const match = desc.match(METADATA_COMMENT_RE);
    if (!match || !match[1]) return desc;

    const segments = match[1].split("|");
    let changed = false;
    const nextSegments = segments.map((seg) => {
        if (updates.nsAvatar && seg.startsWith("nsAvatar:")) {
            const cur = seg.slice("nsAvatar:".length);
            if (cur !== updates.nsAvatar) {
                changed = true;
                return `nsAvatar:${updates.nsAvatar}`;
            }
        }
        if (updates.siteAvatar && seg.startsWith("siteAvatar:")) {
            const cur = seg.slice("siteAvatar:".length);
            if (cur !== updates.siteAvatar) {
                changed = true;
                return `siteAvatar:${updates.siteAvatar}`;
            }
        }
        return seg;
    });

    if (!changed) return desc;
    return desc.replace(METADATA_COMMENT_RE, `<!--${nextSegments.join("|")}-->`);
}

function extractFriendMetaAvatarUrls(desc?: string | null): {
    nsAvatar?: string;
    siteAvatar?: string;
    nsUid?: string;
} {
    if (!desc) return {};
    const match = desc.match(METADATA_COMMENT_RE);
    const meta = match?.[1] || "";
    const out: { nsAvatar?: string; siteAvatar?: string; nsUid?: string } = {};
    for (const seg of meta.split("|")) {
        if (seg.startsWith("nsAvatar:")) out.nsAvatar = seg.slice("nsAvatar:".length).trim();
        else if (seg.startsWith("siteAvatar:")) out.siteAvatar = seg.slice("siteAvatar:".length).trim();
        else if (seg.startsWith("space:")) {
            const m = seg.match(/space\/(\d+)/i);
            if (m?.[1]) out.nsUid = m[1];
        }
    }
    return out;
}

async function mirrorFriendAvatarAndMeta(
    env: Env | undefined,
    params: {
        avatar?: string;
        desc?: string | null;
        name?: string;
        url?: string;
        clientAvatarBase64?: string;
    },
): Promise<{ avatar?: string; desc?: string | null; mirroredCount: number; failedUrls: string[] }> {
    const failedUrls: string[] = [];
    if (!hasMirrorStorageConfigured(env)) {
        return { avatar: params.avatar, desc: params.desc, mirroredCount: 0, failedUrls };
    }

    const originalAvatar = (params.avatar || "").trim();
    const metaUrls = extractFriendMetaAvatarUrls(params.desc);
    const inferredUid =
        metaUrls.nsUid ||
        originalAvatar.match(/nodeseek\.com\/avatar\/(\d+)/i)?.[1] ||
        params.url?.match(/nodeseek\.com\/space\/(\d+)/i)?.[1] ||
        "";

    const nsKeyPrefix = inferredUid ? `ns_${inferredUid}` : "friend";
    const urlMirrorCache = new Map<string, string>();
    let mirroredCount = 0;

    const mirrorOnce = async (
        targetUrl: string | undefined,
        keyPrefix: string,
        useClientBase64: boolean,
    ): Promise<string | undefined> => {
        if (!targetUrl) return targetUrl;
        const trimmed = targetUrl.trim();
        if (!trimmed || isLocalMirroredMediaUrl(trimmed, env)) {
            return trimmed;
        }
        const cached = urlMirrorCache.get(trimmed);
        if (cached) return cached;

        const res = await mirrorExternalImageUrl(env, trimmed, {
            keyPrefix,
            folder: "avatars",
            referer: inferredUid ? `https://www.nodeseek.com/space/${inferredUid}` : undefined,
            clientBase64: useClientBase64 ? params.clientAvatarBase64 : undefined,
            timeoutMs: 3200,
        });
        if (res.mirrored && res.url) {
            mirroredCount += 1;
            urlMirrorCache.set(trimmed, res.url);
            return res.url;
        }
        failedUrls.push(trimmed);
        return trimmed;
    };

    const nextAvatar = originalAvatar
        ? await mirrorOnce(
              originalAvatar,
              originalAvatar.includes("nodeseek") ? nsKeyPrefix : "friend",
              Boolean(params.clientAvatarBase64),
          )
        : params.avatar;

    const nextNsAvatar = metaUrls.nsAvatar
        ? await mirrorOnce(metaUrls.nsAvatar, nsKeyPrefix, Boolean(params.clientAvatarBase64))
        : undefined;
    const nextSiteAvatar = metaUrls.siteAvatar
        ? await mirrorOnce(metaUrls.siteAvatar, "site", false)
        : undefined;

    const nextDesc =
        typeof params.desc === "string"
            ? rewriteFriendDescMetaAvatarFields(params.desc, {
                  nsAvatar: nextNsAvatar,
                  siteAvatar: nextSiteAvatar,
              })
            : params.desc;

    return {
        avatar: nextAvatar,
        desc: nextDesc,
        mirroredCount,
        failedUrls,
    };
}

export function FriendService(): Hono {
    const app = new Hono();

    // GET /friend - 获取友链与星标空间列表 (带边缘 CDN 缓存头，释放 Worker 算力)
    app.get('/', async (c: AppContext) => {
        const admin = c.get('admin');
        const uid = c.get('uid');
        const db = c.get('db');

        // 只读请求下发边缘 CDN 缓存头：就近边缘节点秒级响应
        if (!admin) {
            c.header('Cache-Control', 'public, max-age=15, s-maxage=60, stale-while-revalidate=120');
        }

        const friend_list = await profileAsync(c, 'friend_list_db', () => (admin
            ? db.query.friends.findMany({
                orderBy: (friends: any, { asc }: { asc: any }) => [
                    sql`CASE WHEN ${friends.sort_order} > 0 THEN 0 ELSE 1 END`,
                    asc(friends.sort_order),
                    asc(friends.createdAt)
                ]
            })
            : db.query.friends.findMany({
                where: eq(friends.accepted, 1),
                orderBy: (friends: any, { asc }: { asc: any }) => [
                    sql`CASE WHEN ${friends.sort_order} > 0 THEN 0 ELSE 1 END`,
                    asc(friends.sort_order),
                    asc(friends.createdAt)
                ]
            })));

        const apply_list = uid ? await profileAsync(c, 'friend_apply_lookup', () => db.query.friends.findFirst({ where: eq(friends.uid, uid) })) : null;
        return c.json({ friend_list, apply_list });
    });

    // POST /friend/apply - 游客免登录友链/星标空间申请通道 (status = pending)
    app.post('/apply', async (c: AppContext) => {
        const db = c.get('db');
        const env = c.get('env');
        const clientConfig = c.get('clientConfig');
        const serverConfig = c.get('serverConfig');
        const body = await profileAsync(c, 'friend_guest_apply_parse', () => c.req.json());
        const { name, desc, avatar, url } = body;

        const enable = await profileAsync(c, 'friend_apply_config', () => clientConfig.getOrDefault('friend_apply_enable', true));
        if (!enable) {
            return c.text('Friend Link Apply Disabled', 403);
        }

        const finalDesc = typeof desc === 'string' ? desc : "";
        if (!name || !avatar || !url) {
            return c.text('Invalid input', 400);
        }

        if (name.length > 100 || finalDesc.length > 5000 || avatar.length > 2000 || url.length > 1000) {
            return c.text('Invalid input', 400);
        }

        if (!isValidHttpUrl(url)) {
            return c.text('Invalid URL: must start with http:// or https://', 400);
        }

        if (!isValidSafeMediaUrl(avatar)) {
            return c.text('Invalid avatar URL: unsafe protocol not allowed', 400);
        }

        // 绑定至系统默认主用户（站长）
        const firstUser = await profileAsync(c, 'friend_apply_find_user', () => db.query.users.findFirst());
        const targetUid = firstUser ? firstUser.id : 1;

        const acceptedAvatar = await mirrorFriendAvatarAndMeta(env, {
            avatar,
            desc: finalDesc,
            name,
            url,
            clientAvatarBase64: typeof body?.clientAvatarBase64 === "string" ? body.clientAvatarBase64 : undefined,
        });

        await profileAsync(c, 'friend_guest_apply_insert', () => db.insert(friends).values({
            name,
            desc: typeof acceptedAvatar.desc === "string" ? acceptedAvatar.desc : finalDesc,
            avatar: acceptedAvatar.avatar || avatar,
            url,
            uid: targetUid,
            accepted: 0,
        }));

        const {
            webhookUrl,
            webhookMethod,
            webhookContentType,
            webhookHeaders,
            webhookBodyTemplate,
        } = await profileAsync(c, 'friend_guest_apply_webhook', () => resolveWebhookConfig(serverConfig, env));
        const frontendUrl = new URL(c.req.url).origin;
        const content = `${frontendUrl}/friends\n游客申请收录: ${name}\n${desc}\n${url}`;
        await profileAsync(c, 'friend_guest_apply_notify', () => notify(
            webhookUrl || "",
            {
                event: "friend.created",
                message: content,
                title: name,
                url: `${frontendUrl}/friends`,
                username: "游客",
                content: url,
                description: desc,
            },
            {
                method: webhookMethod,
                contentType: webhookContentType,
                headers: webhookHeaders,
                bodyTemplate: webhookBodyTemplate,
            },
        ));

        return c.text('OK');
    });

    // POST /friend/inspect - 自动嗅探目标站点元数据（title, description, favicon）并由 AI 提炼简体中文作用简介
    app.post('/inspect', async (c: AppContext) => {
        const body = await c.req.json<{ url?: string }>().catch(() => ({ url: "" }));
        const rawUrl = body?.url?.trim();
        if (!rawUrl || !isValidHttpUrl(rawUrl)) {
            return c.json({ error: "Invalid URL" }, 400);
        }

        try {
            const env = c.get('env');
            const pageCtx = await fetchFriendPageContext(rawUrl);
            const siteTitle = pageCtx.title;
            const scrapedDesc = pageCtx.description;
            const rawSiteAvatar = pageCtx.iconUrl;
            const mirroredAvatar = await mirrorExternalImageUrl(env, rawSiteAvatar, {
                keyPrefix: "site",
                folder: "avatars",
                referer: pageCtx.origin,
                timeoutMs: 3000,
            });
            const siteAvatar = mirroredAvatar.url || rawSiteAvatar;

            // 智能分类与简体中文简介提炼
            let suggestedCategory = "博客";
            let aiSummaryDesc = "";

            try {
                const env = c.get('env');
                const serverConfig = c.get('serverConfig');
                if (env && serverConfig) {
                    const headingsText = pageCtx.headings.length > 0 ? pageCtx.headings.join(" | ") : "无";
                    const aiResult = await executeAIChat(env, serverConfig, [
                        {
                            role: "system",
                            content: `你是独立画廊刊物的中文编辑助手。根据提供的网页标题、Meta 描述、主标题与正文摘要，提炼精髓并输出：
1. desc：全部使用地道【简体中文】撰写 20～65 字（不超过 90 字）的精炼说明，准确概括该站点的【实际作用、核心特色或内容价值】，可采用凝练短句或「核心定位 · 关键亮点」结构；严格保持中英文与数字间的盘古之白空格；英文站点与 GitHub 项目须意译提炼；禁止「这是一个…」「欢迎访问」等啰嗦套话，不加引号、星号、感叹号或前缀。示例：「开源服务器探针 · 支持多节点实时监控与网络路由观测」「专注前端架构与胶片摄影的独立画廊博客」。
2. category：从以下固定类别中选出最匹配的一项：['博客', '主机', '探针', '工具', '社区', '灵感']。
请直接返回规范 JSON 格式：{"desc": "精炼简体中文简介", "category": "分类名称"}`
                        },
                        {
                            role: "user",
                            content: [
                                `网站地址: ${rawUrl}`,
                                `网站标题: ${siteTitle}`,
                                `网页 Meta 描述: ${scrapedDesc || "无"}`,
                                `页面核心标题(H1/H2): ${headingsText}`,
                                `网页正文摘要: ${pageCtx.bodySnippet || "无"}`,
                            ].join("\n")
                        }
                    ], { timeoutMs: 12000 });

                    if (aiResult.success && aiResult.reply) {
                        try {
                            const jsonMatch = aiResult.reply.match(/\{[\s\S]*\}/);
                            if (jsonMatch) {
                                const parsedAi = JSON.parse(jsonMatch[0]);
                                if (parsedAi.desc && typeof parsedAi.desc === "string") {
                                    const candidate = cleanAIRefinedDesc(parsedAi.desc);
                                    if (candidate && hasChineseText(candidate)) {
                                        aiSummaryDesc = candidate;
                                    }
                                }
                                if (parsedAi.category && typeof parsedAi.category === "string") {
                                    const candidateCat = normalizeServerFriendCategory(parsedAi.category);
                                    if ((VALID_FRIEND_CATEGORIES as readonly string[]).includes(candidateCat)) {
                                        suggestedCategory = candidateCat;
                                    }
                                }
                            } else {
                                const fallbackText = cleanAIRefinedDesc(aiResult.reply);
                                if (fallbackText && hasChineseText(fallbackText)) {
                                    aiSummaryDesc = fallbackText;
                                }
                            }
                        } catch (err) {
                            console.warn("[friends] Failed to parse AI summary JSON for friend probe:", err instanceof Error ? err.message : String(err));
                        }
                    }
                }
            } catch (err) {
                console.warn("[friends] Friend AI summary enrichment failed:", err instanceof Error ? err.message : String(err));
            }

            suggestedCategory = classifyFriendCategoryHeuristic(
                `${pageCtx.domain} ${siteTitle} ${scrapedDesc} ${pageCtx.headings.join(" ")} ${pageCtx.bodySnippet}`,
                suggestedCategory,
            );

            const siteDesc = aiSummaryDesc
                ? aiSummaryDesc
                : buildChineseFallbackDesc({
                    url: rawUrl,
                    domain: pageCtx.domain,
                    title: siteTitle,
                    scrapedDesc,
                    category: suggestedCategory,
                });

            return c.json({
                name: siteTitle,
                desc: siteDesc,
                avatar: siteAvatar,
                url: rawUrl,
                domain: pageCtx.domain,
                category: suggestedCategory,
            });
        } catch (e: any) {
            return c.json({ error: e.message || "Inspect failed" }, 400);
        }
    });

    // POST /friend/extract-source-avatar - 提取 NodeSeek 坛友资产 (UID、昵称、Lv等级、鸡腿、发帖、评论) 并持久化头像
    app.post('/extract-source-avatar', async (c: AppContext) => {
        const body: any = await c.req.json().catch(() => ({}));
        const rawUrl = (body?.sourceUrl || "")?.trim();
        if (!rawUrl) {
            return c.json({ error: "Missing source URL or UID" }, 400);
        }

        const env = c.get('env');
        const origin = new URL(c.req.url).origin;

        try {
            let avatarFetchUrl = "";
            let inferredName = body?.name?.trim() || "";
            let fileExt = "png";
            let nsDetail: any = null;

            let nsUid = "";
            const pureDigits = rawUrl.match(/^\d{1,8}$/);
            if (pureDigits) {
                nsUid = pureDigits[0];
            } else {
                const nsMatch = rawUrl.match(/nodeseek\.com\/space\/(\d+)/i) || rawUrl.match(/space\/(\d+)/i);
                if (nsMatch && nsMatch[1]) {
                    nsUid = nsMatch[1];
                }
            }

            let debugLog: any = {};
            if (nsUid) {
                const nsHeaders = {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    "Referer": `https://www.nodeseek.com/space/${nsUid}`,
                    "Accept": "application/json, text/plain, */*",
                };

                // 尝试直接 fetch 并验证响应是有效 JSON 而非 IPv6 / Cloudflare 拦截页面
                const tryParseNsJson = (text: string): any => {
                    if (!text || text.includes("<!DOCTYPE") || text.includes("<html") || text.includes("ipv6") || text.includes("IPv6") || text.includes("DNS") || text.includes("Just a moment") || text.includes("cf-challenge")) return null;
                    try { return JSON.parse(text); } catch { return null; }
                };

                const safeFetch = async (url: string, opts: any = {}, timeoutMs = 1500): Promise<string> => {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), timeoutMs);
                    try {
                        const r = await fetch(url, { ...opts, signal: ctrl.signal });
                        clearTimeout(tid);
                        return r.ok ? await r.text().catch(() => "") : "";
                    } catch {
                        clearTimeout(tid);
                        return "";
                    }
                };

                const apiUrl = `https://www.nodeseek.com/api/account/getInfo/${nsUid}`;
                let infoRes: any = null;

                // 优先直接使用客户端本地网络上送的真实坛友资料
                if (body?.clientNsDetail) {
                    nsDetail = body.clientNsDetail;
                }

                // 若客户端未上送，降级尝试 Worker 直连与无头嗅探
                if (!nsDetail) {
                    const directText = await safeFetch(apiUrl, { headers: nsHeaders }, 1200);
                    infoRes = tryParseNsJson(directText);

                    if (!infoRes?.detail) {
                        try {
                            const mUrl = `https://api.microlink.io/?url=${encodeURIComponent(apiUrl)}&data.body=%7B%22selector%22%3A%22body%22%7D`;
                            const mText = await safeFetch(mUrl, { headers: { "Accept": "application/json" } }, 5000);
                            if (mText) {
                                const mData = JSON.parse(mText) as { data?: { body?: string } };
                                const cleanJson = (mData?.data?.body || "").replace(/<[^>]+>/g, "").trim();
                                const parsed = JSON.parse(cleanJson);
                                if (parsed?.detail) {
                                    infoRes = parsed;
                                }
                            }
                        } catch (err) {
                            console.warn("[friends] Failed to parse Microlink NodeSeek response:", err instanceof Error ? err.message : String(err));
                        }
                    }

                    if (infoRes?.detail) {
                        nsDetail = infoRes.detail;
                    }
                }
                // 标记数据来源：后端已获取 vs 需要客户端兜底
                debugLog.nsDetailResolved = !!nsDetail;
                inferredName = nsDetail?.member_name || body?.name?.trim() || "";
                avatarFetchUrl = `https://www.nodeseek.com/avatar/${nsUid}.png`;
            } else if (rawUrl.includes("github.com/")) {
                const ghMatch = rawUrl.match(/github\.com\/([a-zA-Z0-9_\-]+)/i);
                if (ghMatch && ghMatch[1]) {
                    const ghUser = ghMatch[1];
                    inferredName = inferredName || ghUser;
                    avatarFetchUrl = `https://github.com/${ghUser}.png?size=200`;
                }
            } else {
                const u = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
                inferredName = inferredName || u.hostname;
                avatarFetchUrl = `https://www.google.com/s2/favicons?domain=${u.hostname}&sz=128`;
            }

            // 拉取头像并安全持久化至 R2（增加多级 IPv4 代理穿透降级，杜绝将 IPv6 错误页存入 R2）
            let imageBuffer: ArrayBuffer | null = null;
            let contentType = "image/png";

            // 优先检查客户端是否传来了 Base64 图片数据（客户端直连兜底）
            if (body?.clientAvatarBase64 && typeof body.clientAvatarBase64 === "string") {
                try {
                    const base64Data = body.clientAvatarBase64.replace(/^data:image\/\w+;base64,/, "");
                    const binaryString = atob(base64Data);
                    const len = binaryString.length;
                    const bytes = new Uint8Array(len);
                    for (let i = 0; i < len; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    if (bytes.length > 100 && bytes[0] !== 0x3c) {
                        imageBuffer = bytes.buffer;
                    }
                } catch (err) {
                    console.warn("[friends] Failed to decode client base64 avatar:", err instanceof Error ? err.message : String(err));
                }
            }

            const isValidImageBuffer = (buf: ArrayBuffer, ct: string): { valid: boolean; ext: string; contentType: string } => {
                if (!buf || buf.byteLength < 100) return { valid: false, ext: "png", contentType: "image/png" };
                const u8 = new Uint8Array(buf);
                // 1. 常见二进制图片魔数判断
                if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) {
                    return { valid: true, ext: "png", contentType: "image/png" };
                }
                if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
                    return { valid: true, ext: "jpg", contentType: "image/jpeg" };
                }
                if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) {
                    return { valid: true, ext: "gif", contentType: "image/gif" };
                }
                if (u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46) {
                    return { valid: true, ext: "webp", contentType: "image/webp" };
                }
                // 2. SVG 矢量图片文本嗅探（兼容 NodeSeek 原生 SVG 头像）
                const snippet = new TextDecoder().decode(u8.slice(0, 400)).trim().toLowerCase();
                if (snippet.includes("<svg") && (snippet.includes("xmlns") || snippet.includes("viewbox") || snippet.includes("width") || snippet.includes("height"))) {
                    if (!snippet.includes("<!doctype") && !snippet.includes("<html") && !snippet.includes("just a moment")) {
                        return { valid: true, ext: "svg", contentType: "image/svg+xml" };
                    }
                }
                return { valid: false, ext: "png", contentType: "image/png" };
            };

            const fetchImageWithFallback = async (primaryUrl: string): Promise<{ buffer: ArrayBuffer | null; ct: string; ext: string }> => {
                try {
                    const ctrl = new AbortController();
                    const tid = setTimeout(() => ctrl.abort(), 3500);
                    const imgRes = await fetch(primaryUrl, {
                        headers: {
                            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                            "Referer": nsUid ? `https://www.nodeseek.com/space/${nsUid}` : `${new URL(primaryUrl).origin}/`,
                            "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/x-icon,image/*,*/*;q=0.8",
                        },
                        signal: ctrl.signal,
                    });
                    clearTimeout(tid);
                    if (imgRes.ok) {
                        const ct = imgRes.headers.get("content-type") || "";
                        if (!(ct.includes("text/html") && !ct.includes("svg"))) {
                            const buf = await imgRes.arrayBuffer();
                            const checked = validateAndDetectImageBuffer(buf, ct);
                            if (checked.valid) {
                                return { buffer: buf, ct: checked.contentType, ext: checked.ext };
                            }
                        }
                    }
                } catch (err) {
                    console.warn("[friends] Avatar image fetch attempt failed:", err instanceof Error ? err.message : String(err));
                }
                return { buffer: null, ct: "image/png", ext: "png" };
            };

            if (!imageBuffer && avatarFetchUrl) {
                const result = await fetchImageWithFallback(avatarFetchUrl);
                imageBuffer = result.buffer;
                if (result.buffer) {
                    fileExt = result.ext;
                    contentType = result.ct;
                }
            }

            let finalAvatarUrl = avatarFetchUrl;
            let mirroredToR2 = false;
            if (imageBuffer && imageBuffer.byteLength >= 32 && hasMirrorStorageConfigured(env)) {
                try {
                    const stored = await storeMediaBufferToR2(
                        env,
                        imageBuffer,
                        contentType,
                        fileExt,
                        nsUid ? `ns_${nsUid}` : "site",
                        "avatars",
                    );
                    finalAvatarUrl = stored.url;
                    mirroredToR2 = true;
                } catch (err) {
                    console.warn("[friends] Failed to store extracted avatar in R2:", err instanceof Error ? err.message : String(err));
                    finalAvatarUrl = avatarFetchUrl;
                }
            }

            return c.json({
                success: true,
                avatarUrl: finalAvatarUrl,
                mirrored: mirroredToR2,
                inferredName,
                nsDetail,
                spaceUrl: nsUid ? (rawUrl.includes("space") ? rawUrl : `https://www.nodeseek.com/space/${nsUid}#/general`) : undefined,
                suggestedDesc: nsDetail?.bio ? nsDetail.bio.trim().slice(0, MAX_FRIEND_DESC_LEN) : (inferredName ? `${inferredName}的空间` : "个人技术生活随想"),
                debug: debugLog,
            });
        } catch (e: any) {
            return c.json({ error: e.message || "Extract failed" }, 500);
        }
    });

    // POST /friend/ai-refine-desc - AI 智能精炼简介（提炼核心精髓与优雅简体中文排版，支持自定义 prompt_friend 与多角度重提）
    app.post('/ai-refine-desc', async (c: AppContext) => {
        const body: any = await c.req.json().catch(() => ({}));
        const url = typeof body?.url === "string" ? body.url.trim() : "";
        const title = typeof body?.title === "string" ? body.title.trim() : "";
        const curDesc = typeof body?.currentDesc === "string" ? body.currentDesc.trim() : "";
        const previousDesc = typeof body?.previousDesc === "string" ? body.previousDesc.trim() : "";
        const attempt = typeof body?.attempt === "number" && Number.isFinite(body.attempt) && body.attempt >= 1
            ? Math.floor(body.attempt)
            : 1;
        const ns = body?.nsData;
        const cat = typeof body?.category === "string" && body.category.trim()
            ? normalizeServerFriendCategory(body.category)
            : "博客";

        if (!url && !title && !curDesc && !ns) {
            return c.json({ error: "请先填写站点链接、名称或简介后再使用 AI 精炼" }, 400);
        }

        const pageCtx = isValidHttpUrl(url) ? await fetchFriendPageContext(url, 3000) : null;
        const resolvedDomain = pageCtx?.domain || (() => {
            try { return url ? new URL(url).hostname : "site"; } catch { return "site"; }
        })();

        const env = c.get('env');
        const serverConfig = c.get('serverConfig');

        if (!env || !serverConfig) {
            const fallbackDesc = buildChineseFallbackDesc({
                url,
                domain: resolvedDomain,
                title: title || pageCtx?.title || "",
                scrapedDesc: curDesc || pageCtx?.description || "",
                category: cat,
                nsMemberName: ns?.member_name || ns?.name,
            });
            return c.json({
                success: true,
                desc: fallbackDesc,
                source: "fallback",
                attempt,
                warning: "AI 服务上下文未配置，已使用规则摘要",
            });
        }

        const aiConfig = await getAIConfig(serverConfig);
        const angleHints = [
            "",
            "请换一个更清晰、侧重说明该页面提供的核心功能或实际服务的视角来表述",
            "请换一个侧重说明适用人群、内容主题或核心使用场景的视角来表述",
            "请用更凝练直观的简体中文重写该站点的核心价值，避免沿用旧句式",
        ];
        const angleHint = attempt > 1
            ? angleHints[Math.min(attempt - 1, angleHints.length - 1)]
            : "";

        const systemPrompt =
            aiConfig.prompt_friend && aiConfig.prompt_friend.trim().length > 0
                ? aiConfig.prompt_friend.trim()
                : DEFAULT_PROMPT_FRIEND_REFINE;

        const userPrompt = [
            `站点网址: ${url || "未提供"}`,
            `站点名称/标题: ${title || pageCtx?.title || "未提供"}`,
            `站点分类: ${cat}`,
            pageCtx?.fetched ? `实时抓取网页标题: ${pageCtx.title}` : "",
            pageCtx?.description ? `实时抓取 Meta 描述: ${pageCtx.description}` : "",
            pageCtx?.headings?.length ? `实时抓取页面主标题: ${pageCtx.headings.join(" | ")}` : "",
            pageCtx?.bodySnippet ? `实时抓取正文摘要: ${pageCtx.bodySnippet}` : "",
            `当前表单简介: ${curDesc || "未提供"}`,
            (attempt > 1 || previousDesc) && previousDesc
                ? `上一版旧简介（第 ${Math.max(1, attempt - 1)} 版，严禁原样复读）: ${previousDesc}`
                : "",
            angleHint ? `本次提炼要求（第 ${attempt} 次）: ${angleHint}` : "",
            ns ? `来源 NodeSeek 坛友: ${ns.name || ns.member_name} (Lv.${ns.rank || 1}, 鸡腿:${ns.coin || 0})` : "",
        ].filter(Boolean).join("\n");

        const baseMessages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
        ];

        try {
            const aiRes = await executeAIChat(env, serverConfig, baseMessages, { timeoutMs: 18000 });
            if (!aiRes.success) {
                return c.json({ error: aiRes.error || "AI 服务调用失败" }, 502);
            }

            let aiRefined = cleanAIRefinedDesc(aiRes.reply);
            const needsRetry =
                !aiRefined ||
                !hasChineseText(aiRefined) ||
                ((attempt > 1 || Boolean(previousDesc)) && previousDesc && aiRefined === previousDesc);

            if (needsRetry) {
                const retryPrompt = !hasChineseText(aiRefined)
                    ? "你上一次输出未使用简体中文。请严格按照系统提示词要求，使用地道简体中文输出单行精炼简介，不带引号和前缀。"
                    : `你上一次输出与旧简介「${previousDesc}」完全相同。请换一个更有辨识度的角度，按系统提示词要求用精炼优雅的简体中文重新提炼，绝不复读原句。`;

                const retryRes = await executeAIChat(
                    env,
                    serverConfig,
                    [
                        ...baseMessages,
                        { role: "assistant", content: aiRes.reply || aiRefined || "" },
                        { role: "user", content: retryPrompt },
                    ],
                    { timeoutMs: 12000 },
                );
                if (!retryRes.success) {
                    if (!aiRefined || !hasChineseText(aiRefined)) {
                        return c.json({ error: retryRes.error || "AI 服务调用失败" }, 502);
                    }
                } else if (retryRes.reply) {
                    const retryCleaned = cleanAIRefinedDesc(retryRes.reply);
                    if (retryCleaned && hasChineseText(retryCleaned)) {
                        aiRefined = retryCleaned;
                    }
                }
            }

            if (!aiRefined || !hasChineseText(aiRefined)) {
                return c.json({ error: "AI 未能生成有效简体中文简介（返回不含中文），请检查模型设置或调整「星邻提炼」提示词后重试" }, 502);
            }

            return c.json({ success: true, desc: aiRefined, source: "ai", attempt });
        } catch (err: any) {
            console.warn("[friends] AI friend bio refinement failed:", err instanceof Error ? err.message : String(err));
            return c.json({ error: err?.message || "AI 精炼服务异常" }, 502);
        }
    });

    // POST /friend - 管理员直接收录 / 用户已登录申请
    app.post('/', async (c: AppContext) => {
        const admin = c.get('admin');
        const uid = c.get('uid');
        const username = c.get('username');
        const db = c.get('db');
        const env = c.get('env');
        const clientConfig = c.get('clientConfig');
        const serverConfig = c.get('serverConfig');
        const body = await profileAsync(c, 'friend_create_parse', () => c.req.json());
        const { name, desc, avatar, url } = body;

        const enable = await profileAsync(c, 'friend_create_config', () => clientConfig.getOrDefault('friend_apply_enable', true));
        if (!enable && !admin) {
            return c.text('Friend Link Apply Disabled', 403);
        }

        if (!uid) {
            return c.text('Unauthorized', 401);
        }

        const finalDesc = typeof desc === 'string' ? desc : "";
        if (!name || !avatar || !url) {
            return c.text('Invalid input', 400);
        }

        if (name.length > 100 || finalDesc.length > 5000 || avatar.length > 2000 || url.length > 1000) {
            return c.text('Invalid input', 400);
        }

        if (!isValidHttpUrl(url)) {
            return c.text('Invalid URL: must start with http:// or https://', 400);
        }

        if (!isValidSafeMediaUrl(avatar)) {
            return c.text('Invalid avatar URL: unsafe protocol not allowed', 400);
        }

        if (!admin) {
            const exist = await profileAsync(c, 'friend_create_existing', () => db.query.friends.findFirst({ where: eq(friends.uid, uid) }));
            if (exist) {
                return c.text('Already sent', 400);
            }
        }

        const mirroredOnCreate = await mirrorFriendAvatarAndMeta(env, {
            avatar,
            desc: finalDesc,
            name,
            url,
            clientAvatarBase64: typeof body?.clientAvatarBase64 === "string" ? body.clientAvatarBase64 : undefined,
        });

        const accepted = admin ? 1 : 0;
        await profileAsync(c, 'friend_create_insert', () => db.insert(friends).values({
            name,
            desc: typeof mirroredOnCreate.desc === "string" ? mirroredOnCreate.desc : finalDesc,
            avatar: mirroredOnCreate.avatar || avatar,
            url,
            uid: uid,
            accepted,
        }));

        if (!admin) {
            const {
                webhookUrl,
                webhookMethod,
                webhookContentType,
                webhookHeaders,
                webhookBodyTemplate,
            } = await profileAsync(c, 'friend_create_webhook_config', () => resolveWebhookConfig(serverConfig, env));
            const frontendUrl = new URL(c.req.url).origin;
            const authorName = username || "游客";
            const content = `${frontendUrl}/friends\n${authorName} 申请友链: ${name}\n${desc}\n${url}`;
            await profileAsync(c, 'friend_create_notify', () => notify(
                webhookUrl || "",
                {
                    event: "friend.created",
                    message: content,
                    title: name,
                    url: `${frontendUrl}/friends`,
                    username: authorName,
                    content: url,
                    description: desc,
                },
                {
                    method: webhookMethod,
                    contentType: webhookContentType,
                    headers: webhookHeaders,
                    bodyTemplate: webhookBodyTemplate,
                },
            ));
        }
        return c.text('OK');
    });

    // PUT /friend/:id - 更新友链
    app.put('/:id', async (c: AppContext) => {
        const admin = c.get('admin');
        const uid = c.get('uid');
        const username = c.get('username');
        const db = c.get('db');
        const env = c.get('env');
        const clientConfig = c.get('clientConfig');
        const serverConfig = c.get('serverConfig');
        const id = c.req.param('id');
        const id_num = parseInt(id);
        if (Number.isNaN(id_num) || id_num <= 0) {
            return c.text('Invalid friend ID', 400);
        }
        const body = await profileAsync(c, 'friend_update_parse', () => c.req.json());
        const { name, desc, avatar, url, accepted, sort_order } = body;

        const enable = await profileAsync(c, 'friend_update_config', () => clientConfig.getOrDefault('friend_apply_enable', true));
        if (!enable && !admin) {
            return c.text('Friend Link Apply Disabled', 403);
        }

        if (!uid) {
            return c.text('Unauthorized', 401);
        }

        if (url && !isValidHttpUrl(url)) {
            return c.text('Invalid URL: must start with http:// or https://', 400);
        }

        if (avatar && !isValidSafeMediaUrl(avatar)) {
            return c.text('Invalid avatar URL: unsafe protocol not allowed', 400);
        }

        if (name && name.length > 100) return c.text('Name too long', 400);
        if (desc && desc.length > 3000) return c.text('Desc too long', 400);

        const friend = await profileAsync(c, 'friend_update_lookup', () => db.query.friends.findFirst({ where: eq(friends.id, id_num) }));
        if (!friend) {
            return c.text('Not found', 404);
        }

        if (!admin && friend.uid !== uid) {
            return c.text('Unauthorized', 401);
        }

        const updateData: any = {};
        if (name !== undefined) updateData.name = name;
        if (desc !== undefined) updateData.desc = desc;
        if (avatar !== undefined) updateData.avatar = avatar;
        if (url !== undefined) updateData.url = url;
        if (admin && accepted !== undefined) updateData.accepted = accepted;
        if (admin && sort_order !== undefined) updateData.sort_order = sort_order;

        if (avatar !== undefined || desc !== undefined) {
            const mirroredOnUpdate = await mirrorFriendAvatarAndMeta(env, {
                avatar: avatar ?? friend.avatar,
                desc: desc ?? friend.desc,
                name: name ?? friend.name,
                url: url ?? friend.url,
                clientAvatarBase64: typeof body?.clientAvatarBase64 === "string" ? body.clientAvatarBase64 : undefined,
            });
            if (avatar !== undefined && mirroredOnUpdate.avatar) {
                updateData.avatar = mirroredOnUpdate.avatar;
            }
            if (desc !== undefined && mirroredOnUpdate.desc !== undefined) {
                updateData.desc = mirroredOnUpdate.desc;
            }
        }

        await profileAsync(c, 'friend_update_exec', () => db.update(friends).set(updateData).where(eq(friends.id, id_num)));

        // 若管理员审批通过，触发 Webhook 提醒
        if (admin && accepted === 1 && friend.accepted === 0) {
            const {
                webhookUrl,
                webhookMethod,
                webhookContentType,
                webhookHeaders,
                webhookBodyTemplate,
            } = await profileAsync(c, 'friend_update_webhook_config', () => resolveWebhookConfig(serverConfig, env));
            const frontendUrl = new URL(c.req.url).origin;
            const content = `${frontendUrl}/friends\n友链已通过审核: ${friend.name}\n${friend.url}`;
            await profileAsync(c, 'friend_update_notify', () => notify(
                webhookUrl || "",
                {
                    event: "friend.accepted",
                    message: content,
                    title: friend.name,
                    url: `${frontendUrl}/friends`,
                    username: username || "系统管理员",
                    content: friend.url,
                    description: friend.desc || "",
                },
                {
                    method: webhookMethod,
                    contentType: webhookContentType,
                    headers: webhookHeaders,
                    bodyTemplate: webhookBodyTemplate,
                },
            ));
        }

        return c.text('OK');
    });

    // POST /friend/mirror-avatars - 管理员一键将全站外链头像与论坛角标自动镜像至 R2
    app.post('/mirror-avatars', async (c: AppContext) => {
        const admin = c.get('admin');
        const db = c.get('db');
        const env = c.get('env');

        if (!admin) {
            return c.json({ success: false, error: '仅管理员可执行批量镜像' }, 403);
        }
        if (!hasMirrorStorageConfigured(env)) {
            return c.json({ success: false, error: '尚未配置 R2 / S3 存储桶' }, 400);
        }

        const body = await c.req.json<{
            friendIds?: number[];
            clientImages?: Record<string, string>;
        }>().catch(() => ({ friendIds: undefined, clientImages: undefined }));

        const allFriends = await db.query.friends.findMany();
        const targetIds = Array.isArray(body?.friendIds) && body.friendIds.length > 0
            ? new Set(body.friendIds.map(Number))
            : null;
        const clientImages = body?.clientImages || {};

        let migrated = 0;
        let alreadyLocal = 0;
        const failedItems: Array<{ id: number; name: string; avatar: string; nsUid?: string }> = [];

        for (const f of allFriends) {
            if (targetIds && !targetIds.has(f.id)) continue;

            const meta = extractFriendMetaAvatarUrls(f.desc);
            const hasExternalMain = Boolean(f.avatar && !isLocalMirroredMediaUrl(f.avatar, env));
            const hasExternalNs = Boolean(meta.nsAvatar && !isLocalMirroredMediaUrl(meta.nsAvatar, env));
            const hasExternalSite = Boolean(meta.siteAvatar && !isLocalMirroredMediaUrl(meta.siteAvatar, env));

            if (!hasExternalMain && !hasExternalNs && !hasExternalSite) {
                alreadyLocal += 1;
                continue;
            }

            const clientB64 = clientImages[String(f.id)] || (meta.nsUid ? clientImages[meta.nsUid] : undefined);
            const res = await mirrorFriendAvatarAndMeta(env, {
                avatar: f.avatar,
                desc: f.desc,
                name: f.name,
                url: f.url,
                clientAvatarBase64: clientB64,
            });

            const avatarChanged = Boolean(res.avatar && res.avatar !== f.avatar);
            const descChanged = typeof res.desc === "string" && res.desc !== (f.desc || "");
            if (avatarChanged || descChanged) {
                await db
                    .update(friends)
                    .set({
                        ...(avatarChanged && res.avatar ? { avatar: res.avatar } : {}),
                        ...(descChanged ? { desc: res.desc ?? "" } : {}),
                    })
                    .where(eq(friends.id, f.id));
                migrated += 1;
            }

            const nextMeta = extractFriendMetaAvatarUrls(descChanged ? (res.desc || "") : f.desc);
            const stillExternal =
                !isLocalMirroredMediaUrl(avatarChanged ? res.avatar : f.avatar, env) ||
                Boolean(nextMeta.nsAvatar && !isLocalMirroredMediaUrl(nextMeta.nsAvatar, env)) ||
                Boolean(nextMeta.siteAvatar && !isLocalMirroredMediaUrl(nextMeta.siteAvatar, env));

            if (stillExternal) {
                failedItems.push({
                    id: f.id,
                    name: f.name,
                    avatar: avatarChanged && res.avatar ? res.avatar : f.avatar,
                    nsUid: meta.nsUid,
                });
            }
        }

        return c.json({
            success: true,
            total: targetIds ? targetIds.size : allFriends.length,
            migrated,
            alreadyLocal,
            failed: failedItems.length,
            failedItems,
        });
    });

    // DELETE /friend/:id - 删除友链
    app.delete('/:id', async (c: AppContext) => {
        const admin = c.get('admin');
        const uid = c.get('uid');
        const db = c.get('db');
        const id = c.req.param('id');
        const id_num = parseInt(id);
        if (Number.isNaN(id_num) || id_num <= 0) {
            return c.text('Invalid friend ID', 400);
        }

        const friend = await profileAsync(c, 'friend_delete_lookup', () => db.query.friends.findFirst({ where: eq(friends.id, id_num) }));
        if (!friend) {
            return c.text('Not found', 404);
        }

        if (!admin && friend.uid !== uid) {
            return c.text('Unauthorized', 401);
        }

        await profileAsync(c, 'friend_delete_exec', () => db.delete(friends).where(eq(friends.id, id_num)));
        return c.text('OK');
    });

    // POST /friend/rename-categories - 管理员批量重命名或归并现有友链的分组前缀，保持与分类配置同步
    app.post('/rename-categories', async (c: AppContext) => {
        const admin = c.get('admin');
        const db = c.get('db');

        if (!admin) {
            return c.json({ success: false, error: '仅管理员可批量迁移友链分组' }, 403);
        }

        const body = await c.req.json<{
            renames?: Array<{ from?: string; to?: string }>;
        }>().catch(() => ({ renames: [] }));

        const rawRenames = Array.isArray(body?.renames) ? body.renames : [];
        const renameMap = new Map<string, string>();
        for (const item of rawRenames) {
            const fromName = typeof item?.from === "string" ? item.from.trim() : "";
            const toName = typeof item?.to === "string" ? item.to.trim() : "";
            if (!fromName || !toName || fromName === toName || toName === "全部") {
                continue;
            }
            renameMap.set(fromName, toName);
            const normalizedFrom = normalizeServerFriendCategory(fromName);
            if (normalizedFrom && normalizedFrom !== fromName && !renameMap.has(normalizedFrom)) {
                renameMap.set(normalizedFrom, toName);
            }
        }

        if (renameMap.size === 0) {
            return c.json({ success: true, updatedCount: 0, updatedIds: [] });
        }

        const allFriends = await db.query.friends.findMany();
        const updatedIds: number[] = [];

        for (const f of allFriends) {
            const result = renameFriendDescCategories({
                desc: f.desc,
                url: f.url,
                renameMap,
            });
            if (!result.updated) {
                continue;
            }
            await db.update(friends).set({ desc: result.nextDesc }).where(eq(friends.id, f.id));
            updatedIds.push(f.id);
        }

        return c.json({
            success: true,
            updatedCount: updatedIds.length,
            updatedIds,
        });
    });

    return app;
}

// 友链自动健康检测定时任务
export async function friendCrontab(
    env: Env,
    ctx: ExecutionContext,
    db: DB,
    cache: CacheImpl,
    serverConfig: CacheImpl,
    clientConfig: CacheImpl
) {
    const enable = await serverConfig.getOrDefault('friend_crontab', true);
    const ua = await serverConfig.get('friend_ua') || 'Rin-Check/0.1.0';

    if (!enable) {
        console.info('friend crontab disabled');
        return;
    }

    const friend_list = await db.query.friends.findMany();
    console.info(`total friends: ${friend_list.length}`);

    let health = 0;
    let unhealthy = 0;

    for (const friend of friend_list) {
        if (!isSafePublicUrl(friend.url)) {
            console.warn(`[FriendCrontab] Skipping non-public URL for ${friend.name}: ${friend.url}`);
            continue;
        }
        console.info(`checking ${friend.name}: ${friend.url}`);
        try {
            const response = await fetch(new Request(friend.url, {
                method: 'GET',
                headers: { 'User-Agent': ua }
            }));

            const avatarMirrorUpdate = hasMirrorStorageConfigured(env)
                ? await mirrorFriendAvatarAndMeta(env, {
                      avatar: friend.avatar,
                      desc: friend.desc,
                      name: friend.name,
                      url: friend.url,
                  })
                : null;
            const mirroredPatch: Record<string, unknown> = {};
            if (avatarMirrorUpdate?.avatar && avatarMirrorUpdate.avatar !== friend.avatar) {
                mirroredPatch.avatar = avatarMirrorUpdate.avatar;
            }
            if (typeof avatarMirrorUpdate?.desc === "string" && avatarMirrorUpdate.desc !== (friend.desc || "")) {
                mirroredPatch.desc = avatarMirrorUpdate.desc;
            }

            if (response.ok) {
                ctx.waitUntil(db.update(friends).set({ health: "", ...mirroredPatch }).where(eq(friends.id, friend.id)));
                health++;
            } else {
                ctx.waitUntil(db.update(friends).set({ health: `${response.status}`, ...mirroredPatch }).where(eq(friends.id, friend.id)));
                unhealthy++;
            }
        } catch (e: any) {
            console.error(e.message);
            ctx.waitUntil(db.update(friends).set({ health: e.message }).where(eq(friends.id, friend.id)));
            unhealthy++;
        }
    }

    console.info(`update friends health done. Total: ${health + unhealthy}, Healthy: ${health}, Unhealthy: ${unhealthy}`);
}
