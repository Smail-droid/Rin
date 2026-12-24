import { createElement, Fragment, type ReactNode } from "react";
import {
    type AvatarDisplayMode,
    type NodeSeekUserData,
    type ParsedFriendMeta,
    PRESET_CATEGORIES,
    formatFriendDesc,
    normalizeCategory,
    parseFriendCategory,
    sanitizeAvatarUrl,
} from "../../utils/friend-meta";

export type { AvatarDisplayMode, NodeSeekUserData, ParsedFriendMeta };
export type NSUserData = NodeSeekUserData;

export {
    PRESET_CATEGORIES,
    formatFriendDesc,
    normalizeCategory,
    parseFriendCategory,
    sanitizeAvatarUrl,
};

export const FRIEND_LIST_STYLE_STORAGE_KEY = "rin_friends_view_style";

export type FriendViewStyle = "card" | "compact" | "polaroid";

export const DEFAULT_FRIEND_CATEGORIES: string[] = PRESET_CATEGORIES.filter((c) => c !== "全部");

export type FriendItem = {
    name: string;
    id: number;
    uid: number;
    avatar: string;
    createdAt: string | Date;
    updatedAt: string | Date;
    desc: string | null;
    url: string;
    accepted: number;
    health: string;
    sort_order?: number | null;
};

export interface ParsedNodeSeekText {
    name?: string;
    rank?: number;
    coin?: number;
    days?: number;
    posts?: number;
    comments?: number;
    bio?: string;
}

/**
 * Hand-crafted vector diamond rank badge icon (zero native emoji).
 */
export function DiamondRankSvg({ className = "w-3 h-3" }: { className?: string }) {
    return createElement(
        "svg",
        {
            className,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: "2",
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": true,
        },
        createElement("path", { d: "M6 3h12l4 6-10 12L2 9z", fill: "currentColor", fillOpacity: "0.2" }),
        createElement("path", { d: "M11 3 8 9l4 12 4-12-3-6" }),
        createElement("path", { d: "M2 9h20" }),
    );
}

/**
 * Hand-crafted vector drumstick SVG icon used for NodeSeek coin metrics.
 */
export function DrumstickIcon({ className = "w-3.5 h-3.5 text-amber-500 shrink-0" }: { className?: string }) {
    return createElement(
        "svg",
        {
            "data-icon": "drumstick",
            "aria-hidden": true,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: "1.75",
            strokeLinecap: "round",
            strokeLinejoin: "round",
            className,
        },
        createElement("path", { d: "M15.4 15.63a7.875 6.125 45 1 1 2.23-2.23l-2.23 2.23Z" }),
        createElement("path", { d: "M10.9 14.1 6.5 18.5a2 2 0 1 1-2.83-2.83l.53-.53a2 2 0 1 1 2.83-2.83L9.9 9.5" }),
    );
}

/**
 * Compact NodeSeek account metrics strip rendering UID link, rank diamond, drumstick coins, and join days.
 */
export function NodeSeekAccountCard({
    uid,
    nsData,
    centered = false,
    className = "",
}: {
    uid: string | null;
    nsData?: NSUserData;
    centered?: boolean;
    className?: string;
}) {
    if (!uid && !nsData) return null;
    const hasLeadingUid = Boolean(uid);
    const hasRank = nsData?.rank !== undefined;
    const hasCoin = nsData?.coin !== undefined;
    const hasDays = nsData?.days !== undefined;

    const children: ReactNode[] = [];
    if (uid) {
        children.push(
            createElement(
                "a",
                {
                    key: "uid",
                    href: `https://www.nodeseek.com/space/${uid}#/general`,
                    target: "_blank",
                    rel: "noreferrer",
                    className: "inline-flex items-center text-theme/90 hover:text-theme font-semibold transition whitespace-nowrap shrink-0",
                    title: "直达 NodeSeek 个人空间",
                },
                `NS #${uid}`,
            ),
        );
    }

    if (hasRank) {
        children.push(
            createElement(
                Fragment,
                { key: "rank" },
                hasLeadingUid ? createElement("span", { "aria-hidden": true }, "·") : null,
                createElement(
                    "span",
                    { className: "inline-flex items-center gap-0.5 text-ink whitespace-nowrap shrink-0" },
                    createElement(DiamondRankSvg, { className: "w-2.5 h-2.5 text-amber-500 shrink-0" }),
                    createElement("span", null, `Lv.${nsData?.rank}`),
                ),
            ),
        );
    }

    if (hasCoin) {
        children.push(
            createElement(
                Fragment,
                { key: "coin" },
                hasLeadingUid || hasRank ? createElement("span", { "aria-hidden": true }, "·") : null,
                createElement(
                    "span",
                    { className: "inline-flex items-center gap-0.5 whitespace-nowrap shrink-0", title: "鸡腿数量" },
                    createElement(DrumstickIcon, { className: "w-3.5 h-3.5 text-amber-500 shrink-0" }),
                    createElement("span", null, nsData?.coin),
                ),
            ),
        );
    }

    if (hasDays) {
        children.push(
            createElement(
                Fragment,
                { key: "days" },
                hasLeadingUid || hasRank || hasCoin ? createElement("span", { "aria-hidden": true }, "·") : null,
                createElement(
                    "span",
                    { className: "inline-flex items-center gap-0.5 whitespace-nowrap shrink-0", title: "加入天数" },
                    createElement("i", { className: "ri-time-line text-sky-500 text-xs shrink-0" }),
                    createElement("span", null, `${nsData?.days} 天`),
                ),
            ),
        );
    }

    return createElement(
        "div",
        {
            className: `flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0 text-xs font-mono text-ink-muted ${
                centered ? "justify-center" : ""
            } ${className}`.trim(),
        },
        ...children,
    );
}

/**
 * Extracts a NodeSeek numeric UID from a space URL, pure UID input, or friend metadata fields.
 */
export function extractNodeSeekUid(input?: string | null): string | null {
    if (!input) return null;
    const trimmed = input.trim();
    const pureDigits = trimmed.match(/^\d{1,8}$/);
    if (pureDigits) return pureDigits[0];
    const match =
        trimmed.match(/nodeseek\.com\/space\/(\d+)/i) ||
        trimmed.match(/space\/(\d+)/i) ||
        trimmed.match(/UID[:\s#]+(\d+)/i) ||
        trimmed.match(/ns_(\d+)/i) ||
        trimmed.match(/nodeseek\.com\/avatar\/(\d+)/i);
    return match ? match[1] : null;
}

/**
 * Resolves a NodeSeek UID from all fields of a FriendItem and its parsed metadata.
 */
export function extractFriendNodeSeekUid(
    friend: Pick<FriendItem, "url" | "name" | "avatar" | "desc">,
    parsed: ParsedFriendMeta,
): string | null {
    return (
        extractNodeSeekUid(parsed.spaceUrl) ||
        extractNodeSeekUid(friend.url) ||
        extractNodeSeekUid(friend.name) ||
        extractNodeSeekUid(friend.avatar) ||
        extractNodeSeekUid(friend.desc)
    );
}

/**
 * Parses copied NodeSeek profile JSON, DevTools key-value dumps, or selected webpage text.
 */
export function parseNodeSeekPastedText(text: string): ParsedNodeSeekText {
    if (!text) return {};
    const trimmed = text.trim();

    const jsonCandidate = trimmed.startsWith("{")
        ? trimmed
        : (trimmed.match(/\{[\s\S]*\}/)?.[0] || null);

    if (jsonCandidate) {
        try {
            const data = JSON.parse(jsonCandidate);
            const d = data.detail || data;
            if (d && (d.rank !== undefined || d.coin !== undefined || d.member_id !== undefined)) {
                let days = typeof d.days === "number" ? d.days : undefined;
                if (!days && d.created_at) {
                    const diff = Date.now() - new Date(d.created_at).getTime();
                    if (!isNaN(diff) && diff > 0) {
                        days = Math.floor(diff / (1000 * 60 * 60 * 24));
                    }
                } else if (!days && d.created_at_str) {
                    const m = String(d.created_at_str).match(/(\d+)\s*days/i);
                    if (m) days = parseInt(m[1], 10);
                }
                return {
                    name: typeof d.member_name === "string" ? d.member_name : undefined,
                    rank: typeof d.rank === "number" ? d.rank : (d.rank ? parseInt(d.rank, 10) : undefined),
                    coin: typeof d.coin === "number" ? d.coin : (d.coin ? parseInt(d.coin, 10) : undefined),
                    days: days || undefined,
                    posts: typeof d.nPost === "number" ? d.nPost : (d.posts !== undefined ? Number(d.posts) : undefined),
                    comments: typeof d.nComment === "number" ? d.nComment : (d.comments !== undefined ? Number(d.comments) : undefined),
                    bio: typeof d.bio === "string" && d.bio.trim() ? d.bio.trim() : undefined,
                };
            }
        } catch (err) {
            console.warn("Failed to parse NodeSeek JSON candidate:", err);
        }
    }

    const num = (pattern: RegExp) => {
        const m = trimmed.match(pattern);
        return m ? parseInt(m[1], 10) : undefined;
    };

    const rank = num(/(?:rank|Lv\.?|等级)\s*[:：]?\s*(\d+)/i) ?? num(/(\d+)\s*级/i);
    const coin = num(/(?:coin|鸡腿(?:数目|数)?)\s*[:：]?\s*(\d+)/i) ?? num(/(\d+)\s*个?鸡腿/i);
    let days = num(/(?:已加入|加入天数|加入|天数)\s*[:：]?\s*(\d+)/i) ?? num(/(\d+)\s*天/i);
    if (!days) {
        const daysStrMatch = trimmed.match(/created_at_str\s*[:：]?\s*["'\s]*(\d+)\s*days/i);
        if (daysStrMatch) {
            days = parseInt(daysStrMatch[1], 10);
        } else {
            const createdAtMatch = trimmed.match(/created_at\s*[:：]?\s*["']([^"'\n\r]+)["']/i);
            if (createdAtMatch) {
                const diff = Date.now() - new Date(createdAtMatch[1]).getTime();
                if (!isNaN(diff) && diff > 0) {
                    days = Math.floor(diff / (1000 * 60 * 60 * 24));
                }
            }
        }
    }
    const posts = num(/(?:nPost|主题帖数|主题数|主题帖|主题)\s*[:：]?\s*(\d+)/i) ?? num(/(\d+)\s*篇?主题/i);
    const comments = num(/(?:nComment|评论数目|评论数|评论)\s*[:：]?\s*(\d+)/i) ?? num(/(\d+)\s*条?评论/i);

    let name: string | undefined;
    const nameMatch = trimmed.match(/(?:member_name|用户名|坛友|昵称)\s*[:：]?\s*["']?([^\s"'\n\r]+)["']?/i);
    if (nameMatch && nameMatch[1]?.trim()) {
        name = nameMatch[1].trim().replace(/^["']|["']$/g, "");
    } else {
        const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const invalidKw = ["加入", "天数", "等级", "lv", "鸡腿", "主题", "评论", "空间", "uid", "http", "www.", "detail", "success", "true", "false"];
        const candidate = lines.find((line) => {
            const low = line.toLowerCase();
            return !invalidKw.some((kw) => low.includes(kw)) && line.length <= 25 && !/^\d+$/.test(line) && low !== "nodeseek";
        });
        if (candidate) name = candidate;
    }

    const bioMatch = trimmed.match(/(?:bio|个性签名|个人签名|签名)\s*[:：]?\s*["']?([^"'\n\r]+)["']?/i);
    let bio = bioMatch ? bioMatch[1].trim().replace(/^["']|["']$/g, "") : undefined;
    if (bio === '""' || bio === "''") bio = undefined;

    return { name, rank, coin, days, posts, comments, bio };
}

/**
 * Checks whether an avatar URL already points to local R2 `/api/blob/` storage or an inline data image.
 */
export function isR2MediaPath(url?: string | null): boolean {
    if (!url || typeof url !== "string") return false;
    const trimmed = url.trim();
    return (
        trimmed.startsWith("/api/blob/") ||
        /^https?:\/\/[^/]+\/api\/blob\//i.test(trimmed) ||
        trimmed.startsWith("data:image/")
    );
}

/**
 * Fetches a NodeSeek user avatar directly in the browser and converts it to a base64 data URL for R2 storage.
 */
export async function fetchClientAvatarBase64(uid: string): Promise<string | null> {
    if (!uid) return null;
    try {
        const res = await fetch(`https://www.nodeseek.com/avatar/${uid}.png`);
        if (res.ok) {
            const blob = await res.blob();
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
            });
        }
    } catch (err) {
        console.warn("Failed to fetch client avatar base64:", err);
    }
    return null;
}

/**
 * Normalizes raw NodeSeek account API payloads into structured NSUserData.
 */
export function normalizeNsDetail(d: Record<string, any>): NSUserData {
    let days: number | undefined;
    if (typeof d.days === "number") {
        days = d.days;
    } else if (d.created_at) {
        days = Math.max(1, Math.floor((Date.now() - new Date(d.created_at).getTime()) / 86400000));
    } else if (d.created_at_str) {
        const m = String(d.created_at_str).match(/(\d+)\s*days/i);
        if (m) days = parseInt(m[1], 10);
    }
    return {
        name: d.member_name,
        member_name: d.member_name,
        rank: typeof d.rank === "number" ? d.rank : (d.rank ? parseInt(d.rank, 10) : 1),
        coin: typeof d.coin === "number" ? d.coin : (d.coin ? parseInt(d.coin, 10) : 0),
        days: days || 1,
        join_days: days ? `${days}天` : undefined,
        posts: d.nPost ?? d.posts ?? 0,
        comments: d.nComment ?? d.comments ?? 0,
        bio: typeof d.bio === "string" ? d.bio.trim() : "",
    };
}

/**
 * Fetches NodeSeek account details from the client browser, falling back to a CORS-safe reader if blocked.
 */
export async function fetchClientSideNsDetail(uid: string): Promise<NSUserData | null> {
    if (!uid) return null;
    const apiUrl = `https://www.nodeseek.com/api/account/getInfo/${uid}?readme=1`;

    try {
        const res = await fetch(apiUrl, { headers: { Accept: "application/json" } });
        if (res.ok) {
            const data = await res.json();
            if (data?.detail) return normalizeNsDetail(data.detail);
        }
    } catch (err) {
        console.warn("Direct NodeSeek detail fetch failed:", err);
    }

    try {
        const mUrl = `https://api.microlink.io/?url=${encodeURIComponent(apiUrl)}&data.body=%7B%22selector%22%3A%22body%22%7D`;
        const res = await fetch(mUrl);
        if (res.ok) {
            const data = await res.json();
            const clean = (data?.data?.body || "").replace(/<[^>]+>/g, "").trim();
            const parsed = JSON.parse(clean);
            if (parsed?.detail) return normalizeNsDetail(parsed.detail);
        }
    } catch (err) {
        console.warn("Microlink NodeSeek detail fetch failed:", err);
    }

    return null;
}

/**
 * Reads and parses NodeSeek user metrics from the system clipboard if available.
 */
export async function readNodeSeekFromClipboard(): Promise<ParsedNodeSeekText | null> {
    if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
        return null;
    }
    try {
        const clipText = await navigator.clipboard.readText();
        if (!clipText) return null;
        const parsed = parseNodeSeekPastedText(clipText);
        if (parsed.rank !== undefined || parsed.coin !== undefined || parsed.days !== undefined) {
            return parsed;
        }
    } catch (err) {
        console.warn("Failed to read NodeSeek data from clipboard:", err);
    }
    return null;
}

/**
 * Opens the NodeSeek account API URL in a new tab and listens once for window focus to auto-import copied metrics.
 */
export async function openNodeSeekInfoAndListenForCopy(
    uid: string,
    onParsed: (parsed: ParsedNodeSeekText) => Promise<void> | void,
): Promise<() => void> {
    const apiHintUrl = `https://www.nodeseek.com/api/account/getInfo/${uid}?readme=1`;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(apiHintUrl);
        } catch (err) {
            console.warn("Failed to copy NodeSeek API URL to clipboard:", err);
        }
    }

    window.open(apiHintUrl, "_blank");

    const onWindowFocusBack = async () => {
        window.removeEventListener("focus", onWindowFocusBack);
        const parsed = await readNodeSeekFromClipboard();
        if (parsed) {
            await onParsed(parsed);
        }
    };
    window.addEventListener("focus", onWindowFocusBack);
    return () => window.removeEventListener("focus", onWindowFocusBack);
}

/**
 * Calls an authenticated JSON endpoint under `/api/friend/*` and parses responses safely without silent catches.
 */
export async function postFriendApiJson<T = Record<string, any>>(
    endpoint: string,
    payload: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; data: T }> {
    const token = localStorage.getItem("rin_auth_token") || "";
    const res = await fetch(endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
    });

    let data = {} as T;
    const rawText = await res.text();
    if (rawText) {
        try {
            data = JSON.parse(rawText) as T;
        } catch (err) {
            console.warn(`Non-JSON response from ${endpoint}:`, err);
        }
    }
    return { ok: res.ok, status: res.status, data };
}

/**
 * Builds normalized friend update fields from fetched/extracted NodeSeek profile data while preserving custom bios.
 */
export function buildSyncedFriendUpdate({
    friend,
    parsed,
    uid,
    nsDetail,
    serverData,
    fallbackDisplayName,
    fallbackAvatarUrl,
}: {
    friend: FriendItem;
    parsed: ParsedFriendMeta;
    uid: string | null;
    nsDetail?: NSUserData | null;
    serverData?: Record<string, any> | null;
    fallbackDisplayName?: string;
    fallbackAvatarUrl?: string;
}): { name: string; desc: string; avatar: string } {
    const isFriendBlog = normalizeCategory(parsed.category) === "博客";
    const isTempName = friend.name.includes("NodeSeek#") || friend.name.startsWith("UID:");
    const baseName = fallbackDisplayName || friend.name;
    const nextName = isFriendBlog
        ? friend.name
        : (isTempName && nsDetail?.member_name ? nsDetail.member_name : baseName);

    const existingCleanDesc = parsed.cleanDesc?.trim() || "";
    const hasCustomDesc =
        existingCleanDesc && existingCleanDesc !== "个人技术生活随想" && !existingCleanDesc.endsWith("的空间");
    const nextDesc = hasCustomDesc
        ? existingCleanDesc
        : (nsDetail?.bio ? nsDetail.bio.trim().slice(0, 200) : (serverData?.suggestedDesc || `${nextName}的空间`));

    let nextNsData: NSUserData | undefined = parsed.nsData ? { ...parsed.nsData } : undefined;
    if (nextNsData && (nextNsData as any).created_at) {
        const days = Math.max(
            1,
            Math.floor((Date.now() - new Date((nextNsData as any).created_at).getTime()) / 86400000),
        );
        nextNsData.days = days;
        nextNsData.join_days = `${days}天`;
    }
    if (nsDetail) {
        nextNsData = {
            name: nsDetail.member_name ?? nsDetail.name,
            rank: nsDetail.rank,
            coin: nsDetail.coin,
            days: nsDetail.days || nsDetail.join_days,
            posts: nsDetail.posts || nsDetail.nPost,
            comments: nsDetail.comments || nsDetail.nComment,
            bio: nsDetail.bio,
        };
    }

    const serverAvatarUrl = serverData?.avatarUrl || "";
    const isR2 = Boolean(serverData?.mirrored) || isR2MediaPath(serverAvatarUrl);
    const existingR2Avatar = isR2MediaPath(friend.avatar) ? friend.avatar : (isR2MediaPath(parsed.nsAvatar) ? parsed.nsAvatar : "");
    const finalAvatar = fallbackAvatarUrl || (
        isR2
            ? serverAvatarUrl
            : (existingR2Avatar || (uid ? `https://www.nodeseek.com/avatar/${uid}.png` : sanitizeAvatarUrl(friend.avatar)))
    );

    const formatted = formatFriendDesc(parsed.category, nextDesc, {
        spaceUrl: serverData?.spaceUrl || parsed.spaceUrl || (uid ? `https://www.nodeseek.com/space/${uid}#/general` : undefined),
        avatarMode: parsed.avatarMode,
        siteAvatar: parsed.siteAvatar,
        nsAvatar: finalAvatar || parsed.nsAvatar,
        nsData: nextNsData,
    });

    return {
        name: nextName,
        desc: formatted,
        avatar: finalAvatar,
    };
}

