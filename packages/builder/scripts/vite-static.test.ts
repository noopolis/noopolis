import assert from "node:assert/strict";
import { test } from "vitest";
import type { Plugin } from "vite";
import { asciiCss, asciiHtml, asciiScript, staticPages } from "./vite-static.ts";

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
  await hook(plugin, "generateBundle").call(context, {}, {
    "index.html": { fileName: "index.html", source: '<head><link rel="stylesheet" href="./assets/app.css"></head><body><div id="app"></div></body>' },
    "assets/app.js": { fileName: "assets/app.js", type: "chunk", isEntry: true, dynamicImports: ["assets/scene.js"], code: 'import("./scene.js")' },
    "assets/scene.js": { fileName: "assets/scene.js", type: "chunk", code: "export const scene = 1" },
    "assets/app.css": { fileName: "assets/app.css", source: style },
    "assets/city.webp": { fileName: "assets/city.webp", source: Buffer.from([1, 2, 3]) },
  });
  const offline = outputs.get("offline.html");
  assert.ok(offline?.includes(`<style>.mark{background:${svg},${otherSvg},url(data:image/webp;base64,AQID)}</style>`));
  assert.ok(offline?.includes('<script type="application/json" id="noopolis-city-map-amsterdam">'), "amsterdam map embedded as inert JSON");
  assert.ok(offline?.includes('<script type="application/json" id="noopolis-city-map-tokyo">'), "tokyo map embedded as inert JSON");
  assert.ok(offline?.includes('<script type="text/plain" id="noopolis-app">import("noopolis/assets/scene.js")</script>'));
  assert.ok(offline?.includes('<script type="text/plain" id="noopolis-module-scene.js">export const scene = 1</script>'));
  assert.match(offline ?? "", /^[\0-\x7f]*$/, "offline.html remains pure 8-bit ASCII");
});

test("the offline file's script, styles and markup come out as ASCII meaning the same characters", () => {
  const text = '"Caf\u00e9 \u00b7 \u{1F6B2}"', ascii = asciiScript(text);
  assert.match(ascii, /^[\0-\x7f]*$/);
  assert.equal(JSON.parse(ascii), JSON.parse(text), "a string literal keeps its characters");
  assert.ok(new RegExp(asciiScript("^[\u2013\u2014]$")).test("\u2014"), "a character class keeps its characters");
  assert.equal(asciiCss('.x:before{content:"\u2605" / ""}'), '.x:before{content:"\\2605 " / ""}');
  assert.equal(asciiHtml("<span>\u00a0</span>"), "<span>&#xa0;</span>");
  assert.throws(() => asciiScript('"\\\u00e9"'), /follows a backslash/);
});

test("an offline chunk names its file assets from the page, since a blob module's URL is no base", async () => {
  const plugin = staticPages();
  hook(plugin, "configResolved").call(undefined, { base: "./" });
  const outputs = new Map<string, string>();
  const context = { emitFile: ({ fileName, source }: { fileName: string; source: string }) => outputs.set(fileName, source) };
  const data = 'new URL("data:image/png;base64,AQID",import.meta.url)';
  await hook(plugin, "generateBundle").call(context, {}, {
    "index.html": { fileName: "index.html", source: '<head><link rel="stylesheet" href="./assets/app.css"></head><body><div id="app"></div></body>' },
    "assets/app.js": { fileName: "assets/app.js", type: "chunk", isEntry: true, dynamicImports: ["assets/scene.js"], code: 'import("./scene.js")' },
    "assets/scene.js": { fileName: "assets/scene.js", type: "chunk",
      code: `export const hero=""+new URL("hero-abc.glb",import.meta.url).href,tile=${data}.href` },
    "assets/app.css": { fileName: "assets/app.css", source: "" },
  });
  const scene = outputs.get("offline.html")?.match(/id="noopolis-module-scene\.js">([^<]*)<\/script>/)?.[1] ?? "";
  // Evaluated from a blob, new URL("hero-abc.glb", import.meta.url) throws and takes the whole chunk with it.
  assert.throws(() => new URL("hero-abc.glb", "blob:file:///6f0dd3c7"), TypeError);
  assert.ok(scene.includes('new URL("./assets/hero-abc.glb",location.href)'), scene);
  assert.ok(scene.includes(data), "a data URL needs no base and stays as it was");
  assert.equal(new URL("./assets/hero-abc.glb", "file:///app/offline.html?page=canvas").href, "file:///app/assets/hero-abc.glb");
});
