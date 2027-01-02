import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { packageFile } from "./package-file.ts";
import { buildShippingNotices, THIRD_PARTY_NOTICES_FILE } from "./shipping-notices.ts";
import { cityProjection, legacyPages, pagePaths } from "@noopolis/model";
import { classicWorker } from "./offline-workers.ts";
import { routePage, withShell } from "./vite-shell.ts";
import { assertCityLandmarkIsolation } from "./city-landmark-import-graph.ts";
import { assertOpeningPhaseBudget } from "./opening-phase-budget.ts";
import { buildFastPicker, pickerEntryAssets, withFastPicker } from "./picker-assets.ts";

const assetType: Record<string, string> = { ".avif": "image/avif", ".webp": "image/webp", ".woff2": "font/woff2" };

interface BundleFile { fileName: string; type?: string; isEntry?: boolean; imports?: string[]; dynamicImports?: string[]; code?: string; source?: string | Uint8Array }
type Bundle = Record<string, BundleFile>;

const text = (file: BundleFile | undefined, what: string): string => {
  const value = file?.code ?? file?.source;
  if (value === undefined) throw Error("Missing " + what + " in the build.");
  return typeof value === "string" ? value : Buffer.from(value).toString("utf8");
};

function offlineCss(file: BundleFile, bundle: Bundle, base: string): string {
  // Read a quoted URL through its closing quote. Inline SVG can contain its own url(#id).
  const cssUrl = /url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|((?:\\.|[^\\\s()"'])+))\s*\)/gi;
  return text(file, "the stylesheet").replace(cssUrl, (match, doubleQuoted?: string, singleQuoted?: string, unquoted?: string) => {
    const url = doubleQuoted ?? singleQuoted ?? unquoted ?? "";
    if (url.startsWith("data:")) return match;
    const ref = base && base !== "./" && url.startsWith(base)
      ? url.slice(base.length)
      : path.posix.join(path.posix.dirname(file.fileName), url);
    const asset = bundle[ref];
    const mime = assetType[path.extname(ref)];
    if (!asset?.source || !mime) throw Error("Missing offline CSS asset: " + url);
    return "url(data:" + mime + ";base64," + Buffer.from(asset.source).toString("base64") + ")";
  });
}

// The offline file is plain ASCII: a browser decodes and tokenizes such a page as 8-bit text, where one character past
// ASCII in its 10 MB makes all of it 16-bit (slower to decode and parse, a long task as the file opens). Script text
// takes \u escapes, styles CSS escapes and markup character references, each meaning the same characters.
const beyondAscii = /[^\0-\x7f]/gu;
export function asciiScript(code: string): string {
  return code.replace(/[^\0-\x7f]/g, (unit, at: number) => {
    // After a backslash the escape would be read as an escaped "u"; nothing the bundler writes does that.
    if (code[at - 1] === "\\") throw Error("A character past ASCII follows a backslash in the offline script at " + at);
    return "\\u" + unit.charCodeAt(0).toString(16).padStart(4, "0");
  });
}
export const asciiCss = (css: string): string => css.replace(beyondAscii, (char) => "\\" + char.codePointAt(0)!.toString(16) + " ");
export const asciiHtml = (html: string): string => html.replace(beyondAscii, (char) => "&#x" + char.codePointAt(0)!.toString(16) + ";");

// The offline file opens any page from its ?page= parameter, so it carries the browsing and the editor shells
// and a one-line head script shows the right one before the body paints (the browsing shell without scripts).
const offlineShells = (html: string): string => {
  const browse = withShell(html, "home").match(/<div id="app">([\s\S]*)<!--\/shell--><\/div>/)?.[1] ?? "";
  const editor = withShell(html, "map").match(/<div id="app">([\s\S]*)<!--\/shell--><\/div>/)?.[1] ?? "";
  const pick = "<script>document.documentElement.dataset.shell=/[?&]page=(canvas|agents)(&|$)/.test(location.search)?\"editor\":\"browse\"</script>";
  const hide = "<style>html:not([data-shell=editor]) #app>.shell[data-shell=static]:not(.browse-shell)," +
    "html[data-shell=editor] #app>.browse-shell[data-shell=static]{display:none}</style>";
  return withShell(html, "home").replace(/<div id="app">[\s\S]*?<!--\/shell--><\/div>/, () => '<div id="app">' + browse + editor + "<!--/shell--></div>")
    .replace("</head>", () => pick + hide + "</head>");
};

// Vite fills in each dynamic import's preload list per chunk; in the inlined output nothing is left to preload.
// A worker's file becomes a blob made from its code, since the offline file has no files beside it. The split output,
// built first, wrote it and the chunks it imports to assets/.
const workerUrl = /new URL\(""\+new URL\("[^"]*?([^/"]+-worker-[^"/]+\.js)",import\.meta\.url\)\.href,import\.meta\.url\)/g;
const jsonAssetUrl = /new URL\("[^"]+\.json",import\.meta\.url\)\.href/g;
// Any other asset a chunk names by URL (a character model) stays a file beside the page. A blob module's
// import.meta.url is no base for a relative URL, so the URL resolves against the page, which sits above assets/.
const fileAssetUrl = /new URL\("((?![a-z][a-z0-9+.-]*:)[^"]+)",import\.meta\.url\)/g;
// Every offline worker starts as a classic script (offline-workers.ts), so the page starts it without `type: "module"`.
const workerCall = /globalThis\.__noopolisWorker\(("[^"]+")\),\{type:"module",?/g;
// The browser model engines (named by ENGINE_CHUNKS in vite.config.ts) are not inlined: a browser model needs the
// network to download anyway, so the offline file imports the same pinned versions from jsDelivr when one is used.
export const ENGINE_CHUNKS: Readonly<Record<string, string>> = { "engine-webllm": "@mlc-ai/web-llm", "engine-transformers": "@huggingface/transformers" };
async function engineUrl(chunk: string): Promise<string | null> {
  const name = Object.keys(ENGINE_CHUNKS).find((prefix) => chunk.startsWith(prefix + "-"));
  if (!name) return null;
  const versions = (JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as { dependencies: Record<string, string> }).dependencies;
  const pkg = ENGINE_CHUNKS[name] ?? "";
  return "https://cdn.jsdelivr.net/npm/" + pkg + "@" + (versions[pkg] ?? "") + "/+esm";
}
const APP_CODE = "noopolis-app";
const CITY_MAP_PREFIX = "noopolis-city-map-";
const scriptTag = (id: string, code: string): string =>
  '<script type="text/plain" id="' + id + '">' + asciiScript(code).replace(/<\/script/gi, "<\\/script") + "</script>\n";

async function offlineScripts(bundle: Bundle): Promise<string> {
  const carFiles = new Set(await readdir(new URL("../src/worlds/shared/three/street-cars/", import.meta.url)));
  const workers = new Map<string, string>();
  const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
  const entry = chunks.find((file) => file.isEntry);
  if (!entry) throw Error("Missing the entry script in the build.");
  const tags: string[] = [], modules: Record<string, string> = {};
  for (const chunk of chunks) {
    const dir = path.posix.dirname(chunk.fileName);
    const read = (name: string): string => text(bundle[path.posix.join(dir, name)], name).replace(jsonAssetUrl, '""');
    let code = text(chunk, chunk.fileName).replaceAll("__VITE_PRELOAD__", "void 0").replace(jsonAssetUrl, '""');
    for (const [, name = ""] of code.matchAll(workerUrl))
      if (!workers.has(name)) workers.set(name, await classicWorker(read(name), name, read, engineUrl));
    code = code.replace(workerUrl, (_, name: string) => "globalThis.__noopolisWorker(" + JSON.stringify(name) + ")")
      .replace(workerCall, (_, name: string) => "globalThis.__noopolisWorker(" + name + "),{")
      .replace(fileAssetUrl, (_, name: string) => {
        const key = path.posix.join(dir, name);
        // Distance-loaded vehicles and the GPU pictures are files online. Keep their bytes in the offline page.
        const car = /^(.*-(?:close|near|mid|far))-[\w-]+\.glb$/.exec(path.posix.basename(key));
        const mime = key.endsWith(".ktx2") ? "image/ktx2" : car && carFiles.has(car[1] + ".glb") ? "model/gltf-binary" : "";
        if (mime) {
          const bytes = bundle[key]?.source;
          if (!bytes) throw Error("Missing offline file " + key);
          return 'new URL("data:' + mime + ";base64," + Buffer.from(bytes).toString("base64") + '")';
        }
        return "new URL(" + JSON.stringify("./" + key) + ",location.href)";
      });
    for (const dep of new Set([...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])])) {
      const relative = path.posix.relative(dir, dep);
      const specifier = relative.startsWith(".") ? relative : "./" + relative;
      code = code.replaceAll(JSON.stringify(specifier), JSON.stringify("noopolis/" + dep));
    }
    const id = chunk === entry ? APP_CODE : "noopolis-module-" + path.basename(chunk.fileName);
    modules["noopolis/" + chunk.fileName] = id;
    tags.push(scriptTag(id, code));
  }
  for (const [name, source] of workers) tags.push(scriptTag("noopolis-worker-" + name, source));
  // Blob modules have no relative directory. Resolve their original graph through an import map, so the browser
  // evaluates each dynamic import only on the page that uses it. Workers get their URLs on first use as well.
  const loader = `
globalThis.__noopolisCityMap = id => document.getElementById("${CITY_MAP_PREFIX}" + id)?.textContent ?? null;
const urls = new Map();
function scriptUrl(id) {
  if (!urls.has(id)) {
    const element = document.getElementById(id);
    urls.set(id, URL.createObjectURL(new Blob([element.textContent], { type: "text/javascript" })));
    element.remove();
  }
  return urls.get(id);
}
globalThis.__noopolisWorker = name => scriptUrl("noopolis-worker-" + name);
const imports = {};
let slice = performance.now();
for (const [name, id] of Object.entries(${JSON.stringify(modules)})) {
  imports[name] = scriptUrl(id);
  if (performance.now() - slice >= 6) {
    await new Promise(resolve => setTimeout(resolve, 0));
    slice = performance.now();
  }
}
const map = document.createElement("script");
map.type = "importmap";
map.textContent = JSON.stringify({ imports });
document.head.append(map);
import(${JSON.stringify("noopolis/" + entry.fileName)});
`;
  return tags.join("") + '<script type="module">' + loader + "</script>\n";
}

// The most bytes of a paged city's pages the offline file carries.
const OFFLINE_PAGE_BYTES = 6_000_000;
interface OverviewPages { pages: { left: number; near: number; size: number; keys: string[]; bytes: number[] } }

/** The pages of a paged city nearest its arrival point that fit OFFLINE_PAGE_BYTES. */
async function offlinePages(folder: string, { pages }: OverviewPages): Promise<string[]> {
  const city = JSON.parse(await readFile(path.join(folder, "city.json"), "utf8")) as { map: { origin: [number, number] }; arrival: [number, number] };
  const [x, z] = cityProjection(city.map.origin).point(city.arrival);
  const distance = (key: string): number => {
    const [column = 0, row = 0] = key.split("-").map(Number);
    return Math.hypot(pages.left + (column + 0.5) * pages.size - x, pages.near + (row + 0.5) * pages.size - z);
  };
  const kept: string[] = [];
  let total = 0;
  for (const [key, bytes] of pages.keys.map((key, i) => [key, pages.bytes[i] ?? 0] as const).sort((a, b) => distance(a[0]) - distance(b[0]))) {
    if (total + bytes > OFFLINE_PAGE_BYTES) break;
    kept.push(key);
    total += bytes;
  }
  return kept.sort();
}

async function offlineCityMaps(): Promise<string> {
  const citiesDir = path.join(path.dirname(packageFile("@noopolis/registry", "registry.json")), "cities");
  if (!existsSync(citiesDir)) return "";
  const ids = (await readdir(citiesDir)).sort();
  const tags: string[] = [];
  const tag = (name: string, json: string): void => {
    tags.push('<script type="application/json" id="' + CITY_MAP_PREFIX + name + '">' + asciiScript(json).replace(/<\/script/gi, "<\\/script") + "</script>");
  };
  for (const id of ids) {
    // A paged city (docs/cities.md): its overview and, within OFFLINE_PAGE_BYTES, the pages nearest where visitors
    // arrive, each an element of its own read when needed. Further pages draw as the overview in the offline file.
    const overviewPath = path.join(citiesDir, id, "overview.json");
    if (existsSync(overviewPath)) {
      const overview = (await readFile(overviewPath, "utf8")).trim();
      tag(id + ".overview", overview);
      for (const key of await offlinePages(path.join(citiesDir, id), JSON.parse(overview) as OverviewPages))
        tag(id + ".page." + key, (await readFile(path.join(citiesDir, id, "pages", key + ".json"), "utf8")).trim());
      continue;
    }
    const mapPath = path.join(citiesDir, id, "map.json"), settledPath = path.join(citiesDir, id, "settled.json");
    if (!existsSync(mapPath) || !existsSync(settledPath)) continue;
    const housesPath = path.join(citiesDir, id, "house-plots.json");
    const transitPath = path.join(citiesDir, id, "transit.json");
    const trafficPath = path.join(citiesDir, id, "traffic.json"), roofsPath = path.join(citiesDir, id, "roofs.json");
    const [mapRaw, settledRaw, transitRaw, trafficRaw, roofsRaw] = await Promise.all([
      readFile(mapPath, "utf8"),
      readFile(settledPath, "utf8"),
      existsSync(transitPath) ? readFile(transitPath, "utf8") : Promise.resolve(null),
      existsSync(trafficPath) ? readFile(trafficPath, "utf8") : Promise.resolve(null),
      existsSync(roofsPath) ? readFile(roofsPath, "utf8") : Promise.resolve(null),
    ]);
    tag(id, '{"map":' + mapRaw.trim() + ',"settled":' + settledRaw.trim()
      + (transitRaw ? ',"transit":' + transitRaw.trim() : "")
      + (trafficRaw ? ',"traffic":' + trafficRaw.trim() : "")
      + (existsSync(housesPath) ? ',"houses":' + (await readFile(housesPath, "utf8")).trim() : "")
      + (roofsRaw ? ',"roofs":' + roofsRaw.trim() : "") + "}");
  }
  return tags.length ? tags.join("\n") + "\n" : "";
}

/**
 * Writes every built script, workers included, as plain ASCII: a browser holds a script with one character past Latin-1
 * at two bytes a letter for the whole visit. esbuild's own ASCII output leaves such characters in regular expressions.
 */
export function asciiScripts(): Plugin {
  return {
    name: "noopolis-ascii-scripts",
    apply: "build",
    enforce: "post",
    generateBundle(_options, output) {
      for (const file of Object.values(output as unknown as Bundle)) {
        if (!file.fileName.endsWith(".js")) continue;
        if (file.code !== undefined) file.code = asciiScript(file.code);
        else file.source = asciiScript(text(file, file.fileName));
      }
    },
  };
}

export function staticPages({ fastPicker = false } = {}): Plugin {
  let base = "./";
  return {
    name: "noopolis-static-entries",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      base = config.base;
    },
    async generateBundle(_options, output) {
      assertCityLandmarkIsolation(output);
      assertOpeningPhaseBudget(output);
      const bundle = output as unknown as Bundle;
      const html = text(bundle["index.html"], "index.html");
      const files = Object.values(bundle);
      const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });
      const entry = fastPicker ? pickerEntryAssets(html) : undefined;
      const { fontLicense: license, notices } = await buildShippingNotices();
      const home = bundle["index.html"];
      if (!home) throw Error("The home HTML is missing.");
      if (entry) {
        const picker = await buildFastPicker(emit, files.map(({ fileName }) => fileName));
        home.source = withFastPicker(withShell(html, "home", picker.cards), picker, entry,
          files.find(({ fileName }) => /^assets\/workbench-.*\.js$/.test(fileName))?.fileName);
      } else {
        home.source = withShell(html, "home");
      }

      // A plain file server can resolve direct visits to each route, even under a subfolder, and each
      // route's HTML carries its own page's shell.
      const routes: string[] = [...Object.values(pagePaths as Record<string, string>), ...Object.keys(legacyPages)];
      for (const route of new Set(routes)) {
        if (!route || route === "index.html") continue;
        const page = withShell(html, routePage(route.replace(/\.html$/, "")));
        if (route.endsWith(".html")) emit(route, page);
        else emit(route + "/index.html", page.replaceAll('="./assets/', '="../assets/'));
      }
      emit("font-license.txt", license);
      emit(THIRD_PARTY_NOTICES_FILE, notices);

      const style = files.find((file) => file.fileName.endsWith(".css"));
      if (!style) throw Error("Missing the stylesheet in the build.");
      const scripts = await offlineScripts(bundle), cityMaps = await offlineCityMaps();
      const offline = asciiHtml(offlineShells(html))
        .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>\s*/, "")
        // The font is inlined in the styles below; there is no file to preload.
        .replace(/<link\b[^>]*\brel="preload"[^>]*>\s*/g, "")
        .replace("</body>", () => cityMaps + scripts + "</body>")
        .replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/, () => "<style>" + asciiCss(offlineCss(style, bundle, base)) + "</style>")
        .replace("</head>", () => "<!--\n" + asciiHtml(notices.replaceAll("--", "  ")) + "\n-->\n</head>");
      if (/[^\0-\x7f]/u.test(offline)) throw Error("The offline file carries a character past ASCII.");
      emit("offline.html", offline);
    },
  };
}
