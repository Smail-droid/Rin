import "../../test/setup";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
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
  rectsIntersect,
  resolveLatestUploadedMs,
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
        key: "default-cover.jpg",
        size: 150000,
        uploaded: "2026-06-03T10:00:00Z",
        contentType: "image/jpeg",
        url: "https://cdn.example.com/default-cover.jpg",
      },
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

    const listDirsRequested: Array<string | undefined> = [];
    client.storage.listFiles = async (params) => {
      listDirsRequested.push(params?.dir);
      return {
        data: { files: sampleFiles, truncated: false, directories: ["travel"] },
      };
    };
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

    // Opens directly to 默认 (_root_) instead of 全部
    await waitFor(() => {
      expect(visitorRender.getByAltText("default-cover.jpg")).toBeDefined();
    });
    expect(listDirsRequested[0]).toBe("_root_");
    expect(visitorRender.queryByAltText("sunset.jpg")).toBeNull();
    const albumBar = visitorRender.container.querySelector("[data-gallery-album-segmented='true']");
    const defaultBtn = albumBar?.querySelector("button[aria-pressed='true']");
    expect(defaultBtn?.textContent).toContain("默认");

    // Switch to "travel" album to view sunset.jpg
    fireEvent.click(visitorRender.getByRole("button", { name: /^travel\b/ }));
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

    // Switch back to 默认 (_root_) to verify scoped 文档 tab shows manual.pdf, then filter "travel" for empty state and reset via "查看全部文件"
    fireEvent.click(visitorRender.getByRole("button", { name: /^默认(\s|$)/ }));
    fireEvent.click(visitorRender.getByRole("button", { name: /^文档(\s|$)/ }));
    expect(visitorRender.getByText("manual.pdf")).toBeDefined();

    fireEvent.click(visitorRender.getByRole("button", { name: /^travel\b/ }));
    expect(visitorRender.getByText("当前筛选条件下暂无文件")).toBeDefined();
    fireEvent.click(visitorRender.getByText("查看全部文件"));
    await waitFor(() => {
      expect(visitorRender.getByText("default-cover.jpg")).toBeDefined();
      expect(visitorRender.getByText("sunset.jpg")).toBeDefined();
      expect(visitorRender.getByText("manual.pdf")).toBeDefined();
    });

    // Admin mode opens to 默认 first, then switches to travel cleanly and exposes selection, move, and delete in top-right cluster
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
      expect(adminRender.getByAltText("default-cover.jpg")).toBeDefined();
    });
    fireEvent.click(adminRender.getByRole("button", { name: /^travel\b/ }));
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
    const midnightCrossingNow = new Date(2026, 11, 25, 0, 43, 0, 0).getTime();
    const justBeforeMidnight = new Date(2026, 11, 24, 23, 55, 0, 0).toISOString();
    const twoDaysOldA = new Date(2026, 11, 23, 14, 0, 0, 0).toISOString();
    const twoDaysOldB = new Date(2026, 11, 23, 13, 52, 0, 0).toISOString();
    const latestMs = resolveLatestUploadedMs([
      { key: "a", size: 1, uploaded: twoDaysOldA, contentType: "image/jpeg", url: "https://x/a" },
      { key: "b", size: 1, uploaded: twoDaysOldB, contentType: "image/jpeg", url: "https://x/b" },
    ]);
    // Midnight crossing: 23:55 yesterday is 48m ago -> matches 1h AND 24h monotonically (no zero paradox!)
    expect(matchesUploadWindow(justBeforeMidnight, "30m", midnightCrossingNow)).toBe(false);
    expect(matchesUploadWindow(justBeforeMidnight, "1h", midnightCrossingNow)).toBe(true);
    expect(matchesUploadWindow(justBeforeMidnight, "24h", midnightCrossingNow)).toBe(true);
    expect(matchesUploadWindow(twoDaysOldB, "latest", midnightCrossingNow, latestMs)).toBe(true);
    expect(
      matchesUploadWindow(new Date(2026, 11, 23, 12, 0, 0, 0).toISOString(), "latest", midnightCrossingNow, latestMs),
    ).toBe(false);
    expect(
      rectsIntersect({ left: 0, top: 0, right: 50, bottom: 50 }, { left: 40, top: 40, right: 90, bottom: 90 }),
    ).toBe(true);
    expect(
      rectsIntersect({ left: 0, top: 0, right: 50, bottom: 50 }, { left: 60, top: 60, right: 90, bottom: 90 }),
    ).toBe(false);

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

  it("syncs top album dropdown with wrapping linked segmented bar, expands >8 albums, auto-loads via IntersectionObserver, and supports Ctrl/Cmd/mode card selection + shortcuts", async () => {
    const now = Date.now();
    const manyDirs = [
      "album-01",
      "album-02",
      "album-03",
      "album-04",
      "album-05",
      "album-06",
      "album-07",
      "album-08",
      "album-09",
      "album-10",
    ];
    const rootFiles = [
      {
        key: "images/cover-root.jpg",
        size: 102400,
        uploaded: new Date(now - 2 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/cover-root.jpg",
      },
    ];
    const initialFiles = [
      {
        key: "images/album-01/one.jpg",
        size: 102400,
        uploaded: new Date(now - 5 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/album-01/one.jpg",
        directory: "album-01",
      },
      {
        key: "images/album-02/two.jpg",
        size: 102400,
        uploaded: new Date(now - 10 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/album-02/two.jpg",
        directory: "album-02",
      },
    ];
    const page2Files = [
      {
        key: "images/album-09/nine.jpg",
        size: 102400,
        uploaded: new Date(now - 15 * 60_000).toISOString(),
        contentType: "image/jpeg",
        url: "https://cdn.example.com/images/album-09/nine.jpg",
        directory: "album-09",
      },
    ];

    const listCalls: Array<{ cursor?: string; dir?: string }> = [];
    client.storage.listFiles = async (params) => {
      listCalls.push({ cursor: params?.cursor, dir: params?.dir });
      if (params?.dir === "_root_") {
        return { data: { files: rootFiles, truncated: false, directories: manyDirs } };
      }
      if (params?.dir === "album-09") {
        return { data: { files: page2Files, truncated: false, directories: manyDirs } };
      }
      if (params?.cursor === "next-page") {
        return { data: { files: page2Files, truncated: false, directories: manyDirs } };
      }
      return {
        data: { files: initialFiles, truncated: true, cursor: "next-page", directories: manyDirs },
      };
    };
    client.storage.listDirectories = async () => ({
      data: {
        directories: manyDirs,
        counts: {
          all: 50,
          _root_: 1,
          "album-01": 1,
          "album-02": 1,
          "album-09": 12,
          "album-10": 5,
        },
        totalBytes: 5120000,
      },
    });

    const OrigIO = globalThis.IntersectionObserver;
    const observerCallbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
    globalThis.IntersectionObserver = class MockIntersectionObserver {
      constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
        observerCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    } as unknown as typeof IntersectionObserver;

    try {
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

      // Starts directly on 默认 (_root_), scoping first view & API fetch cleanly
      await waitFor(() => {
        expect(getByAltTextSafe(container, "cover-root.jpg")).not.toBeNull();
      });
      expect(listCalls[0]?.dir).toBe("_root_");
      expect(getByAltTextSafe(container, "one.jpg")).toBeNull();
      expect((getByLabelText("切换相册目录") as HTMLSelectElement).value).toBe("_root_");

      // Top-left media tabs sit beside the page title, search bar stays anchored in dedicated filter strip, and server counts populate tail albums immediately
      const topMediaTabs = container.querySelector("[data-gallery-media-tabs='true']");
      expect(topMediaTabs).not.toBeNull();
      expect(topMediaTabs?.closest("header")).not.toBeNull();
      expect(topMediaTabs?.textContent).toContain("图片");
      expect(topMediaTabs?.textContent).toContain("全部");
      expect(topMediaTabs?.textContent).not.toContain("音频");
      expect(queryByText("框选多选")).toBeNull();
      expect(getByText(/50 项/)).toBeDefined();

      const filterBar = container.querySelector("[data-gallery-filter-bar='true']");
      expect(filterBar?.querySelector("input[placeholder='搜索文件名...']")).not.toBeNull();

      // Linked album segmented bar places 默认 first, uses wrapping, displays bucket-wide server counts, and includes inline create-album trigger
      const segmentedBar = container.querySelector("[data-gallery-album-segmented='true']");
      expect(segmentedBar?.className).toContain("flex-wrap");
      const albumButtons = Array.from(segmentedBar?.querySelectorAll("button[aria-pressed]") ?? []);
      expect(albumButtons[0]?.textContent).toContain("默认");
      expect(albumButtons[0]?.getAttribute("aria-pressed")).toBe("true");
      expect(albumButtons[1]?.textContent).toContain("全部");
      expect(segmentedBar?.querySelector("button[aria-label='新建相册目录']")).not.toBeNull();
      expect(queryByText("album-10")).toBeNull();
      fireEvent.click(getByRole("button", { name: /展开全部 \(\+2\)/ }));
      expect(getByText("album-09")).toBeDefined();
      expect(getByText("album-10")).toBeDefined();
      expect(getByRole("button", { name: /^album-09\b/ }).textContent).toContain("12");
      expect(getByRole("button", { name: /^album-10\b/ }).textContent).toContain("5");

      // Top album dropdown genuinely switches the active album without mutating top masthead upload button width
      const albumSelect = getByLabelText("切换相册目录") as HTMLSelectElement;
      fireEvent.change(albumSelect, { target: { value: "album-09" } });
      await waitFor(() => {
        expect(listCalls.some((c) => c.dir === "album-09")).toBe(true);
        expect(getByAltTextSafe(container, "nine.jpg")).not.toBeNull();
        expect(queryByText("one.jpg")).toBeNull();
      });
      const uploadBtn = container.querySelector("button[aria-label='上传至「album-09」']");
      expect(uploadBtn?.textContent?.trim()).toBe("上传");
      const activeSegmentedPill = segmentedBar?.querySelector("button[aria-pressed='true']");
      expect(activeSegmentedPill?.textContent).toContain("album-09");

      // Switch to all and trigger IntersectionObserver bottom sentinel -> auto-loads next page seamlessly
      fireEvent.change(albumSelect, { target: { value: "all" } });
      await waitFor(() => {
        expect(getByAltTextSafe(container, "one.jpg")).not.toBeNull();
      });
      act(() => {
        for (const cb of observerCallbacks) {
          cb([{ isIntersecting: true }]);
        }
      });
      await waitFor(() => {
        expect(listCalls.some((c) => c.cursor === "next-page")).toBe(true);
      });

      // Desktop explorer interactions without mode toggle: Ctrl+Click & Shift+Click work directly on cards
      fireEvent.click(getByLabelText("预览 one.jpg"), { ctrlKey: true });
      await waitFor(() => {
        expect(getByText("已选 1 项")).toBeDefined();
      });

      fireEvent.click(getByLabelText("预览 two.jpg"), { shiftKey: true });
      await waitFor(() => {
        expect(getByText("已选 2 项")).toBeDefined();
      });

      // Ctrl+A selects all 4 visible images (cover-root + one + two + nine); pressing Ctrl+A again clears selection
      fireEvent.keyDown(window, { key: "a", ctrlKey: true });
      await waitFor(() => {
        expect(getByText("已选 4 项")).toBeDefined();
      });
      fireEvent.keyDown(window, { key: "a", ctrlKey: true });
      await waitFor(() => {
        expect(queryByText(/已选 \d+ 项/)).toBeNull();
      });
    } finally {
      globalThis.IntersectionObserver = OrigIO;
    }
  }, 15000);
});

function getByAltTextSafe(container: HTMLElement, alt: string): HTMLElement | null {
  return container.querySelector(`img[alt="${alt}"]`);
}
