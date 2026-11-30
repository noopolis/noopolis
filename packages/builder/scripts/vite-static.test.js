import assert from "node:assert/strict";
import { test } from "vitest";
import { staticPages } from "./vite-static.js";

test("offline CSS preserves quoted SVG data URLs and embeds adjacent assets", async () => {
  const svg = `url("data:image/svg+xml,%3Cpath fill='url(%23green)'/%3E")`;
  const otherSvg = `url('data:image/svg+xml,%3Cpath fill="url(%23blue)"/%3E')`;
  const style = `.mark{background:${svg},${otherSvg},url(./city.webp)}`;
  const plugin = staticPages();
  plugin.configResolved({ base: "./" });
  const outputs = new Map();
  const context = { emitFile: ({ fileName, source }) => outputs.set(fileName, source) };
  await plugin.generateBundle.call(context, {}, {
    "index.html": { fileName: "index.html", source: '<head><link rel="stylesheet" href="./assets/app.css"></head>' },
    "assets/app.js": { fileName: "assets/app.js", type: "chunk", isEntry: true, code: "" },
    "assets/app.css": { fileName: "assets/app.css", source: style },
    "assets/city.webp": { fileName: "assets/city.webp", source: Buffer.from([1, 2, 3]) },
  });
  const offline = outputs.get("offline.html");
  assert.ok(offline.includes(`<style>.mark{background:${svg},${otherSvg},url(data:image/webp;base64,AQID)}</style>`));
});
