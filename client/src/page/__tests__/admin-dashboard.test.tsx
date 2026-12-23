import "../../test/setup";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, mock } from "bun:test";
import { Router } from "wouter";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    writable: true,
    value: window.location,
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
const { AdminDashboardPage } = await import("../admin-dashboard");

const origFeedList = client.feed.list.bind(client.feed);
const origGetStats = client.config.getDashboardStats.bind(client.config);
const origFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  client.feed.list = origFeedList;
  client.config.getDashboardStats = origGetStats;
  globalThis.fetch = origFetch;
});

describe("AdminDashboardPage overview compactness and no cross-page URL jumps", () => {
  it("renders 4 compact single-line overview cards without redundant navigation <Link> URL jumps", async () => {
    client.feed.list = async () => ({
      data: {
        data: [],
        size: 0,
        hasNext: false,
      },
    });

    client.config.getDashboardStats = async () => ({
      data: {
        feeds: { total: 12, published: 10, draft: 2 },
        moments: 5,
        comments: { total: 18, pending: 0 },
        storage: { count: 24, totalBytes: 14 * 1024 * 1024, status: "ok" },
      },
    });

    globalThis.fetch = mock(async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes("/api/files/stats") || urlStr.includes("/api/r2/stats")) {
        return new Response(
          JSON.stringify({
            imageCount: 20,
            imageBytes: 2 * 1024 * 1024,
            musicCount: 4,
            musicBytes: 12 * 1024 * 1024,
            totalBytes: 14 * 1024 * 1024,
            quotaBytes: 10 * 1024 * 1024 * 1024,
            remainingBytes: 10 * 1024 * 1024 * 1024 - 14 * 1024 * 1024,
            usagePercent: 0.14,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (urlStr.includes("/api/feed/permissions")) {
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;

    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { container } = render(
      <Router ssrPath="/admin">
        <ClientConfigContext.Provider value={config}>
          <AdminDashboardPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    const overviewStrip = await waitFor(() => {
      const el = container.querySelector("[data-dashboard-overview='true']");
      if (!el) throw new Error("Overview strip not rendered");
      return el;
    });

    await waitFor(() => {
      expect(overviewStrip.textContent).toContain("10");
    });

    // Zero redundant cross-page URL jump links inside overview cards
    const linksInsideOverview = overviewStrip.querySelectorAll("a[href]");
    expect(linksInsideOverview.length).toBe(0);

    // Sub-stats use single-line whitespace-nowrap so labels never wrap across multiple lines
    const subRows = overviewStrip.querySelectorAll("[data-overview-sub='true']");
    expect(subRows.length).toBe(4);
    for (const row of Array.from(subRows)) {
      expect(row.className).toContain("whitespace-nowrap");
    }

    // Search toggle & pagination integrated into the single top toolbar row
    const toolbar = container.querySelector("[data-dashboard-toolbar='true']");
    expect(toolbar).not.toBeNull();
    expect(toolbar?.textContent).toContain("1 / 1");
    const searchToggle = container.querySelector("button[aria-label='展开搜索']");
    expect(searchToggle).not.toBeNull();
    fireEvent.click(searchToggle!);
    expect(container.querySelector("input[aria-label='搜索文章标题或ID']")).not.toBeNull();
  });
});
