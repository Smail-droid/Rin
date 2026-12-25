import { describe, expect, it } from "bun:test";
import { render } from "@testing-library/react";
import { Helmet } from "react-helmet";
import {
  ClientConfigContext,
  ConfigWrapper,
  defaultClientConfig,
} from "../../state/config";
import {
  SeoHead,
  buildSeoDescription,
  resolveAbsoluteClientUrl,
  resolveCanonicalUrl,
  stripSeoMarkdown,
} from "../seo-head";

describe("SeoHead utilities & component", () => {
  it("strips Markdown, HTML comments, and HTML tags into plaintext", () => {
    const raw =
      "<!-- hidden -->\n# Heading\n> Quote\n![cover](https://img.test/a.png)\nSee [Docs](https://docs.test) and `code` **bold** <br/> end.";
    const stripped = stripSeoMarkdown(raw);
    expect(stripped).toBe("Heading Quote See Docs and code bold end.");
    expect(stripped).not.toContain("hidden");
    expect(stripped).not.toContain("![");
  });

  it("builds bounded descriptions with clean fallback", () => {
    expect(buildSeoDescription("", "**Fallback** text", 40)).toBe("Fallback text");
    expect(buildSeoDescription("A".repeat(30), "", 10)).toBe("AAAAAAAAA…");
  });

  it("resolves canonical and absolute asset URLs using configured origin", () => {
    expect(resolveCanonicalUrl("/feed/42", "https://blog.170705.xyz/")).toBe(
      "https://blog.170705.xyz/feed/42",
    );
    expect(resolveAbsoluteClientUrl("/api/blob/avatar.png", "https://blog.170705.xyz/")).toBe(
      "https://blog.170705.xyz/api/blob/avatar.png",
    );
    expect(resolveAbsoluteClientUrl("//cdn.example.com/a.webp", "https://blog.170705.xyz")).toBe(
      "https://cdn.example.com/a.webp",
    );
  });

  it("emits canonical link, non-empty og:site_name, absolute og:image, and robots tags via Helmet", () => {
    interface HelmetLinkTag {
      rel?: string;
      href?: string;
    }
    interface HelmetMetaTag {
      name?: string;
      property?: string;
      content?: string;
    }

    const config = new ConfigWrapper(
      {
        "site.name": "我的画廊博客",
        "site.description": "默认站点介绍",
        "site.avatar": "/api/blob/avatar.png",
        "seo.canonical_url": "https://blog.170705.xyz",
      },
      defaultClientConfig,
    );

    const { unmount } = render(
      <ClientConfigContext.Provider value={config}>
        <SeoHead
          title="测试文章 - 我的画廊博客"
          description="![封面](https://img.test/a.png) 正文 **摘要** 内容"
          canonicalPath="/test-article"
          ogTitle="测试文章"
          ogType="article"
          keywords="架构, SEO"
        />
      </ClientConfigContext.Provider>,
    );

    const head = Helmet.peek();
    const linkTags = head.linkTags as HelmetLinkTag[];
    const metaTags = head.metaTags as HelmetMetaTag[];
    expect(head.title).toBe("测试文章 - 我的画廊博客");
    expect(linkTags.some((l) => l.rel === "canonical" && l.href === "https://blog.170705.xyz/test-article")).toBe(true);
    expect(metaTags.some((m) => m.property === "og:site_name" && m.content === "我的画廊博客")).toBe(true);
    expect(metaTags.some((m) => m.property === "og:image" && m.content === "https://blog.170705.xyz/api/blob/avatar.png")).toBe(true);
    expect(metaTags.some((m) => m.name === "description" && m.content === "正文 摘要 内容")).toBe(true);
    expect(metaTags.some((m) => m.name === "robots" && m.content === "index, follow")).toBe(true);
    unmount();
  });

  it("emits noindex, nofollow when noindex=true", () => {
    interface HelmetMetaTag {
      name?: string;
      content?: string;
    }

    const config = new ConfigWrapper(
      {
        "site.name": "我的画廊博客",
        "seo.canonical_url": "https://blog.170705.xyz",
      },
      defaultClientConfig,
    );

    const { unmount } = render(
      <ClientConfigContext.Provider value={config}>
        <SeoHead title="搜索 - 我的画廊博客" canonicalPath="/search" noindex />
      </ClientConfigContext.Provider>,
    );

    const head = Helmet.peek();
    const metaTags = head.metaTags as HelmetMetaTag[];
    expect(metaTags.some((m) => m.name === "robots" && m.content === "noindex, nofollow")).toBe(true);
    unmount();
  });
});
