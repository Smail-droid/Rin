import type { MusicTrack } from "../../components/music-player/types";
import {
  sortSearchResultsByRelevance,
  toSimplifiedMusicText,
  normalizeCjkForSearch,
  type GdSearchResultItem,
  type R2MusicFileItem,
  type ResolvedMusicTrack,
} from "../../services/music-api";

export { sortSearchResultsByRelevance, toSimplifiedMusicText, normalizeCjkForSearch };
export type { GdSearchResultItem, ResolvedMusicTrack };

// 支持的音频格式集合
export const AUDIO_EXTS = new Set([
  "mp3", "flac", "wav", "m4a", "ogg", "aac", "opus", "wma", "webm", "ape", "alac", "aiff"
]);

// 单个音频文件上限 (Cloudflare Worker 请求体上限通常为 100MB)
export const MAX_AUDIO_FILE_SIZE = 100 * 1024 * 1024;

// 上传并发队列上限：严格限制为最多 2 个文件并发，避免上行拥塞与 Cloudflare 边缘 Worker 超时
export const MAX_CONCURRENT_UPLOADS = 2;

export interface AudioUploadTask {
  id: string;
  file: File;
  name: string;
  size: number;
  progress: number;
  status: "queued" | "uploading" | "paused" | "completed" | "duplicate" | "oversized" | "error";
  error?: string;
  controller?: AbortController;
}

export function isAudioFile(file: File): boolean {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  return AUDIO_EXTS.has(ext) || file.type.startsWith("audio/");
}

// 智能清洗歌曲名称与歌手（去除前后下划线、破折号与多余空格，杜绝 _歌名 现象）
export function cleanDisplayTitle(str: string): string {
  if (!str) return "";
  return str
    .replace(/_-_/g, " - ")
    .replace(/^[\s_\-]+|[\s_\-]+$/g, "")
    .trim();
}

// 简短中文音源格式化 (严禁英文和自动降级后缀，保持纯粹简洁)
export function formatCleanSourceName(track: MusicTrack): string {
  if (track.source === "r2" || (track.url && track.url.includes("/api/blob/"))) {
    return "音廊";
  }
  const raw = `${track.sourceName || ""} ${track.source || ""}`.toLowerCase();
  if (raw.includes("126") || raw.includes("netease")) return "网易云";
  if (raw.includes("bilibili") || raw.includes("bili")) return "哔哩哔哩";
  if (raw.includes("qq") || raw.includes("tencent")) return "QQ音乐";
  if (raw.includes("joox")) return "JOOX";
  if (raw.includes("openlist") || raw.includes("5t")) return "OpenList";
  if (raw.includes("gallery") || raw.includes("preset")) return "精选";
  return "网络源";
}

export function resolveTrackQuality(track: MusicTrack): string | null {
  const q = (track as MusicTrack & { quality?: string }).quality?.trim();
  return q || null;
}

export function getQualityBadgeClass(quality: string): string {
  const upper = quality.trim().toUpperCase();
  if (upper === "FLAC" || upper === "WAV" || upper === "HI-RES") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  }
  if (upper === "320K" || upper === "HQ") {
    return "border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300";
  }
  return "border-hairline bg-canvas/70 text-ink-muted";
}

export function formatQualityTitle(quality: string): string {
  const upper = quality.trim().toUpperCase();
  if (upper === "FLAC" || upper === "WAV" || upper === "HI-RES") {
    return `${quality} 无损音质`;
  }
  if (upper === "320K" || upper === "HQ") {
    return `${quality} 高品音质`;
  }
  return `${quality} 音质`;
}

/**
 * 将 R2 音频资产项转换为标准播放清单曲目对象
 */
export function buildTrackFromR2File(file: R2MusicFileItem): ResolvedMusicTrack {
  const rawTitle = cleanDisplayTitle(file.displayName);
  const rawArtist = cleanDisplayTitle(file.artist || "");
  const parts = rawTitle.split("-").map((s: string) => cleanDisplayTitle(s));
  const artist = rawArtist && rawArtist !== "本地上传" ? rawArtist : (parts.length > 1 ? parts[0] : "音廊");
  const songName = parts.length > 1 ? parts.slice(1).join("-").trim() : rawTitle;
  return {
    id: `r2_${file.key}`,
    name: songName,
    artist,
    album: "音廊精选",
    url: file.url,
    pic: file.pic,
    source: "r2",
    sourceName: "音廊",
    group: "私藏原声",
    ...(file.quality ? { quality: file.quality } : {}),
  };
}

/**
 * 在播放清单中查找与 R2 文件匹配的已收录曲目（兼容转码 URL 与 r2_ key ID）
 */
export function findTrackForR2File(
  file: R2MusicFileItem,
  playlist: MusicTrack[],
): MusicTrack | undefined {
  const encodedKey = encodeURIComponent(file.key);
  return playlist.find(
    (t) =>
      (Boolean(file.url) && t.url === file.url) ||
      String(t.id) === `r2_${file.key}` ||
      (Boolean(t.url) && (t.url.includes(file.key) || t.url.includes(encodedKey))),
  );
}
