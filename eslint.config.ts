import js from "@eslint/js";
import type { Linter } from "eslint";
import globals from "globals";
import tseslint from "typescript-eslint";

// Raw HTML writes are banned everywhere; build DOM nodes or render React.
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
// Builder source: no casts through unknown and no HTML strings, on top of the raw HTML writes.
const builderSelectors = [...rawHtmlSelectors,
  {
    selector: "TSAsExpression > TSAsExpression.expression[typeAnnotation.type='TSUnknownKeyword']",
    message: "Do not cast through unknown; narrow the value or name its shape.",
  },
  { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Render React elements, not HTML strings." },
];
export const rawHtmlRule: Linter.RulesRecord = { "no-restricted-syntax": ["error", ...rawHtmlSelectors] };

export default tseslint.config(
  { ignores: ["**/node_modules/", "**/dist/", "**/types/", "**/.astro/", "**/*-payload.js", ".claude/", "**/.local/", ".live-preview/"] },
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
      // Browser tests wait on what the page shows, never on the wall clock (packages/builder/AGENTS.md).
      "no-restricted-properties": ["error",
        { property: "waitForTimeout", message: "Wait for a readiness signal, or use idleFor from scripts/time-driver.ts." },
        { property: "setDefaultTimeout", message: "Keep Playwright's default; a fast-machine cap fails on slow runners." },
      ],
    },
  },
  {
    // World layout is pure geometry; meshes live in three/ and the DOM in view/ (dependency-cruiser checks imports).
    files: ["packages/builder/src/worlds/**/layout/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-globals": ["error", ...["window", "document", "navigator", "location", "requestAnimationFrame",
        "cancelAnimationFrame", "HTMLElement", "HTMLCanvasElement", "Element", "Node", "getComputedStyle",
        "matchMedia", "ResizeObserver", "OffscreenCanvas", "Image"].map((name) => ({
        name, message: "World layout code is DOM-free; draw in three/ or view/.",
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
    // Builder code never casts through unknown; name the shape or narrow it instead. Street and shared world
    // tests may still cast fixtures read from exported world files.
    files: ["packages/builder/src/**/*.{ts,tsx}"],
    ignores: ["packages/builder/src/worlds/{*,host/**/*,shared/**/*,engines/street/**/*}.test.ts"],
    rules: { "no-restricted-syntax": ["error", ...builderSelectors] },
  },
  {
    // Interface colours are tokens in src/ui/ (colors.css); the app, simulation and workbench name a token instead
    // of writing a colour. World engines paint their scenes in worlds/, which keeps its own palettes.
    files: ["packages/builder/src/{app,simulation,workbench}/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*-test-support.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...builderSelectors, ...[
        "Literal[value=/#[0-9a-fA-F]{3,8}\\b|\\b(rgba?|hsla?)\\(/]",
        "TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}\\b|\\b(rgba?|hsla?)\\(/]",
      ].map((selector) => ({ selector, message: "Use a colour token from src/ui/colors.css, not a raw colour." }))],
    },
  },
  {
    // The builder is TypeScript throughout.
    files: ["packages/builder/src/**/*.{js,jsx,mjs,cjs}"],
    rules: { "no-restricted-syntax": ["error", { selector: "Program", message: "Write builder source in TypeScript." }] },
  },
);
