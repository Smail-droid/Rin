import { beforeEach, describe, expect, it } from "bun:test";
import * as schema from "../../db/schema";
import { createMockDB, createMockEnv } from "../../../tests/fixtures";
import {
  enhanceSpaHtmlWithSeo,
  injectSeoPayloadIntoHtml,
  resolveEdgeSeoPayload,
  type SeoHtmlDb,
} from "../seo-html";

const BASE_HTML = `<!doctype html>
<html lang="zh-CN">
  <head>
    <title>Rin</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`;

describe("Edge SEO HTML Injection Service", () => {
  let db: ReturnType<typeof createMockDB>["db"];
  let sqlite: ReturnType<typeof createMockDB>["sqlite"];
  let env: ReturnType<typeof createMockEnv>;

  beforeEach(async () => {
    const mockDb = createMockDB();
    db = mockDb.db;
    sqlite = mockDb.sqlite;
    env = createMockEnv({
      FRONTEND_URL: "https://blog.170705.xyz",
    });

    await db.insert(schema.users).values({
      id: 1,
      username: "Matt",
      avatar: "/api/blob/matt.png",
      permission: 1,
      openid: "gh_matt",
    });

    await db.insert(schema.cache).values([
      {
        key: "site.name",
        value: JSON.stringify("画廊随想"),
        type: "client.config",
      },
      {
        key: "site.description",
        value: JSON.stringify("光影、随笔与边缘架构记录"),
        type: "client.config",
      },
      {
        key: "site.avatar",
        value: JSON.stringify("/api/blob/site-avatar.png"),
        type: "client.config",
      },
      {
        key: "seo.canonical_url",
        value: JSON.stringify("https://blog.170705.xyz"),
        type: "server.config",
      },
    ]);
  });

  it("injects canonical, JSON-LD, navigation, and listed articles for root route /", async () => {
    await db.insert(schema.feeds).values([
      {
        id: 10,
        alias: "hello-gallery",
        title: "你好，画廊",
        summary: "第一篇 **Markdown** [摘要](https://example.com)",
        content: "正文内容",
        draft: 0,
        listed: 1,
        top: 1,
        uid: 1,
      },
      {
        id: 11,
        alias: "secret-draft",
        title: "未公开草稿",
        summary: "草稿隐私",
        content: "草稿敏感正文",
        draft: 1,
        listed: 1,
        top: 0,
        uid: 1,
      },
      {
        id: 12,
        alias: "locked-post",
        title: "口令文章",
        summary: "绝密摘要不应出现在首页",
        content: "绝密正文",
        draft: 0,
        listed: 1,
        top: 0,
        uid: 1,
      },
    ]);
    await db.insert(schema.cache).values({
      key: "12",
      value: JSON.stringify({ mode: "password", password: "top-secret-password" }),
      type: "article_lock",
    });

    const payload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/",
      env,
      db as unknown as SeoHtmlDb,
    );

    expect(payload).not.toBeNull();
    expect(payload?.canonicalUrl).toBe("https://blog.170705.xyz/");
    expect(payload?.noindex).toBe(false);
    expect(payload?.siteName).toBe("画廊随想");
    expect(payload?.ogImage).toBe("https://blog.170705.xyz/api/blob/site-avatar.png");
    expect(payload?.jsonLd?.["@type"]).toBe("WebSite");

    const html = injectSeoPayloadIntoHtml(BASE_HTML, payload!);
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('<noscript id="rin-ssr-seo"><main>');
    expect(html).toContain('<link rel="canonical" href="https://blog.170705.xyz/" />');
    expect(html).toContain('<meta property="og:site_name" content="画廊随想" />');
    expect(html).toContain('<nav aria-label="站点导航">');
    expect(html).toContain('href="/hello-gallery"');
    expect(html).toContain("已开启访问保护");
    expect(html).not.toContain("未公开草稿");
    expect(html).not.toContain("绝密摘要不应出现在首页");
    expect(html).not.toContain("**Markdown**");
  });

  it("resolves /feed/:id with alias canonical, strips Markdown & blurhash, and safely escapes JSON-LD", async () => {
    await db.insert(schema.feeds).values({
      id: 22,
      alias: "edge-seo-notes",
      title: '边缘 SEO </script><script>alert("xss")</script>',
      summary: "",
      content:
        "<!-- hidden comment -->\n![封面图](https://cdn.example.com/cover.webp#blurhash=LEHV6nWB2yk8)\n\n正文包含 **粗体** 与 [内部链接](/articles)。",
      draft: 0,
      listed: 1,
      top: 0,
      uid: 1,
    });
    await db.insert(schema.hashtags).values({ id: 5, name: "架构笔记" });
    await db.insert(schema.feedHashtags).values({ feedId: 22, hashtagId: 5 });

    const payload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/feed/22",
      env,
      db as unknown as SeoHtmlDb,
    );

    expect(payload).not.toBeNull();
    expect(payload?.canonicalUrl).toBe("https://blog.170705.xyz/edge-seo-notes");
    expect(payload?.ogType).toBe("article");
    expect(payload?.ogImage).toBe("https://cdn.example.com/cover.webp");
    expect(payload?.noindex).toBe(false);
    expect(payload?.description).toContain("正文包含 粗体 与 内部链接。");
    expect(payload?.description).not.toContain("hidden comment");
    expect(payload?.description).not.toContain("![");

    const html = injectSeoPayloadIntoHtml(BASE_HTML, payload!);
    expect(html).toContain('<link rel="canonical" href="https://blog.170705.xyz/edge-seo-notes" />');
    expect(html).toContain("\\u003c/script\\u003e");
    expect(html).not.toContain("</script><script>alert");
    expect(html).toContain('<a href="/hashtag/%E6%9E%B6%E6%9E%84%E7%AC%94%E8%AE%B0">#架构笔记</a>');
  });

  it("enforces noindex and prevents content leak on locked, draft, and unlisted feeds", async () => {
    await db.insert(schema.feeds).values([
      {
        id: 30,
        alias: "locked-diary",
        title: "上锁手记",
        summary: "敏感摘要不能泄露",
        ai_summary: "AI敏感摘要不能泄露",
        content: "绝密正文绝对不能泄露",
        draft: 0,
        listed: 1,
        top: 0,
        uid: 1,
      },
      {
        id: 31,
        alias: "draft-diary",
        title: "草稿手记",
        summary: "草稿摘要不能泄露",
        content: "草稿正文绝对不能泄露",
        draft: 1,
        listed: 1,
        top: 0,
        uid: 1,
      },
      {
        id: 32,
        alias: "unlisted-note",
        title: "未公开列表文章",
        summary: "未列入公开列表",
        content: "仅通过链接访问",
        draft: 0,
        listed: 0,
        top: 0,
        uid: 1,
      },
    ]);
    await db.insert(schema.cache).values({
      key: "30",
      value: JSON.stringify({ mode: "password", password: "secret" }),
      type: "article_lock",
    });

    const lockedPayload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/locked-diary",
      env,
      db as unknown as SeoHtmlDb,
    );
    expect(lockedPayload?.noindex).toBe(true);
    expect(lockedPayload?.description).toBe("该文章已开启访问保护。");
    expect(lockedPayload?.ssrBodyHtml).not.toContain("敏感摘要不能泄露");
    expect(lockedPayload?.ssrBodyHtml).not.toContain("绝密正文绝对不能泄露");

    const draftPayload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/draft-diary",
      env,
      db as unknown as SeoHtmlDb,
    );
    expect(draftPayload?.noindex).toBe(true);
    expect(draftPayload?.ssrBodyHtml).toContain("页面不存在");
    expect(draftPayload?.ssrBodyHtml).not.toContain("草稿正文绝对不能泄露");

    const unlistedPayload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/unlisted-note",
      env,
      db as unknown as SeoHtmlDb,
    );
    expect(unlistedPayload?.noindex).toBe(true);
  });

  it("marks duplicate hosts (workers.dev) with noindex and X-Robots-Tag while preserving canonical origin", async () => {
    const res = await enhanceSpaHtmlWithSeo(
      new Request("https://rin-server.suifeng2026.workers.dev/articles"),
      env,
      new Response(BASE_HTML, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
      db as unknown as SeoHtmlDb,
    );

    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const html = await res.text();
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(html).toContain('<link rel="canonical" href="https://blog.170705.xyz/articles" />');
  });

  it("strips friend metadata HTML comments and supports /about and private routes cleanly", async () => {
    await db.insert(schema.friends).values({
      name: "邻星站点",
      url: "https://friend.example.com",
      avatar: "https://friend.example.com/avatar.png",
      desc: '<!--space:nodeseek|ns:{"uid":"39375"}--> [技术] 分享云原生与架构实践',
      accepted: 1,
      sort_order: 1,
      uid: 1,
    });
    await db.insert(schema.cache).values({
      key: "about.profile_config",
      value: JSON.stringify({ headline: "关于我 · 画廊主理人", bio: "记录代码与风景。" }),
      type: "client.config",
    });

    const friendsPayload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/friends",
      env,
      db as unknown as SeoHtmlDb,
    );
    expect(friendsPayload?.ssrBodyHtml).toContain("分享云原生与架构实践");
    expect(friendsPayload?.ssrBodyHtml).not.toContain("<!--");
    expect(friendsPayload?.ssrBodyHtml).not.toContain("nodeseek");
    expect(friendsPayload?.ssrBodyHtml).not.toContain("39375");

    const aboutPayload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/about",
      env,
      db as unknown as SeoHtmlDb,
    );
    expect(aboutPayload?.noindex).toBe(false);
    expect(aboutPayload?.description).toBe("关于我 · 画廊主理人 · 记录代码与风景。");

    const adminPayload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/admin/dashboard",
      env,
      db as unknown as SeoHtmlDb,
    );
    expect(adminPayload?.noindex).toBe(true);

    const searchPayload = await resolveEdgeSeoPayload(
      "https://blog.170705.xyz/search",
      env,
      db as unknown as SeoHtmlDb,
    );
    expect(searchPayload?.noindex).toBe(true);
  });

  it("handles HEAD requests, non-HTML responses, and missing DB gracefully in enhanceSpaHtmlWithSeo", async () => {
    const headRes = await enhanceSpaHtmlWithSeo(
      new Request("https://rin-server.suifeng2026.workers.dev/about", { method: "HEAD" }),
      env,
      new Response(BASE_HTML, {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
      db as unknown as SeoHtmlDb,
    );
    expect(headRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await headRes.text()).toBe("");

    const jsonOrig = new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    const jsonRes = await enhanceSpaHtmlWithSeo(
      new Request("https://blog.170705.xyz/articles"),
      env,
      jsonOrig,
      db as unknown as SeoHtmlDb,
    );
    expect(jsonRes).toBe(jsonOrig);

    const noDbEnv = { ...env, DB: undefined } as unknown as typeof env;
    const htmlOrig = new Response(BASE_HTML, {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    const noDbRes = await enhanceSpaHtmlWithSeo(
      new Request("https://blog.170705.xyz/"),
      noDbEnv,
      htmlOrig,
    );
    expect(noDbRes).toBe(htmlOrig);
    expect(sqlite).toBeDefined();
  });

  it("keeps #root empty, prevents </noscript> breakout, and preserves $ replacement sequences in injectSeoPayloadIntoHtml", () => {
    const breakoutHtml = injectSeoPayloadIntoHtml(BASE_HTML, {
      title: "正则 $& 与 $$ 安全测试",
      description: "测试 $& 描述",
      canonicalUrl: "https://blog.170705.xyz/safe",
      ogType: "website",
      ogTitle: "安全测试",
      ogImage: "",
      siteName: "画廊随想",
      noindex: false,
      ssrBodyHtml: "<main><p>hello</noscript><p>leaked $& $' $$ text</p></main>",
    });

    expect(breakoutHtml).toMatch(/<div id="root"><\/div>\s*<noscript id="rin-ssr-seo">/);
    expect(breakoutHtml.match(/<\/head>/gi)?.length).toBe(1);
    expect(breakoutHtml.match(/<\/noscript>/gi)?.length).toBe(1);
    expect(breakoutHtml).toContain("<title>正则 $&amp; 与 $$ 安全测试</title>");
    expect(breakoutHtml).toContain("&lt;/noscript><p>leaked $& $' $$ text</p></main></noscript>");
  });

  it("strips stale static asset headers and preserves literal $ sequences in enhanceSpaHtmlWithSeo", async () => {
    await db.insert(schema.feeds).values({
      id: 40,
      alias: "dollar-notes",
      title: "正则 $& 与 $$ 替换笔记",
      summary: "单行说明 $& 不会破坏 head",
      content: "正文包含 $& 占位符，确保替换时不被展开为挂载点。",
      draft: 0,
      listed: 1,
      top: 0,
      uid: 1,
    });

    const res = await enhanceSpaHtmlWithSeo(
      new Request("https://blog.170705.xyz/dollar-notes"),
      env,
      new Response(BASE_HTML, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-length": String(BASE_HTML.length),
          "content-encoding": "gzip",
          etag: '"static-index-v1"',
          "last-modified": "Fri, 25 Dec 2026 00:00:00 GMT",
        },
      }),
      db as unknown as SeoHtmlDb,
    );

    expect(res.headers.get("content-length")).toBeNull();
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(res.headers.get("etag")).toBeNull();
    expect(res.headers.get("last-modified")).toBeNull();

    const html = await res.text();
    expect(html).toMatch(/<div id="root"><\/div>\s*<noscript id="rin-ssr-seo">/);
    expect(html.match(/<\/head>/gi)?.length).toBe(1);
    expect(html).toContain("<title>正则 $&amp; 与 $$ 替换笔记 - 画廊随想</title>");
    expect(html).toContain('<meta name="description" content="单行说明 $&amp; 不会破坏 head" />');
    expect(html).toContain("<p>正文包含 $&amp; 占位符，确保替换时不被展开为挂载点。</p>");
  });
});
