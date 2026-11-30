import { readFileSync } from "node:fs";
import js from "@eslint/js";
import type { Linter } from "eslint";
import globals from "globals";
import tseslint from "typescript-eslint";

// Files that still write raw HTML. The list may only shrink: scripts/ratchets.test.ts fails when a
// listed file no longer offends, so a fixed file must leave the list.
export const rawHtmlAllowlist = readFileSync(new URL("./scripts/ratchets/raw-html.txt", import.meta.url), "utf8")
  .split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));

const rawHtmlSelectors = [
    {
      selector: "AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML)$/]",
      message: "Build DOM nodes or use React instead of assigning innerHTML or outerHTML.",
    },
    {
      selector: "CallExpression > MemberExpression.callee[property.name='insertAdjacentHTML']",
      message: "Build DOM nodes or use React instead of insertAdjacentHTML.",
    },
];
export const rawHtmlRule: Linter.RulesRecord = { "no-restricted-syntax": ["error", ...rawHtmlSelectors] };

export default tseslint.config(
  { ignores: ["**/node_modules/", "**/dist/", "packages/builder/types/", "website/.astro/", "**/*-payload.js"] },
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: rawHtmlRule,
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      ...rawHtmlRule,
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    // World layout is pure geometry; drawing and the DOM live in canvas2d/ (dependency-cruiser checks imports).
    files: ["packages/builder/src/worlds/**/layout/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-globals": ["error", ...["window", "document", "navigator", "location", "requestAnimationFrame",
        "cancelAnimationFrame", "HTMLElement", "HTMLCanvasElement", "Element", "Node", "getComputedStyle",
        "matchMedia", "ResizeObserver", "OffscreenCanvas", "Image"].map((name) => ({
        name, message: "World layout code is DOM-free; draw in canvas2d/.",
      }))],
    },
  },
  {
    // ui/ is the design system: it imports React and its own files, never a workspace package or another folder.
    files: ["packages/builder/src/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: ["@noopolis/*"], message: "ui/ knows no project document or registry." },
        { group: ["../*"], message: "ui/ imports only its own files." },
      ] }],
    },
  },
  {
    // The ported builder layers never cast through unknown; name the shape or narrow it instead.
    files: ["packages/builder/src/{ui,simulation,workbench,app}/**/*.{ts,tsx}", "packages/builder/src/worlds/**/three/**/*.ts",
      "packages/builder/src/worlds/engines/{hierarchy,building}/**/*.ts", "packages/builder/src/worlds/shared/layout/scene-camera.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...rawHtmlSelectors,
        {
          selector: "TSAsExpression > TSAsExpression.expression[typeAnnotation.type='TSUnknownKeyword']",
          message: "Do not cast through unknown; narrow the value or name its shape.",
        },
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Render React elements, not HTML strings." },
      ],
    },
  },
  ...(rawHtmlAllowlist.length ?[{ files: rawHtmlAllowlist, rules: { "no-restricted-syntax": "off" as const } }] : []),
);
