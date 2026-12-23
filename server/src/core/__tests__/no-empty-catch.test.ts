import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const SERVER_SRC = resolve(import.meta.dir, "../..");

function collectServerProdFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "__tests__") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectServerProdFiles(full));
    } else if (/\.ts$/.test(entry) && !/\.test\.ts$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe("Task 6: Server zero silent empty catch blocks guard", () => {
  it("contains zero silent empty catch {} blocks across server/src production files", () => {
    const violations: string[] = [];
    for (const file of collectServerProdFiles(SERVER_SRC)) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/catch\s*(\([^)]*\))?\s*\{\s*\}/.test(line)) {
          violations.push(`${file.replace(SERVER_SRC, "")}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });
});
