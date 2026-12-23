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

mock.module("react-modal", () => ({
  default: ({ isOpen, children }: { isOpen?: boolean; children: React.ReactNode }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));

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
            desc: '<!--space:https://www.nodeseek.com/space/1001#/general|ns:{"rank":5,"coin":9876,"days":320}--> [友邻博客] 热爱画廊与排版',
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

    // 2. Category tabs use linked segmented toggle container (rounded-md children inside segmented shell)
    const segBar = container.querySelector("[data-friends-category-segmented='true']");
    expect(segBar).not.toBeNull();
    const firstCatBtn = segBar?.querySelector("button");
    expect(firstCatBtn?.className).toContain("rounded-md");
    expect(firstCatBtn?.className).not.toContain("rounded-full");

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
            desc: "[极客工具] 开源代码托管与协作平台",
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
          socials: [{ label: "GitHub", url: "https://github.com/octocat" }],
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
});
