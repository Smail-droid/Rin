import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { BlobService, StorageService } from '../storage';
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { Variables, JWTUtils, CacheImpl } from "../../core/hono-types";
import { createMockDB, createMockEnv, cleanupTestDB } from '../../../tests/fixtures';
import type { Database } from 'bun:sqlite';

// Simple cache implementation for tests
class TestCacheImpl implements CacheImpl {
    private data = new Map<string, any>();
    
    async get(key: string): Promise<any | null> {
        return this.data.get(key) ?? null;
    }
    
    async set(key: string, value: any, _save?: boolean): Promise<void> {
        this.data.set(key, value);
    }
    
    async delete(key: string, _save?: boolean): Promise<void> {
        this.data.delete(key);
    }
    
    async deletePrefix(prefix: string): Promise<void> {
        for (const key of this.data.keys()) {
            if (key.startsWith(prefix)) {
                this.data.delete(key);
            }
        }
    }
    
    async getOrSet<T>(key: string, factory: () => Promise<T>): Promise<T> {
        const cached = await this.get(key);
        if (cached !== null) return cached;
        const value = await factory();
        await this.set(key, value);
        return value;
    }
    
    async getOrDefault<T>(key: string, defaultValue: T): Promise<T> {
        const cached = await this.get(key);
        return cached !== null ? cached : defaultValue;
    }
    
    async getBySuffix(_suffix: string): Promise<any[]> {
        return [];
    }
    
    async all(): Promise<Map<string, any>> {
        return new Map(this.data);
    }
    
    async save(): Promise<void> {}
    async clear(): Promise<void> {
        this.data.clear();
    }
}

describe('StorageService', () => {
    let db: any;
    let sqlite: Database;
    let env: Env;
    let app: Hono<{ Bindings: Env; Variables: Variables }>;

    beforeEach(async () => {
        const mockDB = createMockDB();
        db = mockDB.db;
        sqlite = mockDB.sqlite;
        env = createMockEnv();

        app = new Hono<{ Bindings: Env; Variables: Variables }>();
        
        // Mock middleware to inject dependencies
        app.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
            c.set('db', db);
            c.set('cache', new TestCacheImpl());
            c.set('serverConfig', new TestCacheImpl());
            c.set('clientConfig', new TestCacheImpl());
            c.set('jwt', {
                sign: async (payload: any) => `mock_token_${payload.id}`,
                verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
            } as JWTUtils);
            c.set('oauth2', undefined);
            c.set('admin', false);
            c.set('env', env);
            c.set('uid', undefined);
            
            await next();
        }));

        // Mount service
        app.route('/', StorageService());
        app.route('/blob', BlobService());

        // Create test user
        await createTestUser();
    });

    afterEach(() => {
        cleanupTestDB(sqlite);
    });

    async function createTestUser() {
        sqlite.exec(`
            INSERT INTO users (id, username, openid, avatar, permission) 
            VALUES (1, 'testuser', 'gh_test', 'avatar.png', 1)
        `);
    }

    function createAppWithEnv(appEnv: Env, uid?: number, admin?: boolean) {
        const serviceApp = new Hono<{ Bindings: Env; Variables: Variables }>();
        serviceApp.use(createMiddleware<{ Bindings: Env; Variables: Variables }>(async (c, next) => {
            c.set('db', db);
            c.set('cache', new TestCacheImpl());
            c.set('serverConfig', new TestCacheImpl());
            c.set('clientConfig', new TestCacheImpl());
            c.set('jwt', {
                sign: async (payload: any) => `mock_token_${payload.id}`,
                verify: async (token: string) => token.startsWith('mock_token_') ? { id: 1 } : null,
            } as JWTUtils);
            c.set('env', appEnv);
            c.set('uid', uid);
            if (admin !== undefined) {
                c.set('admin', admin);
            }
            await next();
        }));
        serviceApp.route('/', StorageService());
        serviceApp.route('/blob', BlobService());
        return serviceApp;
    }

    describe('POST / - Upload file', () => {
        it('should require authentication', async () => {
            const formData = new FormData();
            formData.append('file', new File(['test content'], 'test.txt', { type: 'text/plain' }));
            
            const res = await app.request('/', {
                method: 'POST',
                body: formData,
            }, env);

            // Could be 400 (validation) or 401 (auth)
            expect(res.status).toBeGreaterThanOrEqual(400);
            expect(res.status).toBeLessThanOrEqual(401);
        });

        it('should reject dangerous file extensions', async () => {
            const r2App = createAppWithEnv(env, 1);
            const formData = new FormData();
            formData.append('key', 'malicious.html');
            formData.append('file', new File(['<script>alert(1)</script>'], 'malicious.html', { type: 'text/html' }));

            const res = await r2App.request('/', {
                method: 'POST',
                body: formData,
            }, env);

            expect(res.status).toBe(400);
            expect(await res.text()).toContain('Dangerous file extension');
        });

        it('should reject files exceeding size limit', async () => {
            const r2App = createAppWithEnv(env, 1);
            const formData = new FormData();
            formData.append('key', 'huge.png');
            // Fake a file larger than 100MB
            const hugeContent = new Uint8Array(101 * 1024 * 1024);
            formData.append('file', new File([hugeContent], 'huge.png', { type: 'image/png' }));

            const res = await r2App.request('/', {
                method: 'POST',
                body: formData,
            }, env);

            expect(res.status).toBe(413);
        });

        it('should reject path traversal in blob requests', async () => {
            const res = await app.request('/blob/..%2F..%2Fsecret', {
                method: 'GET',
            }, env);

            expect(res.status).toBe(400);
            expect(await res.text()).toBe('Invalid blob key');
        });

        it('should upload through R2 binding when configured', async () => {
            const putCalls: Array<{ key: string; type: string | undefined }> = [];
            const r2Env = createMockEnv({
                R2_BUCKET: {
                    put: async (key: string, value: any, options?: R2PutOptions) => {
                        putCalls.push({
                            key,
                            type: options?.httpMetadata && 'contentType' in options.httpMetadata
                                ? options.httpMetadata.contentType
                                : undefined,
                        });
                        return {
                            key,
                            version: '1',
                            size: value.size || 0,
                            etag: 'etag',
                            httpEtag: 'etag',
                            uploaded: new Date(),
                            storageClass: 'Standard',
                            checksums: {} as R2Checksums,
                            writeHttpMetadata: () => {},
                        } as unknown as R2Object;
                    },
                } as unknown as R2Bucket,
                S3_ACCESS_HOST: 'https://images.example.com' as any,
                S3_ENDPOINT: '' as any,
                S3_BUCKET: '' as any,
                S3_ACCESS_KEY_ID: '',
                S3_SECRET_ACCESS_KEY: '',
            });

            const r2App = createAppWithEnv(r2Env, 1);
            const formData = new FormData();
            formData.append('key', 'test.txt');
            formData.append('file', new File(['test content'], 'test.txt', { type: 'text/plain' }));

            const res = await r2App.request('/', {
                method: 'POST',
                body: formData,
            }, r2Env);

            expect(res.status).toBe(200);
            expect(putCalls).toHaveLength(1);
            expect(putCalls[0]?.key).toMatch(/^images\/[a-f0-9]+\.txt$/);
            expect(putCalls[0]?.type).toBe('text/plain;charset=utf-8');
            const payload = await res.json() as { url: string };
            expect(payload.url).toMatch(/^https:\/\/images\.example\.com\/images\/[a-f0-9]+\.txt$/);
        });

        it('should return an /api/blob URL when R2 is configured without S3_ACCESS_HOST', async () => {
            const putCalls: string[] = [];
            const r2Env = createMockEnv({
                R2_BUCKET: {
                    put: async (key: string) => {
                        putCalls.push(key);
                        return {
                            key,
                            version: '1',
                            size: 4,
                            etag: 'etag',
                            httpEtag: 'etag',
                            uploaded: new Date(),
                            storageClass: 'Standard',
                            checksums: {} as R2Checksums,
                            writeHttpMetadata: () => {},
                        } as unknown as R2Object;
                    },
                } as unknown as R2Bucket,
                S3_ACCESS_HOST: '' as any,
                S3_ENDPOINT: '' as any,
                S3_BUCKET: '' as any,
                S3_ACCESS_KEY_ID: '',
                S3_SECRET_ACCESS_KEY: '',
            });

            const r2App = createAppWithEnv(r2Env, 1);
            const formData = new FormData();
            formData.append('key', 'test.txt');
            formData.append('file', new File(['test'], 'test.txt', { type: 'text/plain' }));

            const res = await r2App.request('/', {
                method: 'POST',
                body: formData,
            }, r2Env);

            expect(res.status).toBe(200);
            expect(putCalls).toHaveLength(1);

            const payload = await res.json() as { url: string };
            expect(payload.url).toMatch(/^http:\/\/localhost\/api\/blob\/images\/[a-f0-9]+\.txt$/);
        });

        it('should return 500 when S3_ENDPOINT is not defined without R2 binding', async () => {
            const envNoS3 = createMockEnv({
                S3_ENDPOINT: '' as any,
            });
            const appNoS3 = createAppWithEnv(envNoS3, 1);

            const formData = new FormData();
            formData.append('key', 'test.txt');
            formData.append('file', new File(['test content'], 'test.txt', { type: 'text/plain' }));
            
            const res = await appNoS3.request('/', {
                method: 'POST',
                body: formData,
            }, envNoS3);

            expect(res.status).toBe(500);
            expect(await res.text()).toBe('S3_ENDPOINT is not defined');
        });

        it('should return error when S3_ACCESS_KEY_ID is not defined without R2 binding', async () => {
            const envNoKey = createMockEnv({
                S3_ACCESS_KEY_ID: '',
            });
            const appNoKey = createAppWithEnv(envNoKey, 1);

            const formData = new FormData();
            formData.append('key', 'test.txt');
            formData.append('file', new File(['test content'], 'test.txt', { type: 'text/plain' }));
            
            const res = await appNoKey.request('/', {
                method: 'POST',
                body: formData,
            }, envNoKey);

            expect(res.status).toBe(500);
            expect(await res.text()).toBe('S3_ACCESS_KEY_ID is not defined');
        });
    });

    describe('GET /blob/* - Stream file', () => {
        it('should stream an R2 object through the blob route', async () => {
            const r2Env = createMockEnv({
                R2_BUCKET: {
                    get: async (key: string) => {
                        if (key !== 'images/test.txt') {
                            return null;
                        }

                        return {
                            key,
                            size: 4,
                            etag: 'etag',
                            httpEtag: 'etag',
                            uploaded: new Date('2025-01-01T00:00:00Z'),
                            storageClass: 'Standard',
                            checksums: {} as R2Checksums,
                            httpMetadata: { contentType: 'text/plain' },
                            writeHttpMetadata(headers: Headers) {
                                headers.set('Content-Type', 'text/plain');
                            },
                            body: new Blob(['test']).stream(),
                            bodyUsed: false,
                            arrayBuffer: async () => new TextEncoder().encode('test').buffer,
                            text: async () => 'test',
                            json: async () => ({ value: 'test' }),
                            blob: async () => new Blob(['test']),
                            bytes: async () => new Uint8Array(new TextEncoder().encode('test')),
                        } as unknown as R2ObjectBody;
                    },
                } as unknown as R2Bucket,
                S3_ACCESS_HOST: '' as any,
                S3_ENDPOINT: '' as any,
                S3_BUCKET: '' as any,
                S3_ACCESS_KEY_ID: '',
                S3_SECRET_ACCESS_KEY: '',
            });

            const r2App = createAppWithEnv(r2Env, 1);
            const res = await r2App.request('/blob/images/test.txt', { method: 'GET' }, r2Env);

            expect(res.status).toBe(200);
            expect(res.headers.get('content-type')).toBe('text/plain');
            expect(await res.text()).toBe('test');
        });
    });

    describe('Admin R2 Bucket Management', () => {
        const deletedKeys: string[] = [];
        const r2BucketMock = {
            list: async () => ({
                objects: [
                    {
                        key: 'images/sample.png',
                        size: 2048,
                        uploaded: new Date('2026-10-30T10:00:00Z'),
                        httpMetadata: { contentType: 'image/png' },
                    },
                    {
                        key: 'images/doc.pdf',
                        size: 4096,
                        uploaded: new Date('2026-10-30T11:00:00Z'),
                        httpMetadata: { contentType: 'application/pdf' },
                    },
                ],
                truncated: false,
                cursor: undefined,
            }),
            delete: async (keys: string | string[]) => {
                if (Array.isArray(keys)) {
                    deletedKeys.push(...keys);
                } else {
                    deletedKeys.push(keys);
                }
            },
        };

        const r2Env = createMockEnv({
            R2_BUCKET: r2BucketMock as unknown as R2Bucket,
            S3_ACCESS_HOST: 'https://cdn.example.com' as any,
        });

        it('should allow public listing for GET /files', async () => {
            const userApp = createAppWithEnv(r2Env, undefined, false);
            const res = await userApp.request('/files', { method: 'GET' }, r2Env);
            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.files).toHaveLength(2);
        });

        it('should list files for admin', async () => {
            const adminApp = createAppWithEnv(r2Env, 1, true);
            const res = await adminApp.request('/files', { method: 'GET' }, r2Env);
            expect(res.status).toBe(200);

            const data = await res.json() as any;
            expect(data.files).toHaveLength(2);
            expect(data.files[0].key).toBe('images/sample.png');
            expect(data.files[0].url).toBe('https://cdn.example.com/images/sample.png');
            expect(data.files[1].contentType).toBe('application/pdf');
        });

        it('should delete a single file for admin', async () => {
            const adminApp = createAppWithEnv(r2Env, 1, true);
            const res = await adminApp.request('/file/images%2Fsample.png', { method: 'DELETE' }, r2Env);
            expect(res.status).toBe(200);
            expect(deletedKeys).toContain('images/sample.png');
        });

        it('should upload into specified directory when dir is provided', async () => {
            const putCalls: Array<{ key: string; type: string | undefined }> = [];
            const r2Env = createMockEnv({
                R2_BUCKET: {
                    put: async (key: string, value: any, options?: R2PutOptions) => {
                        putCalls.push({
                            key,
                            type: options?.httpMetadata && 'contentType' in options.httpMetadata
                                ? options.httpMetadata.contentType
                                : undefined,
                        });
                        return {
                            key,
                            version: '1',
                            size: value.size || 0,
                            etag: 'etag',
                            httpEtag: 'etag',
                            uploaded: new Date(),
                            storageClass: 'Standard',
                            checksums: {} as R2Checksums,
                            writeHttpMetadata: () => {},
                        } as unknown as R2Object;
                    },
                } as unknown as R2Bucket,
                S3_ACCESS_HOST: 'https://images.example.com' as any,
                S3_ENDPOINT: '' as any,
                S3_BUCKET: '' as any,
                S3_ACCESS_KEY_ID: '',
                S3_SECRET_ACCESS_KEY: '',
            });

            const r2App = createAppWithEnv(r2Env, 1);
            const formData = new FormData();
            formData.append('key', 'wallpaper.png');
            formData.append('dir', 'wallpapers');
            formData.append('file', new File(['wallpaper content'], 'wallpaper.png', { type: 'image/png' }));

            const res = await r2App.request('/', {
                method: 'POST',
                body: formData,
            }, r2Env);

            expect(res.status).toBe(200);
            expect(putCalls).toHaveLength(1);
            expect(putCalls[0]?.key).toMatch(/^images\/wallpapers\/[a-f0-9]+\.png$/);
            const payload = await res.json() as { url: string; key: string; dir: string };
            expect(payload.dir).toBe('wallpapers');
            expect(payload.url).toContain('/images/wallpapers/');
        });

        it('should batch delete files for admin', async () => {
            const adminApp = createAppWithEnv(r2Env, 1, true);
            const res = await adminApp.request('/files', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ keys: ['images/f1.png', 'images/f2.png'] }),
            }, r2Env);

            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.deleted).toBe(2);
            expect(deletedKeys).toContain('images/f1.png');
            expect(deletedKeys).toContain('images/f2.png');
        });

        it('should list directories and discover album folders', async () => {
            const r2App = createAppWithEnv(r2Env, 1, true);
            const res = await r2App.request('/directories', { method: 'GET' }, r2Env);
            expect(res.status).toBe(200);
            const data = await res.json() as { directories: string[] };
            expect(Array.isArray(data.directories)).toBe(true);
        });

        it('should create and delete directory for admin', async () => {
            const putKeys: string[] = [];
            const customEnv = createMockEnv({
                R2_BUCKET: {
                    put: async (key: string) => {
                        putKeys.push(key);
                        return {} as any;
                    },
                    list: async () => ({
                        objects: [{ key: 'images/wallpapers/.keep' }],
                        truncated: false,
                    }),
                    delete: async (keys: string | string[]) => {
                        if (Array.isArray(keys)) deletedKeys.push(...keys);
                        else deletedKeys.push(keys);
                    },
                } as unknown as R2Bucket,
            });

            const adminApp = createAppWithEnv(customEnv, 1, true);
            const createRes = await adminApp.request('/directory', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: 'wallpapers' }),
            }, customEnv);

            expect(createRes.status).toBe(200);
            expect(putKeys).toContain('images/wallpapers/.keep');

            const delRes = await adminApp.request('/directory/wallpapers', {
                method: 'DELETE',
            }, customEnv);
            expect(delRes.status).toBe(200);
            expect(deletedKeys).toContain('images/wallpapers/.keep');
        });

        it('should move files to target directory for admin', async () => {
            const putMap = new Map<string, any>();
            const customEnv = createMockEnv({
                R2_BUCKET: {
                    get: async (key: string) => ({
                        body: 'mock_body',
                        httpMetadata: { contentType: 'image/png' },
                        customMetadata: {},
                    }),
                    put: async (key: string, body: any) => {
                        putMap.set(key, body);
                        return {} as any;
                    },
                    delete: async (keys: string | string[]) => {
                        if (Array.isArray(keys)) deletedKeys.push(...keys);
                        else deletedKeys.push(keys);
                    },
                } as unknown as R2Bucket,
                S3_ACCESS_HOST: 'https://cdn.example.com' as any,
            });

            const adminApp = createAppWithEnv(customEnv, 1, true);
            const res = await adminApp.request('/move', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    keys: ['images/sample.png'],
                    targetDir: 'wallpapers',
                }),
            }, customEnv);

            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.success).toBe(true);
            expect(data.moved).toBe(1);
            expect(putMap.has('images/wallpapers/sample.png')).toBe(true);
            expect(deletedKeys).toContain('images/sample.png');
        });

        it('should rename a file in-place, preserve omitted extension, and block conflicts/dangerous extensions', async () => {
            const store = new Map<string, { body: any; httpMetadata?: any; customMetadata?: any }>([
                ['images/wallpapers/old-photo.png', { body: 'img_bytes', httpMetadata: { contentType: 'image/png' }, customMetadata: { tag: 'v1' } }],
                ['images/wallpapers/taken.png', { body: 'other_bytes', httpMetadata: { contentType: 'image/png' }, customMetadata: {} }],
            ]);

            const customEnv = createMockEnv({
                R2_BUCKET: {
                    get: async (key: string) => store.get(key) ?? null,
                    head: async (key: string) => (store.has(key) ? { key } : null),
                    put: async (key: string, body: any, opts?: any) => {
                        store.set(key, { body, httpMetadata: opts?.httpMetadata, customMetadata: opts?.customMetadata });
                        return {} as any;
                    },
                    delete: async (keys: string | string[]) => {
                        const list = Array.isArray(keys) ? keys : [keys];
                        list.forEach((k) => store.delete(k));
                    },
                } as unknown as R2Bucket,
                S3_ACCESS_HOST: 'https://cdn.example.com' as any,
            });

            // Non-admin rejected
            const userApp = createAppWithEnv(customEnv, 1, false);
            const forbidRes = await userApp.request('/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: 'images/wallpapers/old-photo.png', newName: 'hero' }),
            }, customEnv);
            expect(forbidRes.status).toBe(403);

            const adminApp = createAppWithEnv(customEnv, 1, true);

            // Dangerous extension rejected
            const badExtRes = await adminApp.request('/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: 'images/wallpapers/old-photo.png', newName: 'evil.html' }),
            }, customEnv);
            expect(badExtRes.status).toBe(400);

            // Conflict returns 409
            const conflictRes = await adminApp.request('/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: 'images/wallpapers/old-photo.png', newName: 'taken.png' }),
            }, customEnv);
            expect(conflictRes.status).toBe(409);

            // Missing returns 404
            const missingRes = await adminApp.request('/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: 'images/wallpapers/missing.png', newName: 'hero' }),
            }, customEnv);
            expect(missingRes.status).toBe(404);

            // Valid rename auto-preserves .png and metadata
            const okRes = await adminApp.request('/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: 'images/wallpapers/old-photo.png', newName: '封面大图' }),
            }, customEnv);
            expect(okRes.status).toBe(200);
            const okData = await okRes.json() as any;
            expect(okData.success).toBe(true);
            expect(okData.oldKey).toBe('images/wallpapers/old-photo.png');
            expect(okData.newKey).toBe('images/wallpapers/封面大图.png');
            expect(okData.fileName).toBe('封面大图.png');
            expect(okData.directory).toBe('wallpapers');
            expect(okData.url).toBe('https://cdn.example.com/images/wallpapers/封面大图.png');
            expect(store.has('images/wallpapers/old-photo.png')).toBe(false);
            expect(store.get('images/wallpapers/封面大图.png')?.customMetadata).toEqual({ tag: 'v1' });
        });

        it('should rename an album directory with cursor pagination, conflict checks, and partial-copy safety', async () => {
            const store = new Map<string, { body: any; httpMetadata?: any; customMetadata?: any }>([
                ['images/旧壁纸/.keep', { body: '', httpMetadata: { contentType: 'application/x-directory' } }],
                ['images/旧壁纸/a.png', { body: 'a_bytes', httpMetadata: { contentType: 'image/png' } }],
                ['images/旧壁纸/b.jpg', { body: 'b_bytes', httpMetadata: { contentType: 'image/jpeg' } }],
                ['images/已占用/.keep', { body: '' }],
            ]);

            const customEnv = createMockEnv({
                R2_BUCKET: {
                    list: async ({ prefix = '', cursor }: { prefix?: string; cursor?: string }) => {
                        const matched = Array.from(store.keys())
                            .filter((k) => k.startsWith(prefix))
                            .sort()
                            .map((k) => ({ key: k }));
                        // Force 2-page pagination when prefix matches images/旧壁纸/
                        if (prefix === 'images/旧壁纸/') {
                            if (!cursor) {
                                return { objects: matched.slice(0, 2), truncated: matched.length > 2, cursor: 'p2' };
                            }
                            return { objects: matched.slice(2), truncated: false };
                        }
                        return { objects: matched, truncated: false };
                    },
                    get: async (key: string) => store.get(key) ?? null,
                    put: async (key: string, body: any, opts?: any) => {
                        store.set(key, { body, httpMetadata: opts?.httpMetadata, customMetadata: opts?.customMetadata });
                        return {} as any;
                    },
                    delete: async (keys: string | string[]) => {
                        const list = Array.isArray(keys) ? keys : [keys];
                        list.forEach((k) => store.delete(k));
                    },
                } as unknown as R2Bucket,
                S3_ACCESS_HOST: 'https://cdn.example.com' as any,
            });

            const adminApp = createAppWithEnv(customEnv, 1, true);

            // Nested self-rename rejected
            const nestedRes = await adminApp.request('/directory/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ oldName: '旧壁纸', newName: '旧壁纸/子目录' }),
            }, customEnv);
            expect(nestedRes.status).toBe(400);

            // Target exists -> 409
            const conflictRes = await adminApp.request('/directory/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ oldName: '旧壁纸', newName: '已占用' }),
            }, customEnv);
            expect(conflictRes.status).toBe(409);

            // Valid paginated rename
            const okRes = await adminApp.request('/directory/rename', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ oldName: '旧壁纸', newName: '精选壁纸' }),
            }, customEnv);
            expect(okRes.status).toBe(200);
            const data = await okRes.json() as any;
            expect(data.success).toBe(true);
            expect(data.oldName).toBe('旧壁纸');
            expect(data.newName).toBe('精选壁纸');
            expect(data.movedCount).toBe(2);
            expect(data.failedCount).toBe(0);
            expect(store.has('images/旧壁纸/.keep')).toBe(false);
            expect(store.has('images/旧壁纸/a.png')).toBe(false);
            expect(store.has('images/精选壁纸/.keep')).toBe(true);
            expect(store.has('images/精选壁纸/a.png')).toBe(true);
            expect(store.has('images/精选壁纸/b.jpg')).toBe(true);
        });
    });
});
