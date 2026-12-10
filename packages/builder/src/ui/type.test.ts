// Type stays on the central scale: every font size and weight in every stylesheet is a token from ui/tokens.css.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";

const sheets = [new URL("../../styles/", import.meta.url), new URL("../", import.meta.url)];

// Each declaration of a stylesheet with its file and line, comments removed.
function declarations(): { where: string; property: string; value: string }[] {
  const found: { where: string; property: string; value: string }[] = [];
  for (const dir of sheets)
    for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      if (!file.endsWith(".css") || file.endsWith("tokens.css")) continue;
      const text = readFileSync(new URL(file, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
      text.split("\n").forEach((line, i) => {
        for (const m of line.matchAll(/(?:^|[;{\s])(font-size|font-weight|font)\s*:\s*([^;}]+)/g))
          found.push({ where: `${file}:${i + 1}`, property: m[1] ?? "", value: (m[2] ?? "").trim() });
      });
    }
  return found;
}

const rawLength = /(?:^|[\s(,])\d*\.?\d+(?:px|rem|em)\b/;

test("every font size and weight in a stylesheet is a design token", () => {
  const offenders = declarations().filter(({ property, value }) => {
    if (property === "font-size") return !/^(?:var\(--text-[a-z0-9-]+\)|0|inherit|100%)$/.test(value);
    if (property === "font-weight") return !/^(?:var\(--weight-[a-z]+\)|inherit|normal|\d+ \d+)$/.test(value);
    const withoutLeading = value.replace(/\/\s*\S+/, "");
    return rawLength.test(withoutLeading) || /^\d{3}(?:\s|$)/.test(withoutLeading);
  }).map(({ where, property, value }) => `${where}: ${property}: ${value}`);
  assert.deepEqual(offenders, [], "Use a --text-* size and a --weight-* weight from src/ui/tokens.css");
});
