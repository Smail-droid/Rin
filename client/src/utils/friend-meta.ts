// 头像呈现模式：dual（子母融合：主站点Logo + 坛友头像角标）、site（仅站点Logo）、ns（仅NodeSeek坛友头像）
export type AvatarDisplayMode = "dual" | "site" | "ns";

export interface NodeSeekUserData {
  name?: string;
  member_name?: string;
  rank?: number;
  coin?: number;
  days?: number | string;
  join_days?: number | string;
  posts?: number;
  nPost?: number;
  comments?: number;
  nComment?: number;
  bio?: string;
  created_at_str?: string;
}

export interface ParsedFriendMeta {
  category: string;
  cleanDesc: string;
  spaceUrl?: string;
  probeUrl?: string;
  nodeCount?: number;
  nsData?: NodeSeekUserData;
  avatarMode?: AvatarDisplayMode;
  nsAvatar?: string;
  siteAvatar?: string;
}

export const PRESET_CATEGORIES = [
  "全部",
  "博客",
  "主机",
  "探针",
  "工具",
  "社区",
  "灵感",
];

// 历史分类向后兼容标准化映射
export function normalizeCategory(cat: string): string {
  const raw = (cat || "").trim();
  if (raw === "友友们" || raw === "友邻博客" || raw === "博客") return "博客";
  if (
    raw === "VPS/基础设施" ||
    raw === "VPS" ||
    raw === "基础设施" ||
    raw === "主机算力" ||
    raw === "主机"
  ) {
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
  if (raw === "极客常用工具" || raw === "常用工具" || raw === "极客工具" || raw === "工具") {
    return "工具";
  }
  if (raw === "技术极客社区" || raw === "极客社区" || raw === "技术社区" || raw === "社区") {
    return "社区";
  }
  if (raw === "其他灵感" || raw === "漫游灵感" || raw === "灵感") {
    return "灵感";
  }
  return raw || "博客";
}

// 清洗脱壳历史受损的 weserv 头像链接，还原为真实的原图直链
export function sanitizeAvatarUrl(url: string | null | undefined): string {
  if (!url) return "";
  const trimmed = url.trim();
  // 匹配 images.weserv.nl 代理的 NodeSeek 头像
  const weservNsMatch = trimmed.match(
    /images\.weserv\.nl\/\?url=(?:https?:\/\/)?(?:www\.)?nodeseek\.com\/avatar\/(\d+)\.png/i
  );
  if (weservNsMatch && weservNsMatch[1]) {
    return `https://www.nodeseek.com/avatar/${weservNsMatch[1]}.png`;
  }
  // 匹配通用 images.weserv.nl 包装的外部图片链接
  const generalWeservMatch = trimmed.match(/images\.weserv\.nl\/\?url=([^\s&]+)/i);
  if (generalWeservMatch && generalWeservMatch[1]) {
    let raw = generalWeservMatch[1];
    try {
      raw = decodeURIComponent(raw);
    } catch (err) {
      console.warn("Failed to decode weserv avatar URL:", err);
    }
    if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
      raw = `https://${raw}`;
    }
    return raw;
  }
  return trimmed;
}

// 启发式分类推导引擎
function inferCategoryFallback(url: string, text: string): string {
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

// 从描述中解析分类标签 [分类]、HTML 注释元数据扩展以及纯净简介
export function parseFriendCategory(
  desc: string | null | undefined,
  url: string = "",
  friendName: string = "",
  avatar: string = ""
): ParsedFriendMeta {
  let raw = desc || "";
  let spaceUrl: string | undefined;
  let probeUrl: string | undefined;
  let nodeCount: number | undefined;
  let nsData: NodeSeekUserData | undefined;
  let avatarMode: AvatarDisplayMode = "dual";
  let nsAvatar: string | undefined;
  let siteAvatar: string | undefined;

  // 1. 提取首个 HTML 注释 metadata（兼容跨行）并剥离全部闭合及未闭合 HTML 注释，杜绝源码/JSON 漏出 UI
  const commentMatch = raw.match(/<!--([\s\S]*?)-->/);
  if (commentMatch) {
    const metaStr = commentMatch[1];
    metaStr.split("|").forEach((part) => {
      const colonIdx = part.indexOf(":");
      if (colonIdx !== -1) {
        const k = part.slice(0, colonIdx).trim();
        const v = part.slice(colonIdx + 1).trim();
        if (k === "space" && v) spaceUrl = v;
        if (k === "probe" && v) probeUrl = v;
        if (k === "nodes" && v) nodeCount = parseInt(v, 10);
        if (k === "avatarMode" && (v === "site" || v === "ns" || v === "dual")) {
          avatarMode = v as AvatarDisplayMode;
        }
        if (k === "nsAvatar" && v) nsAvatar = sanitizeAvatarUrl(v);
        if (k === "siteAvatar" && v) siteAvatar = sanitizeAvatarUrl(v);
        if (k === "ns" && v) {
          try {
            nsData = JSON.parse(decodeURIComponent(v));
          } catch (err) {
            console.warn("Failed to parse friend nsData metadata:", err);
          }
        }
      }
    });
  }

  raw = raw.replace(/<!--[\s\S]*?-->/g, "").replace(/<!--[\s\S]*$/, "").trim();

  // 自动推导 spaceUrl
  if (!spaceUrl) {
    if (url && (url.includes("nodeseek.com/space/") || url.includes("space/"))) {
      spaceUrl = url;
    } else if (friendName) {
      const uidMatch =
        friendName.match(/NodeSeek#(\d+)/i) || friendName.match(/UID[:\s#]+(\d+)/i);
      if (uidMatch && uidMatch[1]) {
        spaceUrl = `https://www.nodeseek.com/space/${uidMatch[1]}#/general`;
      }
    }
    if (!spaceUrl && avatar) {
      const cleanAv = sanitizeAvatarUrl(avatar);
      const avUidMatch = cleanAv.match(/nodeseek\.com\/avatar\/(\d+)\.png/i);
      if (avUidMatch && avUidMatch[1]) {
        spaceUrl = `https://www.nodeseek.com/space/${avUidMatch[1]}#/general`;
      }
    }
  }

  if (spaceUrl && !probeUrl && url && !url.includes("nodeseek.com/space/")) {
    probeUrl = url;
  }

  // 2. 匹配开头的分类标识 [分类] 或 【分类】
  const match = raw.match(/^\[([^\]]+)\]\s*([\s\S]*)$/) || raw.match(/^【([^】]+)】\s*([\s\S]*)$/);
  if (match) {
    return {
      category: normalizeCategory(match[1]),
      cleanDesc: match[2].trim(),
      spaceUrl,
      probeUrl,
      nodeCount,
      nsData,
      avatarMode,
      nsAvatar,
      siteAvatar,
    };
  }

  // 3. 启发式回退推导
  const fallbackCategory = inferCategoryFallback(url, raw);
  return {
    category: fallbackCategory,
    cleanDesc: raw.trim(),
    spaceUrl,
    probeUrl,
    nodeCount,
    nsData,
    avatarMode,
    nsAvatar,
    siteAvatar,
  };
}

// 规范化拼接分类前缀与 HTML 注释元数据
export function formatFriendDesc(
  category: string,
  desc: string,
  meta?: {
    spaceUrl?: string;
    probeUrl?: string;
    nodeCount?: number;
    nsData?: NodeSeekUserData;
    avatarMode?: AvatarDisplayMode;
    nsAvatar?: string;
    siteAvatar?: string;
  }
): string {
  const cat = normalizeCategory(category);
  const cleanDesc = desc.trim();

  const metaParts: string[] = [];
  if (meta) {
    if (meta.spaceUrl) metaParts.push(`space:${meta.spaceUrl.trim()}`);
    if (meta.probeUrl) metaParts.push(`probe:${meta.probeUrl.trim()}`);
    if (meta.nodeCount !== undefined && meta.nodeCount > 0 && meta.probeUrl) {
      metaParts.push(`nodes:${meta.nodeCount}`);
    }
    if (meta.avatarMode) metaParts.push(`avatarMode:${meta.avatarMode}`);
    if (meta.nsAvatar) metaParts.push(`nsAvatar:${meta.nsAvatar.trim()}`);
    if (meta.siteAvatar) metaParts.push(`siteAvatar:${meta.siteAvatar.trim()}`);
    if (meta.nsData) {
      try {
        metaParts.push(`ns:${encodeURIComponent(JSON.stringify(meta.nsData))}`);
      } catch (err) {
        console.warn("Failed to serialize friend nsData metadata:", err);
      }
    }
  }
  const metaStr = metaParts.length > 0 ? `<!--${metaParts.join("|")}-->` : "";

  const combined = cat && cat !== "全部" ? `[${cat}] ${cleanDesc}` : cleanDesc;

  return metaStr ? `${metaStr} ${combined}`.trim() : combined;
}
