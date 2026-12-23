import type { MusicTrack } from "../components/music-player/types";
import { getAuthToken } from "../utils/auth";

export interface GdSearchResultItem {
  id: string | number;
  name: string;
  artist: string[] | string;
  album?: string;
  pic_id?: string | number;
  lyric_id?: string | number;
  source: string;
}

export const GD_MUSIC_SOURCES = [
  { id: "all", name: "全网聚合 (并发检索)", stable: true },
  { id: "netease", name: "网易云音乐", stable: true },
  { id: "bilibili", name: "哔哩哔哩音频", stable: true },
  { id: "joox", name: "JOOX 音乐", stable: true },
  { id: "tencent", name: "QQ 音乐", stable: true },
  { id: "kuwo", name: "酷我音乐", stable: false },
  { id: "apple", name: "Apple Music", stable: false },
  { id: "spotify", name: "Spotify", stable: false },
] as const;

export class GdMusicService {
  private baseEndpoint: string;

  constructor(endpoint = "https://music-api.gdstudio.xyz/api.php") {
    this.baseEndpoint = endpoint || "https://music-api.gdstudio.xyz/api.php";
  }

  setEndpoint(endpoint: string) {
    if (endpoint) {
      this.baseEndpoint = endpoint;
    }
  }

  /**
   * 搜索歌曲列表 (全网聚合模式下并发请求各活跃平台并合并去重)
   */
  async search(keyword: string, source = "all", page = 1, count = 20): Promise<GdSearchResultItem[]> {
    if (source === "all") {
      const activeSources = ["netease", "bilibili", "joox", "tencent"];
      const fetchList = activeSources.map((src) =>
        this.searchSingleSource(keyword, src, page, Math.ceil(count / 2))
      );
      const settled = await Promise.allSettled(fetchList);
      const merged: GdSearchResultItem[] = [];
      const seen = new Set<string>();

      for (const res of settled) {
        if (res.status === "fulfilled" && Array.isArray(res.value)) {
          for (const item of res.value) {
            const key = `${item.name}-${Array.isArray(item.artist) ? item.artist.join("/") : item.artist}-${item.source}`;
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(item);
            }
          }
        }
      }
      return merged;
    }

    return this.searchSingleSource(keyword, source, page, count);
  }

  private async searchSingleSource(keyword: string, source: string, page: number, count: number): Promise<GdSearchResultItem[]> {
    const q = new URLSearchParams({
      types: "search",
      source,
      name: keyword,
      pages: String(page),
      count: String(count),
    });

    // 1. 优先走同源 Worker 边缘代理 (彻底消灭浏览器跨域 CORS 拦截与 net::ERR_FAILED 红色报错)
    try {
      const fallbackUrl = `/api/music/search?${q.toString()}`;
      const resp = await fetch(fallbackUrl);
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data)) {
          return this.normalizeResults(data, source);
        }
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy search for source ${source} failed:`, err);
    }

    // 2. 独立调试兜底
    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data)) {
            return this.normalizeResults(data, source);
          }
        }
      } catch (e) {
        console.warn(`[GdMusicService] Direct search for source ${source} failed:`, e);
      }
    }
    return [];
  }

  private normalizeResults(data: any[], source: string): GdSearchResultItem[] {
    return data.map((item) => ({
      id: item.id,
      name: item.name || "未知曲目",
      artist: Array.isArray(item.artist) ? item.artist.join(" / ") : String(item.artist || "群星"),
      album: item.album || "",
      pic_id: item.pic_id,
      lyric_id: item.lyric_id || item.id,
      source: item.source || source,
    }));
  }

  /**
   * 获取音频真实播放直链 (带边缘 Worker 自动兜底)
   */
  async getSongUrl(id: string | number, source = "netease", br = 320): Promise<string> {
    const q = new URLSearchParams({
      types: "url",
      source,
      id: String(id),
      br: String(br),
    });

    try {
      const fallbackUrl = `/api/music/song?${q.toString()}`;
      const resp = await fetch(fallbackUrl);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.url) return data.url;
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy song URL failed (${source}/${id}):`, err);
    }

    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          if (data?.url) return data.url;
        }
      } catch (err) {
        console.warn(`[GdMusicService] Direct song URL failed (${source}/${id}):`, err);
      }
    }

    return "";
  }

  /**
   * 获取专辑封面高清大图
   */
  async getSongPic(picId: string | number, source = "netease", size = 300): Promise<string> {
    if (!picId) return "";
    const q = new URLSearchParams({
      types: "pic",
      source,
      id: String(picId),
      size: String(size),
    });

    try {
      const resp = await fetch(`/api/music/pic?${q.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.url) return data.url;
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy song pic failed (${source}/${picId}):`, err);
    }

    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          if (data?.url) return data.url;
        }
      } catch (err) {
        console.warn(`[GdMusicService] Direct song pic failed (${source}/${picId}):`, err);
      }
    }

    return "";
  }

  /**
   * 获取歌词 (LRC 格式)
   */
  async getSongLyric(lyricId: string | number, source = "netease"): Promise<string> {
    if (!lyricId) return "";
    const q = new URLSearchParams({
      types: "lyric",
      source,
      id: String(lyricId),
    });

    try {
      const resp = await fetch(`/api/music/lyric?${q.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.lyric) return data.lyric;
      }
    } catch (err) {
      console.warn(`[GdMusicService] Proxy song lyric failed (${source}/${lyricId}):`, err);
    }

    if (this.baseEndpoint && !this.baseEndpoint.startsWith("/")) {
      try {
        const resp = await fetch(`${this.baseEndpoint}?${q.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          if (data?.lyric) return data.lyric;
        }
      } catch (err) {
        console.warn(`[GdMusicService] Direct song lyric failed (${source}/${lyricId}):`, err);
      }
    }

    return "";
  }

  /**
   * 将搜索结果单曲解析为可以直接在播放器中播放的完整 Track 对象
   */
  async resolveTrack(item: GdSearchResultItem, br = 320): Promise<MusicTrack | null> {
    const [urlRes, picRes, lyricRes] = await Promise.allSettled([
      this.getSongUrl(item.id, item.source, br),
      item.pic_id ? this.getSongPic(item.pic_id, item.source, 300) : Promise.resolve(""),
      item.lyric_id ? this.getSongLyric(item.lyric_id, item.source) : Promise.resolve(""),
    ]);

    const url = urlRes.status === "fulfilled" ? urlRes.value : "";
    if (!url) return null;

    const pic = picRes.status === "fulfilled" ? picRes.value : "";
    const lyric = lyricRes.status === "fulfilled" ? lyricRes.value : "";
    const artist = Array.isArray(item.artist) ? item.artist.join(" / ") : String(item.artist || "群星");

    return {
      id: `gd_${item.source}_${item.id}`,
      name: item.name,
      artist,
      album: item.album,
      url,
      pic,
      lyric,
      source: "gdstudio",
      sourceName: item.source.toUpperCase(),
    };
  }

  /**
   * 解析单曲并支持跨音源自动降级检索
   */
  async resolveTrackWithFallback(item: GdSearchResultItem, br = 320): Promise<{ track: MusicTrack | null; fallbackSource?: string }> {
    const directTrack = await this.resolveTrack(item, br);
    if (directTrack && directTrack.url) {
      return { track: directTrack };
    }

    // 若当前音源解析失败/受限，自动搜索其他活跃源 (bilibili, joox, tencent, netease)
    const fallbackSources = ["bilibili", "joox", "tencent", "netease"].filter((s) => s !== item.source);
    const artistStr = Array.isArray(item.artist) ? item.artist[0] : item.artist;
    const query = `${item.name} ${artistStr || ""}`.trim();

    for (const src of fallbackSources) {
      try {
        const candidates = await this.searchSingleSource(query, src, 1, 3);
        if (candidates.length > 0) {
          const matched = candidates.find((c) => c.name.toLowerCase().includes(item.name.toLowerCase())) || candidates[0];
          const fallbackTrack = await this.resolveTrack(matched, br);
          if (fallbackTrack && fallbackTrack.url) {
            return {
              track: {
                ...fallbackTrack,
                name: item.name,
                sourceName: `${src.toUpperCase()} (自动降级)`,
              },
              fallbackSource: src,
            };
          }
        }
      } catch (err) {
        console.warn(`[GdMusicService] Fallback resolution failed for source ${src}:`, err);
      }
    }

    return { track: null };
  }

  /**
   * 深度全盘连续翻页扫描，并发探测并排除受限无效曲目
   */
  async deepScanAndVerify(
    keyword: string,
    source = "all",
    maxPages = 3,
    onProgress?: (totalFound: number, verified: number, excluded: number) => void
  ): Promise<{ validTracks: MusicTrack[]; excludedCount: number }> {
    const candidateItems: GdSearchResultItem[] = [];
    const seen = new Set<string>();

    // 1. 多页并发检索聚合
    const pagePromises = Array.from({ length: maxPages }, (_, i) => i + 1).map((page) =>
      this.search(keyword, source, page, 25)
    );
    const pageSettled = await Promise.allSettled(pagePromises);

    for (const res of pageSettled) {
      if (res.status === "fulfilled" && Array.isArray(res.value)) {
        for (const item of res.value) {
          const key = `${item.name}-${Array.isArray(item.artist) ? item.artist.join("/") : item.artist}`;
          if (!seen.has(key)) {
            seen.add(key);
            candidateItems.push(item);
          }
        }
      }
    }

    // 2. 并发探测并排除受限曲目 (分批并发，兼顾速度与防频控)
    const validTracks: MusicTrack[] = [];
    let excludedCount = 0;
    const batchSize = 4;

    for (let i = 0; i < candidateItems.length; i += batchSize) {
      const batch = candidateItems.slice(i, i + batchSize);
      const probePromises = batch.map((item) => this.resolveTrackWithFallback(item, 128));
      const settled = await Promise.allSettled(probePromises);

      settled.forEach((pRes) => {
        if (pRes.status === "fulfilled" && pRes.value.track && pRes.value.track.url) {
          validTracks.push(pRes.value.track);
        } else {
          excludedCount++;
        }
      });

      if (onProgress) {
        onProgress(candidateItems.length, validTracks.length, excludedCount);
      }
    }

    return { validTracks, excludedCount };
  }
}

/**
 * 自动从 OpenList 挂载端点扫描音频文件并转换为播放列表格式
 */
export async function syncOpenListFiles(openlistMusicUrl: string): Promise<MusicTrack[]> {
  if (!openlistMusicUrl || !openlistMusicUrl.startsWith("http")) return [];
  try {
    const parsed = new URL(openlistMusicUrl);
    const origin = parsed.origin;
    let path = parsed.pathname.replace(/\/+$/, "");
    if (!path) path = "/";

    const res = await fetch(`${origin}/api/fs/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path,
        password: "",
        page: 1,
        per_page: 200,
        refresh: true,
      }),
    });
    if (!res.ok) return [];
    const json = await res.json();
    if (json.code !== 200 || !json.data?.content || !Array.isArray(json.data.content)) return [];

    const audioExtensions = /\.(mp3|flac|wav|m4a|aac|ogg|opus)$/i;
    const audioFiles = json.data.content.filter((f: any) => !f.is_dir && audioExtensions.test(f.name));

    return audioFiles.map((file: any) => {
      const cleanName = file.name.replace(audioExtensions, "");
      const parts = cleanName.split("-").map((s: string) => s.trim());
      const artist = parts.length > 1 ? parts[0] : "音廊原声";
      const songName = parts.length > 1 ? parts.slice(1).join("-") : parts[0];
      const directUrl = `${origin}/d${path}/${encodeURIComponent(file.name)}`;

      return {
        id: `openlist_${file.name}_${file.size || Date.now()}`,
        name: songName,
        artist,
        album: "OpenList 音频库",
        url: directUrl,
        pic: file.thumb || "",
        source: "openlist",
        sourceName: "OpenList",
        group: "OpenList 曲库",
      };
    });
  } catch (e) {
    console.warn("OpenList sync error:", e);
    return [];
  }
}

export type PersistTrackResult =
  | { ok: true; url: string; pic?: string }
  | { ok: false; status: number; message: string };

/**
 * 将第三方临时音频直链高速转存至本站 Cloudflare R2 存储桶，获取永久 HTTPS 直链
 */
export async function persistTrackToR2(track: {
  url: string;
  trackId: string | number;
  name: string;
  pic?: string;
  artist?: string;
}): Promise<PersistTrackResult> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/persist-r2", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(track),
    });
    if (!resp.ok) {
      let message = `HTTP ${resp.status}`;
      try {
        const rawText = typeof resp.text === "function" ? await resp.text() : "";
        if (rawText) {
          try {
            const parsed = JSON.parse(rawText) as { error?: unknown; message?: unknown };
            const extracted =
              typeof parsed.error === "string" && parsed.error.trim()
                ? parsed.error.trim()
                : typeof parsed.message === "string" && parsed.message.trim()
                ? parsed.message.trim()
                : "";
            message = extracted || rawText.trim() || message;
          } catch (parseErr) {
            console.warn("[persistTrackToR2] Non-JSON error body:", parseErr);
            message = rawText.trim() || message;
          }
        } else if (typeof resp.json === "function") {
          const parsed = (await resp.json()) as { error?: unknown; message?: unknown };
          const extracted =
            typeof parsed?.error === "string" && parsed.error.trim()
              ? parsed.error.trim()
              : typeof parsed?.message === "string" && parsed.message.trim()
              ? parsed.message.trim()
              : "";
          if (extracted) message = extracted;
        }
      } catch (readErr) {
        console.warn("[persistTrackToR2] Failed to read error response:", readErr);
      }
      console.warn("Persist to R2 failed:", resp.status, message);
      return { ok: false, status: resp.status, message };
    }
    const json = (await resp.json()) as { permanentUrl?: string; pic?: string; error?: string; message?: string };
    if (!json?.permanentUrl) {
      const message =
        (typeof json?.error === "string" && json.error.trim()) ||
        (typeof json?.message === "string" && json.message.trim()) ||
        "服务端未返回永久音频地址";
      console.warn("Persist to R2 missing permanentUrl:", message);
      return { ok: false, status: resp.status, message };
    }
    return { ok: true, url: json.permanentUrl, pic: json.pic || track.pic || "" };
  } catch (err) {
    console.warn("Persist to R2 failed:", err);
    return {
      ok: false,
      status: 0,
      message: err instanceof Error && err.message ? err.message : "网络请求失败",
    };
  }
}

/**
 * 从 Cloudflare R2 存储桶中删除已转存的音频文件
 */
export async function deleteR2Track(key: string): Promise<boolean> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch(`/api/music/persist-r2?key=${encodeURIComponent(key)}`, {
      method: "DELETE",
      credentials: "include",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    return resp.ok;
  } catch (err) {
    console.warn("[music-api] Delete R2 track failed:", err);
    return false;
  }
}

/**
 * 支持上传进度反馈与 AbortSignal 暂停/取消的原生 XMLHttpRequest 上传
 */
export interface UploadR2AudioProgressOptions {
  onProgress?: (loaded: number, total: number, percent: number) => void;
  signal?: AbortSignal;
}

export function uploadR2AudioFileWithProgress(
  file: File,
  options?: UploadR2AudioProgressOptions
): Promise<{ success: boolean; key?: string; url?: string; name?: string; error?: string }> {
  return new Promise((resolve) => {
    const token = getAuthToken() || "";
    const xhr = new XMLHttpRequest();

    if (options?.signal) {
      if (options.signal.aborted) {
        resolve({ success: false, error: "aborted" });
        return;
      }
      options.signal.addEventListener("abort", () => {
        xhr.abort();
        resolve({ success: false, error: "aborted" });
      });
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && options?.onProgress) {
        const percent = Math.min(100, Math.round((e.loaded / e.total) * 100));
        options.onProgress(e.loaded, e.total, percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText);
          resolve(json);
        } catch (err) {
          console.warn("[music-api] Upload R2 success response JSON parse failed:", err);
          resolve({ success: true });
        }
      } else {
        let err = `HTTP ${xhr.status}`;
        try {
          const json = JSON.parse(xhr.responseText);
          if (json.error) err = json.error;
        } catch (parseErr) {
          console.warn("[music-api] Upload R2 error response JSON parse failed:", parseErr);
          if (xhr.responseText?.trim()) {
            err = xhr.responseText.trim();
          }
        }
        resolve({ success: false, error: err });
      }
    };

    xhr.onerror = () => {
      resolve({ success: false, error: "网络传输异常" });
    };

    xhr.onabort = () => {
      resolve({ success: false, error: "aborted" });
    };

    const form = new FormData();
    form.append("file", file);

    xhr.open("POST", "/api/music/upload-r2", true);
    xhr.withCredentials = true;
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }
    xhr.send(form);
  });
}

/**
 * 重命名 R2 存储桶中的音频显示名称
 */
export async function renameR2Track(key: string, newName: string): Promise<boolean> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/rename-r2", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ key, newName }),
    });
    return resp.ok;
  } catch (err) {
    console.warn("[music-api] Rename R2 track failed:", err);
    return false;
  }
}

/**
 * 更新 R2 存储桶中音频的封面图片直链
 */
export async function updateR2TrackCover(key: string, pic: string): Promise<boolean> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/update-cover-r2", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ key, pic }),
    });
    return resp.ok;
  } catch (err) {
    console.warn("[music-api] Update R2 track cover failed:", err);
    return false;
  }
}

/**
 * 优先从 R2 原始音频文件中嗅探嵌入元数据封面，若无才联网匹配
 */
export async function sniffR2AudioCover(key: string): Promise<{ found: boolean; pic?: string; source?: string }> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/auto-cover", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ key }),
    });
    if (!resp.ok) return { found: false };
    return await resp.json();
  } catch (err) {
    console.warn("[music-api] Sniff R2 audio cover failed:", err);
    return { found: false };
  }
}

export interface R2MusicFileItem {
  key: string;
  fileName: string;
  displayName: string;
  artist?: string;
  pic?: string;
  quality?: string;
  size: number;
  uploaded: string;
  url: string;
  hash?: string;
  etag?: string;
}

/**
 * 极速计算音频文件的特征指纹哈希 (前256KB + 大小 + 尾256KB)，毫秒级完成，杜绝卡顿
 */
export async function computeAudioFingerprint(file: File): Promise<string> {
  try {
    const headSize = 256 * 1024;
    let chunks: Blob[];
    if (file.size <= headSize * 2) {
      chunks = [file];
    } else {
      const head = file.slice(0, headSize);
      const tail = file.slice(file.size - headSize);
      chunks = [head, tail];
    }
    const buffers = await Promise.all(chunks.map((c) => c.arrayBuffer()));
    const totalLength = buffers.reduce((acc, b) => acc + b.byteLength, 0) + 8;
    const combined = new Uint8Array(totalLength);
    let offset = 0;
    for (const buf of buffers) {
      combined.set(new Uint8Array(buf), offset);
      offset += buf.byteLength;
    }
    const view = new DataView(combined.buffer);
    view.setFloat64(offset, file.size);

    const hashBuffer = await crypto.subtle.digest("SHA-256", combined);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch (err) {
    console.warn("[music-api] Compute audio fingerprint failed, using fallback:", err);
    return `${file.size}_${file.name}`;
  }
}

/**
 * 获取 Cloudflare R2 存储桶中已持久化存储的全部音乐列表 (Navidrome 曲库视图)
 */
export async function fetchR2MusicFiles(): Promise<R2MusicFileItem[]> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/music/r2-files", {
      credentials: "include",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!resp.ok) {
      console.warn("Fetch R2 files failed with status:", resp.status);
      return [];
    }
    const json = await resp.json();
    return json.files || [];
  } catch (e) {
    console.warn("Fetch R2 files exception:", e);
    return [];
  }
}

export interface R2StorageStats {
  configured: boolean;
  imageCount: number;
  imageBytes: number;
  musicCount: number;
  musicBytes: number;
  totalBytes: number;
  freeBytesLimit: number;
  remainingBytes: number;
}

/**
 * 获取 Cloudflare R2 容量与资产统计 (图片 vs 音乐，已用与剩余)
 */
export async function fetchR2StorageStats(): Promise<R2StorageStats | null> {
  try {
    const token = getAuthToken() || "";
    const resp = await fetch("/api/storage/stats", {
      credentials: "include",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch (err) {
    console.warn("[music-api] Fetch R2 storage stats failed:", err);
    return null;
  }
}

export const gdMusicService = new GdMusicService();

const GENERIC_LYRIC_ARTISTS = new Set([
  "未知歌手",
  "音廊",
  "音廊原声",
  "openlist",
  "本地上传",
  "群星",
  "默认",
  "随心漫游",
]);

function cleanLyricQueryToken(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/\.(mp3|flac|wav|m4a|aac|ogg|opus|wma|webm|ape|alac|aiff)$/i, "")
    .replace(/_-_/g, " - ")
    .replace(/^[\s_\-]+|[\s_\-]+$/g, "")
    .trim();
}

export function extractLyricSearchTarget(track: {
  name: string;
  artist?: string;
}): { cleanName: string; cleanArtist: string } {
  let cleanName = cleanLyricQueryToken(track.name || "");
  let cleanArtist = cleanLyricQueryToken(track.artist || "");

  if (cleanArtist && GENERIC_LYRIC_ARTISTS.has(cleanArtist.toLowerCase())) {
    cleanArtist = "";
  }

  if (!cleanArtist && cleanName.includes(" - ")) {
    const parts = cleanName
      .split(" - ")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const possibleArtist = parts[0];
      if (!GENERIC_LYRIC_ARTISTS.has(possibleArtist.toLowerCase())) {
        cleanArtist = possibleArtist;
      }
      cleanName = parts.slice(1).join(" - ").trim();
    }
  } else if (cleanArtist && cleanName.toLowerCase().startsWith(`${cleanArtist.toLowerCase()} - `)) {
    cleanName = cleanName.slice(cleanArtist.length + 3).trim();
  }

  return { cleanName, cleanArtist };
}

export function countLrcTimestampLines(lyric: string): number {
  if (!lyric || typeof lyric !== "string") return 0;
  let count = 0;
  for (const line of lyric.split(/\r?\n/)) {
    if (/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(line)) {
      const text = line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, "").trim();
      if (text) count++;
    }
  }
  return count;
}

export function isUsableLyric(lyric: string): boolean {
  if (!lyric || typeof lyric !== "string") return false;
  const trimmed = lyric.trim();
  if (!trimmed) return false;
  const withoutMeta = trimmed.replace(/^\[(ti|ar|al|by|offset|re|ve):[^\]]*\]$/gim, "").trim();
  if (!withoutMeta) return false;
  const strippedText = withoutMeta.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, "").trim();
  if (!strippedText) return false;
  if (/^(暂无歌词|没有找到歌词|纯音乐[，,\s]*请欣赏)$/i.test(strippedText)) return false;
  return /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(withoutMeta) || strippedText.length >= 2;
}

function normalizeForLyricMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]|（[^）]*）|【[^】]*】/g, "")
    .replace(/[\s\-_·.,，。'"!?！？/\\]+/g, "")
    .trim();
}

function scoreLyricCandidate(
  item: GdSearchResultItem,
  targetName: string,
  targetArtist: string,
): number {
  if (!item.lyric_id) return -1;
  const itemNameRaw = (item.name || "").toLowerCase().trim();
  const itemArtistRaw = (
    Array.isArray(item.artist) ? item.artist.join(" / ") : String(item.artist || "")
  )
    .toLowerCase()
    .trim();

  const normItemName = normalizeForLyricMatch(itemNameRaw);
  const normTargetName = normalizeForLyricMatch(targetName);
  const normItemArtist = normalizeForLyricMatch(itemArtistRaw);
  const normTargetArtist = normalizeForLyricMatch(targetArtist);

  let score = 0;

  if (normTargetName && normItemName) {
    if (normItemName === normTargetName) {
      score += 60;
    } else if (normItemName.startsWith(normTargetName) || normTargetName.startsWith(normItemName)) {
      score += 40;
    } else if (normItemName.includes(normTargetName) || normTargetName.includes(normItemName)) {
      score += 25;
    }
  } else if (itemNameRaw && targetName.toLowerCase().includes(itemNameRaw)) {
    score += 20;
  }

  if (normTargetArtist && normItemArtist) {
    if (normItemArtist === normTargetArtist) {
      score += 35;
    } else if (normItemArtist.includes(normTargetArtist) || normTargetArtist.includes(normItemArtist)) {
      score += 25;
    }
  }

  const variantPenaltyTerms = ["伴奏", "instrumental", "karaoke", "纯音乐", "remix", "dj"];
  for (const term of variantPenaltyTerms) {
    if (itemNameRaw.includes(term) && !targetName.toLowerCase().includes(term)) {
      score -= 25;
      break;
    }
  }

  if (item.source === "netease") score += 5;
  else if (item.source === "tencent") score += 4;
  else if (item.source === "joox") score += 2;

  return score;
}

export interface AutoMatchLyricResult {
  lyric: string;
  matchedTitle?: string;
  matchedArtist?: string;
  matchedSource?: string;
}

/**
 * 为指定曲目自动匹配可用 LRC 歌词（优先直查 gd_ 源，其次全网聚合打分试探）
 */
export async function autoMatchLyricForTrack(track: {
  name: string;
  artist?: string;
  id?: string | number;
  source?: string;
}): Promise<AutoMatchLyricResult | null> {
  try {
    const { cleanName, cleanArtist } = extractLyricSearchTarget(track);

    if (typeof track.id === "string") {
      const gdMatch = track.id.match(/^gd_([a-z0-9]+)_(.+)$/i);
      if (gdMatch) {
        const [, gdSource, rawId] = gdMatch;
        const directLyric = await gdMusicService.getSongLyric(rawId, gdSource);
        if (isUsableLyric(directLyric)) {
          return {
            lyric: directLyric.trim(),
            matchedTitle: cleanName || track.name,
            matchedArtist: cleanArtist || track.artist,
            matchedSource: gdSource,
          };
        }
      }
    }

    const query = [cleanName, cleanArtist].filter(Boolean).join(" ").trim();
    if (!query) return null;

    let candidates = await gdMusicService.search(query, "all", 1, 8);
    if (candidates.length === 0 && cleanArtist && cleanName) {
      candidates = await gdMusicService.search(cleanName, "all", 1, 8);
    }

    const ranked = candidates
      .filter((item) => Boolean(item.lyric_id))
      .map((item) => ({
        item,
        score: scoreLyricCandidate(item, cleanName || track.name, cleanArtist),
      }))
      .sort((a, b) => b.score - a.score);

    for (const { item } of ranked.slice(0, 5)) {
      if (!item.lyric_id) continue;
      const lyric = await gdMusicService.getSongLyric(item.lyric_id, item.source);
      if (isUsableLyric(lyric)) {
        const matchedArtist = Array.isArray(item.artist)
          ? item.artist.join(" / ")
          : String(item.artist || "");
        return {
          lyric: lyric.trim(),
          matchedTitle: item.name,
          matchedArtist,
          matchedSource: item.source,
        };
      }
    }

    return null;
  } catch (err) {
    console.warn("[music-api] Auto match lyric failed:", err);
    return null;
  }
}
