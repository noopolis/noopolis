import { build } from "esbuild";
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
const options = {
  absWorkingDir: root,
  entryPoints: ["src/entry.js"],
  bundle: true,
  minify: true,
  write: false,
  target: "es2021",
  format: "iife",
  legalComments: "inline",
  plugins: [
    {
      name: "newsroom-cutaway",
      setup(b) {
        b.onResolve({ filter: /^\.\/building-view\.js$/ }, (args) =>
          args.importer === path.join(root, "src", "scene-views.js")
            ? { path: path.join(studies, "cutaway-view.js") }
            : undefined,
        );
        // Keep file previews and their cross-tab events in their own project collection.
        b.onLoad({ filter: /[/\\]src[/\\]model\.js$/ }, async (args) => {
          const source = await readFile(args.path, "utf8");
          const original = "export const STORAGE = " + JSON.stringify(STORAGE) + ";";
          if (!source.includes(original)) throw Error("Could not isolate the study workspace.");
          return {
            contents: source.replace(original, "export const STORAGE = " + JSON.stringify(studyStorage) + ";"),
            loader: "js",
          };
        });
      },
    },
  ],
};
const [script, styles, studyCss, shell, fontLicense, threeLicense, packageInfo] = await Promise.all([
  build(options),
  readFile(path.join(root, "app.css"), "utf8"),
  readFile(path.join(studies, "cutaway.css"), "utf8"),
  readFile(path.join(root, "scripts", "shell.html"), "utf8"),
  readFile(path.join(root, "node_modules", "@fontsource-variable", "dm-sans", "LICENSE"), "utf8"),
  readFile(path.join(studies, "node_modules", "three", "LICENSE"), "utf8"),
  readFile(path.join(folder, "noopolis.json"), "utf8"),
]);
const js = script.outputFiles[0].text,
  css = styles + "\n" + studyCss;
// Seed the portable preview on its first offline visit, in its own workspace key.
const key = JSON.stringify(studyStorage);
const offlineSeed =
  '<script>if(location.protocol==="file:"&&!localStorage.getItem(' +
  key +
  ")){" +
  "const s=" +
  JSON.stringify(JSON.parse(packageInfo).society).replaceAll("<", "\\u003c") +
  ";localStorage.setItem(" +
  key +
  ",JSON.stringify({version:1,active:s.id,societies:[s],favourites:[],toolBundles:[]}))}</script>";
const offline = shell
  .replace("<body>", '<body data-page="home">')
  .replace("<!-- styles -->", () => "<style>" + css + "</style>")
  .replace("<!-- app -->", () => offlineSeed + "<script>" + js.replace(/<\/script/gi, "<\\/script") + "</script>")
  .replace(
    "<!-- font licenses -->",
    () => "<!--\n" + (fontLicense + "\n" + threeLicense).replaceAll("--", "  ") + "\n-->",
  );
await Promise.all([
  writeFile(path.join(site, "app.js"), js),
  writeFile(path.join(site, "app.css"), css),
  writeFile(path.join(site, "index.html"), offline),
  ...["canvas.html", "agents.html", "people.html", "library.html"].map(async (f) => {
    const html = await readFile(path.join(root, f), "utf8");
    await writeFile(path.join(site, f), html.replace("<title>", '<link rel="icon" href="data:,"><title>'));
  }),
]);
if (process.argv.includes("--serve")) {
  const { url } = await startNoopolis({
    folder,
    indexPath: path.join(site, "index.html"),
    port: Number(process.env.NOOPOLIS_STUDY_PORT || 0),
  });
  console.log(new URL("canvas.html#3d", url).href);
}
