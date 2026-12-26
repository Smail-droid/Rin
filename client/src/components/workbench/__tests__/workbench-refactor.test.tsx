import "../../../test/setup";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Router } from "wouter";
import { client } from "../../../app/runtime";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../../state/config";
import { ProfileContext } from "../../../state/profile";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    writable: true,
    value: window.location,
  });
}
if (typeof globalThis.requestAnimationFrame === "undefined") {
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) =>
    Number(setTimeout(() => cb(Date.now()), 0));
}
if (typeof globalThis.cancelAnimationFrame === "undefined") {
  globalThis.cancelAnimationFrame = (id: number) => clearTimeout(id);
}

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
  document.documentElement.style.cssText = "";
});

describe("Task 3 & Task 4: Modular Workbench, 5 Navigation Color Presets, and SchemaForm", () => {
  it("exports 5 structured NAVIGATION_COLOR_PRESETS and syncs live CSS variables via applyNavigationZoneColors", async () => {
    const themeMod = (await import("../../../utils/theme-color")) as Record<string, unknown>;
    const presets = themeMod.NAVIGATION_COLOR_PRESETS as Array<{
      id: string;
      name: string;
      badge?: string;
      description: string;
      swatches: string[];
      tokens: Record<string, { fg: string; activeBg: string }>;
    }>;
    const applyNav = themeMod.applyNavigationZoneColors as (cfg: {
      enabled: boolean;
      presetId: string;
      customTokens?: Record<string, { fg: string; activeBg: string }>;
    }) => void;

    expect(Array.isArray(presets)).toBe(true);
    expect(presets.length).toBe(5);
    expect(presets.map((p) => p.name)).toEqual([
      "默认生态",
      "莫兰迪柔光",
      "macOS 虹彩",
      "极简同色系",
      "赛博霓虹",
    ]);

    const prism = presets.find((p) => p.name === "macOS 虹彩");
    expect(prism?.badge).toBe("当前");
    expect(prism?.swatches.length).toBe(4);
    expect(prism?.tokens.browse.fg.toUpperCase()).toBe("#007AFF");
    expect(prism?.tokens.browse.activeBg.toUpperCase()).toBe("#0066D6");

    applyNav({ enabled: true, presetId: prism!.id });
    expect(document.documentElement.style.getPropertyValue("--rin-nav-zone-browse-fg")).toBe("#007AFF");
    expect(document.documentElement.style.getPropertyValue("--rin-nav-zone-browse-bg")).toBe("#0066D6");
    expect(document.documentElement.style.getPropertyValue("--rin-nav-zone-social-fg")).toBe("#F97316");

    applyNav({ enabled: false, presetId: prism!.id });
    expect(document.documentElement.style.getPropertyValue("--rin-nav-zone-browse-fg")).toBe("");
  });

  it("SchemaForm validates url, number range, and json fields and collapses low-frequency groups by default", async () => {
    const schemaMod = await import("../schema-form");
    const { SchemaForm, validateSchemaForm } = schemaMod;

    const groups: import("../schema-form").FormGroupSchema[] = [
      {
        id: "basic",
        title: "基础信息",
        defaultOpen: true,
        layout: "2-col",
        fields: [
          { key: "siteUrl", label: "站点链接", type: "url" },
          { key: "pageSize", label: "每页数量", type: "number", min: 1, max: 100 },
        ],
      },
      {
        id: "advanced",
        title: "高级集成",
        defaultOpen: false,
        layout: "1-col",
        fields: [{ key: "headers", label: "自定义请求头 JSON", type: "json" }],
      },
    ];

    const invalidErrors = validateSchemaForm(groups, {
      siteUrl: "javascript:alert(1)",
      pageSize: 500,
      headers: "{bad json",
    });
    expect(invalidErrors.siteUrl).toBeTruthy();
    expect(invalidErrors.pageSize).toBeTruthy();
    expect(invalidErrors.headers).toBeTruthy();

    const validErrors = validateSchemaForm(groups, {
      siteUrl: "https://example.com",
      pageSize: 12,
      headers: '{"Authorization":"Bearer 123"}',
    });
    expect(Object.keys(validErrors).length).toBe(0);

    const onChange = mock();
    const { container, getByText } = render(
      <SchemaForm
        groups={groups}
        values={{ siteUrl: "bad-url", pageSize: 500, headers: "{oops" }}
        errors={invalidErrors}
        onChange={onChange}
      />
    );

    expect(getByText("基础信息")).toBeDefined();
    const detailsEl = container.querySelector("details[data-schema-group='advanced']") as HTMLDetailsElement | null;
    expect(detailsEl).not.toBeNull();
    expect(detailsEl?.open).toBe(false);
    expect(container.querySelector("[data-field-error='siteUrl']")?.textContent).toBeTruthy();
  });

  it("keeps workbench-modal.tsx shell modular (<= 450 lines) and renders 5 nav presets + progressive site config disclosure", async () => {
    const shellPath = resolve(import.meta.dir, "../workbench-modal.tsx");
    const shellLines = readFileSync(shellPath, "utf8").split(/\r?\n/).length;
    expect(shellLines).toBeLessThanOrEqual(450);

    activeSpies.push(
      spyOn(client.config, "getAll").mockResolvedValue({
        data: {
          clientConfig: { "site.name": "画廊随想", "footer.by_text": "80hou" },
          serverConfig: { webhook_url: "" },
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getAll>>)
    );

    const { WorkbenchModal } = await import("../workbench-modal");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { getByText, queryByLabelText, getByRole } = render(
      <Router ssrPath="/">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <WorkbenchModal open onClose={mock()} initialSection="appearance" />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>
    );

    // 5 navigation color preset cards visible in appearance section
    expect(getByText("默认生态")).toBeDefined();
    expect(getByText("莫兰迪柔光")).toBeDefined();
    expect(getByText("macOS 虹彩")).toBeDefined();
    expect(getByText("极简同色系")).toBeDefined();
    expect(getByText("赛博霓虹")).toBeDefined();
    expect(getByText("恢复默认配色")).toBeDefined();

    // Custom orb URL hidden until "自定义图" is selected
    expect(queryByLabelText("自定义图片 URL")).toBeNull();
    fireEvent.click(getByRole("button", { name: /自定义图/ }));
    expect(queryByLabelText("自定义图片 URL")).not.toBeNull();

    // Switch to 站点配置 and verify progressive <details> disclosure for WordPress & Webhook
    fireEvent.click(getByRole("button", { name: /站点配置/ }));
    await waitFor(() => {
      expect(getByText("页脚署名与核心开关")).toBeDefined();
    });
    const wpDetails = document.querySelector("details[data-site-disclosure='wordpress']") as HTMLDetailsElement | null;
    const webhookDetails = document.querySelector("details[data-site-disclosure='webhook']") as HTMLDetailsElement | null;
    expect(wpDetails?.open).toBe(false);
    expect(webhookDetails?.open).toBe(false);
  });

  it("allows same-origin /api/blob/... paths for site.avatar and pageHeaderBannerUrl while keeping webhook_url strict http(s)", async () => {
    const schemaMod = await import("../schema-form");
    const siteMod = await import("../sections/site-settings-section");
    const { SchemaForm, validateSchemaForm } = schemaMod;
    const { SITE_BASIC_GROUPS, SITE_HEADER_BANNER_GROUPS, SITE_WEBHOOK_GROUPS } = siteMod;

    const okBasicErrors = validateSchemaForm(SITE_BASIC_GROUPS, {
      "site.name": "画廊随想",
      "site.page_size": 5,
      "site.avatar": "/api/blob/images/09c03d09f6e46ddadff68d32d6f1991f724abfcc.png",
    });
    expect(okBasicErrors).toEqual({});

    const okBannerErrors = validateSchemaForm(SITE_HEADER_BANNER_GROUPS, {
      "site.page_header_banner_url": "/api/blob/images/banner.webp",
    });
    expect(okBannerErrors).toEqual({});

    const badProtocolErrors = validateSchemaForm(SITE_BASIC_GROUPS, {
      "site.name": "画廊随想",
      "site.page_size": 5,
      "site.avatar": "javascript:alert(1)",
    });
    expect(badProtocolErrors["site.avatar"]).toBeTruthy();

    const strictWebhookErrors = validateSchemaForm(SITE_WEBHOOK_GROUPS, {
      webhook_url: "/api/webhook",
    });
    expect(strictWebhookErrors.webhook_url).toBe("请输入有效的 http:// 或 https:// 链接");

    const { container } = render(
      <SchemaForm
        groups={SITE_BASIC_GROUPS}
        values={{
          "site.name": "画廊随想",
          "site.page_size": 5,
          "site.avatar": "/api/blob/images/09c03d09f6e46ddadff68d32d6f1991f724abfcc.png",
        }}
        onChange={mock()}
      />
    );
    const avatarInput = container.querySelector("input[name='site.avatar']") as HTMLInputElement | null;
    expect(avatarInput).not.toBeNull();
    expect(avatarInput?.type).toBe("text");
  });

  it("uses blog-native sidebar labels, unifies save buttons in Workbench, and restores all legacy backend feature toggles", async () => {
    activeSpies.push(
      spyOn(client.config, "getAll").mockResolvedValue({
        data: {
          clientConfig: {
            "site.name": "画廊随想",
            "footer.by_text": "80hou",
            "comment.enabled": true,
            "counter.enabled": true,
            friend_apply_enable: true,
          },
          serverConfig: {
            webhook_url: "",
            friend_apply_auto_accept: false,
            friend_crontab: true,
          },
        },
      } as unknown as Awaited<ReturnType<typeof client.config.getAll>>)
    );

    const { WorkbenchModal } = await import("../workbench-modal");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { getByText, getByRole, queryByText, queryByRole } = render(
      <Router ssrPath="/">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <WorkbenchModal open onClose={mock()} initialSection="appearance" />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>
    );

    // 1. Forum-unrelated 4-zone labels are gone; blog sidebar wording used instead
    expect(getByText("侧边栏分类配色预设")).toBeDefined();
    expect(queryByText("左侧导航四分区配色预设")).toBeNull();
    expect(queryByText(/浏览区|消息区|版块区|站务区/)).toBeNull();

    // 2. 站点配置 unifies Save under sticky footer (no duplicate 保存站点配置 button) and exposes legacy toggles
    fireEvent.click(getByRole("button", { name: /站点配置/ }));
    await waitFor(() => {
      expect(getByText("页脚署名与核心开关")).toBeDefined();
    });
    expect(queryByRole("button", { name: /保存站点配置/ })).toBeNull();
    expect(getByText("开启文章评论")).toBeDefined();
    expect(getByText("文章阅读统计")).toBeDefined();
    expect(getByText("开放友链申请")).toBeDefined();
    expect(getByText("友链定期巡检")).toBeDefined();

    // 3. 网盘挂载 unifies Save under sticky footer (no duplicate 保存网盘配置 button)
    fireEvent.click(getByRole("button", { name: /网盘挂载/ }));
    await waitFor(() => {
      expect(getByText("OpenList 边缘存储挂载")).toBeDefined();
    });
    expect(queryByRole("button", { name: /保存网盘配置/ })).toBeNull();
    expect(document.querySelector("footer")).not.toBeNull();
  });

  it("uses text+url inputMode for partition skin paths and groups all 9 site switches cleanly", async () => {
    activeSpies.push(
      spyOn(client.config, "getAll").mockResolvedValue({
        data: {
          clientConfig: { "site.name": "画廊随想", "footer.by_text": "80hou" },
          serverConfig: { webhook_url: "" },
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getAll>>)
    );

    const { WorkbenchModal } = await import("../workbench-modal");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { getByLabelText, getByText, getByRole } = render(
      <Router ssrPath="/">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <WorkbenchModal open onClose={mock()} initialSection="skin" />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>
    );

    const sidebarUrlInput = getByLabelText("侧边栏背景图 URL") as HTMLInputElement;
    const mainUrlInput = getByLabelText("主画布背景图 URL") as HTMLInputElement;
    expect(sidebarUrlInput.type).toBe("text");
    expect(sidebarUrlInput.getAttribute("inputmode")).toBe("url");
    expect(mainUrlInput.type).toBe("text");
    expect(mainUrlInput.getAttribute("inputmode")).toBe("url");

    fireEvent.change(sidebarUrlInput, { target: { value: "/api/blob/images/skin.webp" } });
    expect(sidebarUrlInput.value).toBe("/api/blob/images/skin.webp");

    // Verify 站点配置 sub-groups and all 9 feature toggles + closed header disclosure
    fireEvent.click(getByRole("button", { name: /站点配置/ }));
    await waitFor(() => {
      expect(getByText("核心服务与缓存")).toBeDefined();
    });
    expect(getByText("互动评论与友邻")).toBeDefined();
    expect(getByText("开启原生 RSS 订阅源")).toBeDefined();
    expect(getByText("开放访客登录")).toBeDefined();
    expect(getByText("发布时自动生成 AI 导读")).toBeDefined();
    expect(getByText("开启边缘页面渲染缓存")).toBeDefined();
    expect(getByText("友链申请自动通过")).toBeDefined();

    const headerDetails = document.querySelector(
      "details[data-site-disclosure='header-mode']"
    ) as HTMLDetailsElement | null;
    expect(headerDetails).not.toBeNull();
    expect(headerDetails?.open).toBe(false);
  });

  it("stacks AdminOpsHubPage vertically inside Workbench (flex-col, no lg:grid-cols-2) and keeps action buttons nowrap", async () => {
    activeSpies.push(
      spyOn(client.config, "getHealth").mockResolvedValue({
        data: {
          generatedAt: "2026-12-23T12:00:00Z",
          summary: { success: 1, warning: 1, danger: 0 },
          items: [
            {
              id: "ai_summary",
              title: { key: "AI 导读探针" },
              status: "warning",
              configured: false,
              impact: { key: "impact" },
              summary: { key: "尚未配置 AI API Key" },
            },
            {
              id: "r2_storage",
              title: { key: "R2 图床存储" },
              status: "success",
              configured: true,
              impact: { key: "impact" },
              summary: { key: "已就绪" },
            },
          ],
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getHealth>>),
      spyOn(client.config, "getCompatTasks").mockResolvedValue({
        data: {
          generatedAt: "2026-12-23T12:00:00Z",
          aiSummary: { enabled: true, queueConfigured: true, eligible: 3, forceEligible: 5 },
          blurhash: { eligible: 2 },
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getCompatTasks>>),
      spyOn(client.config, "getSeoStatus").mockResolvedValue({
        data: {
          baseUrl: "https://gallery.example.com",
          isPublicHost: true,
          sitemapUrl: "https://gallery.example.com/sitemap.xml",
          robotsUrl: "https://gallery.example.com/robots.txt",
          rssUrl: "https://gallery.example.com/rss.xml",
          indexableCount: 42,
          indexnowKey: "0123456789abcdef0123456789abcdef",
          indexnowKeyUrl: "https://gallery.example.com/0123456789abcdef0123456789abcdef.txt",
          autoPushEnabled: true,
          baiduSite: "https://gallery.example.com",
          baiduTokenConfigured: false,
          lastPush: null,
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getSeoStatus>>)
    );

    const { AdminOpsHubPage } = await import("../../../page/admin-ops");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { container, getByRole, getByText } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <AdminOpsHubPage embeddedInWorkbench />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByText("AI 导读探针")).toBeDefined();
    });

    const opsLayout = container.querySelector("[data-ops-layout='vertical']") as HTMLElement | null;
    expect(opsLayout).not.toBeNull();
    expect(opsLayout?.className).toContain("flex-col");
    expect(opsLayout?.className).not.toContain("lg:grid-cols-2");
    expect(opsLayout?.className).not.toContain("2xl:grid-cols-2");

    // Both panels sit sequentially in vertical layout
    const headings = Array.from(opsLayout?.querySelectorAll("h3") ?? []).map((el) => el.textContent);
    expect(headings[0]).toContain("系统健康与运行环境诊断");
    expect(headings[1]).toContain("增量补偿与离线数据回填控制台");

    // Action buttons stay single-line via whitespace-nowrap
    for (const label of ["复制 Sitemap", "前往", "增量回填", "重刷", "执行生成"]) {
      const btn = getByRole("button", { name: new RegExp(label) });
      expect(btn.className).toContain("whitespace-nowrap");
    }

    // External SEO links stay single-line too
    for (const label of ["Google", "Bing", "百度"]) {
      const link = getByRole("link", { name: new RegExp(label) });
      expect(link.className).toContain("whitespace-nowrap");
    }

    // Dispatches Workbench navigation for unconfigured AI item
    let receivedSection: string | undefined;
    const onOpenWorkbench = (e: Event) => {
      receivedSection = (e as CustomEvent<{ section?: string }>).detail?.section;
    };
    window.addEventListener("rin:open-workbench", onOpenWorkbench);
    try {
      fireEvent.click(getByRole("button", { name: /前往/ }));
      expect(receivedSection).toBe("ai");
    } finally {
      window.removeEventListener("rin:open-workbench", onOpenWorkbench);
    }
  });

  it("AdminOpsSection switches cleanly between 健康与 SEO and 任务队列 and renders QueueStatusPage with balanced embedded grid", async () => {
    activeSpies.push(
      spyOn(client.config, "getHealth").mockResolvedValue({
        data: {
          generatedAt: "2026-12-23T12:00:00Z",
          summary: { success: 1, warning: 0, danger: 0 },
          items: [],
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getHealth>>),
      spyOn(client.config, "getCompatTasks").mockResolvedValue({
        data: {
          generatedAt: "2026-12-23T12:00:00Z",
          aiSummary: { enabled: true, queueConfigured: true, eligible: 0, forceEligible: 0 },
          blurhash: { eligible: 0 },
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getCompatTasks>>),
      spyOn(client.config, "getQueueStatus").mockResolvedValue({
        data: {
          queueConfigured: true,
          generatedAt: "2026-12-23T12:00:00Z",
          summary: { idle: 0, pending: 1, processing: 1, completed: 2, failed: 1 },
          items: [
            {
              id: 101,
              title: "测试队列文章",
              aiSummaryStatus: "failed",
              aiSummaryError: "upstream timeout",
              updatedAt: "2026-12-23T12:00:00Z",
              createdAt: "2026-12-23T11:00:00Z",
            },
          ],
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getQueueStatus>>),
      spyOn(client.config, "getSeoStatus").mockResolvedValue({
        data: {
          baseUrl: "https://gallery.example.com",
          isPublicHost: true,
          sitemapUrl: "https://gallery.example.com/sitemap.xml",
          robotsUrl: "https://gallery.example.com/robots.txt",
          rssUrl: "https://gallery.example.com/rss.xml",
          indexableCount: 42,
          indexnowKey: "0123456789abcdef0123456789abcdef",
          indexnowKeyUrl: "https://gallery.example.com/0123456789abcdef0123456789abcdef.txt",
          autoPushEnabled: true,
          baiduSite: "https://gallery.example.com",
          baiduTokenConfigured: false,
          lastPush: null,
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getSeoStatus>>)
    );

    const { AdminOpsSection } = await import("../sections/admin-embedded-sections");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const onChangeSubTab = mock();

    const {
      container,
      getByRole,
      getByText,
      rerender,
    } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <AdminOpsSection opsSubTab="health" onChangeOpsSubTab={onChangeSubTab} />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByText("SEO 引擎与全网收录广播")).toBeDefined();
    });

    const healthTabBtn = getByRole("button", { name: /健康与 SEO/ });
    const queueTabBtn = getByRole("button", { name: /任务队列/ });
    expect(healthTabBtn.className).toContain("whitespace-nowrap");
    expect(queueTabBtn.className).toContain("whitespace-nowrap");

    fireEvent.click(queueTabBtn);
    expect(onChangeSubTab).toHaveBeenCalledWith("queue");

    rerender(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <AdminOpsSection opsSubTab="queue" onChangeOpsSubTab={onChangeSubTab} />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByText("测试队列文章")).toBeDefined();
    });

    const kpiGrid = container.querySelector("[data-queue-kpi-grid='embedded']") as HTMLElement | null;
    expect(kpiGrid).not.toBeNull();
    expect(kpiGrid?.className).toContain("grid-cols-2");
    expect(kpiGrid?.className).toContain("sm:grid-cols-6");
    expect(kpiGrid?.className).not.toContain("xl:grid-cols-5");

    const retryBtn = getByRole("button", { name: /重试/ });
    expect(retryBtn.className).toContain("whitespace-nowrap");

    const statusBadge = getByText("失败");
    expect(statusBadge.className).toContain("whitespace-nowrap");

    const pipelineLabel = getByText("AI 导读摘要");
    expect(pipelineLabel.parentElement?.className).toContain("whitespace-nowrap");

    let workbenchSection: string | undefined;
    const onOpenWorkbench = (e: Event) => {
      workbenchSection = (e as CustomEvent<{ section?: string }>).detail?.section;
    };
    window.addEventListener("rin:open-workbench", onOpenWorkbench);
    try {
      fireEvent.click(getByRole("button", { name: /前往「内容总览」/ }));
      expect(workbenchSection).toBe("dashboard");
    } finally {
      window.removeEventListener("rin:open-workbench", onOpenWorkbench);
    }
  });

  it("AdminOpsHubPage supports toggling SEO auto-push, immediate multi-engine push, and saving Baidu token", async () => {
    const pushSpy = spyOn(client.config, "pushSeoUrls").mockResolvedValue({
      data: {
        success: true,
        summary: {
          timestamp: "2026-12-24T12:00:00Z",
          trigger: "manual",
          mode: "all",
          baseUrl: "https://gallery.example.com",
          urlCount: 42,
          sampleUrls: ["https://gallery.example.com"],
          engines: {
            indexnow: { engine: "indexnow", label: "Bing / IndexNow", ok: true, status: 202, message: "已送达 IndexNow（42 条）" },
            websub: { engine: "websub", label: "Google WebSub", ok: true, status: 204, message: "已向 Google WebSub 枢纽广播" },
            baidu: { engine: "baidu", label: "百度搜索", ok: true, status: 200, remain: 99, message: "成功推送 42 条，今日剩余配额 99" },
          },
        },
      },
      error: null,
    } as unknown as Awaited<ReturnType<typeof client.config.pushSeoUrls>>);

    const updateSeoSpy = spyOn(client.config, "updateSeoConfig").mockResolvedValue({
      data: {
        baseUrl: "https://gallery.example.com",
        isPublicHost: true,
        sitemapUrl: "https://gallery.example.com/sitemap.xml",
        robotsUrl: "https://gallery.example.com/robots.txt",
        rssUrl: "https://gallery.example.com/rss.xml",
        indexableCount: 42,
        indexnowKey: "0123456789abcdef0123456789abcdef",
        indexnowKeyUrl: "https://gallery.example.com/0123456789abcdef0123456789abcdef.txt",
        autoPushEnabled: false,
        baiduSite: "https://gallery.example.com",
        baiduTokenConfigured: true,
        lastPush: null,
      },
      error: null,
    } as unknown as Awaited<ReturnType<typeof client.config.updateSeoConfig>>);

    activeSpies.push(
      spyOn(client.config, "getHealth").mockResolvedValue({
        data: { generatedAt: "2026-12-24T12:00:00Z", summary: { success: 1, warning: 0, danger: 0 }, items: [] },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getHealth>>),
      spyOn(client.config, "getCompatTasks").mockResolvedValue({
        data: { generatedAt: "2026-12-24T12:00:00Z", aiSummary: { enabled: true, queueConfigured: true, eligible: 0, forceEligible: 0 }, blurhash: { eligible: 0 } },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getCompatTasks>>),
      spyOn(client.config, "getSeoStatus").mockResolvedValue({
        data: {
          baseUrl: "https://gallery.example.com",
          isPublicHost: true,
          sitemapUrl: "https://gallery.example.com/sitemap.xml",
          robotsUrl: "https://gallery.example.com/robots.txt",
          rssUrl: "https://gallery.example.com/rss.xml",
          indexableCount: 42,
          indexnowKey: "0123456789abcdef0123456789abcdef",
          indexnowKeyUrl: "https://gallery.example.com/0123456789abcdef0123456789abcdef.txt",
          autoPushEnabled: true,
          baiduSite: "https://gallery.example.com",
          baiduTokenConfigured: false,
          lastPush: null,
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getSeoStatus>>),
      pushSpy,
      updateSeoSpy,
    );

    const { AdminOpsHubPage } = await import("../../../page/admin-ops");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { getByLabelText, getByRole, getByText } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <AdminOpsHubPage embeddedInWorkbench />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByText("42 URL")).toBeDefined();
    });

    fireEvent.click(getByRole("button", { name: /立即推送全站/ }));
    await waitFor(() => {
      expect(pushSpy).toHaveBeenCalledWith({ mode: "all" });
      expect(getByText("已送达 IndexNow（42 条）")).toBeDefined();
    });

    fireEvent.click(getByLabelText("发布文章时自动推送搜索引擎"));
    await waitFor(() => {
      expect(updateSeoSpy).toHaveBeenCalledWith({ autoPushEnabled: false });
    });

    const tokenInput = getByLabelText("百度推送 Token") as HTMLInputElement;
    expect(tokenInput.type).toBe("text");
    expect(tokenInput.getAttribute("autocomplete")).toBe("off");
    expect(tokenInput.getAttribute("data-lpignore")).toBe("true");
    fireEvent.change(tokenInput, { target: { value: "token_baidu_123456" } });
    fireEvent.click(getByRole("button", { name: "保存配置" }));
    await waitFor(() => {
      expect(updateSeoSpy).toHaveBeenCalledWith({
        baiduSite: "https://gallery.example.com",
        baiduToken: "token_baidu_123456",
      });
    });
  });

  it("AdminOpsHubPage runs SEO endpoint diagnostics and renders Bing 429 browser direct ping fallback without autofilling empty Baidu fields", async () => {
    const diagnoseSpy = spyOn(client.config, "diagnoseSeoEndpoints").mockResolvedValue({
      data: {
        checkedAt: "2026-12-24T12:10:00Z",
        baseUrl: "https://gallery.example.com",
        frontendUrlConfigured: true,
        hostMatchesFrontendUrl: true,
        indexnowCooldownUntil: "2026-12-24T12:20:00Z",
        checks: [
          {
            id: "frontend_url",
            label: "规范域名与环境变量",
            ok: true,
            status: "pass",
            detail: "FRONTEND_URL 已对齐当前公网 HTTPS 源站 (https://gallery.example.com)",
          },
          {
            id: "indexnow_key",
            label: "IndexNow 密钥文件路由",
            ok: false,
            status: "warn",
            detail: "当前 Cloudflare 出口处于 429 冷却期，可先用本机直 Ping",
          },
        ],
        gscHints: ["检查 Cloudflare 机器人对抗设置是否误拦截 Googlebot。"],
      },
      error: null,
    } as unknown as Awaited<ReturnType<typeof client.config.diagnoseSeoEndpoints>>);

    activeSpies.push(
      spyOn(client.config, "getHealth").mockResolvedValue({
        data: { generatedAt: "2026-12-24T12:00:00Z", summary: { success: 1, warning: 0, danger: 0 }, items: [] },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getHealth>>),
      spyOn(client.config, "getCompatTasks").mockResolvedValue({
        data: { generatedAt: "2026-12-24T12:00:00Z", aiSummary: { enabled: true, queueConfigured: true, eligible: 0, forceEligible: 0 }, blurhash: { eligible: 0 } },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getCompatTasks>>),
      spyOn(client.config, "getSeoStatus").mockResolvedValue({
        data: {
          baseUrl: "https://gallery.example.com",
          isPublicHost: true,
          sitemapUrl: "https://gallery.example.com/sitemap.xml",
          robotsUrl: "https://gallery.example.com/robots.txt",
          rssUrl: "https://gallery.example.com/rss.xml",
          indexableCount: 139,
          indexnowKey: "0123456789abcdef0123456789abcdef",
          indexnowKeyUrl: "https://gallery.example.com/0123456789abcdef0123456789abcdef.txt",
          autoPushEnabled: true,
          baiduSite: "",
          baiduTokenConfigured: false,
          indexnowCooldownUntil: "2026-12-24T12:20:00Z",
          directBingPingUrl: "https://www.bing.com/indexnow?url=https%3A%2F%2Fgallery.example.com&key=0123456789abcdef0123456789abcdef",
          lastPush: {
            timestamp: "2026-12-24T12:05:00Z",
            trigger: "manual",
            mode: "all",
            baseUrl: "https://gallery.example.com",
            urlCount: 139,
            sampleUrls: ["https://gallery.example.com"],
            engines: {
              indexnow: {
                engine: "indexnow",
                label: "Bing / IndexNow",
                ok: false,
                status: 429,
                fallbackUrl: "https://www.bing.com/indexnow?url=https%3A%2F%2Fgallery.example.com&key=0123456789abcdef0123456789abcdef",
                message: "Cloudflare 共享出口 IP 触发 IndexNow/Bing 限流 (429)",
              },
              websub: { engine: "websub", label: "Google WebSub", ok: true, status: 204, message: "已广播" },
              baidu: { engine: "baidu", label: "百度搜索", ok: false, skipped: true, status: 0, message: "未配置百度推送 Token（可选）" },
            },
          },
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getSeoStatus>>),
      diagnoseSpy,
    );

    const { AdminOpsHubPage } = await import("../../../page/admin-ops");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { getByLabelText, getByRole, getByText } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <AdminOpsHubPage embeddedInWorkbench />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByText("限流 429")).toBeDefined();
    });

    const baiduSiteInput = getByLabelText("百度站长站点域名") as HTMLInputElement;
    expect(baiduSiteInput.value).toBe("");
    const directPingLink = getByRole("link", { name: /本机直 Ping Bing/ });
    expect(directPingLink.getAttribute("href")).toContain("https://www.bing.com/indexnow?");

    fireEvent.click(getByRole("button", { name: /收录体检/ }));
    await waitFor(() => {
      expect(diagnoseSpy).toHaveBeenCalledTimes(1);
      expect(getByText("爬虫入口与规范域名体检")).toBeDefined();
      expect(getByText(/检查 Cloudflare 机器人对抗设置是否误拦截 Googlebot/)).toBeDefined();
    });
  });

  it("allows saving canonicalUrl directly inside SEO diagnostics panel when env FRONTEND_URL is not configured", async () => {
    const updateSeoSpy = spyOn(client.config, "updateSeoConfig").mockResolvedValue({
      data: {
        baseUrl: "https://blog.170705.xyz",
        canonicalUrl: "https://blog.170705.xyz",
        frontendUrlConfigured: true,
        frontendUrlEnvConfigured: false,
        isPublicHost: true,
        sitemapUrl: "https://blog.170705.xyz/sitemap.xml",
        robotsUrl: "https://blog.170705.xyz/robots.txt",
        rssUrl: "https://blog.170705.xyz/rss.xml",
        indexableCount: 42,
        indexnowKey: "0123456789abcdef0123456789abcdef",
        indexnowKeyUrl: "https://blog.170705.xyz/0123456789abcdef0123456789abcdef.txt",
        autoPushEnabled: true,
        baiduSite: "",
        baiduTokenConfigured: false,
        lastPush: null,
      },
      error: null,
    } as unknown as Awaited<ReturnType<typeof client.config.updateSeoConfig>>);

    activeSpies.push(
      updateSeoSpy,
      spyOn(client.config, "getHealth").mockResolvedValue({
        data: { generatedAt: "2026-12-24T12:00:00Z", summary: { success: 1, warning: 0, danger: 0 }, items: [] },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getHealth>>),
      spyOn(client.config, "getCompatTasks").mockResolvedValue({
        data: { generatedAt: "2026-12-24T12:00:00Z", aiSummary: { enabled: true, queueConfigured: true, eligible: 0, forceEligible: 0 }, blurhash: { eligible: 0 } },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getCompatTasks>>),
      spyOn(client.config, "getSeoStatus").mockResolvedValue({
        data: {
          baseUrl: "https://blog.170705.xyz",
          canonicalUrl: "",
          frontendUrlConfigured: false,
          frontendUrlEnvConfigured: false,
          isPublicHost: true,
          sitemapUrl: "https://blog.170705.xyz/sitemap.xml",
          robotsUrl: "https://blog.170705.xyz/robots.txt",
          rssUrl: "https://blog.170705.xyz/rss.xml",
          indexableCount: 42,
          indexnowKey: "0123456789abcdef0123456789abcdef",
          indexnowKeyUrl: "https://blog.170705.xyz/0123456789abcdef0123456789abcdef.txt",
          autoPushEnabled: true,
          baiduSite: "",
          baiduTokenConfigured: false,
          lastPush: null,
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.getSeoStatus>>),
      spyOn(client.config, "diagnoseSeoEndpoints").mockResolvedValue({
        data: {
          checkedAt: "2026-12-24T12:10:00Z",
          baseUrl: "https://blog.170705.xyz",
          frontendUrlConfigured: false,
          hostMatchesFrontendUrl: true,
          indexnowCooldownUntil: null,
          checks: [
            {
              id: "frontend_url",
              label: "规范域名与环境变量",
              ok: false,
              status: "warn",
              detail: "未显式配置 FRONTEND_URL 或规范域名（当前回退为 https://blog.170705.xyz）",
            },
          ],
          gscHints: [],
        },
        error: null,
      } as unknown as Awaited<ReturnType<typeof client.config.diagnoseSeoEndpoints>>),
    );

    const { AdminOpsHubPage } = await import("../../../page/admin-ops");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { getByLabelText, getByRole, getByText } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <AdminOpsHubPage embeddedInWorkbench />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByText("42 URL")).toBeDefined();
    });

    fireEvent.click(getByRole("button", { name: /收录体检/ }));
    await waitFor(() => {
      expect(getByLabelText("规范站点域名")).toBeDefined();
    });

    fireEvent.change(getByLabelText("规范站点域名"), {
      target: { value: "https://blog.170705.xyz" },
    });
    fireEvent.click(getByRole("button", { name: "保存域名" }));

    await waitFor(() => {
      expect(updateSeoSpy).toHaveBeenCalledWith({
        canonicalUrl: "https://blog.170705.xyz",
      });
    });
  });

  it("does not overwrite ai_summary.enabled when saving unrelated site/appearance settings, but saves it when explicitly toggled in Workbench", async () => {
    const updateCalls: Array<{ type: string; body: Record<string, unknown> }> = [];
    activeSpies.push(
      spyOn(client.config, "getAll").mockResolvedValue({
        data: {
          clientConfig: { "site.name": "画廊随想" },
          serverConfig: {
            webhook_url: "https://hooks.example.com/rin",
            "ai_summary.enabled": "false",
          },
        },
      } as unknown as Awaited<ReturnType<typeof client.config.getAll>>),
      spyOn(client.config, "update").mockImplementation(async (type, body) => {
        updateCalls.push({ type, body });
        return { data: undefined };
      }),
    );

    const { WorkbenchModal } = await import("../workbench-modal");
    const config = new ConfigWrapper(
      { "site.name": "画廊随想", "ai_summary.enabled": false },
      defaultClientConfig,
    );
    const { getByRole } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <ProfileContext.Provider value={{ id: 1, name: "Admin", avatar: "", permission: true }}>
            <WorkbenchModal open initialSection="site" onClose={() => {}} />
          </ProfileContext.Provider>
        </ClientConfigContext.Provider>
      </Router>,
    );

    // Wait for Site tab server config hydration (serverConfigLoaded = true)
    const aiSummarySwitch = await waitFor(() =>
      getByRole("switch", { name: "发布时自动生成 AI 导读" }),
    );
    expect(aiSummarySwitch.getAttribute("aria-checked")).toBe("false");

    // 1. Save without touching ai_summary.enabled -> neither client nor server update sends ai_summary.enabled
    fireEvent.click(getByRole("button", { name: /保存到全站/ }));
    await waitFor(() => {
      expect(updateCalls.some((c) => c.type === "server")).toBe(true);
    });
    const firstClientCall = updateCalls.find((c) => c.type === "client");
    const firstServerCall = updateCalls.find((c) => c.type === "server");
    expect(firstClientCall?.body["ai_summary.enabled"]).toBeUndefined();
    expect(firstServerCall?.body["ai_summary.enabled"]).toBeUndefined();

    // 2. Explicitly toggle ai_summary.enabled -> server payload sends "ai_summary.enabled": "true"
    updateCalls.length = 0;
    fireEvent.click(aiSummarySwitch);
    fireEvent.click(getByRole("button", { name: /保存到全站/ }));
    await waitFor(() => {
      expect(updateCalls.some((c) => c.type === "server")).toBe(true);
    });
    const secondServerCall = updateCalls.find((c) => c.type === "server");
    expect(secondServerCall?.body["ai_summary.enabled"]).toBe("true");
  });
});
