import "../../test/setup";
import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import { HashtagsPage } from "../hashtags";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { ProfileContext } from "../../state/profile";
import { client } from "../../app/runtime";
import { subscribeToast } from "../../utils/toast";
import ReactModal from "react-modal";

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
    i18n: {
      language: "zh-CN",
      changeLanguage: mock(),
    },
  }),
}));

mock.module("react-modal", () => ({
  default: ({ isOpen, children }: { isOpen?: boolean; children: React.ReactNode }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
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

if (typeof ReactModal?.setAppElement === "function") {
  ReactModal.setAppElement(document.body);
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

function renderHashtagsPage(isAdmin = false) {
  const config = new ConfigWrapper({}, defaultClientConfig);
  return render(
    <Router ssrPath="/hashtags">
      <ProfileContext.Provider value={isAdmin ? { id: 1, name: "admin", avatar: "", permission: true } : undefined}>
        <ClientConfigContext.Provider value={config}>
          <HashtagsPage />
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
    expect(defaultDesignLink?.style.animationDuration).toMatch(/^(4\.[2-9]|5\.[0-4])s$/);
    expect(defaultDesignLink?.style.animationDelay).toMatch(/^-/);
    expect(defaultDesignLink?.style.getPropertyValue("--tag-tilt")).toMatch(/^-?\d+(\.\d+)?deg$/);
    expect(getByText("Cloudflare").isConnected).toBe(true);

    // Single-screen full-canvas cloud wrapper locks desktop scroll (lg:overflow-hidden)
    const singleScreenCloud = container.querySelector("[data-single-screen-cloud='true']");
    expect(singleScreenCloud).not.toBeNull();
    expect(singleScreenCloud?.className).toContain("lg:overflow-hidden");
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
      expect(link.className).toContain("px-3.5");
      expect(link.className).toContain("py-1.5");
    }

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
});
