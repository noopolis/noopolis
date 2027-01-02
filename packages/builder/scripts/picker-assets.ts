import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { STORAGE } from "@noopolis/model";
import type { PickerCard } from "../src/app/index.ts";
import { buildPickerPackage } from "./build-picker-catalog.ts";
import { shellMarkup } from "./vite-shell.ts";

const builder = fileURLToPath(new URL("../", import.meta.url));
type Emit = (name: string, source: string) => void;

export async function buildFastPicker(emit: Emit, assetNames: readonly string[]) {
  const built = await build({
    absWorkingDir: builder,
    entryPoints: ["styles/picker-critical.css", "src/app/picker-boot.ts"],
    bundle: true,
    write: false,
    minify: true,
    format: "esm",
    platform: "browser",
    conditions: ["noopolis-source"],
    target: "es2022",
    outdir: "dist/picker",
    loader: { ".svg": "dataurl", ".woff2": "dataurl", ".webp": "dataurl" },
    plugins: [{
      name: "shared-picker-assets",
      setup(plugin) {
        plugin.onResolve({ filter: /\.(?:woff2|webp)$/ }, ({ path: source }) => {
          const ext = path.extname(source), stem = path.basename(source, ext);
          const asset = assetNames.find((name) => name.startsWith("assets/" + stem + "-") && name.endsWith(ext));
          if (asset) return { path: "./" + path.basename(asset), external: true };
        });
      },
    }],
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
  const picker = await buildPickerPackage(true, true);
  const catalog: PickerCard[] = JSON.parse(picker.default);
  const mapJson = picker.openingMap && JSON.stringify(picker.openingMap);
  const mapAsset = mapJson && "assets/picker-amsterdam-" + createHash("sha256").update(mapJson).digest("hex").slice(0, 10) + ".json";
  if (mapAsset && mapJson) emit(mapAsset, mapJson);
  for (const [part, data] of picker.openingDetails ?? []) {
    emit("cities/amsterdam/opening-detail/" + part + ".json", JSON.stringify(data));
  }
  const cards = catalog.map((card) => {
    const name = path.posix.basename(card.cover, ".webp");
    const cover = card.cover.startsWith("assets/") && assetNames.find((file) => file.startsWith("assets/" + name + "-") && file.endsWith(".webp"));
    return { ...card, cover: cover || card.cover,
      openingMap: card.choiceId === "template:society-amsterdam" && mapAsset ? "./" + mapAsset : undefined };
  });
  const template = shellMarkup("map", undefined, true);
  const frame = "assets/picker-opening-frame-" + createHash("sha256").update(template).digest("hex").slice(0, 10) + ".html";
  emit(frame, template);
  return { cards, css, script, frame: "./" + frame };
}

type FastPicker = Awaited<ReturnType<typeof buildFastPicker>>;

const moduleTag = /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*><\/script>/;
const styleTag = /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/;

export function pickerEntryAssets(html: string): { entry: string; full: string } {
  const entry = moduleTag.exec(html)?.[1], full = styleTag.exec(html)?.[1];
  if (!entry || !full) throw Error("The picker needs the built app's script and stylesheet.");
  return { entry, full };
}

export function withFastPicker(html: string, { cards, css, script, frame }: FastPicker,
  { entry, full }: ReturnType<typeof pickerEntryAssets>, workbench?: string): string {
  const data = JSON.stringify(cards).replace(/</g, "\\u003c");
  const boot = `<script>
const root=document.documentElement;
const early=!!root.dataset.openingScene;
const earlyClicks=[];
const queueClick=event=>{
 const button=event.target instanceof Element&&event.target.closest("[data-early-picker] button");
 if(button)earlyClicks.push(button);
};
if(early)document.addEventListener("click",queueClick,true);
document.addEventListener("click",event=>{
 const link=event.target instanceof Element&&event.target.closest("[data-landing-new]");
 if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 const frame=document.querySelector("[data-early-picker]");
 if(!frame)return;
 event.preventDefault();
 link.setAttribute("aria-busy","true");
 if(!frame.hasAttribute("data-booted"))frame.dataset.bootPending="";
 root.dataset.openingScene="new";
 frame.querySelector("#starter-title")?.focus({preventScroll:true});
 if(!frame.hasAttribute("data-booted"))document.addEventListener("click",queueClick,true);
 const url=new URL(link.href);url.hash="";
 history.pushState(history.state,"",url);
 document.dispatchEvent(new Event("noopolis:open-picker"));
});
window.addEventListener("popstate",()=>{
 if(!document.querySelector("[data-early-picker]"))return;
 const start=new URLSearchParams(location.search).get("start");
 if(start&&/^(new|(?:society|organization|team)(?:-review)?)$/.test(start)){root.dataset.openingScene=start;return}
 delete root.dataset.openingScene;
 document.querySelector("[data-landing-new]")?.removeAttribute("aria-busy");
});
const style=document.createElement("link");
style.rel="stylesheet";style.href=early?${JSON.stringify(css)}:${JSON.stringify(full)};
style.setAttribute("blocking","render");
style.fetchPriority="high";
const initialStyleReady=new Promise(resolve=>{style.onload=resolve;style.onerror=resolve});
document.head.append(style);
</script>`;
  const start = `<script type="module">
const frame=document.querySelector("[data-early-picker]");
const framePaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
function firstPaint(){
 if(document.hidden||performance.getEntriesByName("first-contentful-paint").length)return;
 if(!globalThis.PerformanceObserver?.supportedEntryTypes.includes("paint"))return framePaint();
 return new Promise(resolve=>{
  function finish(){observer.disconnect();document.removeEventListener("visibilitychange",hidden);resolve()}
  function hidden(){if(document.hidden)finish()}
  const observer=new PerformanceObserver(list=>{if(list.getEntriesByName("first-contentful-paint").length)finish()});
  observer.observe({type:"paint",buffered:true});
  document.addEventListener("visibilitychange",hidden);
 });
}
let clearOpening=()=>{}, starting, pickerBoot, bootFailures=0;
function loadPickerBoot(){
 return pickerBoot??=import(bootFailures?${JSON.stringify(script + "?retry=1")}:${JSON.stringify(script)})
  .catch(error=>{pickerBoot=undefined;bootFailures++;throw error});
}
function startPicker(){
 if(!frame)return;
 return starting??=(async()=>{
  frame.dataset.bootPending="";
  frame.dataset.workspaceKey=${JSON.stringify(STORAGE)};
  try {
   const boot=await loadPickerBoot().catch(error=>{
    if(bootFailures===1)return loadPickerBoot();
    throw error;
   });
   clearOpening=boot.clearOpeningEditor;
   const warm=()=>{${workbench ? "void import(" + JSON.stringify("./" + workbench) + ").catch(()=>{});" : ""}};
   boot.startPickerFrame(frame,warm,initialStyleReady);
   document.removeEventListener("click",queueClick,true);
   for(const button of earlyClicks.splice(0))if(root.dataset.openingScene&&button.isConnected)button.click();
  } finally {
   document.removeEventListener("click",queueClick,true);
   delete frame.dataset.bootPending;
   frame.dataset.booted="";
   document.dispatchEvent(new Event("noopolis:picker-ready"));
  }
 })();
}
document.addEventListener("noopolis:open-picker",()=>{void startPicker()?.catch(()=>{})});
if(frame&&early){
 await startPicker()?.catch(()=>{});
 await initialStyleReady;
 await framePaint();
 const style=document.createElement("link");style.rel="stylesheet";style.href=${JSON.stringify(full)};
 const styled=new Promise(resolve=>{style.onload=resolve;style.onerror=resolve});document.head.append(style);
 await styled;
}else {
 await initialStyleReady;
 await firstPaint();
 void loadPickerBoot().catch(()=>{});
 if(root.dataset.openingScene)await startPicker()?.catch(()=>{});
}
try { await import(${JSON.stringify(entry)}) }
catch(error){
 if(!frame||!root.dataset.openingScene)throw error;
 clearOpening();
 const failure=frame.querySelector(".ns-load-error");
 if(failure){
  failure.hidden=false;
  const retry=failure.querySelector("button");
  retry?.addEventListener("click",()=>location.reload(),{once:true});
  retry?.focus();
 }
}
</script>`;
  return html.replace(moduleTag, () => `<meta name="noopolis-picker-frame" content="${frame}">` + boot).replace(styleTag, (link) => "<noscript>" + link + "</noscript>")
    .replace("</body>", () => '<script type="application/json" id="picker-card-data">' + data + "</script>" + start + "</body>");
}
