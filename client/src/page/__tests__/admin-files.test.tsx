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

    // All 4 copy format buttons (URL, MD, HTML, BB) are directly visible & 1-click copyable without cycling <> or toolbar <select>
    expect(visitorRender.queryByLabelText("默认复制格式")).toBeNull();
    expect(visitorRender.queryByLabelText("切换 sunset.jpg 复制格式")).toBeNull();

    const urlBtn = visitorRender.getByLabelText("复制 sunset.jpg URL 链接");
    const mdBtn = visitorRender.getByLabelText("复制 sunset.jpg MD 链接");
    const htmlBtn = visitorRender.getByLabelText("复制 sunset.jpg HTML 链接");
    const bbBtn = visitorRender.getByLabelText("复制 sunset.jpg BB 链接");

    expect(urlBtn.querySelector("i.ri-link")).not.toBeNull();
    expect(mdBtn.querySelector("i.ri-markdown-line")).not.toBeNull();
    expect(htmlBtn.querySelector("i.ri-code-s-slash-line")).not.toBeNull();
    expect(bbBtn.querySelector("i.ri-brackets-line")).not.toBeNull();

    fireEvent.click(urlBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("https://cdn.example.com/travel/sunset.jpg");
    });

    fireEvent.click(mdBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "![sunset.jpg](https://cdn.example.com/travel/sunset.jpg)",
      );
      expect(mdBtn.className).toContain("bg-emerald-500");
      expect(mdBtn.querySelector("i.ri-check-line")).not.toBeNull();
    });

    fireEvent.click(htmlBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        '<img src="https://cdn.example.com/travel/sunset.jpg" alt="sunset.jpg">',
      );
    });

    fireEvent.click(bbBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("[img]https://cdn.example.com/travel/sunset.jpg[/img]");
    });

    // All 4 copy format buttons (URL, MD, HTML, BB) sit inside a light frosted translucent bottom dock without heavy dark scrims
    const copyDock = visitorRender.container.querySelector("[data-gallery-copy-dock='true']");
    expect(copyDock).not.toBeNull();
    expect(copyDock?.innerHTML).toContain("bg-surface/55");
    expect(copyDock?.innerHTML).toContain("backdrop-blur-md");
    expect(copyDock?.className).not.toContain("from-dark/90");
    expect(copyDock?.innerHTML).not.toContain("bg-dark/80");

    // Preview action is positioned in the top-right translucent cluster (outside the bottom copy dock)
    const topActions = visitorRender.container.querySelector("[data-gallery-top-actions='true']");
    expect(topActions).not.toBeNull();
    expect(topActions?.querySelector("button[aria-label='放大预览 sunset.jpg']")).not.toBeNull();
    expect(copyDock?.querySelector("button[aria-label='放大预览 sunset.jpg']")).toBeNull();

    // Switching to compact list view displays GalleryListRow items with direct 1-click format buttons instead of <select>
    fireEvent.click(visitorRender.getByLabelText("紧凑列表视图"));
    expect(visitorRender.queryByLabelText("选择 sunset.jpg 复制格式")).toBeNull();

    const listUrlBtn = visitorRender.getByLabelText("复制 sunset.jpg URL 链接");
    const listMdBtn = visitorRender.getByLabelText("复制 sunset.jpg MD 链接");
    const listHtmlBtn = visitorRender.getByLabelText("复制 sunset.jpg HTML 链接");
    const listBbBtn = visitorRender.getByLabelText("复制 sunset.jpg BB 链接");
    expect(listUrlBtn.textContent).toContain("URL");
    expect(listMdBtn.textContent).toContain("MD");
    expect(listHtmlBtn.textContent).toContain("HTML");
    expect(listBbBtn.textContent).toContain("✓");

    fireEvent.click(listMdBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "![sunset.jpg](https://cdn.example.com/travel/sunset.jpg)",
      );
      expect(listMdBtn.textContent).toContain("✓");
      expect(listBbBtn.textContent).toContain("BB");
    });

    // SegmentedTabs switches to 文档 category and finds manual.pdf
    fireEvent.click(visitorRender.getByText("文档"));
    expect(visitorRender.getByText("manual.pdf")).toBeDefined();

    // Filtering by album with no documents shows GalleryEmptyState and reset restores all
    fireEvent.click(visitorRender.getByText("travel"));
    expect(visitorRender.getByText("当前筛选条件下暂无文件")).toBeDefined();
    fireEvent.click(visitorRender.getByText("查看全部文件"));
    expect(visitorRender.getByText("sunset.jpg")).toBeDefined();
    expect(visitorRender.getByText("manual.pdf")).toBeDefined();

    // Admin mode exposes selection, move, and delete in top-right frosted cluster (not inside bottom copy dock)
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
    const adminTopActions = adminRender.container.querySelector("[data-gallery-top-actions='true']");
    expect(adminTopActions?.querySelector("button[aria-label='放大预览 sunset.jpg']")).not.toBeNull();
    expect(adminTopActions?.querySelector("button[aria-label='移动 sunset.jpg 至相册']")).not.toBeNull();
    expect(adminTopActions?.querySelector("button[aria-label='删除 sunset.jpg']")).not.toBeNull();
    const adminCopyDock = adminRender.container.querySelector("[data-gallery-copy-dock='true']");
    expect(adminCopyDock?.querySelector("button[aria-label='移动 sunset.jpg 至相册']")).toBeNull();
    expect(adminCopyDock?.querySelector("button[aria-label='删除 sunset.jpg']")).toBeNull();
  });
});
