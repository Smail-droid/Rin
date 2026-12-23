import "../../test/setup";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Router } from "wouter";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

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

Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  writable: true,
  value: createMemoryStorage(),
});
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  writable: true,
  value: createMemoryStorage(),
});

const { client } = await import("../../app/runtime");
const { AdminLayout } = await import("../../components/admin-layout");
const { WorkbenchModal } = await import("../../components/workbench/workbench-modal");
const { ClientConfigContext, ConfigWrapper, defaultClientConfig } = await import("../../state/config");
const { ProfileContext } = await import("../../state/profile");
const userEvent = (await import("@testing-library/user-event")).default;
const ReactModal = (await import("react-modal")).default;
if (typeof ReactModal?.setAppElement === "function") {
  ReactModal.setAppElement(document.body);
}

const origGetAll = client.config.getAll.bind(client.config);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  client.config.getAll = origGetAll;
});

describe("Admin Settings & Layout consolidation", () => {
  it("WorkbenchModal loads footer.by_text in 站点配置, tracks dirty state on edit, and switches to embedded 智能助手 without duplicate prompt editors", async () => {
    client.config.getAll = async () => ({
      data: {
        clientConfig: {
          "site.name": "Gallery Blog",
          "footer.by_text": "80hou",
          "footer.by_url": "https://example.com",
        },
        serverConfig: {
          "ai_summary.enabled": "true",
          "ai_summary.provider": "openai",
          "ai_summary.model": "gpt-4o-mini",
          "ai_summary.api_key": "••••••••",
          "ai_summary.api_url": "https://api.openai.com/v1",
        },
      },
    });

    const config = new ConfigWrapper(
      {
        "site.name": "Gallery Blog",
        "footer.by_text": "80hou",
        "footer.by_url": "https://example.com",
      },
      defaultClientConfig,
    );

    const { getByText, getByLabelText, getByRole, queryByText, findByText } = render(
      <Router ssrPath="/admin/settings">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <WorkbenchModal open initialSection="site" onClose={() => {}} />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    // Unified 站点配置 section loads footer.by_text without duplicating AI prompt editors
    const byTextInput = (await waitFor(() => getByLabelText("页脚署名文字"))) as HTMLInputElement;
    expect(byTextInput.value).toBe("80hou");
    expect(queryByText("保存提示词")).toBeNull();
    expect(queryByText("提示词预设库")).toBeNull();

    // Editing a field triggers the dirty/unsaved state in the sticky action bar
    const user = userEvent.setup();
    await user.type(byTextInput, "-gallery");
    expect(byTextInput.value).toBe("80hou-gallery");
    expect(await findByText("有 1 项未保存更改")).toBeDefined();
    expect(getByText("保存到全站 (1)")).toBeDefined();

    // Switching to 智能助手 renders the real embedded AI workspace
    fireEvent.click(getByRole("button", { name: /智能助手/ }));
    expect(await findByText("AI 模型与提示词工作台")).toBeDefined();
    expect(await findByText("模型接入与鉴权")).toBeDefined();
    expect(await findByText("提示词预设库")).toBeDefined();
  });

  it("AdminLayout Ctrl+K opens floating quick-navigation results", async () => {
    const config = new ConfigWrapper({}, defaultClientConfig);
    const { getByPlaceholderText, getAllByText } = render(
      <Router ssrPath="/admin/settings">
        <ClientConfigContext.Provider value={config}>
          <AdminLayout title="站点设置">
            <div>content</div>
          </AdminLayout>
        </ClientConfigContext.Provider>
      </Router>,
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const searchInput = await waitFor(() => getByPlaceholderText("快速检索后台导航..."));
    fireEvent.change(searchInput, { target: { value: "AI" } });

    await waitFor(() => {
      expect(getAllByText("AI 助手").length).toBeGreaterThanOrEqual(2);
    });
  });
});
