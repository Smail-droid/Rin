import "../../test/setup";
import React from "react";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  (globalThis as any).location = window.location;
}
if (typeof window !== "undefined") {
  (globalThis as any).Event = window.Event;
  (globalThis as any).CustomEvent = window.CustomEvent;
  (globalThis as any).InputEvent = window.InputEvent;
  (globalThis as any).HTMLInputElement = window.HTMLInputElement;
  (globalThis as any).HTMLSelectElement = window.HTMLSelectElement;
  (globalThis as any).HTMLTextAreaElement = window.HTMLTextAreaElement;
  (globalThis as any).HTMLCollection = (window as any).HTMLCollection;
  (globalThis as any).NodeList = (window as any).NodeList;
  if (!window.matchMedia) {
    window.matchMedia = (() => ({
      matches: false,
      media: "",
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as any;
  }
}

const createMemStorage = () => {
  const store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
  };
};

if (typeof globalThis.requestAnimationFrame === "undefined") {
  (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0);
}
if (typeof globalThis.cancelAnimationFrame === "undefined") {
  (globalThis as any).cancelAnimationFrame = (id: any) => clearTimeout(id);
}
if (typeof globalThis.localStorage === "undefined") {
  (globalThis as any).localStorage = createMemStorage();
}
if (typeof globalThis.sessionStorage === "undefined") {
  (globalThis as any).sessionStorage = createMemStorage();
}

const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
const { afterEach, describe, it, expect, spyOn } = await import("bun:test");
const { Router } = await import("wouter");
const {
  FriendsPage,
  parseFriendCategory,
  formatFriendDesc,
  PRESET_CATEGORIES,
  parseNodeSeekPastedText,
  fetchClientSideNsDetail,
} = await import("../friends");
const { ClientConfigContext, ConfigWrapper, defaultClientConfig } = await import("../../state/config");
const { ProfileContext } = await import("../../state/profile");
const { client } = await import("../../app/runtime");
const { subscribeToast } = await import("../../utils/toast");

const activeSpies: Array<{ mockRestore: () => void }> = [];

afterEach(() => {
  cleanup();
  while (activeSpies.length > 0) {
    activeSpies.pop()?.mockRestore();
  }
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch (err) { console.warn("[app] Suppressed non-fatal error:", err); }
});

describe("Friends page helper functions", () => {
    it("should include all essential 2-char categories in PRESET_CATEGORIES", () => {
        expect(PRESET_CATEGORIES).toEqual([
            "全部",
            "博客",
            "主机",
            "探针",
            "工具",
            "社区",
            "灵感",
        ]);
    });

    it("should parse category bracket correctly and map all legacy categories to 2-char names", () => {
        const { category, cleanDesc } = parseFriendCategory("[VPS/基础设施] 某某云服务器提供商");
        expect(category).toBe("主机");
        expect(cleanDesc).toBe("某某云服务器提供商");

        expect(parseFriendCategory("[友友们] 我的个人博客").category).toBe("博客");
        expect(parseFriendCategory("[友邻博客] 独立博客").category).toBe("博客");
        expect(parseFriendCategory("[主机算力] 云服务器").category).toBe("主机");
        expect(parseFriendCategory("[VPS] 海外机房").category).toBe("主机");
        expect(parseFriendCategory("[基础设施] 算力节点").category).toBe("主机");
        expect(parseFriendCategory("[探针测速] 监控面板").category).toBe("探针");
        expect(parseFriendCategory("[测速/探针监控] 测速站").category).toBe("探针");
        expect(parseFriendCategory("[网络测速/路由] 路由追踪").category).toBe("探针");
        expect(parseFriendCategory("[买鸡/探针监控] 探针").category).toBe("探针");
        expect(parseFriendCategory("[探针监控] 监控").category).toBe("探针");
        expect(parseFriendCategory("[测速] 测速").category).toBe("探针");
        expect(parseFriendCategory("[极客工具] 开发助手").category).toBe("工具");
        expect(parseFriendCategory("[极客常用工具] 常用工具").category).toBe("工具");
        expect(parseFriendCategory("[常用工具] 工具箱").category).toBe("工具");
        expect(parseFriendCategory("[技术社区] 讨论区").category).toBe("社区");
        expect(parseFriendCategory("[技术极客社区] 极客坛").category).toBe("社区");
        expect(parseFriendCategory("[极客社区] 论坛").category).toBe("社区");
        expect(parseFriendCategory("[漫游灵感] 设计站").category).toBe("灵感");
        expect(parseFriendCategory("[其他灵感] 灵感集").category).toBe("灵感");
    });

    it("should fallback to heuristic category when no bracket prefix exists", () => {
        const { category, cleanDesc } = parseFriendCategory("好用的 GitHub 开源工具箱", "https://github.com/my-tool");
        expect(category).toBe("工具");
        expect(cleanDesc).toBe("好用的 GitHub 开源工具箱");
    });

    it("should infer VPS category from text and url", () => {
        const { category } = parseFriendCategory("性价比高的主机评测", "https://vpshost.com");
        expect(category).toBe("主机");
    });

    it("should infer probe / speedtest category", () => {
        const { category } = parseFriendCategory("哪吒探针服务器监控系统", "https://status.example.com");
        expect(category).toBe("探针");
    });

    it("should format friend desc with normalized 2-char category prefix", () => {
        const result = formatFriendDesc("工具", "在线 JSON 格式化与转换");
        expect(result).toBe("[工具] 在线 JSON 格式化与转换");
        expect(formatFriendDesc("极客工具", "在线 JSON 格式化与转换")).toBe("[工具] 在线 JSON 格式化与转换");
    });

    it("should omit prefix when category is '全部' or empty", () => {
        const result = formatFriendDesc("全部", "普通描述");
        expect(result).toBe("普通描述");
    });

    it("should preserve full descriptions longer than 40 characters across formatFriendDesc and parseFriendCategory", () => {
        const longDesc =
            "专注于边缘计算、Cloudflare Workers 全栈架构、网络路由测量、独立设计系统与慢生活记录的个人数字花园，欢迎交换友链。";
        expect(longDesc.length).toBeGreaterThan(40);

        const formatted = formatFriendDesc("博客", longDesc, {
            spaceUrl: "https://www.nodeseek.com/space/27361#/general",
            nsData: { name: "夜轻", rank: 6, coin: 11575, days: 640 },
        });
        const parsed = parseFriendCategory(formatted, "https://blog.example.com", "夜轻");

        expect(parsed.category).toBe("博客");
        expect(parsed.cleanDesc).toBe(longDesc);
        expect(parsed.cleanDesc.length).toBe(longDesc.length);
        expect(parsed.nsData?.rank).toBe(6);
    });

    describe("parseNodeSeekPastedText", () => {
        it("should accurately parse multi-line webpage copy without false username", () => {
            const rawWebText = `加入天数
640
等级
6
鸡腿数目
11575
主题帖数
226
评论数目
8191`;

            const parsed = parseNodeSeekPastedText(rawWebText);
            expect(parsed.rank).toBe(6);
            expect(parsed.coin).toBe(11575);
            expect(parsed.days).toBe(640);
            expect(parsed.posts).toBe(226);
            expect(parsed.comments).toBe(8191);
            // Must not falsely recognize "加入天数" as member name
            expect(parsed.name).toBeUndefined();
        });

        it("should parse pure API JSON response directly and cleanly", () => {
            const jsonText = `{"success": true, "detail": {"member_id": 27361, "member_name": "夜轻", "isAdmin": 0, "rank": 6, "coin": 11575, "stardust": 723, "bio": "个人签名测试", "created_at": "2025-02-18T06:42:29.000Z", "created_at_str": "639days ago", "nComment": 8191, "nPost": 226}}`;

            const parsed = parseNodeSeekPastedText(jsonText);
            expect(parsed.name).toBe("夜轻");
            expect(parsed.rank).toBe(6);
            expect(parsed.coin).toBe(11575);
            expect(parsed.posts).toBe(226);
            expect(parsed.comments).toBe(8191);
            expect(parsed.days).toBeGreaterThanOrEqual(630);
            expect(parsed.bio).toBe("个人签名测试");
        });

        it("should parse DevTools console output with key-value pairs", () => {
            const devtoolsText = `https://www.nodeseek.com/api/account/getInfo/27361?readme=1
detail
: 
{member_id: 27361, member_name: "夜轻", isAdmin: 0, rank: 6, coin: 11575, stardust: 723, bio: "",…}
bio
: 
""
coin
: 
11575
created_at_str
: 
"639days ago"
member_name
: 
"夜轻"
nComment
: 
8191
nPost
: 
226
rank
: 
6`;

            const parsed = parseNodeSeekPastedText(devtoolsText);
            expect(parsed.name).toBe("夜轻");
            expect(parsed.rank).toBe(6);
            expect(parsed.coin).toBe(11575);
            expect(parsed.posts).toBe(226);
            expect(parsed.comments).toBe(8191);
            expect(parsed.days).toBe(639);
        });

        it("should parse single-line colon-separated text", () => {
            const singleLine = "坛友: 夜轻 等级: 6 鸡腿: 11575 加入天数: 640 主题: 226 评论: 8191";
            const parsed = parseNodeSeekPastedText(singleLine);
            expect(parsed.name).toBe("夜轻");
            expect(parsed.rank).toBe(6);
            expect(parsed.coin).toBe(11575);
            expect(parsed.days).toBe(640);
            expect(parsed.posts).toBe(226);
            expect(parsed.comments).toBe(8191);
        });

        it("should safely handle empty or invalid inputs", async () => {
            expect(await fetchClientSideNsDetail("")).toBeNull();
        });
    });
});

describe("FriendsPage layout, PageHeader, and non-truncation", () => {
    const longDescription =
        "这是一段超过四十个字数的完整站点简介内容，用来验证星标友链页面在卡片与表单中不再被强行截断并可以完整展示。";

    const sampleFriend = {
        id: 1,
        uid: 1,
        name: "夜轻的小站",
        url: "https://blog.yeqing.example.com",
        avatar: "https://example.com/avatar.png",
        desc: formatFriendDesc("博客", longDescription, {
            spaceUrl: "https://www.nodeseek.com/space/27361#/general",
            nsData: { name: "夜轻", rank: 6, coin: 11575, days: 640 },
        }),
        accepted: 1,
        health: "ok",
        sort_order: 0,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
    };

    function renderFriendsPage(isAdmin = false) {
        const config = new ConfigWrapper({}, defaultClientConfig);
        return render(
            React.createElement(Router, {
                ssrPath: "/friends",
                children: React.createElement(
                    ProfileContext.Provider,
                    { value: isAdmin ? { id: 1, name: "admin", avatar: "", permission: true } : undefined },
                    React.createElement(
                        ClientConfigContext.Provider,
                        { value: config },
                        React.createElement(FriendsPage),
                    ),
                ),
            }),
        );
    }

    it("renders unified PageHeader inside GALLERY_CONTAINER_CLASS without back link and lifts 40-char truncation", async () => {
        activeSpies.push(
            spyOn(client.friend, "list").mockResolvedValue({
                data: { friend_list: [sampleFriend] },
                error: null,
            } as any),
        );

        const { container, getByText, getByRole, queryByText } = renderFriendsPage(false);

        await waitFor(() => {
            expect(getByText("STARLIGHT NEIGHBORS · 1").isConnected).toBe(true);
        });

        const main = container.querySelector("main");
        expect(main).not.toBeNull();
        expect(main?.className).toContain("max-w-[1440px]");

        const header = container.querySelector("header[data-page-header-mode]");
        expect(header).not.toBeNull();
        expect(getByRole("heading", { level: 1, name: /星邻|friends\.starlight_title/ }).isConnected).toBe(true);
        expect(queryByText(/返回画廊|back_to_gallery/)).toBeNull();

        // Single-row toolbar with 3-way view toggle labels
        expect(getByRole("button", { name: /横版名片/ }).isConnected).toBe(true);
        expect(getByRole("button", { name: /画廊卡/ }).isConnected).toBe(true);
        expect(getByRole("button", { name: /书签行/ }).isConnected).toBe(true);

        // Full >40-char description is rendered without slicing
        expect(getByText(longDescription).isConnected).toBe(true);
        expect(getByText(/NS #27361/).isConnected).toBe(true);
        expect(getByText(/Lv\.6/).isConnected).toBe(true);

        // Open Add/Apply modal and verify maxLength=40 is gone
        await act(async () => {
            fireEvent.click(getByRole("button", { name: /申请加入星标|friends\.apply_site/ }));
        });
        expect(document.body.textContent).not.toContain("不超过40字");
        expect(document.body.querySelector("[maxlength='40']")).toBeNull();
    });

    it("switches to upgraded gallery vertical card and emits non-blocking toast on admin category move", async () => {
        activeSpies.push(
            spyOn(client.friend, "list").mockResolvedValue({
                data: { friend_list: [sampleFriend] },
                error: null,
            } as any),
            spyOn(client.friend, "update").mockResolvedValue({ data: { success: true }, error: null } as any),
        );

        const receivedToasts: Array<{ message: string; tone: string }> = [];
        const unsubscribe = subscribeToast((payload) => {
            receivedToasts.push({ message: payload.message, tone: payload.tone });
        });

        try {
            const { container, getByRole } = renderFriendsPage(true);

            await waitFor(() => {
                expect(container.querySelector("header[data-page-header-mode]")).not.toBeNull();
            });

            // Switch to gallery vertical card ("画廊卡")
            await act(async () => {
                fireEvent.click(getByRole("button", { name: /画廊卡/ }));
            });

            const galleryGrid = container.querySelector("[data-friend-view='polaroid']");
            expect(galleryGrid).not.toBeNull();
            expect(galleryGrid?.className).toContain("xl:columns-4");

            const banner = container.querySelector("[data-friend-gallery-banner='true']");
            expect(banner).not.toBeNull();
            expect(banner?.className).toContain("from-theme/15");
            // Top-right frosted order badge & category control both live inside the gallery banner top-right cluster
            const galleryTopRight = banner?.querySelector("[data-friend-top-right='true']");
            expect(galleryTopRight).not.toBeNull();
            expect(galleryTopRight?.querySelector("[data-friend-order-badge='true']")?.textContent).toBe("#1");
            const galleryCatBtn = galleryTopRight?.querySelector("button[data-friend-category-control='true']") as HTMLButtonElement | null;
            expect(galleryCatBtn).not.toBeNull();
            expect(galleryCatBtn?.className).toContain("bg-surface/85");
            expect(galleryCatBtn?.className).toContain("backdrop-blur-md");

            const domainLine = container.querySelector("[data-friend-gallery-domain='true']");
            expect(domainLine).not.toBeNull();
            expect(domainLine?.textContent).toContain("blog.yeqing.example.com");

            // Admin quick category move opens portal Bento palette and triggers non-blocking success toast
            expect(galleryTopRight?.contains(galleryCatBtn!)).toBe(true);
            await act(async () => {
                fireEvent.click(galleryCatBtn!);
            });
            const popover = document.body.querySelector("[data-friend-category-popover='true']");
            expect(popover).not.toBeNull();
            const toolOption = Array.from(popover?.querySelectorAll("[role='option']") || []).find((el) =>
                el.textContent?.includes("工具"),
            ) as HTMLButtonElement;
            expect(toolOption).not.toBeUndefined();
            await act(async () => {
                fireEvent.click(toolOption);
            });

            expect(receivedToasts.some((item) => item.tone === "success" && item.message.includes("工具"))).toBe(true);
        } finally {
            unsubscribe();
        }
    });

    it("renders top-right #N order badge without dedicated bottom row and supports inline admin reorder across all 3 views", async () => {
        const plainFriend = {
            id: 2,
            uid: 1,
            name: "清风独立志",
            url: "https://wind.example.org",
            avatar: "https://example.org/icon.png",
            desc: formatFriendDesc("博客", "极简纸墨风格的个人写作花园。"),
            accepted: 1,
            health: "ok",
            sort_order: 0,
            createdAt: "2026-01-02T00:00:00Z",
            updatedAt: "2026-01-02T00:00:00Z",
        };

        const updateSpy = spyOn(client.friend, "update").mockResolvedValue({ data: { success: true }, error: null } as any);
        activeSpies.push(
            spyOn(client.friend, "list").mockResolvedValue({
                data: { friend_list: [plainFriend] },
                error: null,
            } as any),
            updateSpy,
        );

        const receivedToasts: Array<{ message: string; tone: string }> = [];
        const unsubscribe = subscribeToast((payload) => {
            receivedToasts.push({ message: payload.message, tone: payload.tone });
        });

        try {
            // 1. Visitor sees crisp non-editable #1 in top-right and zero bottom footer row
            const visitorView = renderFriendsPage(false);
            await waitFor(() => {
                expect(visitorView.getByText("清风独立志").isConnected).toBe(true);
            });
            expect(visitorView.container.querySelector("[data-friend-view='card']")?.className).toContain("xl:columns-3");
            const visitorBadge = visitorView.container.querySelector("[data-friend-order-badge='true']");
            expect(visitorBadge?.tagName).toBe("SPAN");
            expect(visitorBadge?.textContent).toBe("#1");
            const visitorTopRight = visitorView.container.querySelector("[data-friend-top-right='true']");
            expect(visitorTopRight).not.toBeNull();
            expect(visitorTopRight?.querySelector("[data-friend-category-control='true']")?.textContent).toBe("博客");
            expect(visitorTopRight?.contains(visitorBadge!)).toBe(true);
            expect(visitorView.container.querySelector("[data-friend-card-footer='true']")).toBeNull();
            visitorView.unmount();

            // 2. Admin also has ZERO dedicated bottom row on a non-NS friend, and clicks top-right #1 to reorder inline
            const { container, getByRole, getByLabelText } = renderFriendsPage(true);
            await waitFor(() => {
                expect(container.querySelector("[data-friend-order-badge='true']")).not.toBeNull();
            });
            expect(container.querySelector("[data-friend-card-footer='true']")).toBeNull();
            const cardTopRight = container.querySelector("[data-friend-top-right='true']");
            expect(cardTopRight?.querySelector("button[data-friend-category-control='true']")).not.toBeNull();

            const orderBtn = container.querySelector("button[data-friend-order-badge='true']") as HTMLButtonElement;
            expect(orderBtn).not.toBeNull();
            expect(orderBtn.textContent).toBe("#1");

            // Escape cancels without calling update
            await act(async () => {
                fireEvent.click(orderBtn);
            });
            const orderInputEsc = getByLabelText("清风独立志 排序序号") as HTMLInputElement;
            await act(async () => {
                fireEvent.change(orderInputEsc, { target: { value: "9" } });
                fireEvent.keyDown(orderInputEsc, { key: "Escape" });
            });
            expect(updateSpy).not.toHaveBeenCalled();

            // Enter commits new order inline
            await act(async () => {
                fireEvent.click(container.querySelector("button[data-friend-order-badge='true']") as HTMLButtonElement);
            });
            const orderInput = getByLabelText("清风独立志 排序序号") as HTMLInputElement;
            await act(async () => {
                fireEvent.change(orderInput, { target: { value: "3" } });
                fireEvent.keyDown(orderInput, { key: "Enter" });
            });
            expect(updateSpy).toHaveBeenCalledWith(2, { sort_order: 3 });
            expect(receivedToasts.some((item) => item.message.includes("排序已更新"))).toBe(true);

            // 3. Switch to Compact directory ("书签行") and verify distinct scannable directory + inline reorder
            await act(async () => {
                fireEvent.click(getByRole("button", { name: /书签行/ }));
            });
            const compactDir = container.querySelector("[data-friend-view='compact']");
            expect(compactDir).not.toBeNull();
            expect(compactDir?.className).toContain("divide-y");
            expect(compactDir?.className).toContain("max-w-5xl");
            expect(compactDir?.textContent).toContain("wind.example.org");
            expect(compactDir?.querySelector("button[data-friend-order-badge='true']")?.textContent).toBe("#1");
        } finally {
            unsubscribe();
        }
    });

    it("parseFriendCategory strips HTML metadata comments, multi-line/unclosed comments, and [category] prefixes cleanly", () => {
        const withBio = parseFriendCategory(
            '<!--space:https://www.nodeseek.com/space/39375|probe:https://tz.example.com|nodes:5|ns:%7B%22rank%22%3A6%7D|avatarMode:dual--> [技术] 热爱云原生与摄影',
            "https://tech.example.com",
            "TechBlog",
            ""
        );
        expect(withBio.cleanDesc).toBe("热爱云原生与摄影");
        expect(withBio.cleanDesc).not.toContain("<!--");
        expect(withBio.cleanDesc).not.toContain("-->");
        expect(withBio.cleanDesc).not.toContain("{");

        const pureMeta = parseFriendCategory(
            '<!--space:https://www.nodeseek.com/space/39375|ns:%7B%22rank%22%3A6%7D-->',
            "https://pure.example.com",
            "PureMeta",
            ""
        );
        expect(pureMeta.cleanDesc).toBe("");
        expect(pureMeta.cleanDesc).not.toContain("<!--");
        expect(pureMeta.cleanDesc).not.toContain("-->");
        expect(pureMeta.cleanDesc).not.toContain("{");

        const multiLineAndUnclosed = parseFriendCategory(
            '<!--space:https://www.nodeseek.com/space/1\n|ns:{"rank":3}--> [友邻博客] 干净简介 <!--unclosed:{"x":1}',
            "https://broken.example.com",
            "BrokenMeta",
            ""
        );
        expect(multiLineAndUnclosed.cleanDesc).toBe("干净简介");
        expect(multiLineAndUnclosed.cleanDesc).not.toContain("<!--");
        expect(multiLineAndUnclosed.cleanDesc).not.toContain("-->");
        expect(multiLineAndUnclosed.cleanDesc).not.toContain("{");
    });
});

describe("AI Friend Recognition: /inspect & /ai-refine-desc + modal interactions", () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
        globalThis.fetch = originalFetch;
    });

    it("fetchFriendPageContext blocks private SSRF URLs and extracts metadata + headings + body snippet safely", async () => {
        const modPath = "../../../../server/src/services/friends";
        const { fetchFriendPageContext } = await import(modPath);

        let fetchCalled = false;
        globalThis.fetch = (async () => {
            fetchCalled = true;
            return new Response("ok", { status: 200 });
        }) as unknown as typeof fetch;

        const privateCtx = await fetchFriendPageContext("http://127.0.0.1:8787/secret");
        expect(fetchCalled).toBe(false);
        expect(privateCtx.fetched).toBe(false);

        globalThis.fetch = (async () =>
            new Response(
                `<!doctype html><html><head>
                    <title>Nezha Monitoring &amp; Status</title>
                    <meta name="description" content="Open-source lightweight server monitor and probe dashboard." />
                    <link rel="icon" href="/assets/logo.svg" />
                    <style>.hidden{display:none}</style>
                </head><body>
                    <script>window.__SECRET=1;</script>
                    <h1>Nezha Probe</h1>
                    <h2>Realtime Server Telemetry</h2>
                    <p>Monitor CPU, memory, network speedtest across multi-node Linux servers in real time.</p>
                </body></html>`,
                { status: 200, headers: { "content-type": "text/html" } },
            )) as unknown as typeof fetch;

        const publicCtx = await fetchFriendPageContext("https://probe.example.com/status");
        expect(publicCtx.fetched).toBe(true);
        expect(publicCtx.title).toBe("Nezha Monitoring & Status");
        expect(publicCtx.description).toBe("Open-source lightweight server monitor and probe dashboard.");
        expect(publicCtx.iconUrl).toBe("https://probe.example.com/assets/logo.svg");
        expect(publicCtx.headings).toEqual(["Nezha Probe", "Realtime Server Telemetry"]);
        expect(publicCtx.bodySnippet).toContain("Monitor CPU, memory, network speedtest");
        expect(publicCtx.bodySnippet).not.toContain("__SECRET");
    });

    it("POST /inspect enforces Simplified Chinese editorial summary without 36-char chopping and clean Chinese fallback on English GitHub sites", async () => {
        const modPath = "../../../../server/src/services/friends";
        const fixturesPath = "../../../../server/tests/fixtures";
        const { FriendService } = await import(modPath);
        const { setupTestApp, cleanupTestDB } = await import(fixturesPath);

        const ctx = await setupTestApp(FriendService);
        try {
            await ctx.serverConfig.set("ai_summary.enabled", "true");
            await ctx.serverConfig.set("ai_summary.provider", "openai");
            await ctx.serverConfig.set("ai_summary.model", "gpt-4o-mini");
            await ctx.serverConfig.set("ai_summary.api_key", "sk-test");
            await ctx.serverConfig.set("ai_summary.api_url", "https://api.openai.com/v1");

            let aiSystemPrompt = "";
            globalThis.fetch = (async (input: any, init?: RequestInit) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr.startsWith("https://github.com/")) {
                    return new Response(
                        `<html><head>
                            <title>GitHub - octocat/hello-probe</title>
                            <meta name="description" content="Contribute to octocat/hello-probe development by creating an account on GitHub." />
                        </head><body><h1>hello-probe</h1><p>A lightweight multi-node server probe panel.</p></body></html>`,
                        { status: 200 },
                    );
                }
                if (urlStr.includes("/chat/completions")) {
                    const reqBody = JSON.parse(String(init?.body || "{}"));
                    aiSystemPrompt = reqBody.messages?.[0]?.content || "";
                    return new Response(
                        JSON.stringify({
                            choices: [
                                {
                                    message: {
                                        content: JSON.stringify({
                                            desc: "开源服务器探针与监控面板 · 支持多节点实时延迟观测、在线状态告警与 Docker 轻量部署",
                                            category: "探针",
                                        }),
                                    },
                                },
                            ],
                        }),
                        { status: 200, headers: { "content-type": "application/json" } },
                    );
                }
                return new Response("not found", { status: 404 });
            }) as unknown as typeof fetch;

            const res = await ctx.app.request(
                "/inspect",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: "https://github.com/octocat/hello-probe" }),
                },
                ctx.env,
            );
            expect(res.status).toBe(200);
            const data = (await res.json()) as any;
            expect(aiSystemPrompt).toContain("简体中文");
            expect(aiSystemPrompt).toContain("实际作用");
            // Must NOT be chopped at 10 or 36 chars
            expect(data.desc).toBe("开源服务器探针与监控面板 · 支持多节点实时延迟观测、在线状态告警与 Docker 轻量部署");
            expect(data.desc.length).toBeGreaterThan(36);
            expect(data.category).toBe("探针");

            // Now test fallback when AI fails on an English GitHub repo (no raw English promo clutter!)
            globalThis.fetch = (async (input: any) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr.startsWith("https://github.com/")) {
                    return new Response(
                        `<html><head>
                            <title>GitHub - acme/awesome-cli</title>
                            <meta name="description" content="Contribute to acme/awesome-cli development by creating an account on GitHub." />
                        </head><body><h1>awesome-cli</h1></body></html>`,
                        { status: 200 },
                    );
                }
                return new Response("AI upstream error", { status: 500 });
            }) as unknown as typeof fetch;

            const fallbackRes = await ctx.app.request(
                "/inspect",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: "https://github.com/acme/awesome-cli" }),
                },
                ctx.env,
            );
            expect(fallbackRes.status).toBe(200);
            const fallbackData = (await fallbackRes.json()) as any;
            expect(/[\u4e00-\u9fa5]/.test(fallbackData.desc)).toBe(true);
            expect(fallbackData.desc).not.toContain("Contribute to");
        } finally {
            cleanupTestDB(ctx.sqlite);
        }
    });

    it("POST /ai-refine-desc re-fetches live page context, handles repeated refinements with previousDesc, and surfaces AI errors", async () => {
        const modPath = "../../../../server/src/services/friends";
        const fixturesPath = "../../../../server/tests/fixtures";
        const { FriendService } = await import(modPath);
        const { setupTestApp, cleanupTestDB } = await import(fixturesPath);

        const ctx = await setupTestApp(FriendService);
        try {
            await ctx.serverConfig.set("ai_summary.enabled", "true");
            await ctx.serverConfig.set("ai_summary.provider", "openai");
            await ctx.serverConfig.set("ai_summary.model", "gpt-4o-mini");
            await ctx.serverConfig.set("ai_summary.api_key", "sk-test");
            await ctx.serverConfig.set("ai_summary.api_url", "https://api.openai.com/v1");

            const aiPayloads: any[] = [];
            let aiCallCount = 0;

            globalThis.fetch = (async (input: any, init?: RequestInit) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "https://tool.example.org/") {
                    return new Response(
                        `<html><head><title>JSON Lab</title><meta name="description" content="Online JSON formatter and schema validator" /></head>
                        <body><h1>JSON Lab</h1><p>Format, diff and convert JSON YAML TOML locally in browser.</p></body></html>`,
                        { status: 200 },
                    );
                }
                if (urlStr.includes("/chat/completions")) {
                    aiCallCount++;
                    const parsed = JSON.parse(String(init?.body || "{}"));
                    aiPayloads.push(parsed);
                    const reply =
                        aiCallCount === 1
                            ? `**简介：** "在线 JSON 格式化与多格式数据转换工具"`
                            : aiCallCount === 2
                              ? "在线 JSON 格式化与多格式数据转换工具"
                              : "支持本地校验与格式转换的开发者在线工具箱";
                    return new Response(
                        JSON.stringify({ choices: [{ message: { content: reply } }] }),
                        { status: 200, headers: { "content-type": "application/json" } },
                    );
                }
                return new Response("Not Found", { status: 404 });
            }) as unknown as typeof fetch;

            const res1 = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "JSON Lab",
                        currentDesc: "Online JSON tool",
                        attempt: 1,
                        category: "工具",
                    }),
                },
                ctx.env,
            );
            expect(res1.status).toBe(200);
            const data1 = (await res1.json()) as any;
            expect(data1.source).toBe("ai");
            expect(data1.desc).toBe("在线 JSON 格式化与多格式数据转换工具");
            expect(aiPayloads[0].messages[1].content).toContain("实时抓取正文摘要");

            // Second refine attempt with previousDesc -> detects repeat and triggers corrective retry to produce fresh phrasing
            const res2 = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "JSON Lab",
                        currentDesc: data1.desc,
                        previousDesc: data1.desc,
                        attempt: 2,
                        category: "工具",
                    }),
                },
                ctx.env,
            );
            expect(res2.status).toBe(200);
            const data2 = (await res2.json()) as any;
            expect(data2.source).toBe("ai");
            expect(data2.desc).toBe("支持本地校验与格式转换的开发者在线工具箱");
            expect(data2.desc).not.toBe(data1.desc);
            expect(aiPayloads[1].messages[1].content).toContain("上一版旧简介");

            // AI upstream error -> returns HTTP 502 with explicit error message (never silent static string)
            globalThis.fetch = (async (input: any) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "https://tool.example.org/") {
                    return new Response("<html><title>JSON Lab</title></html>", { status: 200 });
                }
                return new Response("Unauthorized", { status: 401 });
            }) as unknown as typeof fetch;

            const errRes = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "JSON Lab",
                        currentDesc: data2.desc,
                        previousDesc: data2.desc,
                        attempt: 3,
                    }),
                },
                ctx.env,
            );
            expect(errRes.status).toBe(502);
            const errBody = (await errRes.json()) as any;
            expect(errBody.error).toBeDefined();

            // Even when automatic publish summary (ai_summary.enabled) is OFF, manual 星邻 AI 提炼 still works once model & API key are configured
            await ctx.serverConfig.set("ai_summary.enabled", "false");
            globalThis.fetch = (async (input: any) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "https://tool.example.org/") {
                    return new Response("<html><title>JSON Lab</title></html>", { status: 200 });
                }
                return new Response(
                    JSON.stringify({
                        choices: [{ message: { content: "提供在线 JSON 校验与格式转换的开发者工具站" } }],
                    }),
                    { status: 200 },
                );
            }) as unknown as typeof fetch;

            const offSummaryRes = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "JSON Lab",
                        currentDesc: "",
                        attempt: 1,
                    }),
                },
                ctx.env,
            );
            expect(offSummaryRes.status).toBe(200);
            const offSummaryBody = (await offSummaryRes.json()) as any;
            expect(offSummaryBody.source).toBe("ai");
            expect(offSummaryBody.desc).toBe("提供在线 JSON 校验与格式转换的开发者工具站");

            // Custom ai_summary.prompt_friend is honored, multi-line / JSON replies extract Chinese cleanly without retry,
            // and thinking-only truncated replies fail fast in 1 AI call instead of hanging on a second call
            await ctx.serverConfig.set("ai_summary.prompt_friend", "自定义星邻简介提炼规则：突出核心功能与受众。");
            let customAiCallCount = 0;
            let capturedSystemPrompt = "";
            globalThis.fetch = (async (input: any, init?: any) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "https://tool.example.org/") {
                    return new Response("<html><title>JSON Lab</title></html>", { status: 200 });
                }
                customAiCallCount += 1;
                const parsed = JSON.parse(String(init?.body || "{}"));
                capturedSystemPrompt = parsed.messages?.[0]?.content || "";
                return new Response(
                    JSON.stringify({
                        choices: [
                            {
                                message: {
                                    content: "Here is the concise Chinese bio:\n{\"desc\": \"面向开发者的在线 JSON 校验与转换工具\"}",
                                },
                            },
                        ],
                    }),
                    { status: 200 },
                );
            }) as unknown as typeof fetch;

            const customPromptRes = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "JSON Lab",
                        currentDesc: "",
                        attempt: 1,
                    }),
                },
                ctx.env,
            );
            expect(customPromptRes.status).toBe(200);
            const customPromptBody = (await customPromptRes.json()) as any;
            expect(customPromptBody.desc).toBe("面向开发者的在线 JSON 校验与转换工具");
            expect(capturedSystemPrompt).toContain("自定义星邻简介提炼规则");
            expect(customAiCallCount).toBe(1);

            // Plain-text multi-line response with Chinese intro preamble extracts the real bio line in 1 call
            customAiCallCount = 0;
            globalThis.fetch = (async (input: any) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "https://tool.example.org/") {
                    return new Response("<html><title>JSON Lab</title></html>", { status: 200 });
                }
                customAiCallCount += 1;
                return new Response(
                    JSON.stringify({
                        choices: [
                            {
                                message: {
                                    content: "好的，为您提炼的一句话简介如下：\n提供实时语法校验与格式化服务的在线开发工具",
                                },
                            },
                        ],
                    }),
                    { status: 200 },
                );
            }) as unknown as typeof fetch;

            const multilineRes = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "JSON Lab",
                        currentDesc: "",
                        attempt: 1,
                    }),
                },
                ctx.env,
            );
            expect(multilineRes.status).toBe(200);
            const multilineBody = (await multilineRes.json()) as any;
            expect(multilineBody.desc).toBe("提供实时语法校验与格式化服务的在线开发工具");
            expect(customAiCallCount).toBe(1);

            // Refined descriptions > 36 chars (e.g., 45-80 chars editorial summary) must NOT be chopped mid-sentence at 36 chars
            const richEditorialDesc =
                "独立云原生与全栈工程博客 · 专注 Docker 运维、边缘架构实践与极简工具设计笔记";
            expect(richEditorialDesc.length).toBeGreaterThan(36);
            await ctx.serverConfig.set("ai_summary.prompt_friend", "");
            let defaultFriendPromptUsed = "";
            globalThis.fetch = (async (input: any, init?: any) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "https://tool.example.org/") {
                    return new Response("<html><title>Cloud Notes</title></html>", { status: 200 });
                }
                const parsed = JSON.parse(String(init?.body || "{}"));
                defaultFriendPromptUsed = parsed.messages?.[0]?.content || "";
                return new Response(
                    JSON.stringify({
                        choices: [{ message: { content: richEditorialDesc } }],
                    }),
                    { status: 200 },
                );
            }) as unknown as typeof fetch;

            const richRes = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "Cloud Notes",
                        currentDesc: "",
                        attempt: 1,
                    }),
                },
                ctx.env,
            );
            expect(richRes.status).toBe(200);
            const richBody = (await richRes.json()) as any;
            expect(richBody.desc).toBe(richEditorialDesc);
            expect(defaultFriendPromptUsed).toContain("精髓");
            expect(defaultFriendPromptUsed).toContain("盘古之白");

            // Thinking-only truncated reply fails fast without a slow second retry call
            customAiCallCount = 0;
            globalThis.fetch = (async (input: any) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "https://tool.example.org/") {
                    return new Response("<html><title>JSON Lab</title></html>", { status: 200 });
                }
                customAiCallCount += 1;
                return new Response(
                    JSON.stringify({
                        choices: [{ message: { content: "<think>Truncated reasoning only" } }],
                    }),
                    { status: 200 },
                );
            }) as unknown as typeof fetch;

            const fastFailRes = await ctx.app.request(
                "/ai-refine-desc",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        url: "https://tool.example.org/",
                        title: "JSON Lab",
                        currentDesc: "",
                        attempt: 1,
                    }),
                },
                ctx.env,
            );
            expect(fastFailRes.status).toBe(502);
            const fastFailBody = (await fastFailRes.json()) as any;
            expect(fastFailBody.error).toContain("思考过程");
            expect(customAiCallCount).toBe(1);
        } finally {
            cleanupTestDB(ctx.sqlite);
        }
    });

    it("FriendsPage AddFriendModal & EditFriendModal support 自动嗅探 and repeated AI 重新提炼 with toast feedback", async () => {
        const friendItem = {
            id: 9,
            uid: 1,
            name: "GitHub Repo",
            url: "https://github.com/octocat/repo",
            avatar: "https://github.com/favicon.ico",
            desc: "[工具] 初始描述",
            accepted: 1,
            health: "ok",
            sort_order: 1,
            createdAt: "2026-01-01T00:00:00Z",
            updatedAt: "2026-01-01T00:00:00Z",
        };
        activeSpies.push(
            spyOn(client.friend, "list").mockResolvedValue({
                data: { friend_list: [friendItem] },
                error: null,
            } as any),
        );

        const refineBodies: any[] = [];
        globalThis.fetch = (async (input: any, init?: RequestInit) => {
            const urlStr = typeof input === "string" ? input : input.url;
            if (urlStr === "/api/friend/inspect") {
                return new Response(
                    JSON.stringify({
                        name: "GitHub Octocat",
                        desc: "面向开发者的代码托管与协作平台",
                        avatar: "https://github.com/favicon.ico",
                        category: "工具",
                    }),
                    { status: 200, headers: { "content-type": "application/json" } },
                );
            }
            if (urlStr === "/api/friend/ai-refine-desc") {
                const payload = JSON.parse(String(init?.body || "{}"));
                refineBodies.push(payload);
                if (payload.attempt === 1) {
                    return new Response(
                        JSON.stringify({ success: true, desc: "开源代码托管与团队协作研发平台", source: "ai", attempt: 1 }),
                        { status: 200, headers: { "content-type": "application/json" } },
                    );
                }
                if (payload.attempt === 2) {
                    return new Response(
                        JSON.stringify({ success: true, desc: "提供版本控制与开源项目协作的研发平台", source: "ai", attempt: 2 }),
                        { status: 200, headers: { "content-type": "application/json" } },
                    );
                }
                return new Response(
                    JSON.stringify({ error: "AI 服务调用失败" }),
                    { status: 502, headers: { "content-type": "application/json" } },
                );
            }
            return new Response("Not Found", { status: 404 });
        }) as unknown as typeof fetch;

        const receivedToasts: Array<{ message: string; tone: string }> = [];
        const unsubscribe = subscribeToast((payload) => {
            receivedToasts.push({ message: payload.message, tone: payload.tone });
        });

        try {
            const config = new ConfigWrapper({}, defaultClientConfig);
            const { getByRole, getByLabelText, container } = render(
                React.createElement(Router, {
                    ssrPath: "/friends",
                    children: React.createElement(
                        ProfileContext.Provider,
                        { value: { id: 1, name: "admin", avatar: "", permission: true } },
                        React.createElement(
                            ClientConfigContext.Provider,
                            { value: config },
                            React.createElement(FriendsPage),
                        ),
                    ),
                }),
            );

            await waitFor(() => {
                expect(container.querySelector("[data-friend-view='card']")).not.toBeNull();
            });

            // 1. Open AddFriendModal, test 自动嗅探 + repeated AI 智能精炼 -> AI 重新提炼
            await act(async () => {
                fireEvent.click(getByRole("button", { name: /收录星标站点|friends\.add_site/ }));
            });

            const urlInput = document.body.querySelector("input[placeholder='https://example.com']") as HTMLInputElement;
            await act(async () => {
                fireEvent.change(urlInput, { target: { value: "https://github.com/octocat" } });
            });
            const sniffBtn = getByRole("button", { name: "自动嗅探" }) as HTMLButtonElement;
            await act(async () => {
                fireEvent.click(sniffBtn);
            });

            await waitFor(() => {
                const descTextarea = document.body.querySelector("textarea[placeholder='站点简介（支持完整展示）']") as HTMLTextAreaElement;
                expect(descTextarea.value).toBe("面向开发者的代码托管与协作平台");
            });

            // First click: AI 智能精炼
            await act(async () => {
                fireEvent.click(getByRole("button", { name: /AI 智能精炼/ }));
            });
            await waitFor(() => {
                const descTextarea = document.body.querySelector("textarea[placeholder='站点简介（支持完整展示）']") as HTMLTextAreaElement;
                expect(descTextarea.value).toBe("开源代码托管与团队协作研发平台");
            });

            // Second click: button changes to AI 重新提炼 and sends attempt=2 & previousDesc
            const reRefineBtn = getByRole("button", { name: /AI 重新提炼/ });
            await act(async () => {
                fireEvent.click(reRefineBtn);
            });
            await waitFor(() => {
                const descTextarea = document.body.querySelector("textarea[placeholder='站点简介（支持完整展示）']") as HTMLTextAreaElement;
                expect(descTextarea.value).toBe("提供版本控制与开源项目协作的研发平台");
            });

            expect(refineBodies[0].attempt).toBe(1);
            expect(refineBodies[1].attempt).toBe(2);
            expect(refineBodies[1].previousDesc).toBe("开源代码托管与团队协作研发平台");

            // Third click triggers 502 error -> emits error toast
            await act(async () => {
                fireEvent.click(getByRole("button", { name: /AI 重新提炼/ }));
            });
            await waitFor(() => {
                expect(receivedToasts.some((item) => item.tone === "error" && item.message.includes("AI 服务调用失败"))).toBe(true);
            });

            // Close Add modal and verify EditFriendModal also supports repeated AI 重新提炼
            await act(async () => {
                fireEvent.click(getByRole("button", { name: "关闭弹窗" }));
            });

            refineBodies.length = 0;
            // Reset fetch for EditFriendModal
            globalThis.fetch = (async (input: any, init?: RequestInit) => {
                const urlStr = typeof input === "string" ? input : input.url;
                if (urlStr === "/api/friend/ai-refine-desc") {
                    const payload = JSON.parse(String(init?.body || "{}"));
                    refineBodies.push(payload);
                    return new Response(
                        JSON.stringify({
                            success: true,
                            desc: payload.attempt === 1 ? "GitHub 开源仓库精炼简介一" : "GitHub 开源仓库精炼简介二",
                            source: "ai",
                            attempt: payload.attempt,
                        }),
                        { status: 200, headers: { "content-type": "application/json" } },
                    );
                }
                return new Response("Not Found", { status: 404 });
            }) as unknown as typeof fetch;

            await act(async () => {
                fireEvent.click(getByLabelText("编辑友链 GitHub Repo"));
            });
            await act(async () => {
                fireEvent.click(getByRole("button", { name: /AI 智能精炼/ }));
            });
            await waitFor(() => {
                const editTextarea = document.body.querySelector("textarea[placeholder='站点简介（支持完整展示）']") as HTMLTextAreaElement;
                expect(editTextarea.value).toBe("GitHub 开源仓库精炼简介一");
            });
            await act(async () => {
                fireEvent.click(getByRole("button", { name: /AI 重新提炼/ }));
            });
            await waitFor(() => {
                const editTextarea = document.body.querySelector("textarea[placeholder='站点简介（支持完整展示）']") as HTMLTextAreaElement;
                expect(editTextarea.value).toBe("GitHub 开源仓库精炼简介二");
            });
            expect(refineBodies.map((b) => b.attempt)).toEqual([1, 2]);
        } finally {
            unsubscribe();
        }
    }, 15000);

    it("normalizes legacy D1 friends.categories config to deduplicated 2-char tabs and filters legacy friend records", async () => {
        activeSpies.push(
            spyOn(client.friend, "list").mockResolvedValue({
                data: {
                    friend_list: [
                        {
                            id: 101,
                            uid: 1,
                            name: "Legacy Host",
                            url: "https://host.example.com",
                            avatar: "https://example.com/host.png",
                            desc: "[VPS/基础设施] 海外稳定算力节点",
                            accepted: 1,
                            health: "ok",
                            sort_order: 1,
                            createdAt: "2026-01-01T00:00:00Z",
                            updatedAt: "2026-01-01T00:00:00Z",
                        },
                        {
                            id: 102,
                            uid: 1,
                            name: "Legacy Blog",
                            url: "https://blog.example.com",
                            avatar: "https://example.com/blog.png",
                            desc: "[友邻博客] 随笔与摄影站",
                            accepted: 1,
                            health: "ok",
                            sort_order: 2,
                            createdAt: "2026-01-01T00:00:00Z",
                            updatedAt: "2026-01-01T00:00:00Z",
                        },
                    ],
                },
                error: null,
            } as any),
        );

        const legacyConfig = new ConfigWrapper(
            {
                "friends.categories": JSON.stringify([
                    "友邻博客",
                    "主机算力",
                    "探针测速",
                    "极客工具",
                    "技术社区",
                    "漫游灵感",
                    "博客",
                ]),
            },
            defaultClientConfig,
        );

        const { container, getByRole, queryByText } = render(
            React.createElement(Router, {
                ssrPath: "/friends",
                children: React.createElement(
                    ProfileContext.Provider,
                    { value: undefined },
                    React.createElement(
                        ClientConfigContext.Provider,
                        { value: legacyConfig },
                        React.createElement(FriendsPage),
                    ),
                ),
            }),
        );

        await waitFor(() => {
            expect(container.querySelector("[data-friend-view='card']")).not.toBeNull();
        });

        const segBar = container.querySelector("[data-friends-category-segmented='true']");
        const labels = Array.from(segBar?.querySelectorAll("button") || []).map((b) => b.textContent);
        expect(labels).toEqual(["全部", "博客", "主机", "探针", "工具", "社区", "灵感"]);

        await act(async () => {
            fireEvent.click(getByRole("button", { name: "主机" }));
        });
        expect(queryByText("Legacy Host")).not.toBeNull();
        expect(queryByText("Legacy Blog")).toBeNull();
    });
});
