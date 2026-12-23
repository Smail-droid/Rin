import "../../test/setup";
import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import { client } from "../../app/runtime";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { HomeHubPage } from "../home-hub";

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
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

describe("HomeHubPage starlight friend tooltips", () => {
  it("strips raw HTML metadata comments and category prefixes from friend tooltips and falls back to host when bio is empty", async () => {
    const friendsPayload = {
      friend_list: [
        {
          id: 101,
          name: "星海笔记",
          url: "https://star.example.org/blog",
          avatar: "https://star.example.org/avatar.png",
          desc: '<!--space:https://www.nodeseek.com/space/39375|probe:https://tz.star.example.org|nodes:4|ns:%7B%22rank%22%3A6%7D|avatarMode:dual--> [技术] 慢下来写字与记录生活',
          accepted: 1,
          sort_order: 1,
        },
        {
          id: 102,
          name: "纯元邻站",
          url: "https://puremeta.example.net/",
          avatar: "https://puremeta.example.net/logo.png",
          desc: '<!--space:https://www.nodeseek.com/space/10086|ns:{"rank":3,"coin":50}-->',
          accepted: 1,
          sort_order: 2,
        },
      ],
    };

    activeSpies.push(
      spyOn(client.friend, "list").mockResolvedValue({ data: friendsPayload, error: null } as unknown as Awaited<ReturnType<typeof client.friend.list>>)
    );

    const config = new ConfigWrapper(
      { "site.name": "画廊随想", "site.description": "独立画廊笔记" },
      defaultClientConfig
    );

    const { container } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <HomeHubPage />
        </ClientConfigContext.Provider>
      </Router>
    );

    await waitFor(() => {
      const tooltips = container.querySelectorAll('[role="tooltip"]');
      expect(tooltips.length).toBeGreaterThanOrEqual(2);
    });

    const tip1 = container.querySelector("#starlight-friend-tip-101");
    const tip2 = container.querySelector("#starlight-friend-tip-102");

    expect(tip1).not.toBeNull();
    expect(tip1?.textContent).toContain("慢下来写字与记录生活");
    expect(tip1?.textContent).not.toContain("<!--");
    expect(tip1?.textContent).not.toContain("-->");
    expect(tip1?.textContent).not.toContain("{");
    expect(tip1?.textContent).not.toContain("[技术]");

    expect(tip2).not.toBeNull();
    expect(tip2?.textContent).toContain("puremeta.example.net");
    expect(tip2?.textContent).not.toContain("<!--");
    expect(tip2?.textContent).not.toContain("{");
  });
});
