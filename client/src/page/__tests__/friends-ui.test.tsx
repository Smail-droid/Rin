import "../../test/setup";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { Router } from "wouter";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    writable: true,
    value: window.location,
  });
}

const memStore: Record<string, string> = {};
if (typeof globalThis.localStorage === "undefined") {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem: (k: string) => memStore[k] ?? null,
      setItem: (k: string, v: string) => {
        memStore[k] = String(v);
      },
      removeItem: (k: string) => {
        delete memStore[k];
      },
      clear: () => {
        Object.keys(memStore).forEach((k) => delete memStore[k]);
      },
    },
  });
}

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
    i18n: { language: "zh-CN", changeLanguage: mock() },
  }),
}));

const { client } = await import("../../app/runtime");
const { ClientConfigContext, ConfigWrapper, defaultClientConfig } = await import("../../state/config");
const { FriendsPage } = await import("../friends");

const origFriendList = client.friend.list.bind(client.friend);

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  client.friend.list = origFriendList;
});

describe("FriendsPage 星邻 naming, segmented categories, drumstick icon, and masonry stacking", () => {
  it("renders title 星邻 without subtitle, linked segmented category bar, masonry columns, and SVG drumstick icon", async () => {
    client.friend.list = async () => ({
      data: {
        friend_list: [
          {
            id: 1,
            name: "Alice Blog",
            desc: '<!--space:https://www.nodeseek.com/space/1001#/general|ns:{"rank":5,"coin":9876,"days":320}--> [博客] 热爱画廊与排版',
            avatar: "https://example.com/a.png",
            url: "https://alice.example.com",
            accepted: 1,
            health: "",
            sort_order: 1,
            uid: 1,
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
          {
            id: 2,
            name: "Bob Node",
            desc: "简洁站点",
            avatar: "https://example.com/b.png",
            url: "https://bob.example.com",
            accepted: 1,
            health: "",
            sort_order: 2,
            uid: 1,
            createdAt: "2026-01-02",
            updatedAt: "2026-01-02",
          },
        ],
        apply_list: null,
      },
    });

    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { container, getByRole, queryByText } = render(
      <Router ssrPath="/friends">
        <ClientConfigContext.Provider value={config}>
          <FriendsPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(container.querySelector("[data-friend-view='card']")).not.toBeNull();
    });

    // 1. Page title is 星邻 and verbose subtitle is removed
    expect(getByRole("heading", { level: 1 }).textContent).toBe("星邻");
    expect(queryByText(/山海有朋/)).toBeNull();

    // 2. Category tabs use linked segmented toggle container (rounded-md children inside segmented shell) and 2-char names
    const segBar = container.querySelector("[data-friends-category-segmented='true']");
    expect(segBar).not.toBeNull();
    const firstCatBtn = segBar?.querySelector("button");
    expect(firstCatBtn?.className).toContain("rounded-md");
    expect(firstCatBtn?.className).not.toContain("rounded-full");
    const catLabels = Array.from(segBar?.querySelectorAll("button") || []).map((b) => b.textContent);
    expect(catLabels).toEqual(["全部", "博客", "主机", "探针", "工具", "社区", "灵感"]);

    // 3. NodeSeek drumstick count renders bespoke SVG drumstick icon instead of ri-copper-coin-line
    expect(container.querySelector("i.ri-copper-coin-line")).toBeNull();
    expect(container.querySelector("svg[data-icon='drumstick']")).not.toBeNull();

    // 4. Card & Polaroid containers stack vertically via CSS multi-column masonry (auto pack upward)
    const cardWrap = container.querySelector("[data-friend-view='card']");
    expect(cardWrap?.className).toContain("columns-1");
    expect(cardWrap?.className).not.toContain("grid ");

    fireEvent.click(getByRole("button", { name: /画廊卡/ }));
    const polaroidWrap = container.querySelector("[data-friend-view='polaroid']");
    expect(polaroidWrap?.className).toContain("columns-1");
    expect(polaroidWrap?.className).not.toContain("grid ");
  });

  it("renders GitHub and favicon avatars over protective light-badge surface backing across card, gallery, compact views and HomeHubPage", async () => {
    client.friend.list = async () => ({
      data: {
        friend_list: [
          {
            id: 7,
            name: "GitHub Octocat",
            desc: "[工具] 开源代码托管与协作平台",
            avatar: "https://github.com/favicon.ico",
            url: "https://github.com/octocat",
            accepted: 1,
            health: "",
            sort_order: 1,
            uid: 1,
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
        ],
        apply_list: null,
      },
    });

    const config = new ConfigWrapper({ "site.name": "画廊随想", "site.avatar": "https://github.com/favicon.ico" }, defaultClientConfig);
    const { container, getByRole } = render(
      <Router ssrPath="/friends">
        <ClientConfigContext.Provider value={config}>
          <FriendsPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(container.querySelector("[data-friend-view='card']")).not.toBeNull();
    });

    const assertBadgePlate = async () => {
      await waitFor(() => {
        const img = container.querySelector("img[alt='GitHub Octocat'][src='https://github.com/favicon.ico']") as HTMLImageElement | null;
        expect(img).not.toBeNull();
        fireEvent.load(img!);
        const wrapper = img!.parentElement;
        expect(wrapper?.className).toContain("dark:bg-[#EEF2F7]");
        expect(wrapper?.className).not.toContain("bg-canvas");
      });
    };

    await assertBadgePlate();

    fireEvent.click(getByRole("button", { name: /画廊卡/ }));
    await assertBadgePlate();

    fireEvent.click(getByRole("button", { name: /书签行/ }));
    await assertBadgePlate();

    cleanup();

    const { HomeHubPage } = await import("../home-hub");
    const hub = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <HomeHubPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      const hubImgs = hub.container.querySelectorAll("img[src='https://github.com/favicon.ico']");
      expect(hubImgs.length).toBeGreaterThanOrEqual(2);
      hubImgs.forEach((hubImg) => {
        fireEvent.load(hubImg);
        expect(hubImg.parentElement?.className).toContain("dark:bg-[#EEF2F7]");
      });
    });
  });

  it("renders Icon, LoginPage, AboutPage, and Footer with semantic dark/dusk-safe tokens and zero dark-mode color conflicts", async () => {
    const { Icon } = await import("../../../../packages/ui/src/icon");
    const { LoginPage } = await import("../login");
    const { AboutPage } = await import("../about");
    const Footer = (await import("../../components/footer")).default;

    const iconView = render(<Icon label="GitHub 登录" name="ri-github-line" onClick={() => {}} />);
    const iconBtn = iconView.getByRole("button", { name: "GitHub 登录" });
    expect(iconBtn.className).toContain("border-hairline");
    expect(iconBtn.className).toContain("bg-elevated");
    expect(iconBtn.className).toContain("text-ink");
    expect(iconBtn.className).not.toContain("dark:border-neutral-600");
    expect(iconBtn.className).not.toContain("bg-w");
    expect(iconBtn.className).not.toContain("t-primary");
    iconView.unmount();

    const origAuthStatus = client.auth.status.bind(client.auth);
    client.auth.status = async () => ({ data: { github: true, password: false }, error: null }) as any;
    try {
      const loginView = render(
        <Router ssrPath="/login">
          <LoginPage />
        </Router>,
      );
      await waitFor(() => {
        expect(loginView.container.querySelector("i.ri-github-line")).not.toBeNull();
      });
      const loginCard = loginView.container.querySelector(".rounded-2xl");
      expect(loginCard?.className).toContain("bg-surface");
      expect(loginCard?.className).toContain("text-ink");
      expect(loginCard?.className).not.toContain("bg-w");
      loginView.unmount();
    } finally {
      client.auth.status = origAuthStatus;
    }

    const config = new ConfigWrapper(
      {
        "site.name": "画廊随想",
        "site.avatar": "https://example.com/avatar.png",
        "about.profile_config": JSON.stringify({
          displayName: "画廊主理人",
          socials: [
            { label: "GitHub", url: "https://github.com/octocat" },
            { label: "RSS 订阅", url: "/sub/rss.xml" },
          ],
        }),
      },
      defaultClientConfig,
    );

    const aboutView = render(
      <Router ssrPath="/about">
        <ClientConfigContext.Provider value={config}>
          <AboutPage />
        </ClientConfigContext.Provider>
      </Router>,
    );
    const ghLink = aboutView.getByRole("link", { name: "GitHub" });
    expect(ghLink.className).toContain("text-ink");
    expect(ghLink.className).toContain("border-hairline");
    expect(ghLink.querySelector("i.ri-github-line")).not.toBeNull();
    const rssLink = aboutView.getByRole("link", { name: "RSS 订阅" });
    expect(rssLink.getAttribute("href")).toBe("/rss.xml");
    aboutView.unmount();

    const footerView = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <Footer />
        </ClientConfigContext.Provider>
      </Router>,
    );
    expect(footerView.container.querySelector(".t-primary")).toBeNull();
    footerView.unmount();
  });

  it("differentiates architectural card, 16:9 gallery monograph card, and broadsheet compact directory with pure semantic tokens", async () => {
    const { readFileSync } = await import("node:fs");
    const { join, resolve } = await import("node:path");

    client.friend.list = async () => ({
      data: {
        friend_list: [
          {
            id: 21,
            name: "Monograph Studio",
            desc: '<!--space:https://www.nodeseek.com/space/2048#/general|ns:{"rank":5,"coin":4321,"days":410}--> [博客] 独立排版设计与慢生活记录站。',
            avatar: "https://example.com/studio.png",
            url: "https://studio.example.org",
            accepted: 1,
            health: "",
            sort_order: 1,
            uid: 1,
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
        ],
        apply_list: null,
      },
    });

    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { container, getByRole } = render(
      <Router ssrPath="/friends">
        <ClientConfigContext.Provider value={config}>
          <FriendsPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(container.querySelector("[data-friend-view='card']")).not.toBeNull();
    });

    // Mode 1 (名片): 48x48 pearl-matted logo slot, serif title, top-right category + #order cluster, integrated NS footer strip
    const cardView = container.querySelector("[data-friend-view='card']")!;
    const cardLogo = cardView.querySelector("img[alt='Monograph Studio']")?.parentElement;
    expect(cardLogo?.className).toContain("w-12");
    expect(cardLogo?.className).toContain("h-12");
    expect(cardView.querySelector("a.font-serif")?.textContent).toBe("Monograph Studio");
    const cardTopRight = cardView.querySelector("[data-friend-top-right='true']");
    expect(cardTopRight).not.toBeNull();
    expect(cardTopRight?.querySelector("[data-friend-category-control='true']")?.textContent).toBe("博客");
    expect(cardTopRight?.querySelector("[data-friend-order-badge='true']")?.textContent).toBe("#1");
    expect(cardView.querySelector("a[href='https://studio.example.org']")?.parentElement?.querySelector("[data-friend-category-control='true']")).toBeNull();
    expect(cardView.querySelector("[data-friend-card-footer='true']")?.textContent).toContain("NS #2048");

    // Mode 2 (画册): aspect-[16/9] banner sheen, top-right glass category + #order overlay, centered cross-seam ring, hairline domain footer
    fireEvent.click(getByRole("button", { name: /画廊卡/ }));
    const polaroidView = container.querySelector("[data-friend-view='polaroid']")!;
    const banner = polaroidView.querySelector("[data-friend-gallery-banner='true']");
    expect(banner?.className).toContain("aspect-[16/9]");
    const polaroidTopRight = banner?.querySelector("[data-friend-top-right='true']");
    expect(polaroidTopRight).not.toBeNull();
    const polaroidCat = polaroidTopRight?.querySelector("[data-friend-category-control='true']");
    expect(polaroidCat?.textContent).toBe("博客");
    expect(polaroidCat?.className).toContain("bg-surface/85");
    expect(polaroidCat?.className).toContain("backdrop-blur-md");
    expect(polaroidTopRight?.querySelector("[data-friend-order-badge='true']")?.textContent).toBe("#1");
    const polaroidBody = polaroidView.querySelector("a.font-serif")?.parentElement;
    expect(polaroidBody?.querySelector("[data-friend-category-control='true']")).toBeNull();
    expect(polaroidView.querySelector(".-mt-8")).not.toBeNull();
    expect(polaroidView.querySelector("[data-friend-gallery-domain='true']")?.textContent).toContain("studio.example.org");

    // Mode 3 (名录): broadsheet catalog divide-y rows with monospace URL and truncated bio
    fireEvent.click(getByRole("button", { name: /书签行/ }));
    const compactView = container.querySelector("[data-friend-view='compact']")!;
    expect(compactView.className).toContain("divide-y");
    expect(compactView.className).toContain("divide-hairline");
    expect(compactView.querySelector(".font-mono")?.textContent).toContain("studio.example.org");

    // Semantic token hygiene & zero empty catches across all modularized friends files
    const pageDir = resolve(import.meta.dir, "..");
    const filesToCheck = [
      join(pageDir, "friends.tsx"),
      join(pageDir, "friends", "ns-parser.ts"),
      join(pageDir, "friends", "friend-cards.tsx"),
      join(pageDir, "friends", "friend-modals.tsx"),
    ];
    for (const filePath of filesToCheck) {
      const source = readFileSync(filePath, "utf8");
      expect(source).not.toMatch(/\btext-neutral-/);
      expect(source).not.toMatch(/\bbg-black\//);
      expect(source).not.toMatch(/\bborder-black\//);
      expect(source).not.toMatch(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/);
    }
  });

  it("allows admin category switching from the top-right cluster in both FriendCard and PolaroidFriendCard with toast feedback", async () => {
    const { ProfileContext } = await import("../../state/profile");
    const { subscribeToast } = await import("../../utils/toast");

    const origUpdate = client.friend.update.bind(client.friend);
    const updateCalls: Array<{ id: number; body: any }> = [];
    client.friend.list = async () => ({
      data: {
        friend_list: [
          {
            id: 31,
            name: "Cluster Card",
            desc: "[博客] 顶级体验",
            avatar: "https://example.com/cluster.png",
            url: "https://cluster.example.org",
            accepted: 1,
            health: "",
            sort_order: 1,
            uid: 1,
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
        ],
        apply_list: null,
      },
    });
    client.friend.update = (async (id: number, body: any) => {
      updateCalls.push({ id, body });
      return { data: { success: true }, error: null } as any;
    }) as any;

    const toasts: Array<{ message: string; tone: string }> = [];
    const unsubscribe = subscribeToast((payload) => {
      toasts.push({ message: payload.message, tone: payload.tone });
    });

    try {
      const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
      const { container, getByRole } = render(
        <Router ssrPath="/friends">
          <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
            <ClientConfigContext.Provider value={config}>
              <FriendsPage />
            </ClientConfigContext.Provider>
          </ProfileContext.Provider>
        </Router>,
      );

      await waitFor(() => {
        expect(container.querySelector("[data-friend-view='card']")).not.toBeNull();
      });

      const cardTrigger = container.querySelector(
        "[data-friend-view='card'] [data-friend-top-right='true'] button[data-friend-category-control='true']",
      ) as HTMLButtonElement;
      expect(cardTrigger).not.toBeNull();
      expect(container.querySelector("select[data-friend-category-control='true']")).toBeNull();
      fireEvent.click(cardTrigger);

      const cardPopover = document.body.querySelector("[data-friend-category-popover='true']");
      expect(cardPopover).not.toBeNull();
      const hostOption = Array.from(cardPopover?.querySelectorAll("[role='option']") || []).find((el) =>
        el.textContent?.includes("主机"),
      ) as HTMLButtonElement;
      expect(hostOption).not.toBeUndefined();
      fireEvent.click(hostOption);

      await waitFor(() => {
        expect(updateCalls.some((c) => c.id === 31 && String(c.body.desc).includes("[主机]"))).toBe(true);
      });
      expect(toasts.some((t) => t.tone === "success" && t.message.includes("主机"))).toBe(true);

      fireEvent.click(getByRole("button", { name: /画廊卡/ }));
      const polaroidTrigger = container.querySelector(
        "[data-friend-gallery-banner='true'] [data-friend-top-right='true'] button[data-friend-category-control='true']",
      ) as HTMLButtonElement;
      expect(polaroidTrigger).not.toBeNull();
      expect(polaroidTrigger.className).toContain("bg-surface/85");
      expect(polaroidTrigger.className).toContain("backdrop-blur-md");
      fireEvent.click(polaroidTrigger);

      const polaroidPopover = document.body.querySelector("[data-friend-category-popover='true']");
      expect(polaroidPopover).not.toBeNull();
      const probeOption = Array.from(polaroidPopover?.querySelectorAll("[role='option']") || []).find((el) =>
        el.textContent?.includes("探针"),
      ) as HTMLButtonElement;
      expect(probeOption).not.toBeUndefined();
      fireEvent.click(probeOption);

      await waitFor(() => {
        expect(updateCalls.some((c) => c.id === 31 && String(c.body.desc).includes("[探针]"))).toBe(true);
      });
      expect(toasts.some((t) => t.tone === "success" && t.message.includes("探针"))).toBe(true);
    } finally {
      unsubscribe();
      client.friend.update = origUpdate;
    }
  });

  it("shows batch R2 mirror action for external friend avatars and allows quick R2 mirroring in AddFriendModal", async () => {
    const { ProfileContext } = await import("../../state/profile");
    const { subscribeToast } = await import("../../utils/toast");

    const origFetch = globalThis.fetch;
    const apiCalls: Array<{ url: string; body: any }> = [];
    const toasts: Array<{ message: string; tone: string }> = [];
    const unsubscribe = subscribeToast((payload) => {
      toasts.push({ message: payload.message, tone: payload.tone });
    });

    client.friend.list = async () => ({
      data: {
        friend_list: [
          {
            id: 41,
            name: "External Forum Site",
            desc: "[博客] 外链论坛头像站点",
            avatar: "https://www.nodeseek.com/avatar/39375.png",
            url: "https://ext.example.com",
            accepted: 1,
            health: "",
            sort_order: 1,
            uid: 1,
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
          {
            id: 42,
            name: "Already R2 Site",
            desc: "[博客] 已托管站",
            avatar: "/api/blob/avatars/ns_1_abcdef.png",
            url: "https://r2.example.com",
            accepted: 1,
            health: "",
            sort_order: 2,
            uid: 1,
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
        ],
        apply_list: null,
      },
    });

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      apiCalls.push({ url: u, body });

      if (u.includes("/api/friend/mirror-avatars")) {
        return new Response(
          JSON.stringify({ success: true, total: 1, migrated: 1, alreadyLocal: 0, failed: 0, failedItems: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (u.includes("/api/storage/mirror")) {
        return new Response(
          JSON.stringify({ success: true, url: "/api/blob/avatars/friend_123456.png", mirrored: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
      const { getByLabelText, getByPlaceholderText, getByRole, getByText } = render(
        <Router ssrPath="/friends">
          <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
            <ClientConfigContext.Provider value={config}>
              <FriendsPage />
            </ClientConfigContext.Provider>
          </ProfileContext.Provider>
        </Router>,
      );

      await waitFor(() => {
        expect(getByRole("button", { name: /外链头像转 R2 \(1\)/ })).toBeDefined();
      });

      fireEvent.click(getByRole("button", { name: /外链头像转 R2 \(1\)/ }));
      await waitFor(() => {
        expect(apiCalls.some((c) => c.url.includes("/api/friend/mirror-avatars"))).toBe(true);
        expect(toasts.some((t) => t.tone === "success" && t.message.includes("转存 1 枚"))).toBe(true);
      });

      fireEvent.click(getByRole("button", { name: /收录星标站点/ }));
      const avatarInput = getByPlaceholderText("https://example.com/avatar.png 或 /api/blob/avatars/...") as HTMLInputElement;
      fireEvent.change(avatarInput, { target: { value: "https://forum.example.com/pic.png" } });
      expect(avatarInput.type).toBe("text");

      const quickMirrorBtn = getByRole("button", { name: /立即转存 R2/ });
      fireEvent.click(quickMirrorBtn);
      await waitFor(() => {
        expect(apiCalls.some((c) => c.url.includes("/api/storage/mirror"))).toBe(true);
        expect(avatarInput.value).toBe("/api/blob/avatars/friend_123456.png");
        expect(getByText("R2 已托管")).toBeDefined();
      });

      expect(getByLabelText("关闭弹窗")).toBeDefined();
    } finally {
      unsubscribe();
      globalThis.fetch = origFetch;
    }
  });

  it("auto-migrates existing friends on category rename and allows 1-click merge of orphaned categories", async () => {
    const { ProfileContext } = await import("../../state/profile");
    const { subscribeToast } = await import("../../utils/toast");

    const origFetch = globalThis.fetch;
    const origConfigUpdate = client.config.update.bind(client.config);
    const renameCalls: Array<Array<{ from: string; to: string }>> = [];
    const configUpdates: Array<Record<string, unknown>> = [];
    const toasts: Array<{ message: string; tone: string }> = [];
    const unsubscribe = subscribeToast((payload) => {
      toasts.push({ message: payload.message, tone: payload.tone });
    });

    let serverFriends = [
      {
        id: 201,
        name: "Copilot Studio",
        desc: "[智能副驾驶] 原智能副驾驶站点",
        avatar: "/api/blob/avatars/copilot.png",
        url: "https://copilot.example.com",
        accepted: 1,
        health: "",
        sort_order: 1,
        uid: 1,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
      {
        id: 202,
        name: "Orphan AI",
        desc: "[旧助手] 改名遗留孤立站点",
        avatar: "/api/blob/avatars/orphan.png",
        url: "https://orphan.example.com",
        accepted: 1,
        health: "",
        sort_order: 2,
        uid: 1,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
      },
    ];

    client.friend.list = async () => ({
      data: {
        friend_list: serverFriends,
        apply_list: null,
      },
    });
    client.config.update = async (_type, body: Record<string, unknown>) => {
      configUpdates.push(body);
      return { data: undefined };
    };

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (u.includes("/api/friend/rename-categories")) {
        const body = init?.body ? (JSON.parse(String(init.body)) as { renames: Array<{ from: string; to: string }> }) : { renames: [] };
        renameCalls.push(body.renames);
        let updatedCount = 0;
        serverFriends = serverFriends.map((f) => {
          const match = body.renames.find((r) => f.desc?.includes(`[${r.from}]`));
          if (match) {
            updatedCount += 1;
            return { ...f, desc: f.desc!.replace(`[${match.from}]`, `[${match.to}]`) };
          }
          return f;
        });
        return new Response(JSON.stringify({ success: true, updatedCount }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const config = new ConfigWrapper(
        {
          "site.name": "画廊随想",
          "friends.categories": JSON.stringify(["博客", "智能副驾驶"]),
        },
        defaultClientConfig,
      );

      const { getByLabelText, getByRole, getByText, queryByText } = render(
        <Router ssrPath="/friends">
          <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
            <ClientConfigContext.Provider value={config}>
              <FriendsPage />
            </ClientConfigContext.Provider>
          </ProfileContext.Provider>
        </Router>,
      );

      await waitFor(() => {
        expect(getByText("Copilot Studio")).toBeDefined();
      });

      // Active category starts on 智能副驾驶
      fireEvent.click(getByRole("button", { name: "智能副驾驶" }));
      expect(getByText("Copilot Studio")).toBeDefined();
      expect(queryByText("Orphan AI")).toBeNull();

      // Open category manager: verify orphan notice and rename 智能副驾驶 -> 副驾
      fireEvent.click(getByRole("button", { name: "+ 管理分类" }));
      expect(getByText(/发现未在当前分组列表中的历史分组/)).toBeDefined();

      // Merge orphan [旧助手] into 博客 first
      fireEvent.click(getByRole("button", { name: /旧助手 \(1\)/ }));
      await waitFor(() => {
        expect(renameCalls.some((r) => r.some((x) => x.from === "旧助手" && x.to === "博客"))).toBe(true);
      });

      // Now rename 智能副驾驶 -> 副驾 and click 保存生效
      const catInput = getByLabelText("分类名称 智能副驾驶") as HTMLInputElement;
      fireEvent.change(catInput, { target: { value: "副驾" } });
      expect(getByText(/将自动迁移原有站点：「智能副驾驶」→「副驾」/)).toBeDefined();

      fireEvent.click(getByRole("button", { name: "保存生效" }));
      await waitFor(() => {
        expect(configUpdates.length).toBeGreaterThanOrEqual(1);
        expect(renameCalls.some((r) => r.some((x) => x.from === "智能副驾驶" && x.to === "副驾"))).toBe(true);
        // Existing friend migrated automatically and active tab shifted to 副驾 seamlessly
        expect(getByRole("button", { name: "副驾" }).getAttribute("aria-pressed")).toBe("true");
        expect(getByText("Copilot Studio")).toBeDefined();
        expect(toasts.some((t) => t.message.includes("自动迁移 1 个星邻站点"))).toBe(true);
      });
    } finally {
      unsubscribe();
      client.config.update = origConfigUpdate;
      globalThis.fetch = origFetch;
    }
  });
});
