import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dir, "../../../..");
const CLIENT_SRC = join(REPO_ROOT, "client", "src");

function collectProdFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "__tests__" || entry === "test") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectProdFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe("Task 5: Global typography floor (>=12px), standard radii, and dead settings cleanup", () => {
  it("has zero micro-fonts (text-[8px]..text-[11px]) across client/src production files", () => {
    const violations: string[] = [];
    for (const file of collectProdFiles(CLIENT_SRC)) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/text-\[(8|9|10|10\.5|11)px\]/.test(line)) {
          violations.push(`${file.replace(CLIENT_SRC, "")}:${idx + 1}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it("has zero arbitrary rounded-[Npx] tokens across client/src production files", () => {
    const violations: string[] = [];
    for (const file of collectProdFiles(CLIENT_SRC)) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/rounded-\[[0-9]+px\]/.test(line)) {
          violations.push(`${file.replace(CLIENT_SRC, "")}:${idx + 1}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it("removes retired legacy settings.tsx and settings-appearance.tsx while preserving active aesthetic-studio.tsx", () => {
    expect(existsSync(join(CLIENT_SRC, "page", "settings.tsx"))).toBe(false);
    expect(existsSync(join(CLIENT_SRC, "page", "settings-appearance.tsx"))).toBe(false);
    expect(existsSync(join(CLIENT_SRC, "components", "in-situ", "aesthetic-studio.tsx"))).toBe(true);
  });

  it("enforces >= 13px font size on .rin-field in client/src/index.css", () => {
    const css = readFileSync(join(CLIENT_SRC, "index.css"), "utf8");
    const match = css.match(/\.rin-field\s*\{[\s\S]*?\}/);
    expect(match).not.toBeNull();
    expect(match?.[0]).toContain("text-[13px]");
  });
});
