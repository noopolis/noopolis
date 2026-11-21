import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const common = { bundle: true, write: false, minify: true, legalComments: "inline" };
const [script, style, page, sansLicense] = await Promise.all([
  build({ ...common, entryPoints: ["src/entry.js"], format: "iife", target: "es2021" }),
  build({ ...common, entryPoints: ["styles/main.css"], loader: { ".woff2": "dataurl", ".webp": "dataurl" } }),
  readFile("scripts/shell.html", "utf8"),
  readFile("node_modules/@fontsource-variable/dm-sans/LICENSE", "utf8"),
]);
const html = page
  .replace("<!-- styles -->", () => "<style>" + style.outputFiles[0].text + "</style>")
  .replace("<!-- app -->", () => "<script>" + script.outputFiles[0].text.replace(/<\/script/gi, "<\\/script") + "</script>")
  .replace("<!-- font licenses -->", () => "<!--\n" + sansLicense.replaceAll("--", "  ") + "\n-->");
await mkdir("dist", { recursive: true });
await Promise.all([writeFile("index.html", html), writeFile("dist/index.html", html)]);
console.log("Open index.html to use the local society builder.");
