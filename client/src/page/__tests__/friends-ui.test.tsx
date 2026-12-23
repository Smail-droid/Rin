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
});
