import "../../test/setup";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { client } from "../../app/runtime";
import { GalleryComments } from "../gallery-comments";

if (typeof globalThis.localStorage === "undefined") {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
  };
}

const activeSpies: Array<{ mockRestore: () => void }> = [];

afterEach(() => {
  cleanup();
  while (activeSpies.length > 0) {
    activeSpies.pop()?.mockRestore();
  }
  try {
    localStorage.clear();
  } catch {}
});

describe("Unified DanmakuTicker & GalleryComments seam", () => {
  it("renders approved comments in both the danmaku ticker and comment list and allows toggling", async () => {
    activeSpies.push(
      spyOn(client.comment, "list").mockResolvedValue({
        data: [
          {
            id: 101,
            content: "非常清爽的画廊排版",
            guestName: "Alice",
            approved: 1,
            createdAt: "2026-12-01T10:00:00Z",
            user: null,
          },
          {
            id: 102,
            content: "待审核外链 https://example.com",
            guestName: "Bob",
            approved: 0,
            createdAt: "2026-12-01T10:05:00Z",
            user: null,
          },
        ],
        error: null,
      } as any),
    );

    const config = new ConfigWrapper({ "comment.enabled": true }, defaultClientConfig);

    const { container, getAllByText, getByRole, queryByText } = render(
      <ClientConfigContext.Provider value={config}>
        <GalleryComments feedId="12" enabled={true} profile={null} />
      </ClientConfigContext.Provider>,
    );

    await waitFor(() => {
      expect(getAllByText(/非常清爽的画廊排版/).length).toBeGreaterThanOrEqual(2);
    });

    const ticker = container.querySelector("[data-danmaku-ticker='true']") as HTMLElement;
    expect(ticker).not.toBeNull();
    // Pending comment must NOT leak into danmaku ticker
    expect(ticker.textContent).not.toContain("待审核外链");

    const toggleBtn = getByRole("button", { name: "弹幕" });
    await act(async () => {
      fireEvent.click(toggleBtn);
    });
    expect(getByRole("button", { name: "已静默" }).isConnected).toBe(true);
    expect(queryByText(/已收起/)).not.toBeNull();
  });
});
