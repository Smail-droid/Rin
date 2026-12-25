import { afterEach, describe, expect, it } from "bun:test";
import type { Hono } from "hono";
import type { Database } from "bun:sqlite";
import type { Variables } from "../../core/hono-types";
import { cleanupTestDB, createMockEnv, setupTestApp } from "../../../tests/fixtures";
import { ConfigService } from "../config";
import { FeedService } from "../feed";
import { RSSService } from "../rss";
import { SitemapService, sitemapCrontab } from "../sitemap";
import { StorageService } from "../storage";
import { SEO_INDEXNOW_COOLDOWN_KEY, SEO_INDEXNOW_KEY } from "../seo";
import { rssCrontab } from "../rss";
import { isMetaRoute } from "../../runtime/fetch-handler";

function createTestR2WithDelete() {
  const objects = new Map<string, { body: Uint8Array | ArrayBuffer | string; contentType?: string }>();
  const deletedKeys: string[] = [];

  const bucket = {
    get: async (key: string) => {
      const item = objects.get(key);
      if (!item) return null;
      return {
        key,
        size: typeof item.body === "string" ? item.body.length : item.body.byteLength,
        uploaded: new Date(),
        writeHttpMetadata: (h: Headers) => {
          if (item.contentType) h.set("Content-Type", item.contentType);
        },
        text: async () =>
          typeof item.body === "string"
            ? item.body
            : new TextDecoder().decode(item.body),
        arrayBuffer: async () =>
          typeof item.body === "string"
            ? new TextEncoder().encode(item.body).buffer
            : item.body,
      };
    },
    head: async () => null,
    put: async (key: string, body: ArrayBuffer | Uint8Array | string, opts?: { httpMetadata?: { contentType?: string } }) => {
      objects.set(key, { body, contentType: opts?.httpMetadata?.contentType });
      return null;
    },
    delete: async (keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        objects.delete(k);
        deletedKeys.push(k);
      }
    },
  } as unknown as R2Bucket;

  return { bucket, objects, deletedKeys };
}

describe("SEO automation engine (IndexNow, WebSub, Baidu push, cache sync)", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("provisions IndexNow key, serves /{key}.txt dynamically, and emits WebSub hub links in RSS/Atom", async () => {
    const r2 = createTestR2WithDelete();
    const env = createMockEnv({ FRONTEND_URL: "https://gallery.example.com", R2_BUCKET: r2.bucket });
    const sitemapCtx = await setupTestApp(SitemapService, env);
    const configCtx = await setupTestApp(ConfigService, env);
    const rssCtx = await setupTestApp(RSSService, env);

    // Share sqlite between config, sitemap, and rss so IndexNow key & feeds are shared
    try {
      rssCtx.sqlite.exec(`INSERT INTO users (id, username, openid) VALUES (1, 'master', 'gh_1')`);
      rssCtx.sqlite.exec(`INSERT INTO feeds (id, alias, title, content, uid, draft, listed) VALUES (1, 'hello', 'Hello Gallery', '# Body', 1, 0, 1)`);

      const rssRes = await rssCtx.app.request("https://gallery.example.com/rss.xml", { method: "GET" }, env);
      expect(rssRes.status).toBe(200);
      const rssXml = await rssRes.text();
      expect(rssXml).toContain('rel="hub"');
      expect(rssXml).toContain("https://pubsubhubbub.appspot.com/");

      const atomRes = await rssCtx.app.request("https://gallery.example.com/atom.xml", { method: "GET" }, env);
      expect(atomRes.status).toBe(200);
      const atomXml = await atomRes.text();
      expect(atomXml).toContain('rel="hub"');
      expect(atomXml).toContain("https://pubsubhubbub.appspot.com/");

      configCtx.sqlite.exec(`INSERT INTO users (id, username, openid, permission) VALUES (1, 'admin', 'gh_1', 1)`);
      const seoRes = await configCtx.app.request(
        "https://gallery.example.com/seo",
        { method: "GET", headers: { Authorization: "Bearer mock_token_1" } },
        env,
      );
      expect(seoRes.status).toBe(200);
      const seoData = (await seoRes.json()) as { indexnowKey: string; indexnowKeyUrl: string };
      expect(seoData.indexnowKey).toMatch(/^[a-f0-9]{32}$/);
      expect(seoData.indexnowKeyUrl).toBe(`https://gallery.example.com/${seoData.indexnowKey}.txt`);

      await sitemapCtx.serverConfig.set(SEO_INDEXNOW_KEY, seoData.indexnowKey, true);
      const keyTxtRes = await sitemapCtx.app.request(
        `https://gallery.example.com/${seoData.indexnowKey}.txt`,
        { method: "GET" },
        env,
      );
      expect(keyTxtRes.status).toBe(200);
      expect(await keyTxtRes.text()).toBe(seoData.indexnowKey);

      const wrongKeyRes = await sitemapCtx.app.request(
        "https://gallery.example.com/0123456789abcdef0123456789abcdef.txt",
        { method: "GET" },
        env,
      );
      expect(wrongKeyRes.status).toBe(404);
    } finally {
      cleanupTestDB(sitemapCtx.sqlite);
      cleanupTestDB(configCtx.sqlite);
      cleanupTestDB(rssCtx.sqlite);
    }
  });

  it("masks Baidu token in GET/POST responses and dispatches manual push to IndexNow, WebSub, and Baidu", async () => {
    const env = createMockEnv({ FRONTEND_URL: "https://gallery.example.com" });
    const ctx = await setupTestApp(ConfigService, env);
    try {
      ctx.sqlite.exec(`INSERT INTO users (id, username, openid, permission) VALUES (1, 'admin', 'gh_1', 1)`);
      ctx.sqlite.exec(`INSERT INTO feeds (id, alias, title, content, uid, draft, listed) VALUES (1, 'first-post', 'First', 'Body', 1, 0, 1)`);

      const saveRes = await ctx.app.request(
        "https://gallery.example.com/seo",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer mock_token_1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            autoPushEnabled: true,
            baiduSite: "https://gallery.example.com",
            baiduToken: "secret_baidu_token_16",
          }),
        },
        env,
      );
      expect(saveRes.status).toBe(200);
      const saved = (await saveRes.json()) as any;
      expect(saved.baiduTokenConfigured).toBe(true);
      expect(JSON.stringify(saved)).not.toContain("secret_baidu_token_16");

      const serverCfgRes = await ctx.app.request(
        "https://gallery.example.com/server",
        { method: "GET", headers: { Authorization: "Bearer mock_token_1" } },
        env,
      );
      const serverCfg = (await serverCfgRes.json()) as Record<string, unknown>;
      expect(serverCfg["seo.baidu_token"]).toBe("••••••••");

      const calls: Array<{ url: string; method: string; body: string }> = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        calls.push({ url: u, method: init?.method || "GET", body: String(init?.body || "") });
        if (u.includes("api.indexnow.org")) {
          return new Response("", { status: 202 });
        }
        if (u.includes("pubsubhubbub.appspot.com")) {
          return new Response("", { status: 204 });
        }
        if (u.includes("data.zz.baidu.com")) {
          expect(u).toContain("token=secret_baidu_token_16");
          return new Response(JSON.stringify({ success: 6, remain: 994 }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("Not found", { status: 404 });
      }) as unknown as typeof fetch;

      const pushRes = await ctx.app.request(
        "https://gallery.example.com/seo/push",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer mock_token_1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ mode: "all" }),
        },
        env,
      );
      expect(pushRes.status).toBe(200);
      const pushed = (await pushRes.json()) as any;
      expect(pushed.success).toBe(true);
      expect(pushed.summary.engines.indexnow.ok).toBe(true);
      expect(pushed.summary.engines.websub.ok).toBe(true);
      expect(pushed.summary.engines.baidu.ok).toBe(true);
      expect(pushed.summary.engines.baidu.remain).toBe(994);

      const indexnowCall = calls.find((c) => c.url.includes("api.indexnow.org"));
      expect(indexnowCall).toBeDefined();
      const parsedBody = JSON.parse(indexnowCall!.body);
      expect(parsedBody.host).toBe("gallery.example.com");
      expect(parsedBody.urlList).toContain("https://gallery.example.com/first-post");
    } finally {
      cleanupTestDB(ctx.sqlite);
    }
  });

  it("invalidates cached sitemap/rss and auto-pushes public article URLs upon Feed creation", async () => {
    const r2 = createTestR2WithDelete();
    const env = createMockEnv({
      FRONTEND_URL: "https://gallery.example.com",
      R2_BUCKET: r2.bucket,
    });
    const ctx = await setupTestApp(FeedService as unknown as () => Hono<{ Bindings: Env; Variables: Variables }>, env);

    const pushCalls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      pushCalls.push(u);
      if (u.includes("api.indexnow.org")) return new Response("", { status: 200 });
      if (u.includes("pubsubhubbub.appspot.com")) return new Response("", { status: 204 });
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;

    try {
      ctx.sqlite.exec(`INSERT INTO users (id, username, openid, permission) VALUES (1, 'admin', 'gh_1', 1)`);

      const createRes = await ctx.app.request(
        "https://gallery.example.com/",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer mock_token_1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            title: "Auto SEO Post",
            content: "Publishing directly triggers IndexNow + WebSub",
            alias: "auto-seo-post",
            listed: true,
            draft: false,
            tags: [],
          }),
        },
        env,
      );
      expect(createRes.status).toBe(200);

      // Give background dispatch microtasks a moment to settle
      await new Promise((resolve) => setTimeout(resolve, 40));

      expect(r2.deletedKeys).toContain("cache/sitemap.xml");
      expect(r2.deletedKeys).toContain("cache/rss.xml");
      expect(pushCalls.some((u) => u.includes("api.indexnow.org"))).toBe(true);
      expect(pushCalls.some((u) => u.includes("pubsubhubbub.appspot.com"))).toBe(true);
    } finally {
      cleanupTestDB(ctx.sqlite);
    }
  });

  it("supports POST /storage/mirror and auto-mirrors site/about external avatars on POST /config", async () => {
    const r2 = createTestR2WithDelete();
    const env = createMockEnv({ R2_BUCKET: r2.bucket });
    const storageCtx = await setupTestApp(StorageService, env);
    const configCtx = await setupTestApp(ConfigService, env);

    // Valid minimal 36-byte PNG header buffer
    const pngBytes = new Uint8Array(40);
    pngBytes[0] = 0x89;
    pngBytes[1] = 0x50;
    pngBytes[2] = 0x4e;
    pngBytes[3] = 0x47;

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes("avatar-forum.example/user.png")) {
        return new Response(pngBytes, { status: 200, headers: { "Content-Type": "image/png" } });
      }
      return new Response("<html>not an image</html>", { status: 200, headers: { "Content-Type": "text/html" } });
    }) as unknown as typeof fetch;

    try {
      storageCtx.sqlite.exec(`INSERT INTO users (id, username, openid, permission) VALUES (1, 'admin', 'gh_1', 1)`);
      configCtx.sqlite.exec(`INSERT INTO users (id, username, openid, permission) VALUES (1, 'admin', 'gh_1', 1)`);

      const mirrorRes = await storageCtx.app.request(
        "/mirror",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer mock_token_1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ url: "https://avatar-forum.example/user.png", prefix: "forum" }),
        },
        env,
      );
      expect(mirrorRes.status).toBe(200);
      const mirrorData = (await mirrorRes.json()) as { success: boolean; url: string; mirrored: boolean };
      expect(mirrorData.success).toBe(true);
      expect(mirrorData.mirrored).toBe(true);
      expect(mirrorData.url).toMatch(/^\/api\/blob\/avatars\/forum_[a-f0-9]+\.png$/);

      // HTML payload must be rejected as non-image
      const htmlRejectRes = await storageCtx.app.request(
        "/mirror",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer mock_token_1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ url: "https://avatar-forum.example/challenge.png" }),
        },
        env,
      );
      expect(htmlRejectRes.status).toBe(502);

      // Config POST auto-mirrors external site.avatar and about.profile_config.customAvatar
      const cfgSaveRes = await configCtx.app.request(
        "/",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer mock_token_1",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            clientConfig: {
              "site.avatar": "https://avatar-forum.example/user.png",
              "about.profile_config": JSON.stringify({
                avatarMode: "custom",
                customAvatar: "https://avatar-forum.example/user.png",
              }),
            },
          }),
        },
        env,
      );
      expect(cfgSaveRes.status).toBe(200);
      const cfgData = (await cfgSaveRes.json()) as { clientConfig: Record<string, unknown> };
      expect(String(cfgData.clientConfig["site.avatar"])).toMatch(/^\/api\/blob\/avatars\//);
      const savedAbout = JSON.parse(String(cfgData.clientConfig["about.profile_config"]));
      expect(savedAbout.customAvatar).toMatch(/^\/api\/blob\/avatars\//);
    } finally {
      cleanupTestDB(storageCtx.sqlite);
      cleanupTestDB(configCtx.sqlite);
    }
  });

  it("routes IndexNow /{key}.txt through isMetaRoute, avoids unconfigured Baidu autofill defaults, handles Bing 429 fallback/cooldown, and provides /seo/diagnose", async () => {
    expect(isMetaRoute("/3cdf54aec3856721ac6b2d7dc310c5a0.txt")).toBe(true);
    expect(isMetaRoute("/sitemap.xml")).toBe(true);
    expect(isMetaRoute("/robots.txt")).toBe(true);
    expect(isMetaRoute("/assets/notes.txt")).toBe(false);
    expect(isMetaRoute("/favicon.png")).toBe(false);

    const env = createMockEnv({ FRONTEND_URL: "blog.gallery.example/" });
    const ctx = await setupTestApp(ConfigService, env);
    try {
      ctx.sqlite.exec(`INSERT INTO users (id, username, openid, permission) VALUES (1, 'admin', 'gh_1', 1)`);
      ctx.sqlite.exec(`INSERT INTO feeds (id, alias, title, content, uid, draft, listed) VALUES (1, 'seo-diag', 'SEO Diag', 'Body', 1, 0, 1)`);

      const initialRes = await ctx.app.request(
        "https://blog.gallery.example/seo",
        { method: "GET", headers: { Authorization: "Bearer mock_token_1" } },
        env,
      );
      expect(initialRes.status).toBe(200);
      const initial = (await initialRes.json()) as {
        baseUrl: string;
        baiduSite: string;
        baiduTokenConfigured: boolean;
        directBingPingUrl?: string;
        indexnowKey: string;
      };
      expect(initial.baseUrl).toBe("https://blog.gallery.example");
      expect(initial.baiduSite).toBe("");
      expect(initial.baiduTokenConfigured).toBe(false);
      expect(initial.directBingPingUrl).toContain("https://www.bing.com/indexnow?");
      expect(initial.directBingPingUrl).toContain(initial.indexnowKey);

      // 1) api.indexnow.org 429 -> fallback to www.bing.com/indexnow succeeds
      const calls: string[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        calls.push(u);
        if (u.includes("api.indexnow.org")) {
          return new Response("Rate limited", { status: 429, headers: { "Retry-After": "120" } });
        }
        if (u.includes("www.bing.com/indexnow")) {
          return new Response("", { status: 202 });
        }
        if (u.includes("pubsubhubbub.appspot.com")) {
          return new Response("", { status: 204 });
        }
        return new Response("Not found", { status: 404 });
      }) as unknown as typeof fetch;

      const fallbackPushRes = await ctx.app.request(
        "https://blog.gallery.example/seo/push",
        {
          method: "POST",
          headers: { Authorization: "Bearer mock_token_1", "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "all" }),
        },
        env,
      );
      expect(fallbackPushRes.status).toBe(200);
      const fallbackPush = (await fallbackPushRes.json()) as {
        summary: { engines: { indexnow: { ok: boolean; status: number; endpoint?: string } } };
      };
      expect(fallbackPush.summary.engines.indexnow.ok).toBe(true);
      expect(fallbackPush.summary.engines.indexnow.endpoint).toBe("https://www.bing.com/indexnow");
      expect(calls.some((u) => u.includes("api.indexnow.org"))).toBe(true);
      expect(calls.some((u) => u.includes("www.bing.com/indexnow"))).toBe(true);

      // 2) Both endpoints return 429 -> records cooldown and returns fallbackUrl
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (u.includes("indexnow")) {
          return new Response("Too Many Requests", { status: 429, headers: { "Retry-After": "300" } });
        }
        return new Response("", { status: 204 });
      }) as unknown as typeof fetch;

      const throttledRes = await ctx.app.request(
        "https://blog.gallery.example/seo/push",
        {
          method: "POST",
          headers: { Authorization: "Bearer mock_token_1", "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "all" }),
        },
        env,
      );
      const throttled = (await throttledRes.json()) as {
        summary: { engines: { indexnow: { ok: boolean; status: number; fallbackUrl?: string; message: string } } };
      };
      expect(throttled.summary.engines.indexnow.ok).toBe(false);
      expect(throttled.summary.engines.indexnow.status).toBe(429);
      expect(throttled.summary.engines.indexnow.fallbackUrl).toContain("https://www.bing.com/indexnow?");
      expect(throttled.summary.engines.indexnow.message).toContain("429");
      const savedCooldown = Number((await ctx.serverConfig.get(SEO_INDEXNOW_COOLDOWN_KEY)) || 0);
      expect(savedCooldown).toBeGreaterThan(Date.now());

      // 3) Diagnostics endpoint returns 5 checks + GSC hints + cooldown telemetry
      const diagRes = await ctx.app.request(
        "https://blog.gallery.example/seo/diagnose",
        { method: "POST", headers: { Authorization: "Bearer mock_token_1" } },
        env,
      );
      expect(diagRes.status).toBe(200);
      const diag = (await diagRes.json()) as {
        baseUrl: string;
        frontendUrlConfigured: boolean;
        hostMatchesFrontendUrl: boolean;
        indexnowCooldownUntil: string | null;
        checks: Array<{ id: string; status: string }>;
        gscHints: string[];
      };
      expect(diag.baseUrl).toBe("https://blog.gallery.example");
      expect(diag.frontendUrlConfigured).toBe(true);
      expect(diag.hostMatchesFrontendUrl).toBe(true);
      expect(diag.indexnowCooldownUntil).not.toBeNull();
      expect(diag.checks.map((c) => c.id)).toEqual([
        "frontend_url",
        "sitemap",
        "robots",
        "rss",
        "indexnow_key",
      ]);
      expect(diag.gscHints.length).toBeGreaterThanOrEqual(3);
    } finally {
      cleanupTestDB(ctx.sqlite);
    }
  });

  it("allows binding seo.canonical_url in config to pass frontend_url diagnostics and enable cron R2 caching without env.FRONTEND_URL", async () => {
    const r2 = createTestR2WithDelete();
    const env = createMockEnv({ FRONTEND_URL: "", R2_BUCKET: r2.bucket });
    const ctx = await setupTestApp(ConfigService, env);

    try {
      ctx.sqlite.exec(`INSERT INTO users (id, username, openid, permission) VALUES (1, 'admin', 'gh_1', 1)`);
      ctx.sqlite.exec(`INSERT INTO feeds (id, alias, title, content, uid, draft, listed) VALUES (1, 'canonical-post', 'Canonical Post', '# Hi', 1, 0, 1)`);

      const initialDiagRes = await ctx.app.request(
        "https://blog.170705.xyz/seo/diagnose",
        { method: "POST", headers: { Authorization: "Bearer mock_token_1" } },
        env,
      );
      expect(initialDiagRes.status).toBe(200);
      const initialDiag = (await initialDiagRes.json()) as {
        frontendUrlConfigured: boolean;
        checks: Array<{ id: string; ok: boolean; status: string }>;
      };
      expect(initialDiag.frontendUrlConfigured).toBe(false);
      expect(initialDiag.checks.find((c) => c.id === "frontend_url")?.status).toBe("warn");

      const saveRes = await ctx.app.request(
        "https://blog.170705.xyz/seo",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer mock_token_1",
          },
          body: JSON.stringify({ canonicalUrl: "https://blog.170705.xyz/extra-path" }),
        },
        env,
      );
      expect(saveRes.status).toBe(200);
      const savedPayload = (await saveRes.json()) as {
        canonicalUrl?: string;
        frontendUrlConfigured?: boolean;
        frontendUrlEnvConfigured?: boolean;
      };
      expect(savedPayload.canonicalUrl).toBe("https://blog.170705.xyz");
      expect(savedPayload.frontendUrlConfigured).toBe(true);
      expect(savedPayload.frontendUrlEnvConfigured).toBe(false);

      const passedDiagRes = await ctx.app.request(
        "https://blog.170705.xyz/seo/diagnose",
        { method: "POST", headers: { Authorization: "Bearer mock_token_1" } },
        env,
      );
      expect(passedDiagRes.status).toBe(200);
      const passedDiag = (await passedDiagRes.json()) as {
        frontendUrlConfigured: boolean;
        checks: Array<{ id: string; ok: boolean; status: string }>;
      };
      expect(passedDiag.frontendUrlConfigured).toBe(true);
      expect(passedDiag.checks.find((c) => c.id === "frontend_url")?.ok).toBe(true);
      expect(passedDiag.checks.find((c) => c.id === "frontend_url")?.status).toBe("pass");

      await rssCrontab(env, ctx.db, ctx.serverConfig);
      await sitemapCrontab(env, ctx.db, ctx.serverConfig);
      expect(r2.objects.has("cache/sitemap.xml")).toBe(true);
      expect(r2.objects.has("cache/robots.txt")).toBe(true);
      expect(r2.objects.has("cache/rss.xml")).toBe(true);
      const sitemapXml = String(r2.objects.get("cache/sitemap.xml")?.body || "");
      expect(sitemapXml).toContain("https://blog.170705.xyz/canonical-post");
    } finally {
      cleanupTestDB(ctx.sqlite);
    }
  });
});
