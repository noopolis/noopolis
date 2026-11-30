// Shrink-only lists: a listed file that no longer needs its exemption must leave the list.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { test } from "vitest";
import { rawHtmlAllowlist, rawHtmlRule } from "../eslint.config.ts";

const repo = fileURLToPath(new URL("../", import.meta.url));
const listed = (name: string): string[] => readFileSync(path.join(repo, "scripts/ratchets", name), "utf8")
  .split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));

test("every file on the raw HTML list still writes raw HTML", async () => {
  const eslint = new ESLint({
    cwd: repo,
    overrideConfigFile: true,
    overrideConfig: {
      languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
      rules: rawHtmlRule,
    },
  });
  const missing = rawHtmlAllowlist.filter((file) => !existsSync(path.join(repo, file)));
  assert.deepEqual(missing, [], "Remove deleted files from scripts/ratchets/raw-html.txt");
  const results = await eslint.lintFiles(rawHtmlAllowlist);
  const clean = results.filter((result) => !result.messages.some((m) => m.ruleId === "no-restricted-syntax"))
    .map((result) => path.relative(repo, result.filePath));
  assert.deepEqual(clean, [], "These files no longer write raw HTML: remove them from scripts/ratchets/raw-html.txt");
});

test("the builder source gains no JavaScript files and the list names only files still in JavaScript", () => {
  const source = path.join(repo, "packages/builder/src");
  const actual = readdirSync(source, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.jsx?$/.test(file))
    .map((file) => path.posix.join("packages/builder/src", file.split(path.sep).join("/")))
    .sort();
  const allowed = new Set(listed("builder-js.txt"));
  assert.deepEqual(actual.filter((file) => !allowed.has(file)), [], "Write new builder source in TypeScript");
  assert.deepEqual([...allowed].filter((file) => !actual.includes(file)), [],
    "These files are no longer JavaScript: remove them from scripts/ratchets/builder-js.txt");
});
