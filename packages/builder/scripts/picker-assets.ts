import { createHash } from "node:crypto";
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { STORAGE } from "@noopolis/model";
import type { PickerCard } from "../src/app/index.ts";
import { buildPickerCatalog } from "./build-picker-catalog.ts";

const builder = fileURLToPath(new URL("../", import.meta.url));
type Emit = (name: string, source: string) => void;

async function cityAssets(): Promise<Map<string, string>> {
  const root = path.resolve(builder, "../registry/cities");
  const cities = await readdir(root);
  const files = await Promise.all(cities.sort().map(async (folder) => {
    const dir = path.join(root, folder);
    const raw = await readFile(path.join(dir, "city.json"), "utf8").catch(() => undefined);
    if (!raw) return;
    const city = JSON.parse(raw) as { layout?: string; map?: { pages?: unknown } };
    const file = city.map?.pages ? "overview.json" : "map.json";
    if (!city.layout || !await access(path.join(dir, file)).then(() => true, () => false)) return;
    return [city.layout, "cities/" + folder + "/" + file] as const;
  }));
  const result = new Map<string, string>();
  for (const pair of files) if (pair && !result.has(pair[0])) result.set(...pair);
  return result;
}

export async function buildFastPicker(emit: Emit, assetNames: readonly string[]) {
  const font = assetNames.find((name) => /\/dm-sans-latin-wght-normal-.*\.woff2$/.test(name));
  const built = await build({
    absWorkingDir: builder,
    entryPoints: ["styles/picker-critical.css", "src/app/picker-boot.ts"],
    bundle: true,
    write: false,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    outdir: "dist/picker",
    loader: { ".svg": "dataurl", ".woff2": "dataurl" },
    plugins: font ? [{
      name: "shared-picker-font",
      setup(plugin) {
        plugin.onResolve({ filter: /\.woff2$/ }, () => ({ path: "./" + path.basename(font), external: true }));
      },
    }] : [],
  });
  const result = new Map<string, string>();
  for (const asset of built.outputFiles) {
    const stem = path.basename(asset.path, path.extname(asset.path));
    const hash = createHash("sha256").update(asset.text).digest("hex").slice(0, 10);
    const file = "assets/" + stem + "-" + hash + path.extname(asset.path);
    result.set(stem, "./" + file);
    emit(file, asset.text);
  }
  const css = result.get("picker-critical"), script = result.get("picker-boot");
  if (!css || !script) throw Error("The picker boot files were not generated.");
  const catalog: PickerCard[] = JSON.parse(await buildPickerCatalog());
  const maps = await cityAssets();
  const cards = catalog.map((card) => {
    const name = path.posix.basename(card.cover, ".webp");
    const cover = card.cover.startsWith("assets/") && assetNames.find((file) => file.startsWith("assets/" + name + "-") && file.endsWith(".webp"));
    return { ...card, cover: cover || card.cover, mapAsset: card.layout ? maps.get(card.layout) : undefined };
  });
  return { cards, css, script };
}

type FastPicker = Awaited<ReturnType<typeof buildFastPicker>>;

const moduleTag = /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*><\/script>/;
const styleTag = /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/;

export function pickerEntryAssets(html: string): { entry: string; full: string } {
  const entry = moduleTag.exec(html)?.[1], full = styleTag.exec(html)?.[1];
  if (!entry || !full) throw Error("The picker needs the built app's script and stylesheet.");
  return { entry, full };
}

export function withFastPicker(html: string, { cards, css, script }: FastPicker,
  { entry, full }: ReturnType<typeof pickerEntryAssets>, workbench?: string): string {
  const data = JSON.stringify(cards).replace(/</g, "\\u003c");
  const boot = `<script>
const early=!!document.documentElement.dataset.openingScene;
const earlyClicks=[];
const queueClick=event=>{
 const button=event.target instanceof Element&&event.target.closest("[data-early-picker] button");
 if(button)earlyClicks.push(button);
};
if(early)document.addEventListener("click",queueClick,true);
const style=document.createElement("link");
style.rel="stylesheet";style.href=early?${JSON.stringify(css)}:${JSON.stringify(full)};
style.setAttribute("blocking","render");
const initialStyleReady=new Promise(resolve=>{style.onload=resolve;style.onerror=resolve});
document.head.append(style);
if(!early){const preload=document.createElement("link");preload.rel="modulepreload";preload.href=${JSON.stringify(entry)};document.head.append(preload)}
</script>`;
  const start = `<script type="module">
const frame=document.querySelector("[data-early-picker]");
if(frame&&document.documentElement.dataset.openingScene){
 frame.dataset.workspaceKey=${JSON.stringify(STORAGE)};
 try {
  const {startPickerFrame}=await import(${JSON.stringify(script)});
  const warm=()=>{${workbench ? "void import(" + JSON.stringify("./" + workbench) + ").catch(()=>{});" : ""}};
  startPickerFrame(frame,warm);
  document.removeEventListener("click",queueClick,true);
  for(const button of earlyClicks.splice(0))if(button.isConnected)button.click();
 } catch { document.removeEventListener("click",queueClick,true) }
 await initialStyleReady;
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 const style=document.createElement("link");style.rel="stylesheet";style.href=${JSON.stringify(full)};
 const styled=new Promise(resolve=>{style.onload=resolve;style.onerror=resolve});document.head.append(style);
 await styled;
 try { await import(${JSON.stringify(entry)}) }
 catch {
  const error=frame.querySelector(".ns-load-error");
  if(error){
   error.hidden=false;
   const retry=error.querySelector("button");
   retry?.addEventListener("click",()=>location.reload(),{once:true});
   retry?.focus();
  }
 }
}else await import(${JSON.stringify(entry)})
</script>`;
  return html.replace(moduleTag, () => boot).replace(styleTag, (link) => "<noscript>" + link + "</noscript>")
    .replace("</body>", () => '<script type="application/json" id="picker-card-data">' + data + "</script>" + start + "</body>");
}
