// Shrink-only lists: a listed file that no longer needs its exemption must leave the list.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { test } from "vitest";
import { rawHtmlAllowlist, rawHtmlRule, uncheckedList } from "../eslint.config.ts";

const repo = fileURLToPath(new URL("../", import.meta.url));

test("every file on the raw HTML list still writes raw HTML", async () => {
  const eslint = new ESLint({
    cwd: repo,
    overrideConfigFile: true,
    overrideConfig: {
      files: ["**/*.{js,jsx,ts,tsx}"],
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

test("the builder source has no JavaScript and the unchecked list names exactly the files TypeScript skips", () => {
  const source = path.join(repo, "packages/builder/src");
  const files = readdirSync(source, { recursive: true, encoding: "utf8" })
    .map((file) => path.posix.join("packages/builder/src", file.split(path.sep).join("/"))).sort();
  assert.deepEqual(files.filter((file) => /\.jsx?$/.test(file)), [], "Write builder source in TypeScript");
  const unchecked = files.filter((file) => /\.tsx?$/.test(file) && readFileSync(path.join(repo, file), "utf8").startsWith("// @ts-nocheck"));
  const listed = new Set(uncheckedList);
  assert.deepEqual(unchecked.filter((file) => !listed.has(file)), [], "Type new builder source instead of adding // @ts-nocheck");
  assert.deepEqual([...listed].filter((file) => !unchecked.includes(file)), [],
    "These files are checked now: remove them from scripts/ratchets/unchecked-ts.txt");
});
