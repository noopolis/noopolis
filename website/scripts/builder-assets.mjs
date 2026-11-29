// Serve and copy the static builder build so the site root can mount it.
import { cp, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const builderDist = path.join(
  path.dirname(createRequire(import.meta.url).resolve("@noopolis/builder/package.json")),
  "dist",
);

function requireBuild() {
  if (!existsSync(path.join(builderDist, "index.html")))
    throw Error("Build the builder first: npm run build -w @noopolis/builder");
}

/** The builder's head tags and mount points with asset URLs rooted at the site. */
export async function builderPage() {
  requireBuild();
  const html = await readFile(path.join(builderDist, "index.html"), "utf8");
  const part = (tag) => html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*)</${tag}>`))[1];
  const rooted = (text) => text.replaceAll('"./', '"/');
  const head = part("head")
    .replace(/<meta charset[^>]*>|<meta name="viewport"[^>]*>|<title>[\s\S]*?<\/title>/g, "")
    .trim();
  return { head: rooted(head), body: rooted(part("body").trim()) };
}

const mime = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp",
  ".woff2": "font/woff2", ".svg": "image/svg+xml", ".html": "text/html", ".txt": "text/plain" };

export function builderAssets() {
  return {
    name: "noopolis-builder-assets",
    hooks: {
      "astro:server:setup": ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const name = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "");
          if (!name || name.startsWith("docs") || name.startsWith("blog")) return next();
          const file = path.join(builderDist, name);
          if (!file.startsWith(builderDist + path.sep) || !mime[path.extname(file)]) return next();
          const body = await readFile(file).catch(() => null);
          if (!body) return next();
          res.setHeader("Content-Type", mime[path.extname(file)]);
          res.end(body);
        });
      },
      // The builder's own pages and data sit beside the Astro output. Astro renders the root page.
      "astro:build:done": async ({ dir }) => {
        requireBuild();
        const out = fileURLToPath(dir);
        await cp(builderDist, out, {
          recursive: true,
          force: false,
          filter: (source) => path.relative(builderDist, source) !== "index.html",
        });
      },
    },
  };
}
