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
  const home = { fileName: "index.html", source: '<head><link rel="stylesheet" href="./assets/app.css"></head><body><div id="app"></div></body>' };
  await hook(plugin, "generateBundle").call(context, {}, {
    "index.html": home,
    "assets/app.js": { fileName: "assets/app.js", type: "chunk", isEntry: true, dynamicImports: ["assets/scene.js"], code: 'import("./scene.js")' },
    "assets/scene.js": { fileName: "assets/scene.js", type: "chunk", code: "export const scene = 1" },
    "assets/app.css": { fileName: "assets/app.css", source: style },
    "assets/city.webp": { fileName: "assets/city.webp", source: Buffer.from([1, 2, 3]) },
  });
  const offline = outputs.get("offline.html");
  assert.match(home.source, /data-shell="static"/);
  assert.doesNotMatch(home.source, /picker-card-data|picker-boot/);
  assert.doesNotMatch(offline ?? "", /picker-card-data|picker-boot/);
  assert.ok(offline?.includes(`<style>.mark{background:${svg},${otherSvg},url(data:image/webp;base64,AQID)}</style>`));
  assert.ok(offline?.includes('<script type="application/json" id="noopolis-city-map-amsterdam">'), "amsterdam map embedded as inert JSON");
  assert.ok(offline?.includes('<script type="application/json" id="noopolis-city-map-tokyo">'), "tokyo map embedded as inert JSON");
  assert.ok(offline?.includes('<script type="text/plain" id="noopolis-app">import("noopolis/assets/scene.js")</script>'));
  assert.ok(offline?.includes('<script type="text/plain" id="noopolis-module-scene.js">export const scene = 1</script>'));
  assert.match(offline ?? "", /^[\0-\x7f]*$/, "offline.html remains pure 8-bit ASCII");
  const notices = outputs.get("third-party-notices.txt") ?? "";
  const copernicusLiability = "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30";
  assert.ok(outputs.get("font-license.txt")?.includes("SIL OPEN FONT LICENSE"), "font-license.txt emitted");
  assert.ok(notices.includes("Google GNM") && notices.includes("ProcThreeTree") && notices.includes("cast.webp"), "third-party-notices.txt emitted with model and portrait credits");
  assert.ok(notices.replace(/\s+/g, " ").includes(copernicusLiability), "third-party-notices.txt carries Copernicus WorldDEM-30 Article 6(c) liability notice");
  assert.ok(offline?.includes("Google GNM") && offline?.includes("SIL OPEN FONT LICENSE") && offline?.includes("cast.webp"), "offline.html embeds shipping notices");
  assert.ok((offline ?? "").replace(/\s+/g, " ").includes(copernicusLiability), "offline.html embeds Copernicus WorldDEM-30 Article 6(c) liability notice");
  const athensEmbedded = offline?.match(/<script type="application\/json" id="noopolis-city-map-athens">([\s\S]*?)<\/script>/)?.[1] ?? "";
  assert.ok(athensEmbedded.includes(copernicusLiability), "offline.html embedded Athens map carries Copernicus WorldDEM-30 Article 6(c) liability notice");
  const evianEmbedded = offline?.match(/<script type="application\/json" id="noopolis-city-map-evian">([\s\S]*?)<\/script>/)?.[1] ?? "";
  assert.ok(evianEmbedded.includes("eudem/eudem_dem_5deg_n45e005.tif"), "offline.html embedded Evian map names EU-DEM source raster");
  assert.ok(evianEmbedded.includes("modified: filtered, smoothed, water-flattened, resampled"), "offline.html embedded Evian map carries EU-DEM modification notice");
  assert.ok(notices.replace(/\s+/g, " ").includes("without a standard license URI"), "third-party-notices.txt notes Amsterdam Bomen has no standard license URI");
  assert.ok((offline ?? "").replace(/\s+/g, " ").includes("modified: filtered, smoothed, water-flattened, resampled"), "offline.html embeds Evian EU-DEM modification notice");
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
    "assets/saloon-mid-close-abc.glb": { fileName: "assets/saloon-mid-close-abc.glb", source: new Uint8Array([0, 1, 2]) },
    "assets/foliage-abc.ktx2": { fileName: "assets/foliage-abc.ktx2", source: new Uint8Array([3, 4, 5]) },
    "assets/scene.js": { fileName: "assets/scene.js", type: "chunk",
      code: `export const leaves=new URL("foliage-abc.ktx2",import.meta.url).href,car=new URL("saloon-mid-close-abc.glb",import.meta.url).href,station=new URL("berlin-hbf-near-xyz.glb",import.meta.url).href,hero=""+new URL("hero-abc.glb",import.meta.url).href,tile=${data}.href` },
    "assets/app.css": { fileName: "assets/app.css", source: "" },
  });
  const scene = outputs.get("offline.html")?.match(/id="noopolis-module-scene\.js">([^<]*)<\/script>/)?.[1] ?? "";
  // Evaluated from a blob, new URL("hero-abc.glb", import.meta.url) throws and takes the whole chunk with it.
  assert.throws(() => new URL("hero-abc.glb", "blob:file:///6f0dd3c7"), TypeError);
  assert.ok(scene.includes('new URL("./assets/berlin-hbf-near-xyz.glb",location.href)'), "landmarks remain external");
  assert.ok(scene.includes('new URL("./assets/hero-abc.glb",location.href)'), scene);
  assert.ok(scene.includes('new URL("data:model/gltf-binary;base64,AAEC")'), "a distance file is carried by the offline page");
  assert.ok(scene.includes('leaves=new URL("data:image/ktx2;base64,AwQF").href'), "a GPU picture is carried by the offline page");
  assert.ok(scene.includes(data), "a data URL needs no base and stays as it was");
  assert.equal(new URL("./assets/hero-abc.glb", "file:///app/offline.html?page=canvas").href, "file:///app/assets/hero-abc.glb");
});

test("every offline worker starts as a classic script with its chunks inlined, since a file's page starts no module worker", async () => {
  const plugin = staticPages();
  hook(plugin, "configResolved").call(undefined, { base: "./" });
  const outputs = new Map<string, string>();
  const context = { emitFile: ({ fileName, source }: { fileName: string; source: string }) => outputs.set(fileName, source) };
  const start = (name: string, options: string) => `new Worker(new URL(""+new URL("${name}",import.meta.url).href,import.meta.url),${options})`;
  await hook(plugin, "generateBundle").call(context, {}, {
    "index.html": { fileName: "index.html", source: '<head><link rel="stylesheet" href="./assets/app.css"></head><body><div id="app"></div></body>' },
    "assets/app.js": { fileName: "assets/app.js", type: "chunk", isEntry: true,
      code: [start("compile-worker-a1.js", '{type:"module",name:e.name}'), start("record-worker-b2.js", '{type:"module"}'), start("arm-worker-c3.js", '{type:"module",name:"arm"}')].join(";") },
    "assets/compile-worker-a1.js": { fileName: "assets/compile-worker-a1.js", type: "chunk", code: 'const base=import.meta.url.startsWith("blob:")?null:import.meta.url;postMessage(base)' },
    "assets/record-worker-b2.js": { fileName: "assets/record-worker-b2.js", type: "chunk", code: "postMessage(1)" },
    "assets/arm-worker-c3.js": { fileName: "assets/arm-worker-c3.js", type: "chunk", code: 'self.done=import("./payload.js").then(e=>e.loadPayload())' },
    "assets/payload.js": { fileName: "assets/payload.js", type: "chunk", code: 'const y={gzip:"x"},L=()=>Promise.resolve(y);export{L as loadPayload,y};' },
    "assets/app.css": { fileName: "assets/app.css", source: "" },
  });
  const html = outputs.get("offline.html") ?? "", app = html.match(/id="noopolis-app">([^<]*)<\/script>/)?.[1] ?? "";
  const worker = (name: string) => html.match(new RegExp(`id="noopolis-worker-${name}">([^<]*)</script>`))?.[1] ?? "";
  assert.ok(app.includes('globalThis.__noopolisWorker("compile-worker-a1.js"),{name:e.name}'), app);
  assert.ok(app.includes('globalThis.__noopolisWorker("record-worker-b2.js"),{}'), app);
  assert.ok(app.includes('globalThis.__noopolisWorker("arm-worker-c3.js"),{name:"arm"}'), app);
  // Each worker parses as a script: import.meta or a module import would be a syntax error outside a module.
  for (const name of ["compile-worker-a1.js", "record-worker-b2.js", "arm-worker-c3.js"]) assert.doesNotThrow(() => new Function(worker(name)), name);
  assert.throws(() => new Function("const u=import.meta.url"), SyntaxError);
  assert.ok(worker("compile-worker-a1.js").includes("self.location.href.startsWith"));
  // The arm worker's chunk runs inside it and hands over its exports.
  const scope: { done?: Promise<unknown> } = {};
  new Function("self", worker("arm-worker-c3.js"))(scope);
  assert.deepEqual(await scope.done, { gzip: "x" });
  assert.ok(!worker("arm-worker-c3.js").includes('import("'), "no chunk import is left");
});

test("the website build rejects a home page without its app script or stylesheet", async () => {
  const plugin = staticPages({ fastPicker: true });
  const script = '<script type="module" src="./assets/index.js"></script>';
  const style = '<link rel="stylesheet" href="./assets/app.css">';
  for (const tag of [script, style]) {
    const home = { fileName: "index.html", source: '<head>' + tag + '</head><body><div id="app"></div></body>' };
    await assert.rejects(async () => hook(plugin, "generateBundle").call({}, {}, { "index.html": home }),
      /The picker needs the built app's script and stylesheet/);
  }
});
