// Serve and copy the static builder build under /builder/, and emit static redirects for old root builder links.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

export const BUILDER_BASE = "/builder/";

export const builderRoot = path.dirname(createRequire(import.meta.url).resolve("@noopolis/builder/package.json"));
export const builderDist = path.join(builderRoot, "dist");

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", "types", "__snapshots__"]);
const SKIP_FILES = /(?:(?:\.test\.tsx?|-test-support\.ts|\.snap)$|^(?:registry|project-check-payload)\.json$)/;

function newestSourceFile(root: string): { file: string; mtimeMs: number } | null {
  if (!existsSync(root)) return null;
  const info = statSync(root);
  if (info.isFile()) {
    return SKIP_FILES.test(path.basename(root)) ? null : { file: root, mtimeMs: info.mtimeMs };
  }
  if (!info.isDirectory()) return null;
  let newest: { file: string; mtimeMs: number } | null = null;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    if (entry.isFile() && SKIP_FILES.test(entry.name)) continue;
    const candidate = newestSourceFile(path.join(root, entry.name));
    if (candidate && (!newest || candidate.mtimeMs > newest.mtimeMs)) newest = candidate;
  }
  return newest;
}

export function defaultBuilderSourceRoots(root = builderRoot): string[] {
  const packagesDir = path.dirname(root);
  return [
    path.join(root, "src"),
    path.join(root, "styles"),
    path.join(root, "index.html"),
    path.join(root, "vite.config.ts"),
    path.join(root, "package.json"),
    path.join(packagesDir, "model", "src"),
    path.join(packagesDir, "ui", "src"),
    path.join(packagesDir, "registry"),
  ];
}

/** Fails fast if builder dist is missing or older than any non-test source file. */
export function assertFreshBuilderBuild(
  distDir = builderDist,
  sourceRoots: readonly string[] = defaultBuilderSourceRoots(),
): void {
  const indexPath = path.join(distDir, "index.html");
  if (!existsSync(indexPath))
    throw Error("Build the builder first: pnpm --filter @noopolis/builder build");
  const distMtime = statSync(indexPath).mtimeMs;
  let newest: { file: string; mtimeMs: number } | null = null;
  for (const root of sourceRoots) {
    const found = newestSourceFile(root);
    if (found && (!newest || found.mtimeMs > newest.mtimeMs)) newest = found;
  }
  if (newest && newest.mtimeMs > distMtime) {
    const rel = path.relative(path.dirname(distDir), newest.file);
    throw Error(`Builder dist is stale (${rel} is newer than dist/index.html). Rebuild first: pnpm --filter @noopolis/builder build`);
  }
}

export function entryScriptOf(html: string): string | null {
  return html.match(/(?:assets\/index-[^"']+\.js)/)?.[0] ?? null;
}

function requireBuild(): void {
  assertFreshBuilderBuild();
}

/** The builder's head tags and mount points with asset URLs rooted at /builder/. */
export async function builderPage(): Promise<{ head: string; body: string }> {
  requireBuild();
  const html = await readFile(path.join(builderDist, "index.html"), "utf8");
  const part = (tag: string): string => {
    const inner = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*)</${tag}>`))?.[1];
    if (inner === undefined) throw Error("The builder index.html has no " + tag + ".");
    return inner;
  };
  const rooted = (text: string) => text.replaceAll('"./', '"' + BUILDER_BASE);
  const head = part("head")
    .replace(/<meta charset[^>]*>|<meta name="viewport"[^>]*>|<title>[\s\S]*?<\/title>/g, "")
    .trim();
  return { head: rooted(head), body: rooted(part("body").trim()) };
}

/** The hashed DM Sans variable font URL inside /builder/assets/ so the landing page shares one cached font. */
export async function builderFontHref(): Promise<string | null> {
  requireBuild();
  const html = await readFile(path.join(builderDist, "index.html"), "utf8");
  const match = html.match(/href="\.\/(assets\/dm-sans-[^"]+\.woff2)"/);
  return match?.[1] ? BUILDER_BASE + match[1] : null;
}

// Legacy root builder routes mapped to their new destination under /builder/.
const LEGACY_REDIRECTS: readonly { from: string; to: string }[] = [
  { from: "canvas/index.html", to: "/builder/canvas/" },
  { from: "canvas.html", to: "/builder/canvas/" },
  { from: "agents/index.html", to: "/builder/agents/" },
  { from: "agents.html", to: "/builder/agents/" },
  { from: "people/index.html", to: "/builder/agents/" },
  { from: "people.html", to: "/builder/agents/" },
  { from: "library/index.html", to: "/builder/library/" },
  { from: "library.html", to: "/builder/library/" },
  { from: "marketplace/index.html", to: "/builder/library/" },
  { from: "marketplace.html", to: "/builder/library/" },
  { from: "bulletin/index.html", to: "/builder/library/" },
  { from: "about/index.html", to: "/builder/about/" },
  { from: "offline.html", to: "/builder/offline.html" },
];

const DEV_LEGACY_PATHS: Readonly<Record<string, string>> = {
  "/canvas": "/builder/canvas/",
  "/canvas/": "/builder/canvas/",
  "/canvas.html": "/builder/canvas/",
  "/agents": "/builder/agents/",
  "/agents/": "/builder/agents/",
  "/agents.html": "/builder/agents/",
  "/people": "/builder/agents/",
  "/people/": "/builder/agents/",
  "/people.html": "/builder/agents/",
  "/library": "/builder/library/",
  "/library/": "/builder/library/",
  "/library.html": "/builder/library/",
  "/marketplace": "/builder/library/",
  "/marketplace/": "/builder/library/",
  "/marketplace.html": "/builder/library/",
  "/bulletin": "/builder/library/",
  "/bulletin/": "/builder/library/",
  "/about": "/builder/about/",
  "/about/": "/builder/about/",
  "/offline.html": "/builder/offline.html",
};

function redirectHtml(target: string): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="refresh" content="0;url=${target}">`,
    `<link rel="canonical" href="${target}">`,
    "<title>Redirecting to Noopolis</title>",
    `<script>location.replace(${JSON.stringify(target)}+location.search+location.hash)</script>`,
    "</head>",
    '<body style="background:#121318;color:#f2f3f6;font-family:system-ui,sans-serif;padding:24px">',
    `<p>Moved to <a href="${target}" style="color:#88aef8">${target}</a>.</p>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

const mime: Record<string, string> = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".html": "text/html",
  ".txt": "text/plain",
};

export function builderAssets(): AstroIntegration {
  return {
    name: "noopolis-builder-assets",
    hooks: {
      "astro:server:setup": ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const rawUrl = req.url ?? "";
          const [rawPath = "", query = ""] = rawUrl.split("?");
          const decodedPath = decodeURIComponent(rawPath);
          const legacyTarget = DEV_LEGACY_PATHS[decodedPath];
          if (legacyTarget) {
            res.statusCode = 302;
            res.setHeader("Location", legacyTarget + (query ? "?" + query : ""));
            res.end();
            return;
          }
          if (decodedPath === "/third-party-notices.txt") {
            const body = await readFile(path.join(builderDist, "third-party-notices.txt")).catch(() => null);
            if (!body) return next();
            res.setHeader("Content-Type", "text/plain; charset=utf-8");
            res.end(body);
            return;
          }
          if (!decodedPath.startsWith(BUILDER_BASE)) return next();
          const rel = decodedPath.slice(BUILDER_BASE.length).replace(/^\/+/, "");
          if (!rel) return next();
          const candidate = path.join(builderDist, rel);
          const file = existsSync(candidate) && candidate.endsWith("/")
            ? path.join(candidate, "index.html")
            : existsSync(path.join(candidate, "index.html"))
              ? path.join(candidate, "index.html")
              : candidate;
          const type = mime[path.extname(file)];
          if (!file.startsWith(builderDist + path.sep) || !type) return next();
          const body = await readFile(file).catch(() => null);
          if (!body) return next();
          res.setHeader("Content-Type", type);
          res.end(body);
        });
      },
      // Copy the builder build under dist/builder/ and emit static redirects for old root builder links.
      "astro:build:done": async ({ dir }) => {
        requireBuild();
        const out = fileURLToPath(dir);
        const builderOut = path.join(out, "builder");
        await mkdir(builderOut, { recursive: true });
        await cp(builderDist, builderOut, {
          recursive: true,
          force: true,
          filter: (source) => path.relative(builderDist, source) !== "index.html",
        });
        const builtEntry = entryScriptOf(await readFile(path.join(builderDist, "index.html"), "utf8"));
        const packagedEntry = entryScriptOf(await readFile(path.join(builderOut, "index.html"), "utf8"));
        if (!builtEntry || builtEntry !== packagedEntry) {
          throw Error(`Packaged builder entry (${packagedEntry ?? "none"}) does not match builder dist (${builtEntry ?? "none"}).`);
        }
        for (const noticeFile of ["third-party-notices.txt", "font-license.txt"]) {
          const builtNotice = path.join(builderOut, noticeFile);
          if (!existsSync(builtNotice)) {
            throw Error(`Packaged builder is missing ${noticeFile}.`);
          }
        }
        await cp(path.join(builderOut, "third-party-notices.txt"), path.join(out, "third-party-notices.txt"), { force: true });
        for (const entry of LEGACY_REDIRECTS) {
          const targetFile = path.join(out, entry.from);
          await mkdir(path.dirname(targetFile), { recursive: true });
          await writeFile(targetFile, redirectHtml(entry.to), "utf8");
        }
      },
    },
  };
}
