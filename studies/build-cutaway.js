import { build } from "vite";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FORMAT, STORAGE } from "../src/model.js";
import { presets } from "../src/presets.js";
import { projectFromTemplate } from "../src/projects.js";
import { startNoopolis } from "../server/server.js";

const studies = path.dirname(fileURLToPath(import.meta.url)),
  root = path.dirname(studies);
const folder = path.join(root, ".local", "newsroom-cutaway", "workspace");
const site = path.join(root, ".local", "newsroom-cutaway", "site");
const studyStorage = "noopolis.newsroom-study." + STORAGE;
await Promise.all([mkdir(site, { recursive: true }), mkdir(folder, { recursive: true })]);
const seed = projectFromTemplate(presets.find((p) => p.id === "preset-local-newsroom"));
try {
  await writeFile(path.join(folder, "noopolis.json"), JSON.stringify({ format: FORMAT, society: seed }), {
    flag: "wx",
  });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
const [saved, license] = await Promise.all([
  readFile(path.join(folder, "noopolis.json"), "utf8"),
  readFile(path.join(studies, "node_modules", "three", "LICENSE"), "utf8"),
]);
const project = JSON.parse(saved).society;
const initial = { version: 1, active: project.id, societies: [project], favourites: [], toolBundles: [] };
const key = JSON.stringify(studyStorage);
const serialized = JSON.stringify(JSON.stringify(initial)).replaceAll("<", "\\u003c");
await build({
  root,
  build: { outDir: site, emptyOutDir: true },
  plugins: [{
    name: "newsroom-cutaway",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "./building-view.js" && importer === path.join(root, "src/scene-views.js"))
        return path.join(studies, "cutaway-view.js");
    },
    transform(code, id) {
      if (id === path.join(root, "src/entry.js")) return code + '\nimport "../studies/cutaway.css";';
      if (id !== path.join(root, "src/model.js")) return;
      const original = "export const STORAGE = " + JSON.stringify(STORAGE) + ";";
      if (!code.includes(original)) throw Error("Could not isolate the study workspace.");
      return code.replace(original, "export const STORAGE = " + key + ";");
    },
    transformIndexHtml(html) {
      const seed = '<script>if(location.protocol==="file:"&&!localStorage.getItem(' + key +
        '))localStorage.setItem(' + key + ',' + serialized + ')</script>';
      return html.replace("</head>", () => seed + "<!--" + license.replaceAll("--", "  ") + "--></head>");
    },
  }],
});
if (process.argv.includes("--serve")) {
  const { url } = await startNoopolis({
    folder,
    indexPath: path.join(site, "index.html"),
    port: Number(process.env.NOOPOLIS_STUDY_PORT || 0),
  });
  console.log(new URL("canvas?project=" + project.id + "#3d", url).href);
}
