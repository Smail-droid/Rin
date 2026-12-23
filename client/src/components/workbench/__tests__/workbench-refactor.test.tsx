import "../../../test/setup";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Router } from "wouter";
import { client } from "../../../app/runtime";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../../state/config";
import { ProfileContext } from "../../../state/profile";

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
});
