import "../../test/setup";
import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import { client } from "../../app/runtime";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { HomeHubPage } from "../home-hub";

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
    i18n: { language: "zh-CN", changeLanguage: mock() },
  }),
}));

const activeSpies: Array<{ mockRestore: () => void }> = [];

afterEach(() => {
  cleanup();
  while (activeSpies.length > 0) {
    activeSpies.pop()?.mockRestore();
  }
});

describe("HomeHubPage starlight friend constellation", () => {
  it("strips raw HTML metadata comments and category prefixes from friend tooltips, falls back to host, and applies lively bubble float animations", async () => {
    const friendsPayload = {
      friend_list: [
        {
          id: 101,
          name: "星海笔记",
          url: "https://star.example.org/blog",
          avatar: "https://star.example.org/avatar.png",
          desc: '<!--space:https://www.nodeseek.com/space/39375|probe:https://tz.star.example.org|nodes:4|ns:%7B%22rank%22%3A6%7D|avatarMode:dual--> [技术] 慢下来写字与记录生活',
          accepted: 1,
          sort_order: 1,
        },
        {
          id: 102,
          name: "纯元邻站",
          url: "https://puremeta.example.net/",
          avatar: "https://puremeta.example.net/logo.png",
          desc: '<!--space:https://www.nodeseek.com/space/10086|ns:{"rank":3,"coin":50}-->',
          accepted: 1,
          sort_order: 2,
        },
        {
          id: 103,
          name: "微光画室",
          url: "https://atelier.example.org/",
          avatar: "https://atelier.example.org/avatar.png",
          desc: "[漫游灵感] 光影与独立排版收藏",
          accepted: 1,
          sort_order: 3,
        },
      ],
    };

    activeSpies.push(
      spyOn(client.friend, "list").mockResolvedValue({ data: friendsPayload, error: null } as unknown as Awaited<ReturnType<typeof client.friend.list>>)
    );

    const config = new ConfigWrapper(
      { "site.name": "画廊随想", "site.description": "独立画廊笔记" },
      defaultClientConfig
    );

    const { container } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <HomeHubPage />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      const tooltips = container.querySelectorAll('[role="tooltip"]');
      expect(tooltips.length).toBeGreaterThanOrEqual(3);
    });

    const tip1 = container.querySelector("#starlight-friend-tip-101");
    const tip2 = container.querySelector("#starlight-friend-tip-102");

    expect(tip1).not.toBeNull();
    expect(tip1?.textContent).toContain("慢下来写字与记录生活");
    expect(tip1?.textContent).not.toContain("<!--");
    expect(tip1?.textContent).not.toContain("-->");
    expect(tip1?.textContent).not.toContain("{");
    expect(tip1?.textContent).not.toContain("[技术]");

    expect(tip2).not.toBeNull();
    expect(tip2?.textContent).toContain("puremeta.example.net");
    expect(tip2?.textContent).not.toContain("<!--");
    expect(tip2?.textContent).not.toContain("{");

    const driftNodes = Array.from(container.querySelectorAll<HTMLElement>('[data-friend-drift="true"]'));
    expect(driftNodes.length).toBe(3);

    const classes = driftNodes.map((el) => el.className.trim());
    expect(classes).toEqual([
      "animate-bubble-float-a",
      "animate-bubble-float-b",
      "animate-bubble-float-c",
    ]);

    for (const node of driftNodes) {
      const durationMatch = node.style.animationDuration.match(/^([\d.]+)s$/);
      expect(durationMatch).not.toBeNull();
      const durationSec = Number(durationMatch?.[1]);
      expect(durationSec).toBeGreaterThanOrEqual(4.8);
      expect(durationSec).toBeLessThanOrEqual(9);
    }
  });

  it("disables friend drift animation cleanly when prefers-reduced-motion is active", async () => {
    const friendsPayload = {
      friend_list: [
        {
          id: 201,
          name: "静谧书房",
          url: "https://quiet.example.org/",
          avatar: "https://quiet.example.org/avatar.png",
          desc: "静读与笔记",
          accepted: 1,
          sort_order: 1,
        },
      ],
    };

    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query.includes("prefers-reduced-motion: reduce") || query.includes("min-width: 768px"),
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });

    activeSpies.push({
      mockRestore: () => {
        Object.defineProperty(window, "matchMedia", {
          configurable: true,
          writable: true,
          value: originalMatchMedia,
        });
      },
    });

    activeSpies.push(
      spyOn(client.friend, "list").mockResolvedValue({ data: friendsPayload, error: null } as unknown as Awaited<ReturnType<typeof client.friend.list>>)
    );

    const config = new ConfigWrapper(
      { "site.name": "画廊随想", "site.description": "独立画廊笔记" },
      defaultClientConfig
    );

    const { container } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <HomeHubPage />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(container.querySelectorAll('[data-friend-drift="true"]').length).toBe(1);
    });

    const driftNode = container.querySelector<HTMLElement>('[data-friend-drift="true"]');
    expect(driftNode).not.toBeNull();
    expect(driftNode?.className ?? "").not.toMatch(/animate-bubble-float/);
    expect(driftNode?.style.animationDuration ?? "").toBe("");

    // Hover/focus under reduced-motion illuminates tooltip without drift motion or straight tether line
    const quietLink = container.querySelector<HTMLElement>('a[aria-label="访问星邻：静谧书房"]');
    expect(quietLink).not.toBeNull();
    fireEvent.focus(quietLink!);

    expect(container.querySelector('[data-active-tether]')).toBeNull();
    expect(container.querySelector('[data-astrolabe-bar]')).toBeNull();
    const quietTip = container.querySelector("#starlight-friend-tip-201");
    expect(quietTip?.getAttribute("aria-hidden")).toBe("false");
    expect(quietLink?.getAttribute("aria-describedby")).toBe("starlight-friend-tip-201");
  });

  it("illuminates the active friend bubble and tooltip on hover without a straight tether line or bottom navigation bar", async () => {
    const friendsPayload = {
      friend_list: [
        {
          id: 301,
          name: "星盘观测站",
          url: "https://astrolabe.example.org/",
          avatar: "https://astrolabe.example.org/avatar.png",
          desc: "[漫游灵感] 观测星象与静谧画廊",
          accepted: 1,
          sort_order: 1,
        },
        {
          id: 302,
          name: "墨色手记",
          url: "https://ink.example.org/",
          avatar: "https://ink.example.org/avatar.png",
          desc: "独立刊物排版研究",
          accepted: 1,
          sort_order: 2,
        },
      ],
    };

    activeSpies.push(
      spyOn(client.friend, "list").mockResolvedValue({ data: friendsPayload, error: null } as unknown as Awaited<ReturnType<typeof client.friend.list>>)
    );

    const config = new ConfigWrapper(
      { "site.name": "画廊随想", "site.description": "独立画廊笔记" },
      defaultClientConfig
    );

    const { container } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <HomeHubPage />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(container.querySelectorAll('[role="tooltip"]').length).toBe(2);
    });

    // Astrolabe ticks are mounted while bottom navigation bar and tether layer are absent
    expect(container.querySelector('[data-astrolabe-ticks="true"]')).not.toBeNull();
    expect(container.querySelector('[data-astrolabe-bar]')).toBeNull();
    expect(container.querySelector("nav")).toBeNull();
    expect(container.querySelector('h1 a[href="/articles"]')).not.toBeNull();
    expect(container.querySelector('[data-active-tether]')).toBeNull();

    const triggerLink = container.querySelector<HTMLElement>('a[aria-label="访问星邻：星盘观测站"]');
    expect(triggerLink).not.toBeNull();
    const groupWrapper = triggerLink?.closest(".group");
    expect(groupWrapper).not.toBeNull();

    // Active hover reveals accessible tooltip without rendering any straight SVG tether line
    fireEvent.mouseEnter(groupWrapper!);

    expect(container.querySelector('[data-active-tether]')).toBeNull();
    const activeTip = container.querySelector("#starlight-friend-tip-301");
    expect(activeTip?.getAttribute("aria-hidden")).toBe("false");
    expect(triggerLink?.getAttribute("aria-describedby")).toBe("starlight-friend-tip-301");

    // Leaving the bubble hides tooltip and keeps tether absent
    fireEvent.mouseLeave(groupWrapper!);
    expect(container.querySelector('[data-active-tether]')).toBeNull();
    expect(activeTip?.getAttribute("aria-hidden")).toBe("true");
  });
});
