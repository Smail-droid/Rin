import "../../test/setup";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  (globalThis as any).location = window.location;
}
if (typeof window !== "undefined") {
  (globalThis as any).Event = window.Event;
  (globalThis as any).CustomEvent = window.CustomEvent;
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

(globalThis as any).sessionStorage = createMemStorage();
(globalThis as any).localStorage = createMemStorage();

import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { ProfileContext } from "../../state/profile";
import { client } from "../../app/runtime";
import { useAppBootstrap } from "../../app/use-app-bootstrap";
import { Router } from "wouter";
import { AtelierPhotoCard, FeedsPage, clearFeedsMemoryCache } from "../feeds";
import { AtelierPhotoCard as PhotoCardsAtelierPhotoCard } from "../feeds/photo-cards";
import { TimelinePage } from "../timeline";
import { MomentsPage } from "../moments";

const activeSpies: Array<{ mockRestore: () => void }> = [];

afterEach(() => {
  cleanup();
  clearFeedsMemoryCache();
  while (activeSpies.length > 0) {
    activeSpies.pop()?.mockRestore();
  }
  try {
    sessionStorage.clear();
    localStorage.clear();
    delete (globalThis as Record<string, unknown>).__RIN_CLIENT_CONFIG__;
  } catch (err) {
    console.warn("[app] Suppressed non-fatal error:", err);
  }
});

const sampleFeed = {
  id: 42,
  title: "调优 Linux TCP 拥塞控制与队列调度",
  summary: "深入对比 BBR 与 Cubic 在高延迟高丢包链路中的吞吐表现与队列调优实战。",
  avatar: "https://example.com/cover.png#width=1200&height=800",
  createdAt: "2026-11-06T12:00:00Z",
  updatedAt: "2026-11-06T12:00:00Z",
  readingTime: 14,
  top: 1,
  draft: 0,
  hashtags: [
    { id: 1, name: "Linux" },
    { id: 2, name: "TCP" },
  ],
};

function renderCard(
  variant: "default" | "poster" | "editorial" | "compact",
  extraConfig: Record<string, unknown> = {},
  index = 0,
) {
  const config = new ConfigWrapper(
    {
      "feed.card_variant": variant,
      "ai_summary.enabled": false,
      ...extraConfig,
    },
    defaultClientConfig,
  );

  return render(
    <Router ssrPath="/">
      <ClientConfigContext.Provider value={config}>
        <AtelierPhotoCard feed={sampleFeed} index={index} />
      </ClientConfigContext.Provider>
    </Router>,
  );
}

describe("Feeds AtelierPhotoCard variants & modular exports", () => {
  it("re-exports AtelierPhotoCard, FeedsPage, and clearFeedsMemoryCache from page/feeds.tsx", () => {
    expect(AtelierPhotoCard).toBe(PhotoCardsAtelierPhotoCard);
    expect(typeof FeedsPage).toBe("function");
    expect(typeof clearFeedsMemoryCache).toBe("function");
  });

  it("renders museum-matted default gallery card with visible wall plaque title, hover lift, and natural aspect ratio", () => {
    const { container, getByText } = renderCard("default");

    const titleHeading = getByText(sampleFeed.title);
    expect(titleHeading.tagName).toBe("H2");
    expect(titleHeading.closest(".opacity-0")).toBeNull();

    const plaque = container.querySelector("[data-gallery-plaque]") as HTMLElement | null;
    expect(plaque).not.toBeNull();
    expect(plaque?.contains(titleHeading)).toBe(true);
    expect(getByText("2026年11月6日").isConnected).toBe(true);
    expect(getByText("#Linux").isConnected).toBe(true);

    const cardLink = titleHeading.closest("a") as HTMLElement | null;
    expect(cardLink?.className).toContain("hover:-translate-y-0.5");

    const coverWrapper = container.querySelector("[data-cover-frame]") as HTMLElement | null;
    expect(coverWrapper).not.toBeNull();
    expect(coverWrapper?.style.aspectRatio).toBe("1200 / 800");
  });

  it("renders Kinfolk/Monocle editorial spread with zero-padded index numeral, 16/10 thumbnail, lead, and Morandi tags", () => {
    const { container, getByText } = renderCard("editorial", { "ai_summary.enabled": false }, 0);

    const indexEl = container.querySelector("[data-editorial-index]") as HTMLElement | null;
    expect(indexEl).not.toBeNull();
    expect(indexEl?.textContent).toBe("01");
    expect(indexEl?.className).toContain("font-mono");
    expect(indexEl?.className).toContain("text-ink-muted/50");

    expect(getByText(sampleFeed.summary).isConnected).toBe(true);
    expect(getByText("#Linux").isConnected).toBe(true);
    expect(container.querySelector(".aspect-\\[16\\/10\\]")).not.toBeNull();
  });

  it("renders broadsheet compact catalog row with right-aligned Chinese tabular date and pure Morandi tags without arrow icons", () => {
    const { getByText, container } = renderCard("compact");

    const titleHeading = getByText(sampleFeed.title);
    expect(titleHeading.className).toContain("font-semibold");
    expect(getByText(sampleFeed.summary).isConnected).toBe(true);
    expect(getByText("2026年11月6日").isConnected).toBe(true);
    expect(getByText("#Linux").isConnected).toBe(true);
    expect(getByText("#TCP").isConnected).toBe(true);
    expect(container.querySelector(".ri-arrow-right-up-line")).toBeNull();
    expect(titleHeading.closest("a")?.className).toContain("hover:bg-surface/65");
  });
});

describe("Shared PageHeader & container alignment", () => {
  it("renders layout switcher, AI summary toggle, and tag manager inside FeedsPage PageHeader without the giant hidden-tags banner", async () => {
    activeSpies.push(
      spyOn(client.feed, "list").mockResolvedValue({
        data: { size: 1, data: [sampleFeed], hasNext: false },
        error: null,
      } as any),
      spyOn(client.tag, "list").mockResolvedValue({
        data: [{ id: 1, name: "Linux", feeds: 2 }],
        error: null,
      } as any),
      spyOn(client.config, "update").mockResolvedValue({ data: null, error: null } as any),
    );

    const config = new ConfigWrapper(
      {
        "feed.card_variant": "compact",
        "ai_summary.enabled": false,
        "gallery.align": "center",
        "gallery.columns": "auto",
        "gallery.homepage_tags_config": JSON.stringify({
          enabled: false,
          hiddenIds: [1],
          customOrder: [],
          limit: 0,
          palette: "pastel",
          aliases: {},
        }),
      },
      defaultClientConfig,
    );

    let configEvents = 0;
    const onConfigUpdated = () => {
      configEvents += 1;
    };
    window.addEventListener("rin:config-updated", onConfigUpdated);

    const { container, getByRole, queryByText } = render(
      <Router ssrPath="/">
        <ProfileContext.Provider value={{ id: 1, name: "80hou", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <FeedsPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    try {
      await waitFor(() => {
        expect(container.querySelector("[data-content-zone='true']")).not.toBeNull();
      });

      const main = container.querySelector("main") as HTMLElement;
      expect(main.className).toContain("max-w-[1440px]");

      const header = container.querySelector("header[data-page-header-mode='clean']") as HTMLElement;
      expect(header).not.toBeNull();
      expect(main.contains(header)).toBe(true);

      const contentZone = container.querySelector("[data-content-zone='true']") as HTMLElement;
      expect(contentZone.className).toContain("w-full");
      expect(contentZone.className).not.toContain("max-w-4xl");

      const galleryBtn = getByRole("button", { name: /画廊|variant\.gallery/ });
      const editorialBtn = getByRole("button", { name: /杂志|variant\.editorial/ });
      const layoutBtn = getByRole("button", { name: /列表|variant\.compact/ });
      const aiBtn = getByRole("button", { name: /导读:关|ai_summary\.status_off/ });
      const tagBtn = getByRole("button", { name: /标签管理/ });
      expect(header.contains(galleryBtn)).toBe(true);
      expect(header.contains(editorialBtn)).toBe(true);
      expect(header.contains(layoutBtn)).toBe(true);
      expect(layoutBtn.getAttribute("aria-pressed")).toBe("true");
      expect(header.contains(aiBtn)).toBe(true);
      expect(header.contains(tagBtn)).toBe(true);

      expect(queryByText(/首页标签已全部隐藏/)).toBeNull();
      expect(queryByText(/设置首页标签/)).toBeNull();

      await act(async () => {
        fireEvent.click(galleryBtn);
        fireEvent.click(aiBtn);
      });

      const saved = JSON.parse(sessionStorage.getItem("config") || "{}");
      expect(saved["feed.card_variant"]).toBe("default");
      expect(saved["ai_summary.enabled"]).toBe(true);
      expect(configEvents).toBeGreaterThanOrEqual(2);
    } finally {
      window.removeEventListener("rin:config-updated", onConfigUpdated);
    }
  });

  it("aligns TimelinePage and MomentsPage to GALLERY_CONTAINER_CLASS with PageHeader and removes Moments back link", async () => {
    activeSpies.push(
      spyOn(client.feed, "timeline").mockResolvedValue({
        data: [{ id: 42, title: sampleFeed.title, createdAt: sampleFeed.createdAt }],
        error: null,
      } as any),
      spyOn(client.moments, "list").mockResolvedValue({
        data: {
          size: 1,
          data: [
            {
              id: 1,
              content: "随笔测试",
              createdAt: new Date(),
              updatedAt: new Date(),
              user: { id: 1, username: "80hou", avatar: "" },
            },
          ],
          hasNext: false,
        },
        error: null,
      } as any),
    );

    const config = new ConfigWrapper({}, defaultClientConfig);

    const timelineRender = render(
      <Router ssrPath="/timeline">
        <ClientConfigContext.Provider value={config}>
          <TimelinePage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(timelineRender.container.querySelector("header[data-page-header-mode]")).not.toBeNull();
    });
    expect(timelineRender.container.querySelector("main")?.className).toContain("max-w-[1440px]");
    expect(timelineRender.getByText("CHRONICLE · 2").isConnected).toBe(true);
    const feedTab = timelineRender.getByRole("button", { name: "手记" });
    fireEvent.click(feedTab);
    expect(timelineRender.getByText("CHRONICLE · 1").isConnected).toBe(true);
    timelineRender.unmount();

    const momentsRender = render(
      <Router ssrPath="/moments">
        <ProfileContext.Provider value={{ id: 1, name: "80hou", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <MomentsPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(momentsRender.container.querySelector("header[data-page-header-mode]")).not.toBeNull();
    });
    expect(momentsRender.container.querySelector("main")?.className).toContain("max-w-[1440px]");
    expect(momentsRender.getByText("MOMENTS · 1").isConnected).toBe(true);
    expect(momentsRender.queryByText(/返回画廊|back_to_gallery/)).toBeNull();
    expect(momentsRender.getByRole("button", { name: /记录新灵感|moments\.new_moment/ }).isConnected).toBe(true);
    const expandMomentBtn = momentsRender.getByRole("button", { name: "展开动态详情" });
    fireEvent.click(expandMomentBtn);
    expect(momentsRender.getByRole("button", { name: "收起动态详情" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("renders variant-specific loading skeletons for compact, editorial, and default without gallery flash", () => {
    const pendingPromise = new Promise(() => {});
    activeSpies.push(
      spyOn(client.feed, "list").mockReturnValue(pendingPromise as any),
      spyOn(client.tag, "list").mockResolvedValue({ data: [], error: null } as any),
    );

    const compactConfig = new ConfigWrapper({ "feed.card_variant": "compact" }, defaultClientConfig);
    const compactRender = render(
      <Router ssrPath="/articles">
        <ClientConfigContext.Provider value={compactConfig}>
          <FeedsPage />
        </ClientConfigContext.Provider>
      </Router>,
    );
    const compactSkeleton = compactRender.container.querySelector("[data-skeleton-variant='compact']");
    expect(compactSkeleton).not.toBeNull();
    expect(compactSkeleton?.querySelector(".max-w-4xl.mx-auto.divide-y.divide-hairline")).not.toBeNull();
    expect(compactRender.container.querySelector("[data-skeleton-variant='default']")).toBeNull();
    compactRender.unmount();

    const editorialConfig = new ConfigWrapper({ "feed.card_variant": "editorial" }, defaultClientConfig);
    const editorialRender = render(
      <Router ssrPath="/articles">
        <ClientConfigContext.Provider value={editorialConfig}>
          <FeedsPage />
        </ClientConfigContext.Provider>
      </Router>,
    );
    const editorialSkeleton = editorialRender.container.querySelector("[data-skeleton-variant='editorial']");
    expect(editorialSkeleton).not.toBeNull();
    expect(editorialSkeleton?.querySelector(".max-w-5xl.mx-auto.divide-y.divide-hairline")).not.toBeNull();
    expect(editorialSkeleton?.querySelector(".aspect-\\[16\\/10\\]")).not.toBeNull();
    expect(editorialRender.container.querySelector("[data-skeleton-variant='default']")).toBeNull();
    editorialRender.unmount();

    const defaultConfig = new ConfigWrapper({ "feed.card_variant": "default" }, defaultClientConfig);
    const defaultRender = render(
      <Router ssrPath="/articles">
        <ClientConfigContext.Provider value={defaultConfig}>
          <FeedsPage />
        </ClientConfigContext.Provider>
      </Router>,
    );
    expect(defaultRender.container.querySelector("[data-skeleton-variant='default']")).not.toBeNull();
  });

  it("persists visitor layout overrides to localStorage & rin_visitor_overrides, uses SWR feed cache, and names deck 影集", async () => {
    activeSpies.push(
      spyOn(client.feed, "list").mockResolvedValue({
        data: { size: 1, data: [sampleFeed], hasNext: false },
        error: null,
      } as any),
      spyOn(client.tag, "list").mockResolvedValue({ data: [], error: null } as any),
    );

    const config = new ConfigWrapper({ "feed.card_variant": "default" }, defaultClientConfig);
    const firstRender = render(
      <Router ssrPath="/articles">
        <ProfileContext.Provider value={undefined}>
          <ClientConfigContext.Provider value={config}>
            <FeedsPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(firstRender.getByText(sampleFeed.title).isConnected).toBe(true);
    });
    expect(firstRender.getByText("影集").isConnected).toBe(true);
    expect(firstRender.queryByText("图库相册")).toBeNull();

    const compactBtn = firstRender.getByRole("button", { name: /列表|variant\.compact/ });
    await act(async () => {
      fireEvent.click(compactBtn);
    });

    expect(localStorage.getItem("rin_feed_card_variant")).toBe("compact");
    const visitorOverrides = JSON.parse(sessionStorage.getItem("rin_visitor_overrides") || "{}");
    expect(visitorOverrides["feed.card_variant"]).toBe("compact");

    firstRender.unmount();

    // Returning to /articles while feed.list is still pending renders cached feed immediately without skeleton flash
    activeSpies.push(spyOn(client.feed, "list").mockReturnValue(new Promise(() => {}) as any));
    const compactConfig = new ConfigWrapper({ "feed.card_variant": "compact" }, defaultClientConfig);
    const secondRender = render(
      <Router ssrPath="/articles">
        <ProfileContext.Provider value={undefined}>
          <ClientConfigContext.Provider value={compactConfig}>
            <FeedsPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    expect(secondRender.container.querySelector("[data-skeleton-variant]")).toBeNull();
    expect(secondRender.getByText(sampleFeed.title).isConnected).toBe(true);
    expect(secondRender.getByText("影集").isConnected).toBe(true);
  });

  it("assigns sequential editorial index numerals only to photo articles across interleaved notes", async () => {
    const secondFeed = { ...sampleFeed, id: 43, title: "第二篇编辑部专栏文章" };
    activeSpies.push(
      spyOn(client.feed, "list").mockResolvedValue({
        data: { size: 2, data: [sampleFeed, secondFeed], hasNext: false },
        error: null,
      } as any),
      spyOn(client.tag, "list").mockResolvedValue({ data: [], error: null } as any),
    );

    const config = new ConfigWrapper({ "feed.card_variant": "editorial" }, defaultClientConfig);
    const { container } = render(
      <Router ssrPath="/articles">
        <ClientConfigContext.Provider value={config}>
          <FeedsPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      const indices = Array.from(container.querySelectorAll("[data-editorial-index]")).map((n) => n.textContent);
      expect(indices).toEqual(["01", "02"]);
    });
  });

  it("synchronously reads initial client config from bootstrap/storage/visitor overrides without 1-frame gallery flash", async () => {
    localStorage.setItem("rin_feed_card_variant", "compact");
    sessionStorage.setItem("rin_visitor_overrides", JSON.stringify({ "feed.card_variant": "compact" }));
    (globalThis as Record<string, unknown>).__RIN_CLIENT_CONFIG__ = { "feed.card_variant": "default" };

    activeSpies.push(
      spyOn(client.user, "profile").mockResolvedValue({ data: null, error: { status: 401 } } as any),
      spyOn(client.config, "get").mockResolvedValue({
        data: { "feed.card_variant": "default" },
        error: null,
      } as any),
    );

    const seenVariants: string[] = [];
    function BootstrapProbe() {
      const { config } = useAppBootstrap();
      const variant = config.get<string>("feed.card_variant") || "unset";
      seenVariants.push(variant);
      return <span data-testid="bootstrap-variant">{variant}</span>;
    }

    const { getByTestId } = render(<BootstrapProbe />);
    expect(seenVariants[0]).toBe("compact");
    expect(getByTestId("bootstrap-variant").textContent).toBe("compact");

    await waitFor(() => {
      expect(getByTestId("bootstrap-variant").textContent).toBe("compact");
    });
    expect(seenVariants.every((v) => v === "compact")).toBe(true);
  });
});
