import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { shellSkeleton, type ShellPage } from "./shell-skeleton.ts";

const pages: ShellPage[] = ["home", "library", "about", "map", "agents"];

test("every page's static shell has the full chrome and the Projects shell names the pending work", () => {
  for (const page of pages) {
    const html = renderToStaticMarkup(shellSkeleton(page));
    assert.match(html, /data-shell="static"/, page);
    assert.match(html, /class="topbar"/, page);
    assert.match(html, /class="work-area"/, page);
    assert.match(html, page === "map" || page === "agents" ? /class="rail"/ : /class="workspace-sidebar"/, page);
    if (page === "home") assert.match(html, /role="status">Loading projects/);
    else assert.doesNotMatch(html, /loading|opening|please wait/i, page);
  }
});

test("no source writes a blocking workspace message over the page", async () => {
  const src = new URL("../", import.meta.url);
  const files = (await readdir(src, { recursive: true })).filter((name) => /\.tsx?$/.test(name) && !/\.test\.ts$/.test(name));
  for (const name of files) {
    const text = await readFile(new URL(name, src), "utf8");
    assert.doesNotMatch(text, /(Loading|Opening) workspace/i, name);
    assert.doesNotMatch(text, /app\.textContent\s*=/, name);
  }
});
