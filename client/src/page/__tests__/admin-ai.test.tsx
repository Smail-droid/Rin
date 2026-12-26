import "../../test/setup";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Router } from "wouter";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  (globalThis as any).location = window.location;
}
if (typeof (globalThis as any).HTMLCollection === "undefined" && typeof window !== "undefined") {
  (globalThis as any).HTMLCollection = (window as any).HTMLCollection;
}
if (typeof (globalThis as any).NodeList === "undefined" && typeof window !== "undefined") {
  (globalThis as any).NodeList = (window as any).NodeList;
}
if (typeof globalThis.requestAnimationFrame === "undefined") {
  (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0);
}
if (typeof globalThis.cancelAnimationFrame === "undefined") {
  (globalThis as any).cancelAnimationFrame = (id: any) => clearTimeout(id);
}

const { client } = await import("../../app/runtime");
const { ADMIN_NAV_ITEMS } = await import("../../components/admin-layout");
const { WritingAICopilotDrawer } = await import("../../components/writing-ai-copilot-drawer");
const { ClientConfigContext, ConfigWrapper, defaultClientConfig } = await import("../../state/config");
const { AdminAIPage } = await import("../admin-ai");
const { AISummarySettings } = await import("../settings-ai");

const memStorage: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => memStorage[k] ?? null,
  setItem: (k: string, v: string) => {
    memStorage[k] = String(v);
  },
  removeItem: (k: string) => {
    delete memStorage[k];
  },
  clear: () => {
    Object.keys(memStorage).forEach((k) => delete memStorage[k]);
  },
};

const origConfigMethods = {
  getAll: client.config.getAll.bind(client.config),
  updateAll: client.config.updateAll.bind(client.config),
  get: client.config.get.bind(client.config),
  update: client.config.update.bind(client.config),
  fetchAIModels: client.config.fetchAIModels.bind(client.config),
  testAI: client.config.testAI.bind(client.config),
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  client.config.getAll = origConfigMethods.getAll;
  client.config.updateAll = origConfigMethods.updateAll;
  client.config.get = origConfigMethods.get;
  client.config.update = origConfigMethods.update;
  client.config.fetchAIModels = origConfigMethods.fetchAIModels;
  client.config.testAI = origConfigMethods.testAI;
});

describe("Admin AI hub & sidebar restoration", () => {
  it("includes cohesive admin nav items including /admin/ai (AI 助手) and in-admin content routes", () => {
    const aiItem = ADMIN_NAV_ITEMS.find((item) => item.href === "/admin/ai");
    expect(aiItem).toBeDefined();
    expect(aiItem?.label).toBe("AI 助手");
    expect(ADMIN_NAV_ITEMS.some((item) => item.href === "/admin/files")).toBe(true);
    expect(ADMIN_NAV_ITEMS.some((item) => item.href === "/admin/music")).toBe(true);
    expect(ADMIN_NAV_ITEMS.some((item) => item.href === "/admin/tags")).toBe(true);
  });

  it("AdminAIPage saves non-blockingly with inline 已保存 ✓ and triggers modal only on error", async () => {
    let savedDraft: any = null;
    let configEventCount = 0;
    const onConfigUpdated = () => {
      configEventCount += 1;
    };
    window.addEventListener("rin:config-updated", onConfigUpdated);
    sessionStorage.removeItem("config");

    client.config.getAll = async () => ({
      data: {
        clientConfig: { "site.name": "画廊随想" },
        serverConfig: {
          "ai_summary.enabled": "true",
          "ai_summary.provider": "openai",
          "ai_summary.model": "gpt-4o-mini",
          "ai_summary.api_key": "••••••••",
          "ai_summary.api_url": "https://api.openai.com/v1",
          "ai_summary.prompt_presets": "",
        },
      },
    });
    client.config.updateAll = async (draft: any) => {
      savedDraft = draft;
      return {
        data: {
          clientConfig: draft.clientConfig,
          serverConfig: {
            ...draft.serverConfig,
            "ai_summary.api_key": "••••••••",
          },
        },
      };
    };

    try {
      const config = new ConfigWrapper({}, defaultClientConfig);
      const { getByRole, queryByRole, findByText } = render(
        <Router ssrPath="/admin/ai">
          <ClientConfigContext.Provider value={config}>
            <AdminAIPage />
          </ClientConfigContext.Provider>
        </Router>,
      );

      await findByText("发布时自动生成导读");
      const saveBtn = getByRole("button", { name: "保存" });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(savedDraft).not.toBeNull();
      });

      // Inline feedback without blocking Alert Modal
      const savedButton = await waitFor(() => getByRole("button", { name: /已保存/ }));
      expect(savedButton).toBeDefined();
      expect(queryByRole("dialog")).toBeNull();
      expect(savedDraft.serverConfig["ai_summary.provider"]).toBe("openai");

      // Syncs full clientConfig + ai_summary.enabled into sessionStorage and dispatches rin:config-updated
      expect(configEventCount).toBeGreaterThanOrEqual(1);
      const cached = JSON.parse(sessionStorage.getItem("config") || "{}") as Record<string, unknown>;
      expect(cached["site.name"]).toBe("画廊随想");
      expect(cached["ai_summary.enabled"]).toBe(true);
    } finally {
      window.removeEventListener("rin:config-updated", onConfigUpdated);
    }
  });

  it("AdminAIPage displays alert modal only when save fails", async () => {
    client.config.getAll = async () => ({
      data: {
        clientConfig: {},
        serverConfig: {
          "ai_summary.enabled": "true",
          "ai_summary.provider": "openai",
          "ai_summary.model": "gpt-4o-mini",
          "ai_summary.api_key": "",
          "ai_summary.api_url": "https://api.openai.com/v1",
        },
      },
    });
    client.config.updateAll = async () => ({
      error: { status: 500, value: "保存出错：权限不足" },
    });

    const config = new ConfigWrapper({}, defaultClientConfig);
    const { findByText, getByRole } = render(
      <Router ssrPath="/admin/ai">
        <ClientConfigContext.Provider value={config}>
          <AdminAIPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await findByText("发布时自动生成导读");
    const saveBtn = getByRole("button", { name: "保存" });
    fireEvent.click(saveBtn);

    expect(await findByText("保存出错：权限不足")).toBeDefined();
    expect(await findByText("confirm")).toBeDefined();
  });

  it("AISummarySettings syncs prompt presets to onChange and fetches models with stored apiKeySet without modal alert on success", async () => {
    const updatesLog: Array<Record<string, unknown>> = [];
    const fetchCalls: Array<Record<string, unknown>> = [];
    const serverPresets = JSON.stringify([
      {
        id: "server_preset_1",
        name: "服务端预设方案",
        stage: "custom",
        stageLabel: "自定义",
        enabled: true,
        prompt: "服务端提示词内容",
      },
    ]);

    client.config.fetchAIModels = async (body: any) => {
      fetchCalls.push(body);
      return {
        data: {
          success: true,
          models: ["claude-sonnet-4-5", "claude-3-5-haiku"],
        },
      };
    };

    const { getByText, queryByRole, findByText } = render(
      <AISummarySettings
        value={{
          enabled: true,
          provider: "claude",
          model: "claude-sonnet-4-5",
          apiKey: "",
          apiKeySet: true,
          apiUrl: "https://api.anthropic.com/v1",
          promptPresets: serverPresets,
        }}
        onChange={(updates) => {
          updatesLog.push(updates);
        }}
      />,
    );

    // Server prompt presets rendered instead of hardcoded defaults
    expect(getByText("服务端预设方案")).toBeDefined();

    // Add custom preset updates promptPresets JSON via onChange
    fireEvent.click(getByText("新增预设版本"));
    expect(updatesLog.length).toBeGreaterThan(0);
    const lastUpdate = updatesLog[updatesLog.length - 1];
    expect(typeof lastUpdate.promptPresets).toBe("string");
    expect(String(lastUpdate.promptPresets)).toContain("服务端预设方案");

    // Fetch remote models works even when apiKey input is empty because apiKeySet=true
    const fetchBtn = getByText("从端点拉取模型");
    fireEvent.click(fetchBtn);

    await waitFor(() => {
      expect(fetchCalls).toHaveLength(1);
    });
    expect(fetchCalls[0].provider).toBe("claude");
    expect(await findByText(/已拉取 \(2\)/)).toBeDefined();
    expect(await findByText(/已从端点拉取 2 个可用模型/)).toBeDefined();
    expect(queryByRole("dialog")).toBeNull();
  });

  it("AISummarySettings saves prompt inline without alert modal", async () => {
    let savedCalled = false;
    const { getByText, queryByRole, findByText } = render(
      <AISummarySettings
        value={{
          enabled: true,
          provider: "openai",
          model: "gpt-4o-mini",
          apiKey: "",
          apiKeySet: true,
          apiUrl: "https://api.openai.com/v1",
        }}
        onChange={() => {}}
        onSave={async () => {
          savedCalled = true;
        }}
      />,
    );

    fireEvent.click(getByText("保存提示词"));
    await waitFor(() => {
      expect(savedCalled).toBe(true);
    });
    expect(await findByText("✓ 已保存")).toBeDefined();
    expect(queryByRole("dialog")).toBeNull();
  });

  it("WritingAICopilotDrawer uses unified ai_summary.* keys and loads server-persisted prompt presets", async () => {
    const updatePayloads: Array<{ type: string; body: Record<string, unknown> }> = [];
    const fetchCalls: Array<Record<string, unknown>> = [];
    const serverPresets = JSON.stringify([
      {
        id: "srv-p1",
        name: "服务端写作预设",
        stage: "custom",
        stageLabel: "自定义",
        enabled: true,
        prompt: "请按照服务端规范梳理",
      },
    ]);

    client.config.get = async () => ({
      data: {
        "ai_summary.enabled": "true",
        "ai_summary.provider": "gemini",
        "ai_summary.model": "gemini-2.5-flash",
        "ai_summary.api_key": "••••••••",
        "ai_summary.api_url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "ai_summary.prompt_presets": serverPresets,
      },
    });
    client.config.update = async (type: any, body: any) => {
      updatePayloads.push({ type, body });
      return { data: undefined };
    };
    client.config.fetchAIModels = async (body: any) => {
      fetchCalls.push(body);
      return { data: { success: true, models: ["gemini-2.5-flash", "gemini-2.5-pro"] } };
    };
    client.config.testAI = async () => ({ data: { success: true, response: "hi" } });

    const config = new ConfigWrapper({}, defaultClientConfig);
    const { getByText, getByTitle, findByText } = render(
      <ClientConfigContext.Provider value={config}>
        <WritingAICopilotDrawer
          isOpen
          onClose={() => {}}
          articleContent="hello"
          onInsertText={() => {}}
          onReplaceContent={() => {}}
          onApplySummary={() => {}}
        />
      </ClientConfigContext.Provider>,
    );

    // Switch to Presets tab and verify server-persisted prompt preset is displayed
    fireEvent.click(getByText("提示词预设"));
    expect(await findByText("服务端写作预设")).toBeDefined();

    // Open in-situ settings panel and verify model fetch + save write ai_summary.* keys
    fireEvent.click(getByTitle("AI 模型与服务商就地配置"));
    const fetchModelsBtn = await findByText("从端点拉取模型");
    fireEvent.click(fetchModelsBtn);
    await waitFor(() => {
      expect(fetchCalls).toHaveLength(1);
    });
    expect(fetchCalls[0].provider).toBe("gemini");

    fireEvent.click(getByText("保存并测试连通性"));
    await waitFor(() => {
      expect(updatePayloads.length).toBeGreaterThan(0);
    });
    const saved = updatePayloads[0].body;
    expect(saved["ai_summary.provider"]).toBe("gemini");
    expect(saved["ai_summary.model"]).toBe("gemini-2.5-flash");
    expect(saved["ai_summary.enabled"]).toBe("true");
    expect(saved["ai_provider"]).toBeUndefined();
    expect(saved["ai_model"]).toBeUndefined();
  });

  it("AISummarySettings keeps model configuration and prompt presets accessible even when auto-summary is disabled", () => {
    const { getByText, getByPlaceholderText } = render(
      <AISummarySettings
        value={{
          enabled: false,
          provider: "gemini",
          model: "gemini-2.5-flash",
          apiKey: "",
          apiKeySet: false,
          apiUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        }}
        onChange={() => {}}
      />,
    );

    expect(getByText("发布时自动生成导读")).toBeDefined();
    expect(getByText("已关闭")).toBeDefined();
    expect(getByText("模型接入与鉴权")).toBeDefined();
    expect(getByText("提示词预设库")).toBeDefined();
    expect(getByPlaceholderText("请填写当前服务商的 API Key...")).toBeDefined();
    expect(getByText("测试连接")).toBeDefined();
  });

  it("AISummarySettings blocks fetching models when switching provider without entering a new API key", () => {
    let fetchCalled = false;
    client.config.fetchAIModels = async () => {
      fetchCalled = true;
      return { data: { success: true, models: [] } };
    };

    const { getByText } = render(
      <AISummarySettings
        value={{
          enabled: false,
          provider: "gemini",
          model: "gemini-2.5-flash",
          apiKey: "",
          apiKeySet: true,
          apiUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
        }}
        savedProvider="openai"
        onChange={() => {}}
      />,
    );

    expect(getByText("切换服务商后请填写新密钥")).toBeDefined();
    const fetchBtn = getByText("从端点拉取模型").closest("button")!;
    expect(fetchBtn.disabled).toBe(true);
    expect(fetchCalled).toBe(false);
  });

  it("renders collapsible provider-auth <details>, single-row toggle+save toolbar, and enlarged prompt editor", () => {
    const { container } = render(
      <AISummarySettings
        value={{
          enabled: true,
          provider: "openai",
          model: "gpt-4o-mini",
          apiKey: "",
          apiKeySet: true,
          apiUrl: "https://api.openai.com/v1",
        }}
        onChange={() => {}}
        onSave={() => {}}
      />,
    );

    // 1. Provider/auth configuration uses collapsible <details> and starts collapsed when already configured
    const authDetails = container.querySelector("details[data-ai-section='provider-auth']") as HTMLDetailsElement | null;
    expect(authDetails).not.toBeNull();
    expect(authDetails?.open).toBe(false);

    // 2. Auto-summary switch and Save button live inside one compact top row
    const topToolbar = container.querySelector("[data-ai-section='top-toolbar']");
    expect(topToolbar).not.toBeNull();
    expect(topToolbar?.textContent).toContain("发布时自动生成导读");
    expect(topToolbar?.textContent).toContain("保存提示词");

    // 3. Prompt editor textarea uses comfortable larger typography & rows
    const promptTextarea = container.querySelector("textarea[data-ai-prompt-editor='true']") as HTMLTextAreaElement | null;
    expect(promptTextarea).not.toBeNull();
    expect(promptTextarea!.rows).toBeGreaterThanOrEqual(6);
    expect(promptTextarea!.className).toContain("text-sm");
  });

  it("shows all 70+ fetched remote models immediately when opening model dropdown and supports search, clear, custom value, Escape, and outside-click close", async () => {
    const remoteModels = [
      "gpt-4o-mini",
      ...Array.from({ length: 71 }, (_, idx) => `relay-model-${String(idx + 1).padStart(2, "0")}`),
    ];
    const changes: Array<Record<string, unknown>> = [];

    client.config.fetchAIModels = async () => ({
      data: {
        success: true,
        models: remoteModels,
      },
    });

    const { getByText, findByText, getByPlaceholderText, getByRole, queryByRole, getByLabelText, queryByText } = render(
      <AISummarySettings
        value={{
          enabled: true,
          provider: "openai",
          model: "gpt-4o-mini",
          apiKey: "",
          apiKeySet: true,
          apiUrl: "https://relay.example.com/v1",
        }}
        onChange={(updates) => {
          changes.push(updates);
        }}
      />,
    );

    // Fetch 72 models from the remote endpoint
    fireEvent.click(getByText("从端点拉取模型"));
    expect(await findByText(/已拉取 \(72\)/)).toBeDefined();

    // Open the model dropdown trigger
    const modelTrigger = getByText("gpt-4o-mini").closest("button")!;
    fireEvent.click(modelTrigger);

    // Search box must start empty so all 72+ models are immediately visible (not filtered to 1)
    const searchInput = getByPlaceholderText(/搜索模型/) as HTMLInputElement;
    expect(searchInput.value).toBe("");

    const listbox = getByRole("listbox");
    expect(listbox.parentElement).toBe(document.body);
    const optionButtons = listbox.querySelectorAll("[role='option']");
    expect(optionButtons.length).toBeGreaterThanOrEqual(72);
    expect(getByText("relay-model-01")).toBeDefined();
    expect(getByText("relay-model-71")).toBeDefined();

    // Filtering + clear button restores full list
    fireEvent.change(searchInput, { target: { value: "relay-model-71" } });
    expect(queryByText("relay-model-01")).toBeNull();
    fireEvent.click(getByLabelText("清空搜索"));
    expect(searchInput.value).toBe("");
    expect(getByText("relay-model-01")).toBeDefined();

    // Custom value entry works and closes menu
    fireEvent.change(searchInput, { target: { value: "custom-pro-model" } });
    fireEvent.click(getByText("使用自定义: custom-pro-model"));
    expect(changes.some((c) => c.model === "custom-pro-model")).toBe(true);
    expect(queryByRole("listbox")).toBeNull();

    // Escape closes dropdown
    fireEvent.click(modelTrigger);
    expect(getByRole("listbox")).toBeDefined();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(queryByRole("listbox")).toBeNull();

    // Outside mousedown closes dropdown
    fireEvent.click(modelTrigger);
    expect(getByRole("listbox")).toBeDefined();
    fireEvent.mouseDown(document.body);
    expect(queryByRole("listbox")).toBeNull();

    // Selecting a fetched model updates model & closes dropdown
    fireEvent.click(modelTrigger);
    fireEvent.change(getByPlaceholderText(/搜索模型/), { target: { value: "relay-model-71" } });
    fireEvent.click(getByText("relay-model-71"));
    expect(changes.some((c) => c.model === "relay-model-71")).toBe(true);
    expect(queryByRole("listbox")).toBeNull();
  });

  it("clears stale fetched models and notices when switching AI provider in both AISummarySettings and WritingAICopilotDrawer", async () => {
    client.config.fetchAIModels = async () => ({
      data: {
        success: true,
        models: ["openai-only-model-1", "openai-only-model-2"],
      },
    });

    const { getByText, findByText, queryByText, rerender, unmount } = render(
      <AISummarySettings
        value={{
          enabled: true,
          provider: "openai",
          model: "gpt-4o-mini",
          apiKey: "sk-test",
          apiKeySet: true,
          apiUrl: "https://api.openai.com/v1",
        }}
        onChange={() => {}}
      />,
    );

    fireEvent.click(getByText("从端点拉取模型"));
    expect(await findByText(/已拉取 \(2\)/)).toBeDefined();

    rerender(
      <AISummarySettings
        value={{
          enabled: true,
          provider: "claude",
          model: "claude-sonnet-4-5",
          apiKey: "",
          apiKeySet: true,
          apiUrl: "https://api.anthropic.com/v1",
        }}
        onChange={() => {}}
      />,
    );

    expect(queryByText(/已拉取 \(2\)/)).toBeNull();
    expect(queryByText(/已从端点拉取 2 个可用模型/)).toBeNull();
    unmount();

    // WritingAICopilotDrawer clears fetched models and stale status on provider switch
    client.config.get = async () => ({
      data: {
        "ai_summary.enabled": "true",
        "ai_summary.provider": "openai",
        "ai_summary.model": "gpt-4o-mini",
        "ai_summary.api_key": "••••••••",
        "ai_summary.api_url": "https://api.openai.com/v1",
      },
    });
    const config = new ConfigWrapper({}, defaultClientConfig);
    const drawer = render(
      <ClientConfigContext.Provider value={config}>
        <WritingAICopilotDrawer
          isOpen
          onClose={() => {}}
          articleContent="hello"
          onInsertText={() => {}}
          onReplaceContent={() => {}}
          onApplySummary={() => {}}
        />
      </ClientConfigContext.Provider>,
    );

    fireEvent.click(drawer.getByTitle("AI 模型与服务商就地配置"));
    fireEvent.click(await drawer.findByText("从端点拉取模型"));
    expect(await drawer.findByText(/已拉取 \(2\)/)).toBeDefined();

    // Switch to another provider -> stale fetched models cleared
    fireEvent.click(drawer.getByText("DeepSeek"));
    expect(drawer.queryByText(/已拉取 \(2\)/)).toBeNull();
  });

  it("exposes 星邻提炼 prompt preset even when existing saved promptPresets lack a friend item and syncs edits to promptFriend", () => {
    const updatesLog: Array<Record<string, unknown>> = [];
    const legacyServerPresets = JSON.stringify([
      {
        id: "preset_tech_std",
        name: "教程技术命令提炼",
        stage: "tech",
        stageLabel: "01 命令提炼",
        enabled: true,
        prompt: "tech prompt",
      },
    ]);

    const { getByText, container } = render(
      <AISummarySettings
        value={{
          enabled: false,
          provider: "openai",
          model: "gpt-4o-mini",
          apiKey: "",
          apiKeySet: true,
          apiUrl: "https://api.openai.com/v1",
          promptPresets: legacyServerPresets,
          promptFriend: "旧版星邻提炼指令",
        }}
        onChange={(updates) => {
          updatesLog.push(updates);
        }}
      />,
    );

    // Built-in friend refinement preset is auto-injected without a fake toggle checkbox
    const friendStageBadge = getByText("04 星邻提炼");
    expect(friendStageBadge).toBeDefined();
    const friendRow = friendStageBadge.closest("tr")!;
    expect(friendRow.querySelector("input[type='checkbox']")).toBeNull();
    fireEvent.click(friendStageBadge);

    const textarea = container.querySelector("textarea[data-ai-prompt-editor='true']") as HTMLTextAreaElement;
    expect(textarea.value).toBe("旧版星邻提炼指令");

    fireEvent.change(textarea, { target: { value: "全新星邻提炼指令" } });
    const lastUpdate = updatesLog[updatesLog.length - 1];
    expect(lastUpdate.promptFriend).toBe("全新星邻提炼指令");
    expect(String(lastUpdate.pipelineStages)).not.toContain("friend");
    expect(String(lastUpdate.promptPresets)).not.toContain('"stage":"friend"');
  });
});
