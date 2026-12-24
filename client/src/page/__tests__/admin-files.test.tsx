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
const {
  getBatchCodeForFormat,
  getCodeForFormat,
  getFileCategory,
  matchesUploadWindow,
} = await import("../admin-files/gallery-cards");

const origListFiles = client.storage.listFiles.bind(client.storage);
const origListDirs = client.storage.listDirectories.bind(client.storage);
const origMoveFiles = client.storage.moveFiles.bind(client.storage);
const origUpload = client.storage.upload.bind(client.storage);
const origClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

afterEach(() => {
  cleanup();
  client.storage.listFiles = origListFiles;
  client.storage.listDirectories = origListDirs;
  client.storage.moveFiles = origMoveFiles;
  client.storage.upload = origUpload;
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

  it("supports batch format copy, batch move, Shift range selection, session recent upload selection, and time-window filtering", async () => {
    const fixedNoon = new Date(2026, 11, 24, 12, 0, 0, 0).getTime();
    const todayEarly = new Date(2026, 11, 24, 0, 30, 0, 0).toISOString();
    const yesterdayLate = new Date(2026, 11, 23, 23, 55, 0, 0).toISOString();
    expect(matchesUploadWindow(todayEarly, "today", fixedNoon)).toBe(true);
    expect(matchesUploadWindow(yesterdayLate, "today", fixedNoon)).toBe(false);
    expect(matchesUploadWindow(new Date(fixedNoon - 30 * 60_000).toISOString(), "1h", fixedNoon)).toBe(true);
    expect(matchesUploadWindow(new Date(fixedNoon - 2 * 3600_000).toISOString(), "1h", fixedNoon)).toBe(false);
    expect(matchesUploadWindow(new Date(fixedNoon - 2 * 3600_000).toISOString(), "3h", fixedNoon)).toBe(true);
    expect(matchesUploadWindow(new Date(fixedNoon - 5 * 3600_000).toISOString(), "6h", fixedNoon)).toBe(true);
    expect(matchesUploadWindow(new Date(fixedNoon - 10 * 24 * 3600_000).toISOString(), "7d", fixedNoon)).toBe(false);

    const writeTextMock = mock(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const now = Date.now();
    const sampleFiles = [
      {
        key: "images/just-now-1.jpg",
        size: 120000,
        uploaded: new Date(now - 10 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/just-now-1.jpg",
      },
      {
        key: "images/just-now-2.jpg",
        size: 110000,
        uploaded: new Date(now - 25 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/just-now-2.jpg",
      },
      {
        key: "images/two-hours-ago.jpg",
        size: 100000,
        uploaded: new Date(now - 2 * 3600_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/two-hours-ago.jpg",
      },
      {
        key: "images/old-archive.jpg",
        size: 90000,
        uploaded: new Date(now - 14 * 24 * 3600_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/old-archive.jpg",
      },
    ];

    expect(getBatchCodeForFormat(sampleFiles.slice(0, 2), "markdown")).toBe(
      "![just-now-1.jpg](https://cdn.example.com/images/just-now-1.jpg)\n![just-now-2.jpg](https://cdn.example.com/images/just-now-2.jpg)",
    );

    const moveCalls: Array<{ keys: string[]; targetDir: string }> = [];
    client.storage.listFiles = async () => ({
      data: { files: sampleFiles, truncated: false, directories: ["trip"] },
    });
    client.storage.listDirectories = async () => ({
      data: { directories: ["trip"] },
    });
    client.storage.moveFiles = async (keys, targetDir) => {
      moveCalls.push({ keys, targetDir });
      return {
        data: {
          success: true,
          moved: keys.length,
          items: keys.map((oldKey) => ({
            oldKey,
            newKey: `images/${targetDir}/${oldKey.split("/").pop()}`,
            url: `https://cdn.example.com/images/${targetDir}/${oldKey.split("/").pop()}`,
          })),
        },
      };
    };
    client.storage.upload = async (_file, fileName) => ({
      data: {
        key: `images/${fileName}`,
        url: `https://cdn.example.com/images/${fileName}`,
      },
    });

    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { container, getByLabelText, getByRole, getByText, queryByText } = render(
      <Router ssrPath="/gallery">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <AdminFilesPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(getByAltTextSafe(container, "just-now-1.jpg")).not.toBeNull();
    });

    // 1. Filter by 最近 1 小时 -> excludes 2h and 14d files so 全选 targets only the recent upload batch
    const timeSelect = getByLabelText("上传时间筛选") as HTMLSelectElement;
    fireEvent.change(timeSelect, { target: { value: "1h" } });

    await waitFor(() => {
      expect(queryByText("two-hours-ago.jpg")).toBeNull();
      expect(queryByText("old-archive.jpg")).toBeNull();
      expect(getByText("just-now-1.jpg")).toBeDefined();
      expect(getByText("just-now-2.jpg")).toBeDefined();
    });

    // Select all visible recent items (2 instead of all 4)
    fireEvent.click(getByLabelText("全选"));
    await waitFor(() => {
      expect(getByText("已选 2 项")).toBeDefined();
    });

    // Batch copy Markdown for all selected items in one click
    fireEvent.click(getByRole("button", { name: "批量复制 MD 格式" }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "![just-now-1.jpg](https://cdn.example.com/images/just-now-1.jpg)\n![just-now-2.jpg](https://cdn.example.com/images/just-now-2.jpg)",
      );
    });

    // Batch move all selected recent items into album "trip"
    fireEvent.click(getByRole("button", { name: "批量移动至相册" }));
    await waitFor(() => {
      expect(getByText("移动至相册 (2 个文件)")).toBeDefined();
    });
    fireEvent.click(getByRole("button", { name: /trip\s+0\s+个文件/ }));
    fireEvent.click(getByRole("button", { name: "确认移动" }));

    await waitFor(() => {
      expect(moveCalls).toHaveLength(1);
      expect(moveCalls[0]).toEqual({
        keys: ["images/just-now-1.jpg", "images/just-now-2.jpg"],
        targetDir: "trip",
      });
    });
  }, 15000);

  it("supports Shift+Click range selection, invert selection, and 1-click selection of newly uploaded files", async () => {
    const now = Date.now();
    const sampleFiles = [
      {
        key: "images/photo-1.jpg",
        size: 120000,
        uploaded: new Date(now - 5 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/photo-1.jpg",
      },
      {
        key: "images/photo-2.jpg",
        size: 110000,
        uploaded: new Date(now - 10 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/photo-2.jpg",
      },
      {
        key: "images/photo-3.jpg",
        size: 100000,
        uploaded: new Date(now - 20 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/photo-3.jpg",
      },
    ];

    client.storage.listFiles = async () => ({
      data: { files: sampleFiles, truncated: false, directories: [] },
    });
    client.storage.listDirectories = async () => ({
      data: { directories: [] },
    });
    client.storage.upload = async (_file, fileName) => ({
      data: {
        key: `images/${fileName}`,
        url: `https://cdn.example.com/images/${fileName}`,
      },
    });

    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);
    const { container, getByLabelText, getByRole, getByText } = render(
      <Router ssrPath="/gallery">
        <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <AdminFilesPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(getByAltTextSafe(container, "photo-1.jpg")).not.toBeNull();
    });

    // Shift+Click continuous range selection across cards 1..3
    const firstCb = getByLabelText("选择 photo-1.jpg");
    const thirdCb = getByLabelText("选择 photo-3.jpg");
    fireEvent.click(firstCb);
    fireEvent.mouseDown(thirdCb, { shiftKey: true });
    fireEvent.click(thirdCb, { shiftKey: true });

    await waitFor(() => {
      expect(getByText("已选 3 项")).toBeDefined();
    });

    // Clear selection & upload a new photo -> 1-click "选中刚上传 (1)" selects only the newly uploaded item
    fireEvent.click(getByRole("button", { name: "取消选择" }));
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const newFile = new File(["imgdata"], "brand-new.png", { type: "image/png" });
    Object.defineProperty(fileInput, "files", {
      configurable: true,
      value: [newFile],
    });
    fireEvent.change(fileInput);

    await waitFor(() => {
      expect(getByRole("button", { name: /选中刚上传 \(1\)/ })).toBeDefined();
    });
    fireEvent.click(getByRole("button", { name: /选中刚上传 \(1\)/ }));
    await waitFor(() => {
      expect(getByText("已选 1 项")).toBeDefined();
    });

    // Invert selection selects the other 3 existing items
    fireEvent.click(getByRole("button", { name: "反选" }));
    await waitFor(() => {
      expect(getByText("已选 3 项")).toBeDefined();
    });
  }, 15000);
});

function getByAltTextSafe(container: HTMLElement, alt: string): HTMLElement | null {
  return container.querySelector(`img[alt="${alt}"]`);
}
