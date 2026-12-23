import "../../test/setup";
import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { Router } from "wouter";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  (globalThis as any).location = window.location;
}
if (typeof window !== "undefined") {
  (globalThis as any).Event = window.Event;
  (globalThis as any).CustomEvent = window.CustomEvent;
  if (!window.matchMedia) {
    window.matchMedia = (() => ({
      matches: false,
      media: "",
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as any;
  }
}

const createMemStorage = () => {
  const store: Record<string, string> = {};
  return {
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
};

if (typeof globalThis.sessionStorage === "undefined") {
  (globalThis as any).sessionStorage = createMemStorage();
}
if (typeof globalThis.localStorage === "undefined") {
  (globalThis as any).localStorage = createMemStorage();
}
if (typeof globalThis.requestAnimationFrame === "undefined") {
  (globalThis as any).requestAnimationFrame = (cb: FrameRequestCallback) =>
    setTimeout(() => cb(Date.now()), 0);
}
if (typeof globalThis.cancelAnimationFrame === "undefined") {
  (globalThis as any).cancelAnimationFrame = (id: any) => clearTimeout(id);
}

import { client } from "../../app/runtime";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { ProfileContext } from "../../state/profile";
import { formatFullDatePadded, formatMonthDay, parseUtcDate } from "../../utils/format";
import { MomentItem, type Moment } from "../../components/moment_item";
import { MomentsPage } from "../moments";
import { TimelinePage } from "../timeline";

const activeSpies: Array<{ mockRestore: () => void }> = [];

afterEach(() => {
  cleanup();
  while (activeSpies.length > 0) {
    activeSpies.pop()?.mockRestore();
  }
  try {
    sessionStorage.clear();
    localStorage.clear();
  } catch {
    // ignore storage cleanup errors in test env
  }
});

describe("TimelinePage sticky editorial year chronicle", () => {
  it("groups entries by descending year & month, filters via SegmentedTabs, and formats normalized UTC dates", async () => {
    const sqliteUtcFeed = "2026-08-15 18:30:00";
    const expectedParsed = parseUtcDate(sqliteUtcFeed)!;
    const expectedShortDate = formatMonthDay(expectedParsed).replace("-", " · ");
    const expectedFullDate = formatFullDatePadded(sqliteUtcFeed);

    activeSpies.push(
      spyOn(client.feed, "timeline").mockResolvedValue({
        data: [
          {
            id: 101,
            title: "仲夏夜的排版随记",
            createdAt: sqliteUtcFeed,
          },
          {
            id: 102,
            title: "秋日画册归档手记",
            createdAt: "2025-10-08T12:00:00Z",
          },
        ],
        error: null,
      } as any),
      spyOn(client.moments, "list").mockResolvedValue({
        data: {
          size: 1,
          data: [
            {
              id: 201,
              content: "#日常 晚风与街角胶片",
              createdAt: "2026-08-10 12:00:00",
              updatedAt: "2026-08-10 12:00:00",
              user: { id: 1, username: "80hou", avatar: "" },
            },
          ],
          hasNext: false,
        },
        error: null,
      } as any)
    );

    const config = new ConfigWrapper({}, defaultClientConfig);
    const { container, getByRole, getByText, queryByText } = render(
      <Router ssrPath="/timeline">
        <ClientConfigContext.Provider value={config}>
          <TimelinePage />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByText("CHRONICLE · 3").isConnected).toBe(true);
    });

    // Descending year sections with sticky left-rail display
    const yearSections = Array.from(container.querySelectorAll("section[data-timeline-year]"));
    expect(yearSections.map((el) => el.getAttribute("data-timeline-year"))).toEqual(["2026", "2025"]);

    const yearHeading2026 = yearSections[0].querySelector("h2");
    expect(yearHeading2026?.textContent).toBe("2026");
    expect(yearHeading2026?.className).toContain("text-ink/25");
    expect(yearHeading2026?.className).toContain("tabular-nums");

    // Monthly catalog strips (MM 月 · N 篇)
    expect(getByText("08 月 · 2 篇").isConnected).toBe(true);
    expect(getByText("10 月 · 1 篇").isConnected).toBe(true);

    // Normalized UTC date formatting on the right & exhibition index styling
    const feedLink = getByText("仲夏夜的排版随记").closest("a");
    expect(feedLink?.className).toContain("border-l-2");
    expect(feedLink?.className).toContain("border-theme/55");
    expect(feedLink?.className).toContain("hover:bg-surface/70");
    const feedTime = feedLink?.querySelector("time");
    expect(feedTime?.textContent).toBe(expectedShortDate);
    expect(feedTime?.getAttribute("title")).toBe(expectedFullDate);

    // Moment entry uses quiet dot instead of essay left rule
    const momentLink = getByText(/晚风与街角胶片/).closest("a");
    expect(momentLink?.getAttribute("data-timeline-type")).toBe("moment");
    expect(momentLink?.className).toContain("border-transparent");
    expect(momentLink?.querySelector("span.rounded-full")).not.toBeNull();

    // SegmentedTabs filter: 手记
    fireEvent.click(getByRole("button", { name: "手记" }));
    expect(getByText("CHRONICLE · 2").isConnected).toBe(true);
    expect(getByText("仲夏夜的排版随记").isConnected).toBe(true);
    expect(getByText("秋日画册归档手记").isConnected).toBe(true);
    expect(queryByText(/晚风与街角胶片/)).toBeNull();
    expect(getByText("08 月 · 1 篇").isConnected).toBe(true);

    // SegmentedTabs filter: 片刻
    fireEvent.click(getByRole("button", { name: "片刻" }));
    expect(getByText("CHRONICLE · 1").isConnected).toBe(true);
    expect(queryByText("仲夏夜的排版随记")).toBeNull();
    expect(queryByText("秋日画册归档手记")).toBeNull();
    expect(getByText(/晚风与街角胶片/).isConnected).toBe(true);
    expect(container.querySelector("section[data-timeline-year='2025']")).toBeNull();

    // SegmentedTabs filter: 全部
    fireEvent.click(getByRole("button", { name: "全部" }));
    expect(getByText("CHRONICLE · 3").isConnected).toBe(true);
    expect(container.querySelector("section[data-timeline-year='2025']")).not.toBeNull();
  });
});

describe("MomentItem folded letterpress slip & MomentsPage writing pad", () => {
  const sampleMoment: Moment = {
    id: 77,
    content: [
      "#灵感 #随笔 今天在画廊散步，记录下窗边柔和的午后光线与长廊里静谧的纸墨气息，顺手整理了一叠旧明信片、银盐胶片样张与早期草图手稿，仔细核对完每一页展签的日期与拍摄地点，随后又把桌上的速写本、钢笔墨水瓶与装裱卡纸逐一归位，趁着傍晚余晖尚未散去，把沿途拍下的光影细节和展陈构想一并记在随身便签本上，准备周末再把整组摄影笔记和色卡索引全部归档并重新校对一遍版面呼吸感。",
      "",
      "第二段展开正文：旧纸页与微光胶片的质感只在展开后显现。",
      "",
      "![img1](https://example.com/1.jpg)",
      "![img2](https://example.com/2.jpg)",
      "![img3](https://example.com/3.jpg)",
      "![img4](https://example.com/4.jpg)",
    ].join("\n"),
    createdAt: "2026-09-10 12:00:00",
    updatedAt: "2026-09-10 12:00:00",
    user: {
      id: 1,
      username: "80hou",
      avatar: "",
    },
    comments: [
      {
        id: 501,
        content: "光线质感很安静",
        guestName: "樱落喵",
        approved: 1,
        createdAt: "2026-09-10T13:00:00Z",
        user: null,
      },
    ],
  };

  it("renders collapsed summary with tag chips and micro image strip, expands on click, and toggles comments", () => {
    const config = new ConfigWrapper({}, defaultClientConfig);
    const { container, getByRole, getByText, queryByText } = render(
      <Router ssrPath="/moments">
        <ProfileContext.Provider value={undefined}>
          <ClientConfigContext.Provider value={config}>
            <MomentItem
              moment={sampleMoment}
              onDelete={() => {}}
              onEdit={() => {}}
              canManage={false}
            />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>
    );

    const article = container.querySelector("article")!;
    expect(article.getAttribute("data-moment-expanded")).toBe("false");
    expect(article.className).toContain("border-l-transparent");

    // Collapsed summary, tag chips, and micro preview strip (+1 overflow)
    const summary = getByText(/今天在画廊散步，记录下窗边柔和的午后光线/);
    expect(summary.className).toContain("text-[15px]");
    expect(summary.className).toContain("text-ink");
    expect(getByText("#灵感").isConnected).toBe(true);
    expect(getByText("#随笔").isConnected).toBe(true);
    expect(container.querySelectorAll("[data-moment-thumbs='true'] img").length).toBe(3);
    expect(getByText("+1").isConnected).toBe(true);

    // Full body and comments toggle hidden while collapsed
    expect(queryByText(/第二段展开正文/)).toBeNull();
    expect(queryByText("查看留言 (1)")).toBeNull();

    // Click slip summary to expand
    fireEvent.click(summary);
    expect(article.getAttribute("data-moment-expanded")).toBe("true");
    expect(article.className).toContain("border-l-2");
    expect(article.className).toContain("border-l-theme/65");
    expect(getByText(/第二段展开正文/).isConnected).toBe(true);
    expect(getByRole("button", { name: "收起动态详情" }).getAttribute("aria-expanded")).toBe("true");

    // Toggle comments open and verify inner clicks do not collapse the slip
    const commentsBtn = getByRole("button", { name: /查看留言 \(1\)/ });
    fireEvent.click(commentsBtn);
    const commentText = getByText("光线质感很安静");
    expect(commentText.isConnected).toBe(true);

    fireEvent.click(commentText);
    expect(article.getAttribute("data-moment-expanded")).toBe("true");

    // Collapse comments then collapse slip
    fireEvent.click(getByRole("button", { name: "收起留言" }));
    expect(queryByText("光线质感很安静")).toBeNull();

    fireEvent.click(getByRole("button", { name: "收起动态详情" }));
    expect(article.getAttribute("data-moment-expanded")).toBe("false");
  });

  it("renders a calm minimal admin writing pad with semantic tokens on MomentsPage", async () => {
    activeSpies.push(
      spyOn(client.moments, "list").mockResolvedValue({
        data: { size: 0, data: [], hasNext: false },
        error: null,
      } as any)
    );

    const config = new ConfigWrapper({}, defaultClientConfig);
    const { container, getByRole } = render(
      <Router ssrPath="/moments">
        <ProfileContext.Provider value={{ id: 1, name: "80hou", avatar: "", permission: true }}>
          <ClientConfigContext.Provider value={config}>
            <MomentsPage />
          </ClientConfigContext.Provider>
        </ProfileContext.Provider>
      </Router>
    );

    await waitFor(() => {
      expect(getByRole("button", { name: /记录新灵感|moments\.new_moment/ }).isConnected).toBe(true);
    });

    fireEvent.click(getByRole("button", { name: /记录新灵感|moments\.new_moment/ }));
    const composer = container.querySelector("[data-moment-composer='true']")!;
    expect(composer).not.toBeNull();
    expect(composer.className).toContain("bg-surface/80");
    expect(composer.className).toContain("border-hairline");
    expect(composer.className).not.toContain("border-black");
    expect(composer.className).not.toContain("text-neutral");
  });
});
