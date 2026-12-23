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

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string } | string) =>
      typeof opts === "string" ? opts : opts?.defaultValue ?? key,
    i18n: { language: "zh-CN", changeLanguage: mock() },
  }),
}));

const { client } = await import("../../app/runtime");
const { ClientConfigContext, ConfigWrapper, defaultClientConfig } = await import("../../state/config");
const { ProfileContext } = await import("../../state/profile");
const { AdminFilesPage } = await import("../admin-files");
const { getCodeForFormat, getFileCategory } = await import("../admin-files/gallery-cards");

const origListFiles = client.storage.listFiles.bind(client.storage);
const origListDirs = client.storage.listDirectories.bind(client.storage);
const origClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  cleanup();
  client.storage.listFiles = origListFiles;
  client.storage.listDirectories = origListDirs;
  if (origClipboard) {
    Object.defineProperty(navigator, "clipboard", origClipboard);
  } else {
    delete (navigator as unknown as Record<string, unknown>).clipboard;
  }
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

  it("formats copy snippets cleanly and classifies media categories", () => {
    const sampleImg = {
      key: "travel/sunset.jpg",
      size: 204800,
      uploaded: "2026-06-01T10:00:00Z",
      contentType: "image/jpeg",
      url: "https://cdn.example.com/travel/sunset.jpg",
      directory: "travel",
    };

    expect(getFileCategory(sampleImg.contentType, sampleImg.key)).toBe("image");
    expect(getFileCategory("application/pdf", "notes/readme.pdf")).toBe("document");
    expect(getCodeForFormat(sampleImg, "url")).toBe("https://cdn.example.com/travel/sunset.jpg");
    expect(getCodeForFormat(sampleImg, "markdown")).toBe(
      "![sunset.jpg](https://cdn.example.com/travel/sunset.jpg)",
    );
    expect(getCodeForFormat(sampleImg, "html")).toBe(
      '<img src="https://cdn.example.com/travel/sunset.jpg" alt="sunset.jpg">',
    );
    expect(getCodeForFormat(sampleImg, "bbcode")).toBe(
      "[img]https://cdn.example.com/travel/sunset.jpg[/img]",
    );
  });

  it("renders exhibition wall in read-only mode, supports format switching, list view, album/type filters, and admin actions", async () => {
    const writeTextMock = mock(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const sampleFiles = [
      {
        key: "travel/sunset.jpg",
        size: 204800,
        uploaded: "2026-06-01T10:00:00Z",
        contentType: "image/jpeg",
        url: "https://cdn.example.com/travel/sunset.jpg",
        directory: "travel",
      },
      {
        key: "manual.pdf",
        size: 102400,
        uploaded: "2026-06-02T10:00:00Z",
        contentType: "application/pdf",
        url: "https://cdn.example.com/manual.pdf",
      },
    ];

    client.storage.listFiles = async () => ({
      data: { files: sampleFiles, truncated: false, directories: ["travel"] },
    });
    client.storage.listDirectories = async () => ({
      data: { directories: ["travel"] },
    });

    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const visitorRender = render(
      <Router ssrPath="/gallery">
        <ProfileContext.Provider value={null}>
          <ClientConfigContext.Provider value={config}>
            <AdminFilesPage readOnly />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(visitorRender.getByAltText("sunset.jpg")).toBeDefined();
    });

    // Visitor read-only mode hides delete & move controls
    expect(visitorRender.queryByLabelText("删除 sunset.jpg")).toBeNull();
    expect(visitorRender.queryByLabelText("移动 sunset.jpg 至相册")).toBeNull();
    expect(visitorRender.queryByLabelText("选择 sunset.jpg")).toBeNull();

    // Copy URL defaults to direct URL and switches format cleanly
    fireEvent.click(visitorRender.getByLabelText("复制 sunset.jpg URL 链接"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("https://cdn.example.com/travel/sunset.jpg");
    });

    fireEvent.change(visitorRender.getByLabelText("默认复制格式"), {
      target: { value: "markdown" },
    });
    fireEvent.click(visitorRender.getByLabelText("复制 sunset.jpg MD 链接"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "![sunset.jpg](https://cdn.example.com/travel/sunset.jpg)",
      );
    });

    // Switching to compact list view displays GalleryListRow items
    fireEvent.click(visitorRender.getByLabelText("紧凑列表视图"));
    expect(visitorRender.getByLabelText("选择 sunset.jpg 复制格式")).toBeDefined();

    // SegmentedTabs switches to 文档 category and finds manual.pdf
    fireEvent.click(visitorRender.getByText("文档"));
    expect(visitorRender.getByText("manual.pdf")).toBeDefined();

    // Filtering by album with no documents shows GalleryEmptyState and reset restores all
    fireEvent.click(visitorRender.getByText("travel"));
    expect(visitorRender.getByText("当前筛选条件下暂无文件")).toBeDefined();
    fireEvent.click(visitorRender.getByText("查看全部文件"));
    expect(visitorRender.getByText("sunset.jpg")).toBeDefined();
    expect(visitorRender.getByText("manual.pdf")).toBeDefined();

    // Admin mode exposes selection, move, and delete scrim actions
    cleanup();
    const adminRender = render(
      <Router ssrPath="/admin/files">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <AdminFilesPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(adminRender.getByAltText("sunset.jpg")).toBeDefined();
    });
    expect(adminRender.getByLabelText("选择 sunset.jpg")).toBeDefined();
    expect(adminRender.getByLabelText("移动 sunset.jpg 至相册")).toBeDefined();
    expect(adminRender.getByLabelText("删除 sunset.jpg")).toBeDefined();
  });
});
