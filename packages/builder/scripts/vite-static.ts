import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { packageFile } from "./package-file.ts";
import { cityProjection, legacyPages, pagePaths } from "@noopolis/model";
import { routePage, withShell } from "./vite-shell.ts";

const assetType: Record<string, string> = { ".webp": "image/webp", ".woff2": "font/woff2" };

interface BundleFile { fileName: string; type?: string; isEntry?: boolean; code?: string; source?: string | Uint8Array }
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
// A module worker's file becomes a blob made from its code, since the offline file has no files beside it, and so
// does each chunk the worker imports (the Amsterdam map). The split output, built first, wrote them to assets/.
const workerUrl = /new URL\(""\+new URL\("[^"]*?([^/"]+-worker-[^"/]+\.js)",import\.meta\.url\)\.href,import\.meta\.url\)/g;
const chunkImport = /import\("\.\/([^"/]+\.js)"\)/g;
const jsonAssetUrl = /new URL\("[^"]+\.json",import\.meta\.url\)\.href/g;
const blobUrl = (code: string): string => "URL.createObjectURL(new Blob([" + JSON.stringify(code) + "],{type:\"text/javascript\"}))";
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
async function inlined(code: string, assets: () => string): Promise<string> {
  const workers = new Map<string, string>(), read = (name: string): Promise<string> => readFile(path.join(assets(), name), "utf8");
  for (const [, name = ""] of code.matchAll(workerUrl)) {
    const worker = (await read(name)).replace(jsonAssetUrl, '""'), chunks = new Map<string, string>();
    for (const [, chunk = ""] of worker.matchAll(chunkImport)) {
      const url = await engineUrl(chunk);
      chunks.set(chunk, url ? "import(" + JSON.stringify(url) + ")" : "import(" + blobUrl(await read(chunk)) + ")");
    }
    workers.set(name, worker.replace(chunkImport, (_, chunk: string) => chunks.get(chunk) ?? ""));
  }
  return code
    .replaceAll("__VITE_PRELOAD__", "void 0")
    .replace(jsonAssetUrl, '""')
    .replace(workerUrl, (_, name: string) => blobUrl(workers.get(name) ?? ""));
}

// The element that holds the offline file's code, inert JSON elements for each city's baked map (never parsed as
// JavaScript at boot; decoded only when that city opens), and the module that runs the app from a blob.
const APP_CODE = "noopolis-app";
const CITY_MAP_PREFIX = "noopolis-city-map-";
const appLoader = `globalThis.__noopolisCityMap=(id)=>document.getElementById("${CITY_MAP_PREFIX}"+id)?.textContent??null;` +
  `const code=document.getElementById("${APP_CODE}");import(URL.createObjectURL(new Blob([code.textContent],` +
  `{type:"text/javascript"})));code.remove()`;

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
      + (roofsRaw ? ',"roofs":' + roofsRaw.trim() : "") + "}");
  }
  return tags.length ? tags.join("\n") + "\n" : "";
}

// Two outputs build the app: the split one the site serves (three.js, the world engines and the simulation
// engines in lazy chunks), and one with every dynamic import inlined, which becomes the single offline file.
export const offlineOutput = { inlineDynamicImports: true, entryFileNames: "offline/[name].js" };

export function staticPages(): Plugin {
  let base = "./", assets = (): string => "";
  return {
    name: "noopolis-static-entries",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      base = config.base;
      assets = () => path.resolve(config.root, config.build.outDir, config.build.assetsDir);
    },
    async generateBundle(options, output) {
      const bundle = output as unknown as Bundle;
      const html = text(bundle["index.html"], "index.html");
      const files = Object.values(bundle);
      const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });
      const license = await readFile(packageFile("@fontsource-variable/dm-sans", "LICENSE"), "utf8");

      if (!(options as { inlineDynamicImports?: boolean }).inlineDynamicImports) {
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
        return;
      }

      const script = files.find((file) => file.type === "chunk" && file.isEntry);
      const style = files.find((file) => file.fileName.endsWith(".css"));
      if (!style) throw Error("Missing the stylesheet in the build.");
      const entry = await inlined(text(script, "the entry script"), assets);
      const cityMaps = await offlineCityMaps();
      // The shell and its styles come first; the app's code follows as text, inert city map JSON elements sit beside it
      // without being parsed as JavaScript, and a one-line module hands the app code to the browser as a blob after the
      // body has painted (compiling off the main thread).
      const offline = asciiHtml(offlineShells(html))
        .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>\s*/, "")
        // The font is inlined in the styles below; there is no file to preload.
        .replace(/<link\b[^>]*\brel="preload"[^>]*>\s*/g, "")
        .replace("</body>", () =>
          '<script type="text/plain" id="' + APP_CODE + '">' + asciiScript(entry).replace(/<\/script/gi, "<\\/script") + "</script>\n" +
          cityMaps +
          '<script type="module">' + appLoader + "</script>\n</body>")
        .replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/, () => "<style>" + asciiCss(offlineCss(style, bundle, base)) + "</style>")
        .replace("</head>", () => "<!--\n" + asciiHtml(license.replaceAll("--", "  ")) + "\n-->\n</head>");
      if (/[^\0-\x7f]/u.test(offline)) throw Error("The offline file carries a character past ASCII.");
      // This output only makes the offline file; the split output writes everything else.
      for (const name of Object.keys(output)) Reflect.deleteProperty(output, name);
      emit("offline.html", offline);
    },
  };
}
