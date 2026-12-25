import "../../test/setup";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { Router } from "wouter";
import { client } from "../../app/runtime";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import type { FeedListResponse } from "../../api/client";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    writable: true,
    value: window.location,
  });
}

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "zh-CN", changeLanguage: mock() },
  }),
}));

const activeSpies: Array<{ mockRestore: () => void }> = [];

afterEach(() => {
  cleanup();
  while (activeSpies.length > 0) {
    activeSpies.pop()?.mockRestore();
  }
});

describe("AdminDashboardPage zero-horizontal-scroll list & status-light / AI-switch controls", () => {
  it("renders responsive vertical rows without overflow-x-auto or min-w-[760px], and wires status lights, AI switch, and unified actions", async () => {
    const sampleFeeds = [
      {
        id: 101,
        title: "光影叙事与夜澜画廊",
        summary: "已有原始简介",
        content: "# 光影叙事\n\n正文内容",
        draft: 0,
        listed: 1,
        top: 0,
        ai_summary: "",
        ai_summary_status: "idle",
        ai_summary_error: "",
        createdAt: "2026-12-20T08:00:00Z",
        updatedAt: "2026-12-24T08:00:00Z",
        hashtags: [],
        user: { id: 1, username: "master", avatar: null },
        avatar: null,
        pv: 10,
        uv: 5,
      },
      {
        id: 102,
        title: "草稿随笔与加密篇",
        summary: "已生成的导读内容",
        content: "# 加密篇",
        draft: 1,
        listed: 1,
        top: 1,
        ai_summary: "已生成的导读内容",
        ai_summary_status: "done",
        ai_summary_error: "",
        createdAt: "2026-12-21T08:00:00Z",
        updatedAt: "2026-12-24T09:00:00Z",
        hashtags: [],
        user: { id: 1, username: "master", avatar: null },
        avatar: null,
        pv: 2,
        uv: 1,
      },
    ];

    const listSpy = spyOn(client.feed, "list").mockResolvedValue({
      data: {
        size: 2,
        data: sampleFeeds as unknown as FeedListResponse["data"],
        hasNext: false,
      },
    });

    const statsSpy = spyOn(client.config, "getDashboardStats").mockResolvedValue({
      data: {
        feeds: { total: 2, published: 1, draft: 1 },
        moments: 3,
        comments: { total: 4, pending: 0 },
        storage: { count: 2, totalBytes: 1024, status: "ok" },
      },
    });

    const updateSpy = spyOn(client.feed, "update").mockResolvedValue({});

    const setTopSpy = spyOn(client.feed, "setTop").mockResolvedValue({});

    const aiPipelineSpy = spyOn(client.config, "runAIPipeline").mockResolvedValue({
      data: { success: true, result: "ok", summary: "全新提炼的 AI 导读摘要" },
    });

    const originalFetch = globalThis.fetch;
    const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/api/feed/permissions")) {
        return new Response(
          JSON.stringify({
            "102": { mode: "password", tip: "生日密码", hasPassword: true },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/feed/permission/")) {
        return new Response(
          JSON.stringify({ mode: "public", tip: "", password: "" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/storage/stats")) {
        return new Response(
          JSON.stringify({
            imageCount: 2,
            imageBytes: 1024,
            musicCount: 0,
            totalBytes: 1024,
            remainingBytes: 10 * 1024 * 1024 * 1024 - 1024,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return originalFetch(input);
    });

    activeSpies.push(listSpy, statsSpy, updateSpy, setTopSpy, aiPipelineSpy, fetchSpy);

    const { AdminDashboardPage } = await import("../admin-dashboard");
    const config = new ConfigWrapper({ "site.name": "画廊随想" }, defaultClientConfig);

    const { container, getByRole, getByText } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <AdminDashboardPage />
        </ClientConfigContext.Provider>
      </Router>,
    );

    await waitFor(() => {
      expect(getByText("光影叙事与夜澜画廊")).toBeDefined();
      expect(getByText("草稿随笔与加密篇")).toBeDefined();
    });

    // Zero horizontal scroll table constraint
    expect(container.querySelector("table")).toBeNull();
    expect(container.querySelector(".overflow-x-auto")).toBeNull();
    expect(container.querySelector("[data-dashboard-list='true']")).not.toBeNull();

    const row101 = container.querySelector("[data-dashboard-row='101']") as HTMLElement;
    const row102 = container.querySelector("[data-dashboard-row='102']") as HTMLElement;
    expect(row101).not.toBeNull();
    expect(row102).not.toBeNull();

    // Status lights render compact indicators and toggle publish state
    const publishLight101 = row101.querySelector("[data-status-light='publish']") as HTMLButtonElement;
    expect(publishLight101.textContent).toContain("公开");
    fireEvent.click(publishLight101);
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(101, { draft: true, listed: true });
    });

    // Permission light opens permission control modal directly
    const permLight102 = row102.querySelector("[data-status-light='permission']") as HTMLButtonElement;
    expect(permLight102.textContent).toContain("密码");

    // AI summary toggle switch triggers runAIPipeline & persists summary
    const aiSwitch101 = getByRole("switch", { name: "文章 #101 AI 导读开关" });
    const aiSwitch102 = getByRole("switch", { name: "文章 #102 AI 导读开关" });
    expect(aiSwitch101.getAttribute("aria-checked")).toBe("false");
    expect(aiSwitch102.getAttribute("aria-checked")).toBe("true");

    fireEvent.click(aiSwitch101);
    await waitFor(() => {
      expect(aiPipelineSpy).toHaveBeenCalledWith({
        content: "# 光影叙事\n\n正文内容",
        stages: ["summary"],
      });
      expect(updateSpy).toHaveBeenCalledWith(101, {
        summary: "全新提炼的 AI 导读摘要",
        listed: true,
      });
      expect(aiSwitch101.getAttribute("aria-checked")).toBe("true");
    });

    // Unified action dock: 置顶 toggles top state
    const row101Group = getByRole("group", { name: "文章 #101 操作" });
    const pinBtn = row101Group.querySelector("button") as HTMLButtonElement;
    fireEvent.click(pinBtn);
    await waitFor(() => {
      expect(setTopSpy).toHaveBeenCalledWith(101, 1);
    });
  });
});
