import "../../test/setup";
import { afterEach, describe, expect, it, mock } from "bun:test";
import { cleanup, render } from "@testing-library/react";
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
});
