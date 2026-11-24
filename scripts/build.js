import { buildFilter } from "./build-filter.js";
import { buildHarness } from "./build-harness.js";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pageFiles } from "../src/routes.js";
const common = { bundle: true, write: false, minify: true, legalComments: "inline" };
await Promise.all([buildFilter(), buildHarness()]);
const [script, style, shell, license] = await Promise.all([
  build({ ...common, entryPoints: ["src/entry.js"], format: "iife", target: "es2021" }),
  build({ ...common, entryPoints: ["styles/main.css"], loader: { ".woff2": "dataurl", ".webp": "dataurl" } }),
  readFile("scripts/shell.html", "utf8"),
  readFile("node_modules/@fontsource-variable/dm-sans/LICENSE", "utf8"),
]);
const js = script.outputFiles[0].text,
  css = style.outputFiles[0].text;
const files = { "app.js": js, "app.css": css };
for (const [page, name] of Object.entries(pageFiles)) {
  const offline = page === "home";
  const title = { home: "Welcome", map: "Canvas", people: "Agents", library: "Library" }[page];
  files[name] = shell
    .replace("<body>", '<body data-page="' + page + '">')
    .replace("Noopolis | Society builder", title + " | Noopolis")
    .replace("<!-- styles -->", () =>
      offline ? "<style>" + css + "</style>" : '<link rel="stylesheet" href="./app.css">',
    )
    .replace("<!-- app -->", () =>
      offline ? "<script>" + js.replace(/<\/script/gi, "<\\/script") + "</script>" : '<script src="./app.js"></script>',
    )
    .replace("<!-- font licenses -->", () => "<!--\n" + license.replaceAll("--", "  ") + "\n-->");
}
files["people.html"] = files["agents.html"];
await mkdir("dist", { recursive: true });
await Promise.all(
  ["", "dist/"].flatMap((dir) => Object.entries(files).map(([name, body]) => writeFile(dir + name, body))),
);
console.log("Built Home, Canvas, Agents and Library. Open index.html to use the editor offline.");
