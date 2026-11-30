import { readFileSync } from "node:fs";
import js from "@eslint/js";
import type { Linter } from "eslint";
import globals from "globals";
import tseslint from "typescript-eslint";

// Files that still write raw HTML. The list may only shrink: scripts/ratchets.test.ts fails when a
// listed file no longer offends, so a fixed file must leave the list.
export const rawHtmlAllowlist = readFileSync(new URL("./scripts/ratchets/raw-html.txt", import.meta.url), "utf8")
  .split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));

export const rawHtmlRule: Linter.RulesRecord = {
  "no-restricted-syntax": ["error",
    {
      selector: "AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML)$/]",
      message: "Build DOM nodes or use React instead of assigning innerHTML or outerHTML.",
    },
    {
      selector: "CallExpression > MemberExpression.callee[property.name='insertAdjacentHTML']",
      message: "Build DOM nodes or use React instead of insertAdjacentHTML.",
    },
  ],
};

export default tseslint.config(
  { ignores: ["**/node_modules/", "**/dist/", "packages/builder/types/", "website/.astro/", "**/*-payload.js"] },
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: rawHtmlRule,
  },
  {
    files: ["**/*.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      ...rawHtmlRule,
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  ...(rawHtmlAllowlist.length ? [{ files: rawHtmlAllowlist, rules: { "no-restricted-syntax": "off" as const } }] : []),
);
