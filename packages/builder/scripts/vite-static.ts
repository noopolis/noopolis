import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "vite";
import { packageFile } from "./package-file.ts";
import { legacyPages, pagePaths } from "../src/core/index.js";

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

export function staticPages(): Plugin {
  let base = "./";
  return {
    name: "noopolis-static-entries",
    apply: "build",
    enforce: "post",
    configResolved(config) { base = config.base; },
    async generateBundle(_options, output) {
      const bundle = output as unknown as Bundle;
      const html = text(bundle["index.html"], "index.html");
      const files = Object.values(bundle);
      const script = files.find((file) => file.type === "chunk" && file.isEntry);
      const style = files.find((file) => file.fileName.endsWith(".css"));
      if (!style) throw Error("Missing the stylesheet in the build.");
      const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });

      // A plain file server can resolve direct visits to each route, even under a subfolder.
      const nested = html.replaceAll('="./assets/', '="../assets/');
      const routes: string[] = [...Object.values(pagePaths as Record<string, string>), ...Object.keys(legacyPages)];
      for (const route of new Set(routes)) {
        if (!route || route === "index.html") continue;
        if (route.endsWith(".html")) emit(route, html);
        else emit(route + "/index.html", nested);
      }

      const license = await readFile(packageFile("@fontsource-variable/dm-sans", "LICENSE"), "utf8");
      emit("font-license.txt", license);
      const offline = html
        .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/, () =>
          '<script type="module">' + text(script, "the entry script").replace(/<\/script/gi, "<\\/script") + "</script>")
        .replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/, () => "<style>" + offlineCss(style, bundle, base) + "</style>")
        .replace("</head>", () => "<!--\n" + license.replaceAll("--", "  ") + "\n-->\n</head>");
      emit("offline.html", offline);
    },
  };
}
