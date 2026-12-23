import "../../test/setup";
import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  MAC_THEMES,
  applyCustomPalettes,
  applyThemeColor,
  getContrastRatio,
  getMacThemeDefinition,
} from "../theme-color";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");
const CLIENT_SRC = join(REPO_ROOT, "client", "src");

function collectProdTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "__tests__" || entry === "test") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectProdTsxFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe("Task 2: Three-mode contrast, unified CSS tokens, and dark-mode safety guard", () => {
  it("guarantees >= 7:1 body contrast and >= 4.5:1 muted contrast across light, dusk, and dark surfaces/sidebars", () => {
    for (const theme of MAC_THEMES) {
      const { canvas, surface, sidebar, ink, inkMuted, codeBg, codeInk } = theme.tokens;
      expect(getContrastRatio(ink, surface)).toBeGreaterThanOrEqual(7);
      expect(getContrastRatio(ink, canvas)).toBeGreaterThanOrEqual(7);
      expect(getContrastRatio(inkMuted, surface)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(inkMuted, sidebar)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(inkMuted, canvas)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(codeInk, codeBg)).toBeGreaterThanOrEqual(7);
    }
  });

  it("keeps 3-mode surface/ink contrast foundation intact for color presets unless custom palette is explicitly enabled", () => {
    applyCustomPalettes({}, false);
    document.documentElement.setAttribute("data-color-mode", "dark");
    applyThemeColor("#A94B63", "#E48FA3", "sakura_paper");

    // Dark mode surface and ink must follow the dark MAC_THEMES contrast foundation, not preset overrides
    const darkBase = getMacThemeDefinition("dark").tokens;
    expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("43 48 61");
    expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("240 242 247");
    expect(document.documentElement.style.getPropertyValue("--rin-ink-muted-rgb")).toBe("179 186 201");
    expect(getContrastRatio(darkBase.ink, darkBase.surface)).toBeGreaterThanOrEqual(7);

    // Explicit custom palette override MUST take precedence when enabled
    applyCustomPalettes({ dark: { surface: "#1E212B", ink: "#F8FAFC" } }, true);
    expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("30 33 43");
    expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("248 250 252");

    // Reset
    applyCustomPalettes({}, false);
    document.documentElement.setAttribute("data-color-mode", "light");
  });

  it("aligns packages/ui/src/styles.css and client/src/index.css without conflicting defaults and provides complete dusk styles", () => {
    const uiCss = readFileSync(join(REPO_ROOT, "packages", "ui", "src", "styles.css"), "utf8");
    const clientCss = readFileSync(join(REPO_ROOT, "client", "src", "index.css"), "utf8");

    // Unified default theme RGB & ink/text aliases
    expect(uiCss).not.toContain("--theme-rgb: 252 70 107");
    expect(uiCss).toContain("--rin-ink-rgb:");
    expect(uiCss).toContain("--rin-ink-muted-rgb:");
    expect(uiCss).toContain("--rin-text-rgb:");
    expect(uiCss).toContain("--rin-text-muted-rgb:");

    // client/src/index.css explicitly defines --rin-surface-muted-rgb for all 3 modes
    const surfaceMutedMatches = clientCss.match(/--rin-surface-muted-rgb\s*:/g) || [];
    expect(surfaceMutedMatches.length).toBeGreaterThanOrEqual(3);

    // Complete dusk styling for tags, avatars, and markdown alerts
    expect(clientCss).toMatch(/\[data-color-mode="dusk"\]\s+\.me-tag/);
    expect(clientCss).toMatch(/\[data-color-mode="dusk"\]\s+\.avatar-tactile/);
    expect(clientCss).toMatch(/\[data-color-mode="dusk"\]\s+\.markdown-alert-note/);
  });

  it("has zero isolated fixed gray (text-neutral/gray/slate-500..700 without dark:text-) or hardcoded text-black in client/src production files", () => {
    const violations: string[] = [];
    const files = collectProdTsxFiles(CLIENT_SRC);
    for (const file of files) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/\btext-(neutral|gray|slate)-(500|600|700)\b/.test(line) && !/dark:text-/.test(line)) {
          violations.push(`${file.replace(CLIENT_SRC, "")}:${idx + 1}: ${line.trim().slice(0, 120)}`);
        }
        if (/(?<![:\w-])text-black\b/.test(line) && !/dark:text-/.test(line)) {
          violations.push(`${file.replace(CLIENT_SRC, "")}:${idx + 1}: ${line.trim().slice(0, 120)}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });
});
