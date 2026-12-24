import "../../test/setup";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  MAC_THEMES,
  applyCustomPalettes,
  applyThemeColor,
  evaluatePaletteContrast,
} from "../theme-color";
import { resolveColorMode, setThemeMode, getCurrentColorMode } from "../darkModeUtils";
import { DEFAULT_SIDEBAR_NAV_ITEMS, parseSidebarNavItems } from "../../hooks/useSiteConfig";
import { getTagColorTheme, TAG_COLOR_PALETTES } from "../../components/hashtag";
import { WorkbenchHost, WorkbenchOrb } from "../../components/workbench";
import { InSituAestheticStudio } from "../../components/in-situ/aesthetic-studio";
import { ProfileContext } from "../../state/profile";
import { ClientConfigContext, ConfigWrapper, defaultClientConfig } from "../../state/config";
import { Router } from "wouter";

const ORIGINAL_INNER_WIDTH = window.innerWidth;

function setViewportWidth(width: number) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    writable: true,
    value: width,
  });
  window.dispatchEvent(new Event("resize"));
}

afterEach(() => {
  cleanup();
  setViewportWidth(ORIGINAL_INNER_WIDTH);
});

describe("macOS Three-Mode Theme, Sidebar & Matte Tag Contracts", () => {
  it("provides 3 coordinated macOS themes (light, dusk, dark) with WCAG AA body and code contrast", () => {
    expect(MAC_THEMES.map((t) => t.id)).toEqual(["light", "dusk", "dark"]);
    for (const theme of MAC_THEMES) {
      const report = evaluatePaletteContrast(theme.id);
      expect(report.bodySafe).toBe(true);
      expect(report.codeSafe).toBe(true);
    }
  });

  it("supports dusk mode seamlessly and applies custom color overrides per base scheme", () => {
    setThemeMode("dusk");
    expect(getCurrentColorMode()).toBe("dusk");
    expect(document.documentElement.getAttribute("data-color-mode")).toBe("dusk");

    applyThemeColor(undefined, undefined, "mac_default");
    expect(document.documentElement.style.getPropertyValue("--rin-canvas-rgb")).toBe("239 230 214");
    expect(document.documentElement.style.getPropertyValue("--rin-surface-rgb")).toBe("250 244 232");

    applyCustomPalettes({ dusk: { accent: "#9a3412", codeBg: "#e4d9c5", codeInk: "#1c1917" } }, true);
    expect(document.documentElement.style.getPropertyValue("--theme-rgb")).toBe("154 52 18");
    expect(document.documentElement.style.getPropertyValue("--rin-code-bg-rgb")).toBe("228 217 197");

    // Reset back cleanly
    applyCustomPalettes({}, false);
    setThemeMode("light");
    expect(resolveColorMode("light")).toBe("light");
    expect(resolveColorMode("dusk")).toBe("dusk");
    expect(resolveColorMode("dark")).toBe("dark");
  });

  it("parses custom sidebar nav item ordering & enable/disable toggles safely", () => {
    const custom = JSON.stringify([
      { id: "music", label: "音廊", href: "/music", icon: "ri-disc-line", enabled: true },
      { id: "articles", label: "文章", href: "/articles", icon: "ri-article-line", enabled: false },
    ]);
    const parsed = parseSidebarNavItems(custom);
    expect(parsed[0].id).toBe("music");
    expect(parsed[0].enabled).toBe(true);
    expect(parsed[1].id).toBe("articles");
    expect(parsed[1].enabled).toBe(false);
    // Missing default items are appended automatically so no route is lost
    expect(parsed.length).toBe(DEFAULT_SIDEBAR_NAV_ITEMS.length);
  });

  it("maps tags deterministically to the 6-hue Morandi matte palette", () => {
    expect(TAG_COLOR_PALETTES.length).toBe(6);
    const a = getTagColorTheme("NodeQuality");
    const b = getTagColorTheme("NodeQuality");
    expect(a.id).toBe(b.id);
    expect(a.meTagClass).toContain("me-tag--");
  });

  it("opens WorkbenchOrb on a single mobile touch tap without requiring a long press, and ignores drag releases", () => {
    const onOpen = mock();
    const { getByRole } = render(<WorkbenchOrb onOpen={onOpen} />);
    const orb = getByRole("button", { name: "打开工作台" });

    // Single quick mobile touch tap with natural 8px finger jitter (< 14px threshold)
    fireEvent.pointerDown(orb, { clientX: 200, clientY: 300, pointerId: 1, pointerType: "touch", button: 0 });
    fireEvent.pointerMove(orb, { clientX: 205, clientY: 305, pointerId: 1, pointerType: "touch" });
    fireEvent.pointerUp(orb, { clientX: 205, clientY: 305, pointerId: 1, pointerType: "touch" });
    expect(onOpen).toHaveBeenCalledTimes(1);

    // Deliberate mobile drag (> 14px) should NOT open workbench
    fireEvent.pointerDown(orb, { clientX: 200, clientY: 300, pointerId: 2, pointerType: "touch", button: 0 });
    fireEvent.pointerMove(orb, { clientX: 240, clientY: 340, pointerId: 2, pointerType: "touch" });
    fireEvent.pointerUp(orb, { clientX: 240, clientY: 340, pointerId: 2, pointerType: "touch" });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("hides WorkbenchOrb, blocks WorkbenchHost opening, and omits particle canvas for mobile visitors (< 1024px) while preserving mobile admin access", () => {
    setViewportWidth(375);
    const visitorConfig = new ConfigWrapper(
      { "theme.ambience": "rain", "theme.ambience_intensity": "subtle" },
      defaultClientConfig,
    );

    const onOpen = mock();
    const visitorView = render(
      <Router ssrPath="/moments">
        <ClientConfigContext.Provider value={visitorConfig}>
          <ProfileContext.Provider value={null}>
            <WorkbenchHost />
            <InSituAestheticStudio />
          </ProfileContext.Provider>
        </ClientConfigContext.Provider>
      </Router>,
    );

    expect(visitorView.queryByRole("button", { name: "打开工作台" })).toBeNull();
    expect(document.querySelector("canvas[data-ambience-mode]")).toBeNull();

    // Dispatching global open event on mobile as visitor stays blocked
    window.dispatchEvent(new CustomEvent("rin:open-workbench", { detail: { section: "appearance" } }));
    expect(document.getElementById("rin-workbench-modal")).toBeNull();
    visitorView.unmount();

    // Mobile admin still sees orb & ambience controls
    const adminView = render(
      <Router ssrPath="/moments">
        <ClientConfigContext.Provider value={visitorConfig}>
          <ProfileContext.Provider value={{ id: 1, name: "admin", avatar: "", permission: true }}>
            <WorkbenchOrb onOpen={onOpen} />
            <InSituAestheticStudio />
          </ProfileContext.Provider>
        </ClientConfigContext.Provider>
      </Router>,
    );

    const adminOrb = adminView.getByRole("button", { name: "打开工作台" });
    expect(adminOrb).toBeDefined();
    expect(document.querySelector("canvas[data-ambience-mode='rain']")).not.toBeNull();
    fireEvent.click(adminOrb);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
