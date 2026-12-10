// Every stylesheet outside the design tokens names a token: no raw colour, and every font size and weight is one of
// the scales in @noopolis/ui (packages/ui/src/tokens/).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";

const sheets = [new URL("./", import.meta.url), new URL("../src/", import.meta.url), new URL("../../ui/src/", import.meta.url)];

// Each stylesheet line outside the tokens with its file and number, comments blanked.
function lines(): { where: string; line: string }[] {
  const found: { where: string; line: string }[] = [];
  for (const dir of sheets)
    for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      if (!file.endsWith(".css") || file.startsWith("tokens/")) continue;
      const text = readFileSync(new URL(file, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
      text.split("\n").forEach((line, i) => found.push({ where: `${file}:${i + 1}`, line }));
    }
  return found;
}

test("no stylesheet outside the tokens writes a raw colour", () => {
  const raw = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;
  const offenders = lines().filter(({ line }) => raw.test(line)).map(({ where, line }) => `${where}: ${line.trim()}`);
  assert.deepEqual(offenders, [], "Name the colour as a token in packages/ui/src/tokens/ instead");
});

const rawLength = /(?:^|[\s(,])\d*\.?\d+(?:px|rem|em)\b/;

test("every font size and weight in a stylesheet is a design token", () => {
  const offenders = lines().flatMap(({ where, line }) => [...line.matchAll(/(?:^|[;{\s])(font-size|font-weight|font)\s*:\s*([^;}]+)/g)]
    .map((m) => ({ where, property: m[1] ?? "", value: (m[2] ?? "").trim() })))
    .filter(({ property, value }) => {
      if (property === "font-size") return !/^(?:var\(--text-[a-z0-9-]+\)|0|inherit|100%)$/.test(value);
      if (property === "font-weight") return !/^(?:var\(--weight-[a-z]+\)|inherit|normal|\d+ \d+)$/.test(value);
      const withoutLeading = value.replace(/\/\s*\S+/, "");
      return rawLength.test(withoutLeading) || /^\d{3}(?:\s|$)/.test(withoutLeading);
    })
    .map(({ where, property, value }) => `${where}: ${property}: ${value}`);
  assert.deepEqual(offenders, [], "Use a --text-* size and a --weight-* weight from the design tokens");
});
