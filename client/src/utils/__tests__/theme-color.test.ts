import "../../test/setup";
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  ACCENT_COLOR_PRESETS,
  DEFAULT_THEME_OPACITY,
  DEFAULT_THEME_PRESET,
  MAC_THEMES,
  MULTI_COLOR_PALETTES,
  THEME_PRESETS,
  applyPartitionSkin,
  applyThemeColor,
  applyThemeFontFamily,
  applyThemeOpacity,
  applyThemePalette,
  applyThemeTitleEffect,
  applyThemeTitleFont,
  applyThemeWallpaper,
  evaluatePaletteContrast,
  getContrastRatio,
  normalizeThemeColor,
  normalizeThemeOpacity,
} from "../theme-color";
import { setThemeMode } from "../darkModeUtils";

describe("theme-color utils", () => {
  describe("normalizeThemeOpacity", () => {
    it("returns valid opacity within 30 to 100 range", () => {
      expect(normalizeThemeOpacity(100)).toBe(100);
      expect(normalizeThemeOpacity(85)).toBe(85);
      expect(normalizeThemeOpacity(70)).toBe(70);
      expect(normalizeThemeOpacity(50)).toBe(50);
    });

    it("clamps values outside bounds", () => {
      expect(normalizeThemeOpacity(120)).toBe(100);
      expect(normalizeThemeOpacity(10)).toBe(30);
    });

    it("parses valid string inputs", () => {
      expect(normalizeThemeOpacity("85")).toBe(85);
      expect(normalizeThemeOpacity("70")).toBe(70);
    });

    it("falls back to default on invalid values", () => {
      expect(normalizeThemeOpacity(null)).toBe(DEFAULT_THEME_OPACITY);
      expect(normalizeThemeOpacity(undefined)).toBe(DEFAULT_THEME_OPACITY);
      expect(normalizeThemeOpacity("not-a-number")).toBe(DEFAULT_THEME_OPACITY);
    });
  });

  describe("THEME_PRESETS", () => {
    it("includes required high-aesthetic themes", () => {
      const ids = THEME_PRESETS.map((p) => p.id);
      expect(ids).toContain("sakura_paper");
      expect(ids).toContain("warm_wheat");
      expect(ids).toContain("paper_ink");
      expect(ids).toContain("cyber_cold");
      expect(ids).toContain("aoi_sora");
      expect(ids).toContain("midnight_deep");
      expect(ids).toContain("sakura");

      const names = THEME_PRESETS.map((p) => p.name);
      expect(names).toContain("樱雪纸墨");
      expect(names).toContain("暖麦护眼");
      expect(names).toContain("极简纸墨");
      expect(names).toContain("赛博冷萃");
      expect(names).toContain("和风青空");
      expect(names).toContain("午夜深邃");
    });

    it("every preset has valid color and previewBg", () => {
      for (const preset of THEME_PRESETS) {
        expect(preset.color.startsWith("#")).toBe(true);
        expect(preset.previewBg.startsWith("#")).toBe(true);
        expect(preset.description.length).toBeGreaterThan(0);
      }
    });
  });

  describe("ACCENT_COLOR_PRESETS", () => {
    it("has a rich palette of accent colors", () => {
      expect(ACCENT_COLOR_PRESETS.length).toBeGreaterThanOrEqual(12);
      for (const color of ACCENT_COLOR_PRESETS) {
        expect(color.startsWith("#")).toBe(true);
      }
    });
  });

  describe("applyThemeOpacity & applyThemeColor", () => {
    it("applies opacity CSS custom variables", () => {
      applyThemeOpacity(85);
      expect(document.documentElement.style.getPropertyValue("--rin-surface-alpha")).toBe("0.85");
      expect(document.documentElement.style.getPropertyValue("--rin-glass-opacity")).toBe("85%");
      expect(document.documentElement.style.getPropertyValue("--rin-glass-blur")).not.toBe("0px");

      applyThemeOpacity(100);
      expect(document.documentElement.style.getPropertyValue("--rin-surface-alpha")).toBe("1");
      expect(document.documentElement.style.getPropertyValue("--rin-glass-blur")).toBe("0px");
    });

    it("applies theme RGB custom variables", () => {
      expect(normalizeThemeColor("#2563eb")).toBe("#2563eb");
      expect(normalizeThemeColor(null)).toBe("#fc466b");
      applyThemeColor("#2563eb");
      expect(document.documentElement.style.getPropertyValue("--theme-rgb")).toBe("37 99 235");
    });

    it("keeps vibrant palette colors legible in both light and dark modes without muddy grey fallback", () => {
      const sakura = MULTI_COLOR_PALETTES.find((p) => p.id === "sakura")!;
      expect(sakura.primary).toBe("#fc466b");
      expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(18);
      expect(ACCENT_COLOR_PRESETS.length).toBeGreaterThanOrEqual(16);
      for (const palette of MULTI_COLOR_PALETTES) {
        expect(palette.primary.startsWith("#")).toBe(true);
        expect(palette.primaryDark.startsWith("#")).toBe(true);
      }
    });

    it("updates canvas and surface semantic tokens when applying palette in light/dark mode", () => {
      const ink = MULTI_COLOR_PALETTES.find((p) => p.id === "paper_ink")!;
      document.documentElement.setAttribute("data-color-mode", "light");
      applyThemePalette(ink);
      expect(document.documentElement.style.getPropertyValue("--theme-rgb")).toBe("39 39 42");
      expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("255 255 255");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("29 29 31");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-muted-rgb")).toBe("94 94 99");

      document.documentElement.setAttribute("data-color-mode", "dark");
      applyThemePalette(ink);
      // 夜阑模式下极暗纸墨主色自动提亮为清透靛蓝，表面与墨色锚定柔和深灰 macBase 底盘
      expect(document.documentElement.style.getPropertyValue("--theme-rgb")).toBe("99 102 241");
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("34 38 49");
      expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("43 48 61");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("240 242 247");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-muted-rgb")).toBe("179 186 201");
      document.documentElement.setAttribute("data-color-mode", "light");
    });

    it("toggles has-wallpaper and no-wallpaper body classes cleanly to prevent double gradients", () => {
      applyThemeWallpaper("radial-gradient(circle, red, blue)", 40);
      expect(document.body.classList.contains("has-wallpaper")).toBe(true);
      expect(document.body.classList.contains("no-wallpaper")).toBe(false);

      applyThemeWallpaper("none", 0);
      expect(document.body.classList.contains("no-wallpaper")).toBe(true);
      expect(document.body.classList.contains("has-wallpaper")).toBe(false);
    });

    it("caps CSS gradient wallpaper opacity more gently in dark mode than light mode", () => {
      document.documentElement.setAttribute("data-color-mode", "light");
      applyThemeWallpaper("radial-gradient(circle, rgba(252,70,107,0.12), transparent)", 35);
      expect(document.documentElement.style.getPropertyValue("--rin-wallpaper-opacity")).toBe("0.28");

      document.documentElement.setAttribute("data-color-mode", "dark");
      applyThemeWallpaper("radial-gradient(circle, rgba(252,70,107,0.12), transparent)", 35);
      expect(document.documentElement.style.getPropertyValue("--rin-wallpaper-opacity")).toBe("0.14");

      document.documentElement.setAttribute("data-color-mode", "light");
    });

    it("applies coordinated sakura_paper semantic surface tokens in light and dark modes with WCAG AA contrast", () => {
      expect(DEFAULT_THEME_PRESET).toBe("sakura_paper");
      const sakuraPaper = MULTI_COLOR_PALETTES.find((p) => p.id === "sakura_paper")!;
      expect(sakuraPaper).toBeDefined();
      expect(sakuraPaper.primary).toBe("#A94B63");

      document.documentElement.setAttribute("data-color-mode", "light");
      applyThemePalette(sakuraPaper);

      expect(document.documentElement.style.getPropertyValue("--theme-rgb")).toBe("169 75 99");
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("253 251 252");
      expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("255 255 255");
      expect(document.documentElement.style.getPropertyValue("--rin-elevated-rgb")).toBe("255 255 255");
      expect(document.documentElement.style.getPropertyValue("--rin-sidebar-rgb")).toBe("238 240 244");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("29 29 31");
      expect(document.documentElement.style.getPropertyValue("--rin-text-rgb")).toBe("29 29 31");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-muted-rgb")).toBe("94 94 99");
      expect(document.documentElement.style.getPropertyValue("--rin-hairline-rgb")).toBe("226 229 234");

      document.documentElement.setAttribute("data-color-mode", "dark");
      applyThemePalette(sakuraPaper);

      expect(document.documentElement.style.getPropertyValue("--theme-rgb")).toBe("228 143 163");
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("34 38 49");
      expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("43 48 61");
      expect(document.documentElement.style.getPropertyValue("--rin-elevated-rgb")).toBe("52 58 73");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("240 242 247");
      expect(document.documentElement.style.getPropertyValue("--rin-text-rgb")).toBe("240 242 247");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-muted-rgb")).toBe("179 186 201");
      expect(document.documentElement.style.getPropertyValue("--rin-hairline-rgb")).toBe("62 69 86");

      expect(MULTI_COLOR_PALETTES.length).toBe(THEME_PRESETS.length);
      expect(MULTI_COLOR_PALETTES.length).toBe(20);
      for (const preset of THEME_PRESETS) {
        const matched = MULTI_COLOR_PALETTES.find((p) => p.id === preset.id);
        expect(matched).toBeDefined();
        expect(matched!.primary.toLowerCase()).toBe(preset.color.toLowerCase());
      }

      for (const palette of MULTI_COLOR_PALETTES) {
        expect(getContrastRatio(palette.inkLight, palette.tintLight)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(palette.inkLight, palette.surfaceLight)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(palette.inkDark, palette.tintDark)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(palette.inkDark, palette.surfaceDark)).toBeGreaterThanOrEqual(4.5);
        if (palette.id !== "paper_ink") {
          expect(getContrastRatio(palette.primaryDark, palette.surfaceDark)).toBeGreaterThanOrEqual(4.5);
        }
      }

      // Upgraded primary & muted contrast checks on light surface
      expect(getContrastRatio(sakuraPaper.inkMutedLight, sakuraPaper.tintLight)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(sakuraPaper.primary, sakuraPaper.surfaceLight)).toBeGreaterThanOrEqual(4.5);
      for (const id of ["golden_sunset", "mint_soda", "forest_mist"]) {
        const p = MULTI_COLOR_PALETTES.find((x) => x.id === id)!;
        expect(getContrastRatio(p.primary, p.surfaceLight)).toBeGreaterThanOrEqual(4.5);
      }

      document.documentElement.setAttribute("data-color-mode", "light");
    });

    it("guarantees WCAG AA >= 4.5:1 across all 3 MAC_THEMES for body, code, and accent-on-surface", () => {
      expect(MAC_THEMES.length).toBe(3);
      const darkTheme = MAC_THEMES.find((t) => t.id === "dark")!;
      expect(darkTheme.tokens.canvas).toBe("#222631");
      expect(darkTheme.tokens.surface).toBe("#2B303D");
      for (const theme of MAC_THEMES) {
        const report = evaluatePaletteContrast(theme.id);
        expect(report.bodyRatio).toBeGreaterThanOrEqual(7);
        expect(report.bodySafe).toBe(true);
        expect(getContrastRatio(theme.tokens.ink, theme.tokens.sidebar)).toBeGreaterThanOrEqual(7);
        expect(getContrastRatio(theme.tokens.inkMuted, theme.tokens.surface)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(theme.tokens.inkMuted, theme.tokens.sidebar)).toBeGreaterThanOrEqual(4.5);
        expect(report.codeRatio).toBeGreaterThanOrEqual(4.5);
        expect(report.codeSafe).toBe(true);
        expect(report.accentRatio).toBeGreaterThanOrEqual(4.5);
        expect(report.accentSafe).toBe(true);
        expect(getContrastRatio(theme.tokens.accent, theme.tokens.surface)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("applies and clears partition skin CSS variables cleanly", () => {
      applyPartitionSkin({
        sidebarBgUrl: "https://example.com/side.jpg",
        sidebarOpacity: 45,
        sidebarBlur: 6,
        mainBgUrl: "radial-gradient(circle, rgba(169,75,99,0.12), transparent)",
        mainOpacity: 25,
        mainBlur: 2,
        activeAccent: "#9A4E12",
      });
      const rootStyle = document.documentElement.style;
      expect(rootStyle.getPropertyValue("--rin-sidebar-bg-img")).toBe("url('https://example.com/side.jpg')");
      expect(rootStyle.getPropertyValue("--rin-sidebar-bg-opacity")).toBe("0.45");
      expect(rootStyle.getPropertyValue("--rin-sidebar-bg-blur")).toBe("6px");
      expect(rootStyle.getPropertyValue("--rin-main-bg-img")).toBe("radial-gradient(circle, rgba(169,75,99,0.12), transparent)");
      expect(rootStyle.getPropertyValue("--rin-main-bg-opacity")).toBe("0.25");
      expect(rootStyle.getPropertyValue("--rin-main-bg-blur")).toBe("2px");
      expect(rootStyle.getPropertyValue("--rin-nav-accent-rgb")).toBe("154 78 18");

      applyPartitionSkin({});
      expect(rootStyle.getPropertyValue("--rin-sidebar-bg-img")).toBe("none");
      expect(rootStyle.getPropertyValue("--rin-sidebar-bg-opacity")).toBe("0");
      expect(rootStyle.getPropertyValue("--rin-main-bg-img")).toBe("none");
      expect(rootStyle.getPropertyValue("--rin-nav-accent-rgb")).toBe("");
    });

    it("debounces theme-transitioning class cleanup on rapid setThemeMode toggles and swaps tokens synchronously without * selector storm", async () => {
      applyThemeColor(undefined, undefined, "mac_default");
      applyThemeWallpaper("none", 0);

      setThemeMode("dark");
      expect(document.documentElement.getAttribute("data-color-mode")).toBe("dark");
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("34 38 49");
      expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("43 48 61");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("240 242 247");
      expect(document.body.classList.contains("no-wallpaper")).toBe(true);
      expect(document.body.classList.contains("has-wallpaper")).toBe(false);

      setThemeMode("dusk");
      expect(document.documentElement.getAttribute("data-color-mode")).toBe("dusk");
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("239 230 214");
      expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("250 244 232");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("58 48 37");

      setThemeMode("light");
      expect(document.documentElement.classList.contains("theme-transitioning")).toBe(true);
      expect(document.documentElement.getAttribute("data-color-mode")).toBe("light");
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("245 246 248");
      expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("255 255 255");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("29 29 31");

      await new Promise((r) => setTimeout(r, 200));
      expect(document.documentElement.classList.contains("theme-transitioning")).toBe(false);

      // Gradient wallpaper opacity updates synchronously on mode change when active
      applyThemeWallpaper("radial-gradient(circle, rgba(252,70,107,0.12), transparent)", 35);
      setThemeMode("dark");
      expect(document.documentElement.style.getPropertyValue("--rin-wallpaper-opacity")).toBe("0.14");
      setThemeMode("light");
      expect(document.documentElement.style.getPropertyValue("--rin-wallpaper-opacity")).toBe("0.28");
      applyThemeWallpaper("none", 0);
      await new Promise((r) => setTimeout(r, 200));

      // Verify index.css does not use global *, *::before, *::after transition storm
      const css = readFileSync(resolve(import.meta.dir, "../../index.css"), "utf8");
      expect(css).not.toMatch(/html\.theme-transitioning\s*\*/);
      expect(css).not.toMatch(/html\.theme-transitioning\s*\*::before/);
      expect(css).toMatch(/html\.theme-transitioning\s+body\s*\{[\s\S]*transition:\s*background-color\s+140ms\s+ease-out;/);
    });

    it("uses sakura_paper as calm fallback when applyThemeColor receives undefined", () => {
      document.documentElement.setAttribute("data-color-mode", "light");
      applyThemeColor(undefined);
      expect(document.documentElement.style.getPropertyValue("--theme-rgb")).toBe("169 75 99");
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("253 251 252");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe("29 29 31");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-muted-rgb")).toBe("94 94 99");
    });

    it("supports warm_wheat and all core theme palettes cleanly", () => {
      const ids = MULTI_COLOR_PALETTES.map((p) => p.id);
      for (const id of [
        "sakura_paper",
        "warm_wheat",
        "sakura",
        "aoi_sora",
        "midnight_deep",
        "violet_twilight",
        "mint_soda",
        "paper_ink",
      ]) {
        expect(ids).toContain(id);
      }

      const wheat = MULTI_COLOR_PALETTES.find((p) => p.id === "warm_wheat")!;
      document.documentElement.setAttribute("data-color-mode", "light");
      applyThemePalette(wheat);
      expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).not.toBe("255 255 255");
      expect(document.documentElement.style.getPropertyValue("--rin-ink-rgb")).toBe(
        document.documentElement.style.getPropertyValue("--rin-text-rgb")
      );
    });
  });

  describe("orthogonal typography & title effects", () => {
    it("applies sans, serif, kai, and mono stacks to title and body fonts", () => {
      applyThemeTitleFont("serif");
      expect(document.documentElement.style.getPropertyValue("--rin-title-font-family")).toContain("Noto Serif SC");
      expect(document.documentElement.getAttribute("data-title-font")).toBe("serif");

      applyThemeTitleFont("kai");
      expect(document.documentElement.style.getPropertyValue("--rin-title-font-family")).toContain("LXGW WenKai");
      expect(document.documentElement.getAttribute("data-title-font")).toBe("kai");

      applyThemeTitleFont("mono");
      expect(document.documentElement.style.getPropertyValue("--rin-title-font-family")).toContain("monospace");
      expect(document.documentElement.getAttribute("data-title-font")).toBe("mono");

      applyThemeTitleFont("sans");
      expect(document.documentElement.style.getPropertyValue("--rin-title-font-family")).toContain("sans-serif");
      expect(document.documentElement.getAttribute("data-title-font")).toBe("sans");

      applyThemeFontFamily("kai");
      expect(document.documentElement.style.getPropertyValue("--rin-font-family")).toContain("LXGW WenKai");
    });

    it("applies all 5 title effects independently of title font", () => {
      applyThemeTitleFont("serif");
      for (const effect of ["clean", "soft_glow", "editorial_rule", "tactile_ink", "neon_prism"] as const) {
        applyThemeTitleEffect(effect);
        expect(document.documentElement.getAttribute("data-title-effect")).toBe(effect);
        expect(document.documentElement.getAttribute("data-title-font")).toBe("serif");
      }
    });
  });
});
