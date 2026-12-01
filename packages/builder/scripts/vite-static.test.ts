import assert from "node:assert/strict";
import { test } from "vitest";
import type { Plugin } from "vite";
import { staticPages } from "./vite-static.ts";

type Hook = (this: unknown, ...args: unknown[]) => unknown;
const hook = (plugin: Plugin, name: "configResolved" | "generateBundle"): Hook => plugin[name] as Hook;

test("offline CSS preserves quoted SVG data URLs and embeds adjacent assets", async () => {
  const svg = `url("data:image/svg+xml,%3Cpath fill='url(%23green)'/%3E")`;
  const otherSvg = `url('data:image/svg+xml,%3Cpath fill="url(%23blue)"/%3E')`;
  const style = `.mark{background:${svg},${otherSvg},url(./city.webp)}`;
  const plugin = staticPages();
  hook(plugin, "configResolved").call(undefined, { base: "./" });
  const outputs = new Map<string, string>();
  const context = { emitFile: ({ fileName, source }: { fileName: string; source: string }) => outputs.set(fileName, source) };
  await hook(plugin, "generateBundle").call(context, { inlineDynamicImports: true }, {
    "index.html": { fileName: "index.html", source: '<head><link rel="stylesheet" href="./assets/app.css"></head><body><div id="app"></div></body>' },
    "assets/app.js": { fileName: "assets/app.js", type: "chunk", isEntry: true, code: "" },
    "assets/app.css": { fileName: "assets/app.css", source: style },
    "assets/city.webp": { fileName: "assets/city.webp", source: Buffer.from([1, 2, 3]) },
  });
  const offline = outputs.get("offline.html");
  assert.ok(offline?.includes(`<style>.mark{background:${svg},${otherSvg},url(data:image/webp;base64,AQID)}</style>`));
});
