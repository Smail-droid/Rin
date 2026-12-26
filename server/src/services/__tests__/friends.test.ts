import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { FriendService } from '../friends';
import { Hono } from "hono";
import type { Variables } from "../../core/hono-types";
import { setupTestApp, cleanupTestDB, createMockEnv } from '../../../tests/fixtures';
import type { Database } from 'bun:sqlite';

describe('FriendService', () => {
    let db: any;
    let sqlite: Database;
    let env: Env;
    let app: Hono<{ Bindings: Env; Variables: Variables }>;

    beforeEach(async () => {
        const ctx = await setupTestApp(FriendService);
        db = ctx.db;
        sqlite = ctx.sqlite;
        env = ctx.env;
        app = ctx.app;

        // Create test users
        await createTestUsers();
    });

    afterEach(() => {
        cleanupTestDB(sqlite);
    });

    async function createTestUsers() {
        sqlite.exec(`
            INSERT INTO users (id, username, openid, avatar, permission) 
            VALUES (1, 'admin', 'gh_admin', 'admin.png', 1)
        `);
        sqlite.exec(`
            INSERT INTO users (id, username, openid, avatar, permission) 
            VALUES (2, 'regular', 'gh_regular', 'regular.png', 0)
        `);
    }

    describe('GET / - List friends', () => {
        it('should return only accepted friends for non-admin', async () => {
            sqlite.exec(`
                INSERT INTO friends (id, name, desc, avatar, url, uid, accepted, sort_order) VALUES 
                (1, 'Friend 1', 'Desc 1', 'avatar1.png', 'https://friend1.com', 2, 1, 0),
                (2, 'Friend 2', 'Desc 2', 'avatar2.png', 'https://friend2.com', 2, 0, 0)
            `);

            const res = await app.request('/', { method: 'GET' }, env);

            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.friend_list).toBeArray();
            expect(data.friend_list.length).toBe(1);
            expect(data.friend_list[0].name).toBe('Friend 1');
        });

        it('should return all friends for admin', async () => {
            sqlite.exec(`
                INSERT INTO friends (id, name, desc, avatar, url, uid, accepted, sort_order) VALUES 
                (1, 'Friend 1', 'Desc 1', 'avatar1.png', 'https://friend1.com', 2, 1, 0),
                (2, 'Friend 2', 'Desc 2', 'avatar2.png', 'https://friend2.com', 2, 0, 0)
            `);

            const res = await app.request('/', {
                method: 'GET',
                headers: { 'Authorization': 'Bearer mock_token_1' },
            }, env);

            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.friend_list.length).toBe(2);
        });

        it('should return empty list when no friends exist', async () => {
            const res = await app.request('/', { method: 'GET' }, env);

            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.friend_list).toEqual([]);
        });

        it('should sort friends with smaller positive sort_order first and 0 defaults last', async () => {
            sqlite.exec(`
                INSERT INTO friends (id, name, desc, avatar, url, uid, accepted, sort_order) VALUES
                (1, 'DefaultZero', 'Desc', 'a.png', 'https://z.com', 2, 1, 0),
                (2, 'RankThree', 'Desc', 'a.png', 'https://3.com', 2, 1, 3),
                (3, 'RankOne', 'Desc', 'a.png', 'https://1.com', 2, 1, 1),
                (4, 'RankTwo', 'Desc', 'a.png', 'https://2.com', 2, 1, 2)
            `);

            const res = await app.request('/', { method: 'GET' }, env);
            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.friend_list.map((f: any) => f.name)).toEqual([
                'RankOne',
                'RankTwo',
                'RankThree',
                'DefaultZero',
            ]);
        });
    });

    describe('POST / - Create friend', () => {
        it('should require authentication', async () => {
            const res = await app.request('/', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: 'New Friend',
                    desc: 'Description',
                    avatar: 'avatar.png',
                    url: 'https://example.com'
                }),
            }, env);

            expect(res.status).toBe(401);
        });

        it('should allow admin to create friend directly', async () => {
            const res = await app.request('/', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: 'New Friend',
                    desc: 'Description',
                    avatar: 'avatar.png',
                    url: 'https://example.com'
                }),
            }, env);

            expect(res.status).toBe(200);
        });

        it('should allow creating friend with longer name (>20 chars) and empty desc', async () => {
            const res = await app.request('/', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: "80hou 的个人技术生活随想艺术画廊博客",
                    desc: "",
                    avatar: "https://example.com/avatar.png",
                    url: "https://example.com"
                }),
            }, env);

            expect(res.status).toBe(200);
        });

        it('should reject javascript pseudo-protocol in url or avatar', async () => {
            const resBadUrl = await app.request('/', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: 'Friend',
                    desc: 'Description',
                    avatar: 'https://example.com/avatar.png',
                    url: 'javascript:alert(1)',
                }),
            }, env);
            expect(resBadUrl.status).toBe(400);

            const resBadAvatar = await app.request('/', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: 'Friend',
                    desc: 'Description',
                    avatar: 'javascript:alert(2)',
                    url: 'https://example.com',
                }),
            }, env);
            expect(resBadAvatar.status).toBe(400);
        });

        it('should validate input length', async () => {
            const res = await app.request('/', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: 'a'.repeat(101),
                    desc: 'Description',
                    avatar: 'avatar.png',
                    url: 'https://example.com'
                }),
            }, env);

            expect(res.status).toBe(400);
        });

        it('should require all fields', async () => {
            const res = await app.request('/', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: '',
                    desc: '',
                    avatar: '',
                    url: ''
                }),
            }, env);

            expect(res.status).toBe(400);
        });
    });

    describe('PUT /:id - Update friend', () => {
        beforeEach(() => {
            sqlite.exec(`
                INSERT INTO friends (id, name, desc, avatar, url, uid, accepted, sort_order) VALUES 
                (1, 'Original Name', 'Original Desc', 'avatar.png', 'https://example.com', 2, 0, 0)
            `);
        });

        it('should require authentication', async () => {
            const res = await app.request('/1', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: 'Updated Name',
                    desc: 'Updated Desc',
                    url: 'https://example.com'
                }),
            }, env);

            expect(res.status).toBe(401);
        });

        it('should allow admin to update any friend', async () => {
            const res = await app.request('/1', {
                method: 'PUT',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: 'Updated Name',
                    desc: 'Updated Desc',
                    url: 'https://new-example.com',
                    accepted: 1
                }),
            }, env);

            expect(res.status).toBe(200);
        });

        it('should return 404 for non-existent friend', async () => {
            const res = await app.request('/999', {
                method: 'PUT',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: 'Updated Name',
                    desc: 'Updated Desc',
                    url: 'https://example.com'
                }),
            }, env);

            expect(res.status).toBe(404);
        });
    });

    describe('DELETE /:id - Delete friend', () => {
        beforeEach(() => {
            sqlite.exec(`
                INSERT INTO friends (id, name, desc, avatar, url, uid, accepted) VALUES 
                (1, 'Friend Name', 'Desc', 'avatar.png', 'https://example.com', 2, 1)
            `);
        });

        it('should require authentication', async () => {
            const res = await app.request('/1', { method: 'DELETE' }, env);

            expect(res.status).toBe(401);
        });

        it('should allow admin to delete any friend', async () => {
            const res = await app.request('/1', {
                method: 'DELETE',
                headers: { 'Authorization': 'Bearer mock_token_1' },
            }, env);

            expect(res.status).toBe(200);

            // Verify deletion
            const friend = sqlite.prepare('SELECT * FROM friends WHERE id = 1').get();
            expect(friend).toBeNull();
        });

        it('should return 404 for non-existent friend', async () => {
            const res = await app.request('/999', {
                method: 'DELETE',
                headers: { 'Authorization': 'Bearer mock_token_1' },
            }, env);

            expect(res.status).toBe(404);
        });
    });

    describe('POST /inspect - Auto-metadata inspection', () => {
        it('should reject invalid or missing url', async () => {
            const res = await app.request('/inspect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: 'not-a-url' }),
            }, env);

            expect(res.status).toBe(400);
        });

        it('should return inspected metadata and category for valid URL', async () => {
            const res = await app.request('/inspect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: 'https://example.com' }),
            }, env);

            expect(res.status).toBe(200);
            const data = await res.json() as any;
            expect(data.domain).toBe('example.com');
            expect(data.avatar).toContain('example.com');
            expect(data.category).toBeDefined();
        });
    });

    describe('POST /apply - Guest application', () => {
        it('should allow guest to apply without authentication', async () => {
            const res = await app.request('/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: 'Guest Blog',
                    desc: '[友友们] 一个很棒的个人博客',
                    avatar: 'https://example.com/avatar.png',
                    url: 'https://example.com',
                }),
            }, env);

            expect(res.status).toBe(200);

            const inserted = sqlite.prepare('SELECT * FROM friends WHERE name = ?').get('Guest Blog') as any;
            expect(inserted).toBeDefined();
            expect(inserted.accepted).toBe(0); // 待审核
        });

        it('should validate guest input parameters', async () => {
            const res = await app.request('/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: '',
                    desc: '',
                    avatar: '',
                    url: '',
                }),
            }, env);

            expect(res.status).toBe(400);
        });
    });

    describe('R2 avatar mirroring across /inspect, create/update, and batch /mirror-avatars', () => {
        const originalFetch = globalThis.fetch;

        afterEach(() => {
            globalThis.fetch = originalFetch;
        });

        it('automatically mirrors external forum avatars & embedded meta avatars into R2 on create, inspect, and batch migration', async () => {
            const storedKeys: string[] = [];
            const r2Env = createMockEnv({
                R2_BUCKET: {
                    put: async (key: string) => {
                        storedKeys.push(key);
                        return null;
                    },
                    get: async () => null,
                    head: async () => null,
                } as unknown as R2Bucket,
            });
            const r2Ctx = await setupTestApp(FriendService, r2Env);
            r2Ctx.sqlite.exec(`INSERT INTO users (id, username, openid, avatar, permission) VALUES (1, 'admin', 'gh_admin', 'admin.png', 1)`);

            const validPng = new Uint8Array(48);
            validPng[0] = 0x89;
            validPng[1] = 0x50;
            validPng[2] = 0x4e;
            validPng[3] = 0x47;

            const validIco = new Uint8Array(48);
            validIco[0] = 0x00;
            validIco[1] = 0x00;
            validIco[2] = 0x01;
            validIco[3] = 0x00;

            globalThis.fetch = (async (input: RequestInfo | URL) => {
                const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
                if (u.includes('nodeseek.com/avatar/')) {
                    return new Response(validPng, { status: 200, headers: { 'Content-Type': 'image/png' } });
                }
                if (u.includes('blog.external.example/favicon.ico')) {
                    return new Response(validIco, { status: 200, headers: { 'Content-Type': 'image/x-icon' } });
                }
                if (u.includes('blog.external.example')) {
                    return new Response(
                        '<html><head><title>External Blog</title><link rel="icon" href="/favicon.ico"></head><body><p>Hello blog</p></body></html>',
                        { status: 200, headers: { 'Content-Type': 'text/html' } },
                    );
                }
                return new Response('not found', { status: 404 });
            }) as unknown as typeof fetch;

            try {
                // 1. /inspect scrapes ICO favicon and mirrors it directly into R2
                const inspectRes = await r2Ctx.app.request('/inspect', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: 'https://blog.external.example' }),
                }, r2Env);
                expect(inspectRes.status).toBe(200);
                const inspectData = (await inspectRes.json()) as { avatar: string };
                expect(inspectData.avatar).toMatch(/^\/api\/blob\/avatars\/site_[a-f0-9]+\.ico$/);

                // 2. POST / automatically mirrors external main avatar + embedded nsAvatar/siteAvatar inside desc
                const createRes = await r2Ctx.app.request('/', {
                    method: 'POST',
                    headers: {
                        'Authorization': 'Bearer mock_token_1',
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        name: 'Forum Friend',
                        url: 'https://blog.external.example',
                        avatar: 'https://www.nodeseek.com/avatar/39375.png',
                        desc: '<!--space:https://www.nodeseek.com/space/39375|avatarMode:dual|nsAvatar:https://www.nodeseek.com/avatar/39375.png|siteAvatar:https://blog.external.example/favicon.ico--> [博客] 全站镜像友邻',
                    }),
                }, r2Env);
                expect(createRes.status).toBe(200);

                const savedRow = r2Ctx.sqlite.prepare('SELECT avatar, desc FROM friends WHERE name = ?').get('Forum Friend') as {
                    avatar: string;
                    desc: string;
                };
                expect(savedRow.avatar).toMatch(/^\/api\/blob\/avatars\/ns_39375_[a-f0-9]+\.png$/);
                expect(savedRow.desc).not.toContain('https://www.nodeseek.com/avatar/39375.png');
                expect(savedRow.desc).not.toContain('https://blog.external.example/favicon.ico');
                expect(savedRow.desc).toContain('nsAvatar:/api/blob/avatars/');
                expect(savedRow.desc).toContain('siteAvatar:/api/blob/avatars/');
                expect(storedKeys.length).toBeGreaterThanOrEqual(2);

                // 3. Batch /mirror-avatars upgrades pre-existing legacy external records
                r2Ctx.sqlite.exec(`
                    INSERT INTO friends (id, name, desc, avatar, url, uid, accepted) VALUES
                    (88, 'Legacy Forum Friend', '<!--space:https://www.nodeseek.com/space/10086--> [博客] 老友链', 'https://www.nodeseek.com/avatar/10086.png', 'https://legacy.example.com', 1, 1)
                `);
                const batchRes = await r2Ctx.app.request('/mirror-avatars', {
                    method: 'POST',
                    headers: {
                        'Authorization': 'Bearer mock_token_1',
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({}),
                }, r2Env);
                expect(batchRes.status).toBe(200);
                const batchData = (await batchRes.json()) as { migrated: number; alreadyLocal: number; failed: number };
                expect(batchData.migrated).toBe(1);
                expect(batchData.alreadyLocal).toBe(1);
                expect(batchData.failed).toBe(0);

                const migratedRow = r2Ctx.sqlite.prepare('SELECT avatar FROM friends WHERE id = 88').get() as { avatar: string };
                expect(migratedRow.avatar).toMatch(/^\/api\/blob\/avatars\/ns_10086_[a-f0-9]+\.png$/);
            } finally {
                cleanupTestDB(r2Ctx.sqlite);
            }
        });

        it('migrates friend descriptions atomically via POST /rename-categories while preserving HTML metadata', async () => {
            sqlite.exec(`
                INSERT INTO friends (id, name, desc, avatar, url, uid, accepted) VALUES
                (101, 'Copilot Helper', '<!--space:https://www.nodeseek.com/space/2001|ns:{"rank":4,"coin":500}--> [智能副驾驶] AI 编程助手', 'https://example.com/101.png', 'https://copilot.example.com', 1, 1),
                (102, 'Pending Copilot', '[智能副驾驶] 待审核助手', 'https://example.com/102.png', 'https://pending.example.com', 1, 0),
                (103, 'Swap A', '[A] 原始 A 分组', 'https://example.com/103.png', 'https://a.example.com', 1, 1),
                (104, 'Swap B', '[B] 原始 B 分组', 'https://example.com/104.png', 'https://b.example.com', 1, 1)
            `);

            // Non-admin must be rejected
            const nonAdminRes = await app.request('/rename-categories', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_2',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ renames: [{ from: '智能副驾驶', to: '副驾' }] }),
            }, env);
            expect(nonAdminRes.status).toBe(403);

            // Admin performs single-pass renames including simultaneous swap A->B & B->C
            const res = await app.request('/rename-categories', {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer mock_token_1',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    renames: [
                        { from: '智能副驾驶', to: '副驾' },
                        { from: 'A', to: 'B' },
                        { from: 'B', to: 'C' },
                    ],
                }),
            }, env);
            expect(res.status).toBe(200);
            const data = (await res.json()) as { success: boolean; updatedCount: number; updatedIds: number[] };
            expect(data.success).toBe(true);
            expect(data.updatedCount).toBe(4);

            const row101 = sqlite.prepare('SELECT desc FROM friends WHERE id = 101').get() as { desc: string };
            expect(row101.desc).toBe('<!--space:https://www.nodeseek.com/space/2001|ns:{"rank":4,"coin":500}--> [副驾] AI 编程助手');

            const row102 = sqlite.prepare('SELECT desc FROM friends WHERE id = 102').get() as { desc: string };
            expect(row102.desc).toBe('[副驾] 待审核助手');

            const row103 = sqlite.prepare('SELECT desc FROM friends WHERE id = 103').get() as { desc: string };
            const row104 = sqlite.prepare('SELECT desc FROM friends WHERE id = 104').get() as { desc: string };
            expect(row103.desc).toBe('[B] 原始 A 分组');
            expect(row104.desc).toBe('[C] 原始 B 分组');
        });
    });
});
