import { readFile } from "node:fs/promises";
import { packageFile } from "./package-file.js";
import path from "node:path";
import { legacyPages, pagePaths } from "../src/core/index.js";

const assetType = { ".webp": "image/webp", ".woff2": "font/woff2" };

function offlineCss(file, bundle, base) {
  // Read a quoted URL through its closing quote. Inline SVG can contain its own url(#id).
  const cssUrl = /url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|((?:\\.|[^\\\s()"'])+))\s*\)/gi;
  return file.source.replace(cssUrl, (match, doubleQuoted, singleQuoted, unquoted) => {
    const url = doubleQuoted ?? singleQuoted ?? unquoted;
    if (url.startsWith("data:")) return match;
    const ref = base && base !== "./" && url.startsWith(base)
      ? url.slice(base.length)
      : path.posix.join(path.posix.dirname(file.fileName), url);
    const asset = bundle[ref];
    const mime = assetType[path.extname(ref)];
    if (!asset || !mime) throw Error("Missing offline CSS asset: " + url);
    return "url(data:" + mime + ";base64," + Buffer.from(asset.source).toString("base64") + ")";
  });
}

export function staticPages() {
  let base;
  return {
    name: "noopolis-static-entries",
    apply: "build",
    enforce: "post",
    configResolved(config) { base = config.base; },
    async generateBundle(_options, bundle) {
      const html = bundle["index.html"].source;
      const files = Object.values(bundle);
      const script = files.find((file) => file.type === "chunk" && file.isEntry);
      const style = files.find((file) => file.fileName.endsWith(".css"));
      const emit = (fileName, source) => this.emitFile({ type: "asset", fileName, source });

      // A plain file server can resolve direct visits to each route, even under a subfolder.
      const nested = html.replaceAll('="./assets/', '="../assets/');
      for (const route of new Set([...Object.values(pagePaths), ...Object.keys(legacyPages)])) {
        if (!route || route === "index.html") continue;
        if (route.endsWith(".html")) emit(route, html);
        else emit(route + "/index.html", nested);
      }

      const license = await readFile(packageFile("@fontsource-variable/dm-sans", "LICENSE"), "utf8");
      emit("font-license.txt", license);
      const offline = html
        .replace(/<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/, () =>
          '<script type="module">' + script.code.replace(/<\/script/gi, "<\\/script") + "</script>")
        .replace(/<link\b[^>]*\brel="stylesheet"[^>]*>/, () => "<style>" + offlineCss(style, bundle, base) + "</style>")
        .replace("</head>", () => "<!--\n" + license.replaceAll("--", "  ") + "\n-->\n</head>");
      emit("offline.html", offline);
    },
  };
}
