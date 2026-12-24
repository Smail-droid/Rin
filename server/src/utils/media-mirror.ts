import { isSafePublicUrl, isValidHttpUrl } from "./security";
import { path_join } from "./path";
import { getStoragePublicUrl, putStorageObjectAtKey } from "./storage";

const MAX_MIRROR_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_MIRROR_TIMEOUT_MS = 3500;

export interface ValidatedImageBuffer {
  valid: boolean;
  ext: string;
  contentType: string;
}

export interface MirrorImageResult {
  url: string;
  mirrored: boolean;
  key?: string;
  reason?: string;
}

/**
 * Checks whether persistent object storage (R2 binding or real non-fixture S3 bucket)
 * is configured for mirroring external avatar/icon assets.
 */
export function hasMirrorStorageConfigured(env?: Env | null): boolean {
  if (!env) return false;
  if (env.R2_BUCKET) return true;
  return Boolean(
    env.S3_ENDPOINT &&
      env.S3_BUCKET &&
      env.S3_ACCESS_KEY_ID &&
      env.S3_SECRET_ACCESS_KEY &&
      !String(env.S3_ENDPOINT).includes("test.r2.cloudflarestorage.com"),
  );
}

/**
 * Returns true if the URL already points to local `/api/blob/...`, `S3_ACCESS_HOST`,
 * or an inline base64 `data:image/...` asset.
 */
export function isLocalMirroredMediaUrl(
  rawUrl?: string | null,
  env?: Env | null,
): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return true;
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/api/blob/")) return true;
  if (/^https?:\/\/[^/]+\/api\/blob\//i.test(trimmed)) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (trimmed.startsWith("data:image/")) return true;

  const accessHost = env?.S3_ACCESS_HOST?.trim().replace(/\/+$/, "");
  if (
    accessHost &&
    !accessHost.includes("test-image-domain.com") &&
    trimmed.startsWith(`${accessHost}/`)
  ) {
    return true;
  }

  return false;
}

/**
 * Validates binary magic signatures and safe SVG structure to reject HTML error or Cloudflare challenge pages.
 */
export function validateAndDetectImageBuffer(
  buf: ArrayBuffer,
  _headerContentType = "",
): ValidatedImageBuffer {
  if (!buf || buf.byteLength < 32 || buf.byteLength > MAX_MIRROR_IMAGE_BYTES) {
    return { valid: false, ext: "png", contentType: "image/png" };
  }

  const u8 = new Uint8Array(buf);

  // PNG: 89 50 4E 47
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) {
    return { valid: true, ext: "png", contentType: "image/png" };
  }
  // JPEG: FF D8 FF
  if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
    return { valid: true, ext: "jpg", contentType: "image/jpeg" };
  }
  // GIF: GIF87a / GIF89a
  if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) {
    return { valid: true, ext: "gif", contentType: "image/gif" };
  }
  // WebP: RIFF....WEBP
  if (
    u8.length >= 12 &&
    u8[0] === 0x52 &&
    u8[1] === 0x49 &&
    u8[2] === 0x46 &&
    u8[3] === 0x46 &&
    u8[8] === 0x57 &&
    u8[9] === 0x45 &&
    u8[10] === 0x42 &&
    u8[11] === 0x50
  ) {
    return { valid: true, ext: "webp", contentType: "image/webp" };
  }
  // ICO / CUR: 00 00 01 00 or 00 00 02 00
  if (
    u8.length >= 6 &&
    u8[0] === 0x00 &&
    u8[1] === 0x00 &&
    (u8[2] === 0x01 || u8[2] === 0x02) &&
    u8[3] === 0x00
  ) {
    return { valid: true, ext: "ico", contentType: "image/x-icon" };
  }
  // BMP: BM
  if (u8[0] === 0x42 && u8[1] === 0x4d) {
    return { valid: true, ext: "bmp", contentType: "image/bmp" };
  }
  // AVIF: ....ftypavif / ftypavis
  if (u8.length >= 12 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) {
    const brand = String.fromCharCode(u8[8], u8[9], u8[10], u8[11]).toLowerCase();
    if (brand === "avif" || brand === "avis") {
      return { valid: true, ext: "avif", contentType: "image/avif" };
    }
  }

  // SVG vector text detection (block HTML/script wrapper responses)
  const snippet = new TextDecoder().decode(u8.slice(0, 512)).trim().toLowerCase();
  if (
    snippet.includes("<svg") &&
    !snippet.includes("<!doctype") &&
    !snippet.includes("<html") &&
    !snippet.includes("just a moment") &&
    !snippet.includes("cf-challenge") &&
    !snippet.includes("<script") &&
    (snippet.includes("xmlns") ||
      snippet.includes("viewbox") ||
      snippet.includes("width") ||
      snippet.includes("height") ||
      snippet.includes("<path") ||
      snippet.includes("<circle"))
  ) {
    return { valid: true, ext: "svg", contentType: "image/svg+xml" };
  }

  return { valid: false, ext: "png", contentType: "image/png" };
}

/**
 * Decodes a validated base64 image data URL (`data:image/...;base64,...`) into binary bytes.
 */
export function decodeBase64ImageDataUrl(
  dataUrl?: string | null,
): { buffer: ArrayBuffer; contentType: string; ext: string } | null {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const trimmed = dataUrl.trim();
  const base64Body = trimmed.includes(",")
    ? trimmed.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, "")
    : trimmed;
  if (!base64Body) return null;

  try {
    const binary = atob(base64Body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const checked = validateAndDetectImageBuffer(bytes.buffer);
    if (!checked.valid) return null;
    return {
      buffer: bytes.buffer,
      contentType: checked.contentType,
      ext: checked.ext,
    };
  } catch (err) {
    console.warn(
      "[media-mirror] Failed to decode base64 image payload:",
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

async function computeSha1ShortHex(buf: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-1", buf);
  return [...new Uint8Array(hashBuffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}

/**
 * Stores validated image bytes into R2/S3 under `avatars/...` with content-addressed deduplication,
 * returning canonical `/api/blob/...` (or `S3_ACCESS_HOST/...`) URL.
 */
export async function storeMediaBufferToR2(
  env: Env,
  buffer: ArrayBuffer,
  contentType: string,
  ext: string,
  keyPrefix = "media",
  folder = "avatars",
): Promise<{ key: string; url: string }> {
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, "").replace(/^\/+|\/+$/g, "") || "avatars";
  const safePrefix = keyPrefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "media";
  const hashHex = await computeSha1ShortHex(buffer);
  const storageKey = path_join(safeFolder, `${safePrefix}_${hashHex}.${ext}`);

  const useOriginAccessHost =
    env.S3_ACCESS_HOST && !env.S3_ACCESS_HOST.includes("test-image-domain.com");

  await putStorageObjectAtKey(env, storageKey, buffer, contentType);
  const url = useOriginAccessHost
    ? getStoragePublicUrl(env, storageKey)
    : `/api/blob/${storageKey}`;

  return { key: storageKey, url };
}

/**
 * Fetches an external image URL safely (with SSRF guard, magic-byte validation, zero blocked third-party proxies)
 * and persists it into R2/S3, falling back cleanly if the remote host cannot be fetched.
 */
export async function mirrorExternalImageUrl(
  env: Env | undefined,
  rawUrl: string,
  options: {
    keyPrefix?: string;
    folder?: string;
    referer?: string;
    timeoutMs?: number;
    clientBase64?: string;
  } = {},
): Promise<MirrorImageResult> {
  const trimmed = (rawUrl || "").trim();
  const normalizedUrl = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;

  if (!normalizedUrl) {
    return { url: normalizedUrl, mirrored: false, reason: "empty" };
  }
  if (!hasMirrorStorageConfigured(env) || !env) {
    return { url: normalizedUrl, mirrored: false, reason: "no-storage" };
  }

  // Prefer explicit client-uploaded base64 image if provided (e.g. Cloudflare-protected forum avatars)
  if (options.clientBase64) {
    const decoded = decodeBase64ImageDataUrl(options.clientBase64);
    if (decoded) {
      try {
        const stored = await storeMediaBufferToR2(
          env,
          decoded.buffer,
          decoded.contentType,
          decoded.ext,
          options.keyPrefix || "client",
          options.folder || "avatars",
        );
        return { url: stored.url, key: stored.key, mirrored: true };
      } catch (err) {
        console.warn(
          "[media-mirror] Failed to persist client base64 image to R2:",
          err instanceof Error ? err.message : String(err),
        );
      }
    }
  }

  if (isLocalMirroredMediaUrl(normalizedUrl, env)) {
    return { url: normalizedUrl, mirrored: false, reason: "already-local" };
  }

  if (!isValidHttpUrl(normalizedUrl) || !isSafePublicUrl(normalizedUrl)) {
    return { url: normalizedUrl, mirrored: false, reason: "unsafe-url" };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(
    () => ctrl.abort(),
    options.timeoutMs ?? DEFAULT_MIRROR_TIMEOUT_MS,
  );

  try {
    const parsedTarget = new URL(normalizedUrl);
    const response = await fetch(normalizedUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Referer: options.referer || `${parsedTarget.origin}/`,
        Accept:
          "image/avif,image/webp,image/apng,image/svg+xml,image/x-icon,image/*,*/*;q=0.8",
      },
      signal: ctrl.signal,
    });

    if (!response.ok) {
      return {
        url: normalizedUrl,
        mirrored: false,
        reason: `http-${response.status}`,
      };
    }

    const ct = (response.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html") && !ct.includes("svg")) {
      return { url: normalizedUrl, mirrored: false, reason: "html-response" };
    }

    const buf = await response.arrayBuffer();
    const checked = validateAndDetectImageBuffer(buf, ct);
    if (!checked.valid) {
      return { url: normalizedUrl, mirrored: false, reason: "invalid-image-bytes" };
    }

    const stored = await storeMediaBufferToR2(
      env,
      buf,
      checked.contentType,
      checked.ext,
      options.keyPrefix || "ext",
      options.folder || "avatars",
    );
    return { url: stored.url, key: stored.key, mirrored: true };
  } catch (err) {
    console.warn(
      `[media-mirror] Failed to mirror ${normalizedUrl}:`,
      err instanceof Error ? err.message : String(err),
    );
    return {
      url: normalizedUrl,
      mirrored: false,
      reason: err instanceof Error ? err.message : "fetch-failed",
    };
  } finally {
    clearTimeout(timer);
  }
}
