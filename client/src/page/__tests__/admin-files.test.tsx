import "../../test/setup";
import { cleanup, render, waitFor } from "@testing-library/react";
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
const { ProfileContext } = await import("../../state/profile");
const { AdminFilesPage } = await import("../admin-files");

const origListFiles = client.storage.listFiles.bind(client.storage);
const origListDirs = client.storage.listDirectories.bind(client.storage);

afterEach(() => {
  cleanup();
  client.storage.listFiles = origListFiles;
  client.storage.listDirectories = origListDirs;
});

describe("AdminFilesPage unified 影集 header with English eyebrow", () => {
  it("displays English eyebrow and title 影集 instead of 图库相册 even in admin mode", async () => {
    client.storage.listFiles = async () => ({
      data: { files: [], truncated: false, directories: [] },
    });
    client.storage.listDirectories = async () => ({
      data: { directories: [] },
    });

    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { container, getByRole, queryByText } = render(
      <Router ssrPath="/admin/files">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <AdminFilesPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(getByRole("heading", { level: 1 })).toBeDefined();
    });

    expect(getByRole("heading", { level: 1 }).textContent).toContain("影集");
    expect(queryByText("图库相册")).toBeNull();
    const eyebrow = container.querySelector("[data-gallery-eyebrow='true']");
    expect(eyebrow?.textContent).toMatch(/ALBUMS/i);
  });
});
