import "../../test/setup";
import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Router } from "wouter";
import { HashtagsPage } from "../hashtags";
import { FeedPage } from "../feed";
import {
  ArticleTagBar,
  HashTag,
  TAG_STYLE_CHANGE_EVENT,
  TAG_STYLE_STORAGE_KEY,
  getStoredTagCloudStyle,
  setStoredTagCloudStyle,
  useTagCloudStyle,
} from "../../components/hashtag";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { ProfileContext } from "../../state/profile";
import { client } from "../../app/runtime";
import { subscribeToast } from "../../utils/toast";

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
    i18n: {
      language: "zh-CN",
      changeLanguage: mock(),
    },
  }),
}));

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  (globalThis as any).location = window.location;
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

const sampleTags = [
  {
    id: 1,
    name: "Cloudflare",
    feeds: 8,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  },
  {
    id: 2,
    name: "DesignSystem",
    feeds: 4,
    createdAt: "2026-10-12T00:00:00Z",
    updatedAt: "2026-10-12T00:00:00Z",
  },
  {
    id: 3,
    name: "OrphanTag",
    feeds: 0,
    createdAt: "2026-10-20T00:00:00Z",
    updatedAt: "2026-10-20T00:00:00Z",
  },
];

beforeEach(() => {
  activeSpies.push(
    spyOn(client.tag, "list").mockResolvedValue({ data: sampleTags, error: null } as any),
    spyOn(client.tag, "create").mockResolvedValue({ data: { id: 4, name: "NewTag" }, error: null } as any),
  );
});

function renderHashtagsPage(isAdmin = false, embeddedInAdmin = false) {
  const config = new ConfigWrapper({}, defaultClientConfig);
  return render(
    <Router ssrPath="/hashtags">
      <ProfileContext.Provider value={isAdmin ? { id: 1, name: "admin", avatar: "", permission: true } : undefined}>
        <ClientConfigContext.Provider value={config}>
          <HashtagsPage embeddedInAdmin={embeddedInAdmin} />
        </ClientConfigContext.Provider>
      </ProfileContext.Provider>
    </Router>,
  );
}

describe("HashtagsPage unified PageHeader, toolbar, and bottom pagination", () => {
  it("renders unified PageHeader without 返回画廊 and single balanced toolbar for visitors", async () => {
    const { container, getByText, getByPlaceholderText, getByRole, queryByText, queryByRole } =
      renderHashtagsPage(false);

    await waitFor(
      () => {
        expect(container.querySelector("[data-hashtags-toolbar='true']")).not.toBeNull();
      },
      { timeout: 4000 },
    );

    const main = container.querySelector("main");
    expect(main?.className).toContain("max-w-[1440px]");

    const header = container.querySelector("header[data-page-header-mode]");
    expect(header).not.toBeNull();
    expect(getByRole("heading", { level: 1 }).textContent).toBe("索引");
    // Removed verbose subtitle & back button
    expect(queryByText(/按话题聚合全站随想/)).toBeNull();
    expect(queryByText(/返回画廊|back_to_gallery/)).toBeNull();

    // Unified single-row header toolbar containing search, sort, and 2 styles
    const toolbar = container.querySelector("[data-hashtags-toolbar='true']");
    expect(toolbar).not.toBeNull();
    expect(header?.contains(toolbar!)).toBe(true);

    const searchInput = getByPlaceholderText("搜索标签或 ID...");
    expect(toolbar?.contains(searchInput)).toBe(true);
    expect(getByRole("button", { name: /最新/ }).isConnected).toBe(true);
    expect(getByRole("button", { name: /热门/ }).isConnected).toBe(true);

    // Only 2 styles retained: 水晶书签 (default) and 哑光色块
    const washiBtn = getByRole("button", { name: "水晶书签" });
    const matteBtn = getByRole("button", { name: "哑光色块" });
    expect(queryByRole("button", { name: "素雅描边" })).toBeNull();
    expect(queryByRole("button", { name: "极简排印" })).toBeNull();
    expect(washiBtn.getAttribute("aria-pressed")).toBe("true");
    expect(matteBtn.getAttribute("aria-pressed")).toBe("false");

    // Visitor cannot see admin-only controls
    expect(queryByRole("button", { name: /表格/ })).toBeNull();
    expect(queryByRole("button", { name: /新建标签/ })).toBeNull();
    expect(queryByText("OrphanTag")).toBeNull();

    await waitFor(
      () => {
        expect(getByText("DesignSystem").isConnected).toBe(true);
      },
      { timeout: 5000 },
    );

    // Default active style is 水晶书签 (washi) with translucent crystal finish + dot + lively drift animation
    const defaultDesignLink = getByText("DesignSystem").closest("a");
    expect(defaultDesignLink?.getAttribute("data-tag-style")).toBe("washi");
    expect(defaultDesignLink?.className).toContain("rounded-xl");
    expect(defaultDesignLink?.className).toContain("border-hairline/80");
    expect(defaultDesignLink?.className).toContain("bg-surface/85");
    expect(defaultDesignLink?.className).toContain("backdrop-blur-md");
    expect(defaultDesignLink?.className).toMatch(/tag-cloud-drift-[abc]/);
    expect(defaultDesignLink?.className).toContain("tag-cloud-tilt");
    expect(defaultDesignLink?.className).not.toContain("hover:[translate:0_-2px]");
    expect(defaultDesignLink?.style.animationDuration).toMatch(/^(10\.5|11\.[05]|12\.[05]|13\.[05])s$/);
    expect(defaultDesignLink?.style.animationDelay).toMatch(/^-/);
    expect(defaultDesignLink?.style.getPropertyValue("--tag-tilt")).toMatch(/^-?\d+(\.\d+)?deg$/);
    expect(getByText("Cloudflare").isConnected).toBe(true);

    // Single-screen full-canvas cloud wrapper locks desktop scroll (lg:overflow-hidden) and renders as an open frameless gallery stage
    const singleScreenCloud = container.querySelector("[data-single-screen-cloud='true']");
    expect(singleScreenCloud).not.toBeNull();
    expect(singleScreenCloud?.className).toContain("lg:overflow-hidden");
    expect(singleScreenCloud?.className).toContain("bg-transparent");
    expect(singleScreenCloud?.className).not.toContain("border-hairline");
    expect(singleScreenCloud?.className).not.toContain("bg-surface/60");
    expect(singleScreenCloud?.className).not.toContain("rounded-2xl");
    const cloudCanvas = singleScreenCloud?.querySelector("[data-cloud-canvas='true']");
    expect(cloudCanvas).not.toBeNull();
    expect(cloudCanvas?.className).toContain("flex-1");
    expect(cloudCanvas?.className).toContain("content-evenly");
    expect(cloudCanvas?.className).toContain("justify-around");
    expect(cloudCanvas?.className).toContain("gap-x-4");
    expect(cloudCanvas?.className).toContain("gap-y-3");

    // Switching to 哑光色块 applies me-tag matte styling & persists to localStorage while still drifting & tilting
    await act(async () => {
      fireEvent.click(matteBtn);
    });
    expect(matteBtn.getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("rin_tag_cloud_style")).toBe("matte");
    const matteDesignLink = getByText("DesignSystem").closest("a");
    expect(matteDesignLink?.getAttribute("data-tag-style")).toBe("matte");
    expect(matteDesignLink?.className).toContain("me-tag");
    expect(matteDesignLink?.className).toContain("tag-cloud-tilt");
    expect(matteDesignLink?.className).not.toContain("hover:[translate:0_-2px]");
    expect(matteDesignLink?.className).toMatch(/tag-cloud-drift-[abc]/);
    expect(matteDesignLink?.style.getPropertyValue("--tag-tilt")).toMatch(/^-?\d+(\.\d+)?deg$/);
  }, 15000);

  it("distributes tags across all 3 drift variants, varied vertical stagger, and adapts cleanly above 110 tags", async () => {
    const richTags = Array.from({ length: 12 }, (_, idx) => ({
      id: idx + 10,
      name: `GalleryTopic-${idx + 1}`,
      feeds: idx + 1,
      createdAt: `2026-10-${String(idx + 1).padStart(2, "0")}T00:00:00Z`,
      updatedAt: `2026-10-${String(idx + 1).padStart(2, "0")}T00:00:00Z`,
    }));

    activeSpies.push(
      spyOn(client.tag, "list").mockResolvedValue({ data: richTags, error: null } as any),
    );

    const { container, getByText } = renderHashtagsPage(false);

    await waitFor(
      () => {
        expect(getByText("GalleryTopic-1").isConnected).toBe(true);
      },
      { timeout: 4000 },
    );

    const cloudCanvas = container.querySelector("[data-single-screen-cloud='true'] [data-cloud-canvas='true']");
    expect(cloudCanvas).not.toBeNull();
    expect(cloudCanvas?.className).toContain("gap-x-4");
    expect(cloudCanvas?.className).toContain("sm:gap-x-6");

    const tagLinks = Array.from(cloudCanvas!.querySelectorAll("a[data-tag-style='washi']"));
    expect(tagLinks.length).toBe(12);

    const driftVariants = new Set<string>();
    const verticalOffsets = new Set<string>();
    const horizontalOffsets = new Set<string>();
    const tiltAngles = new Set<string>();
    for (const link of tagLinks) {
      const driftMatch = link.className.match(/tag-cloud-drift-[abc]/);
      if (driftMatch) driftVariants.add(driftMatch[0]);
      const offsetMatch = link.className.match(/(?:^|\s)(-?mt-(?:0|0\.5|1|1\.5|2|2\.5|3))(?:\s|$)/);
      if (offsetMatch) verticalOffsets.add(offsetMatch[1]);
      const hMatch = link.className.match(/(?:^|\s)((?:mx-(?:0|0\.5|1|1\.5|2)|ml-[\d.]+\s+mr-[\d.]+))(?:\s|$)/);
      if (hMatch) horizontalOffsets.add(hMatch[1]);
      const tiltVal = (link as HTMLElement).style.getPropertyValue("--tag-tilt");
      if (tiltVal) tiltAngles.add(tiltVal);
      expect(link.className).toContain("tag-cloud-tilt");
      const isPopularSize = link.className.includes("px-4") && link.className.includes("py-2");
      const isStandardSize = link.className.includes("px-3.5") && link.className.includes("py-1.5");
      expect(isPopularSize || isStandardSize).toBe(true);
    }

    const topPopularLink = getByText("GalleryTopic-12").closest("a");
    expect(topPopularLink?.className).toContain("px-4");
    expect(topPopularLink?.className).toContain("py-2");
    expect(topPopularLink?.innerHTML).toContain("text-sm");

    const baseStandardLink = getByText("GalleryTopic-1").closest("a");
    expect(baseStandardLink?.className).toContain("px-3.5");
    expect(baseStandardLink?.className).toContain("py-1.5");
    expect(baseStandardLink?.innerHTML).toContain("text-[13px]");

    expect(driftVariants.has("tag-cloud-drift-a")).toBe(true);
    expect(driftVariants.has("tag-cloud-drift-b")).toBe(true);
    expect(driftVariants.has("tag-cloud-drift-c")).toBe(true);
    expect(verticalOffsets.size).toBeGreaterThanOrEqual(4);
    expect(horizontalOffsets.size).toBeGreaterThanOrEqual(3);
    expect(tiltAngles.size).toBeGreaterThanOrEqual(3);

    cleanup();

    const ultraDenseTags = Array.from({ length: 109 }, (_, idx) => ({
      id: idx + 100,
      name: `DenseTopic-${idx + 1}`,
      feeds: (idx % 5) + 1,
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
    }));

    activeSpies.push(
      spyOn(client.tag, "list").mockResolvedValue({ data: ultraDenseTags, error: null } as any),
    );

    const denseRender = renderHashtagsPage(false);
    await waitFor(
      () => {
        expect(denseRender.getByText("DenseTopic-1").isConnected).toBe(true);
      },
      { timeout: 4000 },
    );

    const denseContainer = denseRender.container.querySelector("[data-single-screen-cloud='true']");
    expect(denseContainer?.className).toContain("lg:overflow-hidden");
    const denseCanvas = denseContainer?.querySelector("[data-cloud-canvas='true']");
    expect(denseCanvas).not.toBeNull();
    expect(denseCanvas?.className).toContain("content-evenly");
    expect(denseCanvas?.className).toContain("justify-around");
    expect(denseCanvas?.className).toContain("gap-x-3");
    expect(denseCanvas?.className).toContain("sm:gap-x-4");
    expect(denseCanvas?.className).not.toContain("gap-x-2");
    const denseTagLink = denseRender.getByText("DenseTopic-1").closest("a");
    expect(denseTagLink?.className).toContain("px-3");
    expect(denseTagLink?.className).toContain("py-1");
    expect(denseTagLink?.className).toMatch(/tag-cloud-drift-[abc]/);
  }, 15000);

  it(
    "provides compact inline create toggle, view switcher, bottom pagination footer, and emitToast feedback for admins",
    async () => {
    const toasts: Array<{ message: string; tone: string }> = [];
    const unsubscribe = subscribeToast((payload) => {
      toasts.push({ message: payload.message, tone: payload.tone });
    });

    try {
      const {
        container,
        getByRole,
        getByPlaceholderText,
        getByText,
        queryByPlaceholderText,
      } = renderHashtagsPage(true);

    await waitFor(
      () => {
        expect(container.querySelector("[data-hashtags-toolbar='true']")).not.toBeNull();
      },
      { timeout: 4000 },
    );

    // Admin segmented filters & clean button in unified toolbar
    // Note: button names come from either translated Chinese or i18n keys
    const toolbar = container.querySelector("[data-hashtags-toolbar='true']");
    expect(toolbar).not.toBeNull();
    const toolbarButtons = toolbar!.querySelectorAll("button");
    expect(toolbarButtons.length).toBeGreaterThanOrEqual(5);

    // Inline create bar is collapsed initially
    expect(queryByPlaceholderText(/输入新标签名称/)).toBeNull();

    const createBtn = Array.from(container.querySelectorAll("button")).find((b: Element) =>
      b.textContent?.includes("新建标签"),
    );
    expect(createBtn).toBeDefined();
    await act(async () => {
      fireEvent.click(createBtn!);
    });

    const createInput = getByPlaceholderText("输入新标签名称（回车创建）...");
    expect(createInput.isConnected).toBe(true);

    await act(async () => {
      fireEvent.change(createInput, { target: { value: "NewTag" } });
    });
    await new Promise((r) => setTimeout(r, 60));

    await act(async () => {
      const submitBtn = container.querySelector("form button[type='submit']");
      if (submitBtn) {
        fireEvent.click(submitBtn);
      } else {
        const form = createInput.closest("form");
        if (form) fireEvent.submit(form);
      }
    });

    await waitFor(
      () => {
        expect(toasts.some((t) => t.tone === "success" && t.message.includes("NewTag"))).toBe(true);
      },
      { timeout: 4000 },
    );

      // Switch to table view
      const tableViewBtn = Array.from(container.querySelectorAll("button")).find((b: Element) =>
        /表格|table/i.test(b.textContent || ""),
      );
      expect(tableViewBtn).toBeDefined();
      await act(async () => {
        fireEvent.click(tableViewBtn!);
      });

      const table = container.querySelector("table");
      expect(table).not.toBeNull();

      const paginationFooter = container.querySelector("[data-hashtags-pagination-footer='true']");
      expect(paginationFooter).not.toBeNull();
      expect(paginationFooter?.className).toContain("border-t");
      expect(paginationFooter?.textContent).toContain("显示第 1 - 3 项 (共 3 项)");
      expect(getByText(/显示第 1 - 3 项/)).toBeTruthy();
      expect(paginationFooter?.contains(getByText(/显示第 1 - 3 项/))).toBe(true);

      // Selecting all reveals 批量删除 (N) button in toolbar
      const selectAllCheckbox = getByRole("checkbox", { name: "全选当前页标签" });
      await act(async () => {
        fireEvent.click(selectAllCheckbox);
      });
      expect(getByRole("button", { name: /批量删除 \(3\)/ }).isConnected).toBe(true);
    } finally {
      unsubscribe();
    }
  }, 15000);

  it("keeps tag-cloud-drift and bubble-float alive under prefers-reduced-motion and stops them only under data-ambience-intensity=off", () => {
    const css = readFileSync(resolve(import.meta.dir, "../../index.css"), "utf8");
    expect(css).not.toContain(".p-inputtext");

    const reducedMotionStart = css.indexOf("@media (prefers-reduced-motion: reduce)");
    expect(reducedMotionStart).toBeGreaterThan(-1);
    const openBrace = css.indexOf("{", reducedMotionStart);
    let depth = 1;
    let cursor = openBrace + 1;
    while (cursor < css.length && depth > 0) {
      if (css[cursor] === "{") depth++;
      else if (css[cursor] === "}") depth--;
      cursor++;
    }
    const reducedMotionBlock = css.slice(reducedMotionStart, cursor);

    // prefers-reduced-motion must NOT kill tag drift or bubble float with animation: none !important
    const animNoneMatch = reducedMotionBlock.match(/([^{}]+)\{\s*animation:\s*none\s*!important;/);
    if (animNoneMatch) {
      const stoppedSelectors = animNoneMatch[1];
      expect(stoppedSelectors).not.toContain("tag-cloud-drift");
      expect(stoppedSelectors).not.toContain("animate-bubble-float");
    }

    // Base tag-cloud-drift uses calm 11s / 13s / 12s durations with softened ~6-8px drift
    expect(css).toMatch(/\.tag-cloud-drift-a\s*\{[\s\S]*?animation:\s*tagCloudDriftA\s+11s\s+ease-in-out\s+infinite/);
    expect(css).toMatch(/\.tag-cloud-drift-b\s*\{[\s\S]*?animation:\s*tagCloudDriftB\s+13s\s+ease-in-out\s+infinite/);
    expect(css).toMatch(/\.tag-cloud-drift-c\s*\{[\s\S]*?animation:\s*tagCloudDriftC\s+12s\s+ease-in-out\s+infinite/);

    // prefers-reduced-motion gently relaxes bubble-float to 9.5s and tag-cloud-drift to 18s
    expect(reducedMotionBlock).toMatch(
      /\.tag-cloud-drift-a[\s\S]*\.tag-cloud-drift-b[\s\S]*\.tag-cloud-drift-c[\s\S]*animation-duration:\s*18s/,
    );
    expect(reducedMotionBlock).toMatch(
      /\.animate-bubble-float-a[\s\S]*\.animate-bubble-float-b[\s\S]*\.animate-bubble-float-c[\s\S]*animation-duration:\s*9\.5s/,
    );

    // Only [data-ambience-intensity="off"] stops tag drift and bubble float completely
    expect(css).toMatch(
      /\[data-ambience-intensity="off"\]\s+\.tag-cloud-drift-a[\s\S]*\[data-ambience-intensity="off"\]\s+\.tag-cloud-drift-b[\s\S]*\[data-ambience-intensity="off"\]\s+\.tag-cloud-drift-c[\s\S]*\[data-ambience-intensity="off"\]\s+\.animate-bubble-float-a[\s\S]*\[data-ambience-intensity="off"\]\s+\.animate-bubble-float-b[\s\S]*\[data-ambience-intensity="off"\]\s+\.animate-bubble-float-c\s*\{[\s\S]*animation:\s*none\s*!important;/,
    );
  });

  it("retains subtle glass surface only when embeddedInAdmin is true", async () => {
    const { container, getByText } = renderHashtagsPage(true, true);
    await waitFor(
      () => {
        expect(getByText("Cloudflare").isConnected).toBe(true);
      },
      { timeout: 4000 },
    );

    const embeddedCloud = container.querySelector("[data-single-screen-cloud='true']");
    expect(embeddedCloud).not.toBeNull();
    expect(embeddedCloud?.className).toContain("rounded-2xl");
    expect(embeddedCloud?.className).toContain("border-hairline");
    expect(embeddedCloud?.className).toContain("bg-surface/60");
  });

  it("syncs HashTag, ArticleTagBar, and FeedPage 话题索引 card live with active tag cloud style (水晶书签 / 哑光色块)", async () => {
    expect(TAG_STYLE_STORAGE_KEY).toBe("rin_tag_cloud_style");
    expect(getStoredTagCloudStyle()).toBe("washi");

    localStorage.setItem(TAG_STYLE_STORAGE_KEY, "pill");
    expect(getStoredTagCloudStyle()).toBe("matte");
    localStorage.removeItem(TAG_STYLE_STORAGE_KEY);
    expect(getStoredTagCloudStyle()).toBe("washi");

    function StyleProbe() {
      const style = useTagCloudStyle();
      return (
        <div>
          <span data-testid="probe-style">{style}</span>
          <ArticleTagBar tags={[{ name: "DesignSystem" }]} currentFeedId={1} />
          <HashTag name="CustomOverride" colorClass="custom-pill-class" />
        </div>
      );
    }

    const { getByTestId, getByText } = render(
      <Router ssrPath="/feed/1">
        <StyleProbe />
      </Router>,
    );

    expect(getByTestId("probe-style").textContent).toBe("washi");
    const washiBtn = getByText("DesignSystem").closest("button");
    expect(washiBtn?.getAttribute("data-tag-style")).toBe("washi");
    expect(washiBtn?.className).toContain("rounded-xl");
    expect(washiBtn?.className).toContain("border-hairline/80");
    expect(washiBtn?.className).toContain("bg-surface/85");
    expect(washiBtn?.className).toContain("backdrop-blur-md");
    expect(washiBtn?.querySelector("span[aria-hidden='true']")).not.toBeNull();

    // Custom colorClass override is respected
    const customBtn = getByText("CustomOverride").closest("button");
    expect(customBtn?.className).toContain("custom-pill-class");
    expect(customBtn?.querySelector("span[aria-hidden='true']")).toBeNull();

    // Live sync via setStoredTagCloudStyle("matte")
    await act(async () => {
      setStoredTagCloudStyle("matte");
    });
    expect(getByTestId("probe-style").textContent).toBe("matte");
    expect(localStorage.getItem(TAG_STYLE_STORAGE_KEY)).toBe("matte");
    const matteBtn = getByText("DesignSystem").closest("button");
    expect(matteBtn?.getAttribute("data-tag-style")).toBe("matte");
    expect(matteBtn?.className).toContain("me-tag");
    expect(matteBtn?.querySelector("span[aria-hidden='true']")).toBeNull();

    // Live sync via storage event back to washi
    await act(async () => {
      localStorage.setItem(TAG_STYLE_STORAGE_KEY, "washi");
      const storageEvt =
        typeof window.StorageEvent === "function"
          ? new window.StorageEvent("storage", {
              key: TAG_STYLE_STORAGE_KEY,
              newValue: "washi",
            })
          : Object.assign(new Event("storage"), { key: TAG_STYLE_STORAGE_KEY });
      window.dispatchEvent(storageEvt);
    });
    expect(getByTestId("probe-style").textContent).toBe("washi");
    expect(getByText("DesignSystem").closest("button")?.getAttribute("data-tag-style")).toBe("washi");

    // Live sync via custom event back to matte
    await act(async () => {
      localStorage.setItem(TAG_STYLE_STORAGE_KEY, "matte");
      window.dispatchEvent(new CustomEvent(TAG_STYLE_CHANGE_EVENT, { detail: "matte" }));
    });
    expect(getByTestId("probe-style").textContent).toBe("matte");
    expect(getByText("DesignSystem").closest("button")?.getAttribute("data-tag-style")).toBe("matte");

    // Reset back to default washi before FeedPage check
    await act(async () => {
      setStoredTagCloudStyle("washi");
    });

    cleanup();

    // FeedPage 话题索引 sidebar card + article tags follow active style
    const prevScrollTo = window.scrollTo;
    window.scrollTo = (() => {}) as typeof window.scrollTo;
    try {
      activeSpies.push(
        spyOn(client.feed, "get").mockResolvedValue({
          data: {
            id: 77,
            title: "画廊随想测试正文",
            content: "测试文章内容正文",
            createdAt: "2026-10-10T00:00:00Z",
            updatedAt: "2026-10-10T00:00:00Z",
            pv: 10,
            uv: 5,
            top: 0,
            user: { id: 1, username: "80hou", avatar: "" },
            hashtags: [{ id: 1, name: "Cloudflare" }],
          },
          error: null,
        } as any),
        spyOn(client.feed, "adjacent").mockResolvedValue({
          data: { previousFeed: null, nextFeed: null },
          error: null,
        } as any),
        spyOn(client.comment, "list").mockResolvedValue({ data: [], error: null } as any),
      );

      const config = new ConfigWrapper({}, defaultClientConfig);
      const feedRender = render(
        <Router ssrPath="/feed/77">
          <ClientConfigContext.Provider value={config}>
            <FeedPage id="77" TOC={() => <div />} clean={() => {}} />
          </ClientConfigContext.Provider>
        </Router>,
      );

      await waitFor(
        () => {
          expect(feedRender.container.querySelector("[data-topic-index-card='true']")).not.toBeNull();
        },
        { timeout: 5000 },
      );

      const topicCard = feedRender.container.querySelector("[data-topic-index-card='true']")!;
      const topicTags = Array.from(topicCard.querySelectorAll("button[data-tag-style]"));
      expect(topicTags.length).toBeGreaterThan(0);
      for (const tagBtn of topicTags) {
        expect(tagBtn.getAttribute("data-tag-style")).toBe("washi");
        expect(tagBtn.className).toContain("backdrop-blur-md");
      }

      await act(async () => {
        setStoredTagCloudStyle("matte");
      });

      const updatedTopicTags = Array.from(topicCard.querySelectorAll("button[data-tag-style]"));
      expect(updatedTopicTags.length).toBeGreaterThan(0);
      for (const tagBtn of updatedTopicTags) {
        expect(tagBtn.getAttribute("data-tag-style")).toBe("matte");
        expect(tagBtn.className).toContain("me-tag");
      }
    } finally {
      window.scrollTo = prevScrollTo;
    }
  }, 15000);
});
