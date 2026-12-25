import "../../test/setup";
import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "wouter";
import ReactModal from "react-modal";
import { AdminFilesPage } from "../admin-files";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { ProfileContext } from "../../state/profile";
import { client } from "../../app/runtime";

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string | { defaultValue?: string }) =>
      typeof fallback === "string" ? fallback : fallback?.defaultValue ?? key,
    i18n: { language: "zh-CN", changeLanguage: mock() },
  }),
}));

mock.module("react-modal", () => ({
  default: ({ isOpen, children }: { isOpen?: boolean; children: React.ReactNode }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));

mock.module("yet-another-react-lightbox", () => ({
  default: () => null,
}));
mock.module("yet-another-react-lightbox/plugins/zoom", () => ({ default: {} }));
mock.module("yet-another-react-lightbox/plugins/download", () => ({ default: {} }));
mock.module("yet-another-react-lightbox/plugins/counter", () => ({ default: {} }));

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  (globalThis as any).location = window.location;
}
if (typeof ReactModal?.setAppElement === "function") {
  try {
    ReactModal.setAppElement(document.body);
  } catch {}
}

describe("AdminFilesPage (影集重命名与只读保护)", () => {
  const spies: Array<{ mockRestore: () => void }> = [];

  beforeEach(() => {
    spies.push(
      spyOn(client.storage, "listFiles").mockResolvedValue({
        data: {
          files: [
            {
              key: "images/壁纸/old.png",
              size: 2048,
              uploaded: "2026-12-01T00:00:00.000Z",
              contentType: "image/png",
              url: "https://cdn.example.com/images/壁纸/old.png",
              directory: "壁纸",
            },
          ],
          directories: ["壁纸"],
          truncated: false,
        },
        error: undefined,
      } as any),
      spyOn(client.storage, "listDirectories").mockResolvedValue({
        data: { directories: ["壁纸"] },
        error: undefined,
      } as any),
    );
  });

  afterEach(() => {
    cleanup();
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  function renderPage(readOnly: boolean) {
    const config = new ConfigWrapper({}, defaultClientConfig);
    return render(
      <Router ssrPath={readOnly ? "/gallery" : "/admin/files"}>
        <ProfileContext.Provider value={readOnly ? null : { id: 1, name: "admin", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <AdminFilesPage readOnly={readOnly} />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>,
    );
  }

  it("hides checkboxes, batch delete, and rename buttons in readOnly gallery mode", async () => {
    const { container, queryByText, queryByTitle } = renderPage(true);
    await waitFor(() => {
      expect(queryByText("old.png")).toBeTruthy();
    });

    expect(container.querySelectorAll('input[type="checkbox"]').length).toBe(0);
    expect(queryByText("重命名文件")).toBeNull();
    expect(queryByTitle("重命名相册「壁纸」")).toBeNull();
  });

  it("renames a file and updates card key and url in place", async () => {
    const renameSpy = spyOn(client.storage, "renameFile").mockResolvedValue({
      data: {
        success: true,
        oldKey: "images/壁纸/old.png",
        newKey: "images/壁纸/hero.png",
        url: "https://cdn.example.com/images/壁纸/hero.png",
        directory: "壁纸",
        fileName: "hero.png",
      },
      error: undefined,
    } as any);
    spies.push(renameSpy);

    const { getByTitle, getByRole, queryByText } = renderPage(false);
    await waitFor(() => {
      expect(queryByText("old.png")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.click(getByTitle("重命名文件"));
    });
    const dialog = getByRole("dialog");
    const input = dialog.querySelector('input[type="text"]') as HTMLInputElement;
    const user = userEvent.setup();
    await user.clear(input);
    await user.type(input, "hero");
    await act(async () => {
      fireEvent.submit(dialog.querySelector("form")!);
    });

    await waitFor(() => {
      expect(renameSpy).toHaveBeenCalledWith("images/壁纸/old.png", "hero");
      expect(queryByText("hero.png")).toBeTruthy();
    });
  });

  it("renames an album directory and keeps selectedDir, uploadTargetDir, and files synchronized", async () => {
    const dirRenameSpy = spyOn(client.storage, "renameDirectory").mockResolvedValue({
      data: {
        success: true,
        oldName: "壁纸",
        newName: "精选壁纸",
        movedCount: 1,
        failedCount: 0,
        items: [
          {
            oldKey: "images/壁纸/old.png",
            newKey: "images/精选壁纸/old.png",
            url: "https://cdn.example.com/images/精选壁纸/old.png",
          },
        ],
      },
      error: undefined,
    } as any);
    spies.push(dirRenameSpy);

    const { container, getAllByText, getByTitle, getByRole, queryAllByText, queryByText } = renderPage(false);
    await waitFor(() => {
      expect(getAllByText("壁纸").length).toBeGreaterThan(0);
    });

    const albumChipBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("壁纸") && !btn.title
    );
    expect(albumChipBtn).toBeTruthy();
    await act(async () => {
      fireEvent.click(albumChipBtn!);
    });
    await act(async () => {
      fireEvent.click(getByTitle("重命名相册「壁纸」"));
    });

    const dialog = getByRole("dialog");
    const input = dialog.querySelector('input[type="text"]') as HTMLInputElement;
    const user = userEvent.setup();
    await user.clear(input);
    await user.type(input, "精选壁纸");
    await act(async () => {
      fireEvent.submit(dialog.querySelector("form")!);
    });

    await waitFor(() => {
      expect(dirRenameSpy).toHaveBeenCalledWith("壁纸", "精选壁纸");
      expect(queryAllByText("上传至「精选壁纸」").length).toBeGreaterThanOrEqual(2);
      expect(queryByText("old.png")).toBeTruthy();
    });
  });
});
