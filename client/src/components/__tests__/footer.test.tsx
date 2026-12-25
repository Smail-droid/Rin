import "../../test/setup";
import { afterEach, describe, expect, it, mock } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { Router } from "wouter";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import Footer from "../footer";

if (typeof globalThis.location === "undefined" && typeof window !== "undefined") {
  (globalThis as unknown as { location: Location }).location = window.location;
}
if (typeof globalThis.Node === "undefined" && typeof window !== "undefined") {
  (globalThis as unknown as { Node: typeof window.Node }).Node = window.Node;
}

mock.module("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
    i18n: { language: "zh-CN", changeLanguage: mock() },
  }),
}));

afterEach(() => {
  cleanup();
});

describe("Task 6: Footer HTML sanitization security & class hardening", () => {
  it("strips dangerous tags, unsafe href protocols, and malicious class payloads while keeping safe links with noopener noreferrer", () => {
    const hostileHtml = [
      '<script>window.__xss=1</script>',
      '<iframe src="https://evil.example"></iframe>',
      '<style>body{display:none}</style>',
      '<a href="javascript:alert(1)" class="safe-link bad(1);expr=\'x\'" onclick="alert(1)">BadLink</a>',
      '<a href="https://beian.miit.gov.cn/" class="text-xs text-ink-muted hover:underline bad<tag>">京ICP备12345号</a>',
      '<span class="font-mono &quot;onmouseover=alert(1)">备案文本</span>',
      '<div class="valid_cls-1"><b>未闭合<div>容错',
    ].join("");

    const config = new ConfigWrapper({ footer: hostileHtml }, defaultClientConfig);
    const { container } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <Footer />
        </ClientConfigContext.Provider>
      </Router>
    );

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("style")).toBeNull();

    const links = Array.from(container.querySelectorAll("a"));
    const badLink = links.find((a) => a.textContent === "BadLink");
    expect(badLink).toBeDefined();
    expect(badLink?.getAttribute("href")).toBeNull();
    expect(badLink?.getAttribute("onclick")).toBeNull();
    // Unsafe characters like '(', ')', ';', '=', '\'' MUST be stripped from class
    const badClass = badLink?.getAttribute("class") || "";
    expect(badClass).not.toMatch(/[();'"<>`]/);

    const safeLink = links.find((a) => a.textContent === "京ICP备12345号");
    expect(safeLink).toBeDefined();
    expect(safeLink?.getAttribute("href")).toBe("https://beian.miit.gov.cn/");
    expect(safeLink?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(safeLink?.getAttribute("target")).toBe("_blank");
    const safeClass = safeLink?.getAttribute("class") || "";
    expect(safeClass).toContain("text-xs");
    expect(safeClass).toContain("hover:underline");
    expect(safeClass).not.toContain("<");
    expect(safeClass).not.toContain(">");

    const span = Array.from(container.querySelectorAll("span")).find((s) =>
      s.textContent?.includes("备案文本")
    );
    const spanClass = span?.getAttribute("class") || "";
    expect(spanClass).toContain("font-mono");
    expect(spanClass).not.toContain("=");
    expect(spanClass).not.toContain("(");
  });

  it("renders bottom RSS popover via body portal above overflow clipping with Escape and outside-click dismissal", () => {
    const config = new ConfigWrapper({ rss: true }, defaultClientConfig);
    const { container, getByRole } = render(
      <Router ssrPath="/">
        <ClientConfigContext.Provider value={config}>
          <Footer />
        </ClientConfigContext.Provider>
      </Router>,
    );

    const footerEl = container.querySelector("footer");
    expect(footerEl?.className).not.toContain("overflow-hidden");

    const rssButton = getByRole("button", { name: "RSS" });
    expect(rssButton.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(rssButton);
    expect(rssButton.getAttribute("aria-expanded")).toBe("true");

    const popover = document.body.querySelector("#footer-rss-popover");
    expect(popover).not.toBeNull();
    // Portaled directly to document.body outside <footer> so ancestor clipping cannot obscure it
    expect(footerEl?.contains(popover)).toBe(false);
    expect(popover?.className).toContain("fixed");
    expect(popover?.className).toContain("z-[9999]");
    expect(popover?.querySelector("a[href='/rss.xml']")).not.toBeNull();
    expect(popover?.querySelector("a[href='/atom.xml']")).not.toBeNull();
    expect(popover?.querySelector("a[href='/rss.json']")).not.toBeNull();

    // Outside click dismisses popover cleanly
    fireEvent.mouseDown(document.body);
    expect(document.body.querySelector("#footer-rss-popover")).toBeNull();
    expect(rssButton.getAttribute("aria-expanded")).toBe("false");

    // Reopen and dismiss with Escape
    fireEvent.click(rssButton);
    expect(document.body.querySelector("#footer-rss-popover")).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.body.querySelector("#footer-rss-popover")).toBeNull();
  });
});
