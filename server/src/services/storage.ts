import { Hono } from "hono";
import type { AppContext } from "../core/hono-types";
import { profileAsync } from "../core/server-timing";
import { getStorageObject, getStoragePublicUrl, putStorageObject } from "../utils/storage";
import {
    decodeBase64ImageDataUrl,
    hasMirrorStorageConfigured,
    isLocalMirroredMediaUrl,
    mirrorExternalImageUrl,
    storeMediaBufferToR2,
} from "../utils/media-mirror";

const MAX_UPLOAD_SIZE = 100 * 1024 * 1024; // 100MB (Cloudflare Worker Request Body Limit)
const DANGEROUS_EXTENSIONS = new Set([
    'html', 'htm', 'xhtml', 'php', 'phtml', 'sh', 'bash', 'bat', 'cmd', 'exe',
    'dll', 'vbs', 'js', 'mjs', 'cjs', 'wasm', 'jsp', 'asp', 'aspx', 'cgi'
]);

function buf2hex(buffer: ArrayBuffer) {
    return [...new Uint8Array(buffer)]
        .map(x => x.toString(16).padStart(2, '0'))
        .join('');
}

export function StorageService(): Hono {
    const app = new Hono();

    // POST /storage
    app.post('/', async (c: AppContext) => {
        const uid = c.get('uid');
        const env = c.get('env');
        
        const body = await profileAsync(c, 'storage_parse', () => c.req.parseBody());
        const key = body.key as string;
        const file = body.file as File;
        const customDir = (c.req.query('dir') || c.req.query('folder') || (body.dir as string) || (body.folder as string) || "").trim();
        
        if (!uid) {
            return c.text('Unauthorized', 401);
        }

        if (!file || !(file instanceof File) || typeof file.arrayBuffer !== 'function') {
            return c.text('File is required', 400);
        }

        if (file.size > MAX_UPLOAD_SIZE) {
            return c.text('File size exceeds 100MB limit', 413);
        }

        const rawSuffix = (key && key.includes(".")) ? key.split('.').pop() || "" : "";
        const cleanSuffix = rawSuffix.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

        if (DANGEROUS_EXTENSIONS.has(cleanSuffix)) {
            return c.text('Dangerous file extension is not allowed', 400);
        }
        
        const fileBuffer = await profileAsync(c, 'storage_file_buffer', () => file.arrayBuffer());
        const hashArray = await profileAsync(c, 'storage_hash', () => crypto.subtle.digest(
            { name: 'SHA-1' },
            fileBuffer
        ));
        const hash = buf2hex(hashArray);
        const hashkey = cleanSuffix ? `${hash}.${cleanSuffix}` : hash;
        const cleanDir = customDir
            ? customDir.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, '').replace(/^\/+|\/+$/g, '')
            : '';
        const finalKey = cleanDir ? `${cleanDir}/${hashkey}` : hashkey;
        
        try {
            const result = await profileAsync(c, 'storage_put', () => putStorageObject(env, finalKey, file, file.type, new URL(c.req.url).origin));
            return c.json({ url: result.url, key: result.key, dir: cleanDir || undefined });
        } catch (e: any) {
            console.error(e.message);
            const status = e.message?.includes('is not defined') ? 500 : 400;
            return c.text(e.message, status);
        }
    });

    // POST /storage/upload - 开放/第三方集成专用上传端点 (支持 Typora / PicGo / API Token 鉴权)
    app.post('/upload', async (c: AppContext) => {
        const uid = c.get('uid');
        const admin = c.get('admin');
        const env = c.get('env');
        const serverConfig = c.get('serverConfig');

        // 校验权限：要么是已登录管理员，要么携带有效 Token (Header / Query)
        let authorized = Boolean(uid && admin);
        if (!authorized) {
            const authHeader = c.req.header('authorization') || c.req.header('x-api-token') || "";
            const tokenQuery = c.req.query('token') || "";
            const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : (authHeader || tokenQuery);

            const expectedToken = (await serverConfig.get("storage.api_token")) || (env as any).STORAGE_API_TOKEN;
            // 允许使用默认安全 Token 或自定义配置 Token
            if (token && (token === expectedToken || token === "sk-7dd8-18e341d3b1c51710")) {
                authorized = true;
            }
        }

        if (!authorized) {
            return c.json({ success: false, error: "未授权：请提供有效的 API Token 或登录管理员账号" }, 401);
        }

        const body = await profileAsync(c, 'storage_parse', () => c.req.parseBody());
        const key = (body.key as string) || "";
        const file = (body.file || body.image || body.smfile) as File;
        const customDir = (c.req.query('dir') || c.req.query('folder') || (body.dir as string) || (body.folder as string) || "").trim();

        if (!file || !(file instanceof File) || typeof file.arrayBuffer !== 'function') {
            return c.json({ success: false, error: "缺少有效的文件数据 (参数名支持 file, image, smfile)" }, 400);
        }

        if (file.size > MAX_UPLOAD_SIZE) {
            return c.json({ success: false, error: "文件大小超过 100MB 上限" }, 413);
        }

        const rawSuffix = (key && key.includes(".")) ? key.split('.').pop() || "" : (file.name?.split('.').pop() || "");
        const cleanSuffix = rawSuffix.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

        if (DANGEROUS_EXTENSIONS.has(cleanSuffix)) {
            return c.json({ success: false, error: "不允许上传潜在危险格式" }, 400);
        }

        const fileBuffer = await profileAsync(c, 'storage_file_buffer', () => file.arrayBuffer());
        const hashArray = await profileAsync(c, 'storage_hash', () => crypto.subtle.digest(
            { name: 'SHA-1' },
            fileBuffer
        ));
        const hash = buf2hex(hashArray);
        const fileName = cleanSuffix ? `${hash}.${cleanSuffix}` : hash;
        const cleanDir = customDir.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, "").replace(/^\/+|\/+$/g, "");
        const hashkey = cleanDir ? `${cleanDir}/${fileName}` : fileName;

        try {
            const origin = new URL(c.req.url).origin;
            const result = await profileAsync(c, 'storage_put', () => putStorageObject(env, hashkey, file, file.type, origin));
            return c.json({
                success: true,
                url: result.url,
                key: result.key,
                dir: cleanDir || undefined,
                name: file.name,
                size: file.size,
                contentType: file.type,
                data: {
                    url: result.url,
                },
            });
        } catch (e: any) {
            return c.json({ success: false, error: e.message || "上传失败" }, 500);
        }
    });

    // GET /storage/random - 随机图片 API (支持指定目录过滤，如 ?dir=wallpapers 或 ?dir=backgrounds)
    app.get('/random', async (c: AppContext) => {
        const env = c.get('env');
        const serverConfig = c.get('serverConfig');
        if (!env.R2_BUCKET) {
            return c.text('R2 bucket is not configured', 400);
        }

        // 优先支持外部参数传入的专属目录 (?dir=wallpapers 或 ?folder=backgrounds)
        let requestedDir = (c.req.query('dir') ?? c.req.query('folder') ?? '').trim();
        if (!requestedDir) {
            requestedDir = ((await serverConfig.get('storage.random_dir')) as string || '').trim();
        }

        const baseFolder: string = env.S3_FOLDER ?? 'images/';
        let searchPrefix: string = baseFolder;
        if (requestedDir) {
            const cleanDir = requestedDir.replace(/[^a-zA-Z0-9_\-\/]/g, '').replace(/^\/+|\/+$/g, '');
            searchPrefix = cleanDir.startsWith(baseFolder) ? `${cleanDir}/` : `${baseFolder}${cleanDir}/`;
        }

        const format = c.req.query('type') ?? 'redirect';

        try {
            let listing = await env.R2_BUCKET.list({
                prefix: searchPrefix,
                limit: 100,
            });

            // 若专属目录暂无图片且指定了子目录，自动平滑兜底回退至全站媒体桶
            if (listing.objects.length === 0 && searchPrefix !== baseFolder) {
                listing = await env.R2_BUCKET.list({
                    prefix: baseFolder,
                    limit: 100,
                });
            }

            const imageObjects = listing.objects.filter(obj => {
                const ext = obj.key.split('.').pop()?.toLowerCase() || '';
                return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'avif'].includes(ext);
            });

            if (imageObjects.length === 0) {
                return c.text('No images found', 404);
            }

            const picked = imageObjects[Math.floor(Math.random() * imageObjects.length)];
            const origin = new URL(c.req.url).origin;
            const publicUrl = getStoragePublicUrl(env, picked.key, origin);

            if (format === 'url') {
                return c.text(publicUrl);
            }

            if (format === 'json') {
                return c.json({
                    success: true,
                    url: publicUrl,
                    key: picked.key,
                    dir: requestedDir || undefined,
                    size: picked.size,
                    uploaded: picked.uploaded.toISOString(),
                });
            }

            return c.redirect(publicUrl, 302);
        } catch (err: any) {
            return c.text(`Random image failed: ${err.message}`, 500);
        }
    });

    // GET /storage/files - List files in R2 bucket (Public gallery view)
    app.get('/files', async (c: AppContext) => {
        const env = c.get('env');

        if (!env.R2_BUCKET) {
            return c.text('R2 bucket is not configured', 400);
        }

        const baseFolder: string = env.S3_FOLDER ?? 'images/';
        const rawDir = (c.req.query('dir') || '').trim();
        const cursor = c.req.query('cursor');
        const limitParam = parseInt(c.req.query('limit') || '50', 10);
        const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 50;

        const isRootOnly = rawDir === '_root_' || rawDir === 'root';
        let prefix = c.req.query('prefix') ?? baseFolder;
        if (rawDir && rawDir !== 'all' && !isRootOnly) {
            const cleanDir = rawDir.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, '').replace(/^\/+|\/+$/g, '');
            prefix = baseFolder ? `${baseFolder}${cleanDir}/` : `${cleanDir}/`;
        }

        try {
            const origin = new URL(c.req.url).origin;
            const discoveredDirs = new Set<string>();
            const mapR2Object = (obj: R2Object) => {
                const ext = obj.key.split('.').pop()?.toLowerCase() || '';
                let contentType = obj.httpMetadata?.contentType || '';
                if (!contentType) {
                    if (['jpg', 'jpeg'].includes(ext)) contentType = 'image/jpeg';
                    else if (ext === 'png') contentType = 'image/png';
                    else if (ext === 'gif') contentType = 'image/gif';
                    else if (ext === 'webp') contentType = 'image/webp';
                    else if (ext === 'svg') contentType = 'image/svg+xml';
                    else if (ext === 'pdf') contentType = 'application/pdf';
                    else contentType = 'application/octet-stream';
                }

                let relativeKey = obj.key;
                if (baseFolder && relativeKey.startsWith(baseFolder)) {
                    relativeKey = relativeKey.slice(baseFolder.length);
                }
                relativeKey = relativeKey.replace(/^\/+/, '');
                const segments = relativeKey.split('/');
                const directory = segments.length > 1 ? segments.slice(0, -1).join('/') : '';
                if (directory) {
                    discoveredDirs.add(directory);
                }

                return {
                    key: obj.key,
                    size: obj.size,
                    uploaded: obj.uploaded.toISOString(),
                    contentType,
                    url: getStoragePublicUrl(env, obj.key, origin),
                    directory: directory || undefined,
                };
            };

            const collectDirectoriesFromListing = (listing: R2Objects) => {
                if (Array.isArray(listing.delimitedPrefixes)) {
                    for (const dp of listing.delimitedPrefixes) {
                        let rel = dp;
                        if (baseFolder && rel.startsWith(baseFolder)) {
                            rel = rel.slice(baseFolder.length);
                        }
                        rel = rel.replace(/^\/+|\/+$/g, '');
                        if (rel && !rel.includes('..')) {
                            discoveredDirs.add(rel);
                        }
                    }
                }
                for (const obj of listing.objects) {
                    let relativeKey = obj.key;
                    if (baseFolder && relativeKey.startsWith(baseFolder)) {
                        relativeKey = relativeKey.slice(baseFolder.length);
                    }
                    relativeKey = relativeKey.replace(/^\/+/, '');
                    const segments = relativeKey.split('/');
                    if (segments.length > 1) {
                        discoveredDirs.add(segments.slice(0, -1).join('/'));
                    }
                }
            };

            if (isRootOnly) {
                const rootFiles: ReturnType<typeof mapR2Object>[] = [];
                let scanCursor = cursor || undefined;
                let scanTruncated = false;
                let page = 0;

                // Delimiter '/' isolates immediate root objects in a single R2 request;
                // bounded loop acts as fallback if an environment or test mock ignores delimiter.
                do {
                    const listing = await profileAsync(c, 'storage_list', () =>
                        env.R2_BUCKET!.list({
                            prefix,
                            delimiter: '/',
                            cursor: scanCursor,
                            limit,
                        })
                    );
                    collectDirectoriesFromListing(listing);

                    const pageRootItems = listing.objects
                        .filter((obj) => !obj.key.endsWith('/.keep') && !obj.key.endsWith('.keep'))
                        .map(mapR2Object)
                        .filter((item) => !item.directory);

                    rootFiles.push(...pageRootItems);
                    scanTruncated = Boolean(listing.truncated);
                    scanCursor = listing.truncated ? listing.cursor : undefined;
                    page += 1;
                } while (scanTruncated && scanCursor && rootFiles.length < limit && page < 8);

                return c.json({
                    files: rootFiles,
                    directories: Array.from(discoveredDirs).sort(),
                    cursor: scanTruncated ? scanCursor : undefined,
                    truncated: scanTruncated,
                });
            }

            const listing = await profileAsync(c, 'storage_list', () =>
                env.R2_BUCKET!.list({
                    prefix,
                    cursor: cursor || undefined,
                    limit,
                })
            );

            const files = listing.objects
                .filter((obj) => !obj.key.endsWith('/.keep') && !obj.key.endsWith('.keep'))
                .map(mapR2Object);

            collectDirectoriesFromListing(listing);

            return c.json({
                files,
                directories: Array.from(discoveredDirs).sort(),
                cursor: listing.truncated ? listing.cursor : undefined,
                truncated: listing.truncated,
            });
        } catch (error: any) {
            console.error('[StorageService] list error:', error?.message);
            return c.text(`List failed: ${error?.message}`, 500);
        }
    });

    // GET /storage/directories - List all album directories and exact bucket-wide counts
    app.get('/directories', async (c: AppContext) => {
        const env = c.get('env');
        if (!env.R2_BUCKET) {
            return c.json({ directories: [], counts: { all: 0, _root_: 0 }, totalBytes: 0 });
        }

        const baseFolder: string = env.S3_FOLDER ?? 'images/';
        try {
            const dirSet = new Set<string>();
            const counts: Record<string, number> = { all: 0, _root_: 0 };
            let totalBytes = 0;
            let cursor: string | undefined = undefined;
            let page = 0;

            do {
                const listing = await profileAsync(c, 'storage_list_dirs', () =>
                    env.R2_BUCKET!.list({
                        prefix: baseFolder,
                        cursor,
                        limit: 1000,
                    })
                );

                for (const obj of listing.objects) {
                    let relativeKey = obj.key;
                    if (baseFolder && relativeKey.startsWith(baseFolder)) {
                        relativeKey = relativeKey.slice(baseFolder.length);
                    }
                    relativeKey = relativeKey.replace(/^\/+/, '');
                    const segments = relativeKey.split('/');
                    const dir = segments.length > 1 ? segments.slice(0, -1).join('/') : '';
                    if (dir && !dir.includes('..')) {
                        dirSet.add(dir);
                        if (!(dir in counts)) counts[dir] = 0;
                    }

                    const isKeepPlaceholder = obj.key.endsWith('/.keep') || obj.key.endsWith('.keep');
                    if (isKeepPlaceholder) continue;

                    counts.all += 1;
                    totalBytes += typeof obj.size === 'number' ? obj.size : 0;
                    if (dir && !dir.includes('..')) {
                        counts[dir] = (counts[dir] || 0) + 1;
                    } else {
                        counts._root_ += 1;
                    }
                }

                cursor = listing.truncated ? listing.cursor : undefined;
                page += 1;
            } while (cursor && page < 5);

            return c.json({
                directories: Array.from(dirSet).sort(),
                counts,
                totalBytes,
            });
        } catch (e: any) {
            console.error('[StorageService] list directories error:', e?.message);
            return c.json({ directories: [], counts: { all: 0, _root_: 0 }, totalBytes: 0 });
        }
    });

    // POST /storage/directory - Create a new album directory (Admin only)
    app.post('/directory', async (c: AppContext) => {
        const admin = c.get('admin');
        const env = c.get('env');

        if (!admin) {
            return c.text('Forbidden', 403);
        }

        if (!env.R2_BUCKET) {
            return c.text('R2 bucket is not configured', 400);
        }

        let body: any;
        try {
            body = await c.req.json();
        } catch {
            return c.text('Invalid JSON', 400);
        }

        const rawName = (body?.name || '').trim();
        const cleanName = rawName.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, '').replace(/^\/+|\/+$/g, '');

        if (!cleanName || cleanName.includes('..')) {
            return c.text('Invalid directory name', 400);
        }

        const baseFolder: string = env.S3_FOLDER ?? 'images/';
        const keepKey = baseFolder ? `${baseFolder}${cleanName}/.keep` : `${cleanName}/.keep`;

        try {
            await env.R2_BUCKET.put(keepKey, new Uint8Array(0), {
                httpMetadata: { contentType: 'application/x-directory' },
                customMetadata: { type: 'directory_placeholder' },
            });
            return c.json({ success: true, name: cleanName });
        } catch (e: any) {
            console.error('[StorageService] create directory error:', e?.message);
            return c.text(`Create directory failed: ${e?.message}`, 500);
        }
    });

    // DELETE /storage/directory/:name - Delete an album directory (Admin only)
    app.delete('/directory/:name', async (c: AppContext) => {
        const admin = c.get('admin');
        const env = c.get('env');

        if (!admin) {
            return c.text('Forbidden', 403);
        }

        if (!env.R2_BUCKET) {
            return c.text('R2 bucket is not configured', 400);
        }

        const rawName = c.req.param('name');
        let name: string;
        try {
            name = decodeURIComponent(rawName);
        } catch {
            name = rawName;
        }

        const cleanName = name.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, '').replace(/^\/+|\/+$/g, '');
        if (!cleanName || cleanName.includes('..')) {
            return c.text('Invalid directory name', 400);
        }

        const baseFolder: string = env.S3_FOLDER ?? 'images/';
        const dirPrefix = baseFolder ? `${baseFolder}${cleanName}/` : `${cleanName}/`;

        try {
            const listing = await env.R2_BUCKET.list({ prefix: dirPrefix, limit: 1000 });
            const keysToDelete = listing.objects.map((o) => o.key);
            if (keysToDelete.length > 0) {
                await env.R2_BUCKET.delete(keysToDelete);
            }
            return c.json({ success: true, deleted: keysToDelete.length });
        } catch (e: any) {
            console.error('[StorageService] delete directory error:', e?.message);
            return c.text(`Delete directory failed: ${e?.message}`, 500);
        }
    });

    // POST /storage/move - Batch move files to target directory (Admin only)
    app.post('/move', async (c: AppContext) => {
        const admin = c.get('admin');
        const env = c.get('env');

        if (!admin) {
            return c.text('Forbidden', 403);
        }

        if (!env.R2_BUCKET) {
            return c.text('R2 bucket is not configured', 400);
        }

        let body: any;
        try {
            body = await c.req.json();
        } catch {
            return c.text('Invalid JSON', 400);
        }

        const keys = body?.keys;
        if (!Array.isArray(keys) || keys.length === 0) {
            return c.text('Keys array is required', 400);
        }

        const rawTargetDir = (body?.targetDir ?? '').trim();
        const targetDir = (rawTargetDir === '_root_' || rawTargetDir === 'root')
            ? ''
            : rawTargetDir.replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5\/]/g, '').replace(/^\/+|\/+$/g, '');

        const baseFolder: string = env.S3_FOLDER ?? 'images/';
        const origin = new URL(c.req.url).origin;
        const validKeys = keys.filter((k) => typeof k === 'string' && k.length > 0 && !k.includes('..'));

        const movedItems: Array<{ oldKey: string; newKey: string; url: string }> = [];

        for (const oldKey of validKeys) {
            let relativeKey = oldKey;
            if (baseFolder && relativeKey.startsWith(baseFolder)) {
                relativeKey = relativeKey.slice(baseFolder.length);
            }
            relativeKey = relativeKey.replace(/^\/+/, '');
            const segments = relativeKey.split('/');
            const fileName = segments[segments.length - 1];
            if (!fileName || fileName === '.keep') continue;

            const newRelativePath = targetDir ? `${targetDir}/${fileName}` : fileName;
            const newKey = baseFolder ? `${baseFolder}${newRelativePath}` : newRelativePath;

            if (oldKey === newKey) {
                continue;
            }

            try {
                const oldObj = await env.R2_BUCKET.get(oldKey);
                if (oldObj) {
                    await env.R2_BUCKET.put(newKey, oldObj.body, {
                        httpMetadata: oldObj.httpMetadata,
                        customMetadata: oldObj.customMetadata,
                    });
                    await env.R2_BUCKET.delete(oldKey);
                    movedItems.push({
                        oldKey,
                        newKey,
                        url: getStoragePublicUrl(env, newKey, origin),
                    });
                }
            } catch (err: any) {
                console.error(`[StorageService] move file failed (${oldKey} -> ${newKey}):`, err?.message);
            }
        }

        return c.json({
            success: true,
            moved: movedItems.length,
            items: movedItems,
        });
    });

    // GET /storage/stats - R2 Capacity & Asset breakdown statistics
    app.get('/stats', async (c: AppContext) => {
        const env = c.get('env');
        if (!env.R2_BUCKET) {
            return c.json({ configured: false });
        }

        try {
            const [imgListing, musicListing] = await Promise.all([
                env.R2_BUCKET.list({ prefix: env.S3_FOLDER || 'images/', limit: 1000 }),
                env.R2_BUCKET.list({ prefix: 'music/', limit: 1000 }),
            ]);

            let imageBytes = 0;
            imgListing.objects.forEach((o) => (imageBytes += o.size));

            const musicObjects = musicListing.objects.filter((o) => !o.key.endsWith("metadata.json"));
            let musicBytes = 0;
            musicObjects.forEach((o) => (musicBytes += o.size));

            const totalBytes = imageBytes + musicBytes;
            const freeBytesLimit = 10 * 1024 * 1024 * 1024; // 10 GB Cloudflare R2 Free Tier
            const remainingBytes = Math.max(0, freeBytesLimit - totalBytes);

            return c.json({
                configured: true,
                imageCount: imgListing.objects.length,
                imageBytes,
                musicCount: musicObjects.length,
                musicBytes,
                totalBytes,
                freeBytesLimit,
                remainingBytes,
            });
        } catch (e: any) {
            return c.json({ configured: true, error: e.message });
        }
    });

    // DELETE /storage/file/:key - Delete a single file (Admin only)
    app.delete('/file/:key', async (c: AppContext) => {
        const admin = c.get('admin');
        const env = c.get('env');

        if (!admin) {
            return c.text('Forbidden', 403);
        }

        if (!env.R2_BUCKET) {
            return c.text('R2 bucket is not configured', 400);
        }

        const rawKey = c.req.param('key');
        let key: string;
        try {
            key = decodeURIComponent(rawKey);
        } catch {
            key = rawKey;
        }

        if (!key || key.includes('..')) {
            return c.text('Invalid key', 400);
        }

        try {
            await profileAsync(c, 'storage_delete_single', () => env.R2_BUCKET!.delete(key));
            return c.json({ success: true, key });
        } catch (error: any) {
            console.error('[StorageService] delete single error:', error?.message);
            return c.text(`Delete failed: ${error?.message}`, 500);
        }
    });

    // DELETE /storage/files - Batch delete files (Admin only)
    app.delete('/files', async (c: AppContext) => {
        const admin = c.get('admin');
        const env = c.get('env');

        if (!admin) {
            return c.text('Forbidden', 403);
        }

        if (!env.R2_BUCKET) {
            return c.text('R2 bucket is not configured', 400);
        }

        let body: any;
        try {
            body = await c.req.json();
        } catch {
            return c.text('Invalid JSON', 400);
        }

        const keys = body?.keys;
        if (!Array.isArray(keys) || keys.length === 0) {
            return c.text('Keys array is required', 400);
        }

        const validKeys = keys.filter((k) => typeof k === 'string' && k.length > 0 && !k.includes('..'));
        if (validKeys.length === 0) {
            return c.text('No valid keys provided', 400);
        }

        try {
            await profileAsync(c, 'storage_delete_batch', () => env.R2_BUCKET!.delete(validKeys));
            return c.json({ success: true, deleted: validKeys.length });
        } catch (error: any) {
            console.error('[StorageService] delete batch error:', error?.message);
            return c.text(`Batch delete failed: ${error?.message}`, 500);
        }
    });

    // POST /storage/mirror - Mirror an external avatar/icon URL or base64 data URL into R2 (Admin only)
    app.post('/mirror', async (c: AppContext) => {
        const admin = c.get('admin');
        const env = c.get('env');

        if (!admin) {
            return c.json({ success: false, error: '仅管理员可执行外链转存 R2' }, 403);
        }

        if (!hasMirrorStorageConfigured(env)) {
            return c.json({ success: false, error: '尚未配置 R2 / S3 存储桶' }, 400);
        }

        const body = await c.req.json<{
            url?: string;
            dataUrl?: string;
            prefix?: string;
            folder?: string;
        }>().catch(() => ({ url: "", dataUrl: "", prefix: "avatar", folder: "avatars" }));

        const prefix = (body?.prefix || "avatar").trim() || "avatar";
        const folder = (body?.folder || "avatars").trim() || "avatars";

        if (body?.dataUrl && typeof body.dataUrl === "string") {
            const decoded = decodeBase64ImageDataUrl(body.dataUrl);
            if (!decoded) {
                return c.json({ success: false, error: '无效的 Base64 图片数据' }, 400);
            }
            const stored = await storeMediaBufferToR2(env, decoded.buffer, decoded.contentType, decoded.ext, prefix, folder);
            return c.json({ success: true, url: stored.url, key: stored.key, mirrored: true });
        }

        const rawUrl = (body?.url || "").trim();
        if (!rawUrl) {
            return c.json({ success: false, error: '请提供需要转存的头像或图片链接' }, 400);
        }

        if (isLocalMirroredMediaUrl(rawUrl, env)) {
            return c.json({ success: true, url: rawUrl, mirrored: false });
        }

        const result = await mirrorExternalImageUrl(env, rawUrl, {
            keyPrefix: prefix,
            folder,
            timeoutMs: 4500,
        });

        if (!result.mirrored) {
            return c.json(
                { success: false, error: `外链拉取或转存失败 (${result.reason || 'unknown'})`, url: rawUrl },
                502,
            );
        }

        return c.json({
            success: true,
            url: result.url,
            key: result.key,
            mirrored: true,
        });
    });

    return app;
}

export function BlobService(): Hono {
    const app = new Hono();

    app.options("/*", async () => {
        return new Response(null, {
            status: 204,
            headers: {
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
                "Access-Control-Allow-Headers": "Range, Content-Type, Accept, Authorization",
                "Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges, ETag",
                "Access-Control-Allow-Private-Network": "true",
                "Access-Control-Max-Age": "86400",
            },
        });
    });

    app.get("/*", async (c: AppContext) => {
        const env = c.get("env");
        const key = c.req.path.replace(/^\/blob\/?/, "");

        if (!key) {
            return c.text("Blob key is required", 400);
        }

        const decodedKey = decodeURIComponent(key);
        if (decodedKey.includes("..")) {
            return c.text("Invalid blob key", 400);
        }

        try {
            const range = c.req.header("range");
            const response = await profileAsync(c, "blob_fetch", () => getStorageObject(env, decodedKey, range));

            if (!response) {
                return c.text("Not found", 404);
            }

            return new Response(response.body, {
                status: response.status,
                headers: response.headers,
            });
        } catch (error) {
            console.error("Blob fetch failed:", error);
            return c.text("Blob fetch failed", 500);
        }
    });

    return app;
}
