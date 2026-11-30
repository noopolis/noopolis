// The local folder API is shared by the packaged app and the Vite dev server.
import http from "node:http";
import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isLibraryFile, legacyPages, pagePaths } from "@noopolis/builder/core";
import { BoundaryError } from "@noopolis/builder/folder";
import { loadWorkspace, saveWorkspace } from "./workspace.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = path.resolve(HERE, "..");
// The CLI serves the static build of the builder package.
export const BUILDER_ROOT = path.dirname(createRequire(import.meta.url).resolve("@noopolis/builder/package.json"));
export const INDEX_HTML = path.join(BUILDER_ROOT, "dist", "index.html");
const routes = new Set([...Object.values(pagePaths), ...Object.keys(legacyPages)]);
const mime = { ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const MAX_BODY = 2 * 1024 * 1024;
const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function send(res, status, body, type = "application/json; charset=utf-8", headers = {}) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { ...BASE_HEADERS, ...headers, "Content-Type": type, "Content-Length": Buffer.byteLength(data) });
  res.end(data);
}

/** Hosts accepted for this port (DNS-rebinding defence). */
export function allowedHosts(port) {
  return new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
}

export function isAllowedOrigin(origin, port) {
  return typeof origin === "string" && (origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BoundaryError("Request body too large", 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new BoundaryError("Body must be JSON", 400);
  }
}

function publicView(view) {
  const { name, key, revision, society, source, target, draft, message, sourceChanged, unmapped } = view;
  return {
    name,
    key,
    revision,
    society,
    source,
    target,
    draft: Boolean(draft),
    message: message ?? "",
    sourceChanged: Boolean(sourceChanged),
    unmapped: unmapped ?? [],
    outlets: view.outlets,
  };
}

const loopback = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
function validHost(req) {
  return loopback.has(req.socket.remoteAddress) && allowedHosts(req.socket.localPort).has(String(req.headers.host || "").toLowerCase());
}

export function folderApi(root) {
  return async (req, res, next) => {
    if (req.url.split("?")[0] !== "/api/workspace") return next();
    if (!validHost(req)) return send(res, 421, { error: "Host not allowed" });
    try {
      if (req.method === "GET") return send(res, 200, publicView((await loadWorkspace(root)).view));
      if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
      if (!isAllowedOrigin(req.headers.origin, req.socket.localPort))
        return send(res, 403, { error: "Cross-origin or origin-less writes are rejected" });
      const site = req.headers["sec-fetch-site"];
      if (site && site !== "same-origin") return send(res, 403, { error: "Cross-site writes are rejected" });
      if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json"))
        return send(res, 415, { error: "Content-Type must be application/json" });
      const body = await readBody(req);
      return send(res, 200, publicView(await saveWorkspace(root, body ?? {})));
    } catch (err) {
      if (err instanceof BoundaryError) {
        const payload = { error: err.message };
        if (err.errors) payload.errors = err.errors;
        if (err.current) payload.current = publicView(err.current);
        return send(res, err.status, payload);
      }
      process.stderr.write(`noopolis: ${err?.stack ?? err}\n`);
      return send(res, 500, { error: "Internal error" });
    }
  };
}

export function createNoopolisServer({ root, indexPath = INDEX_HTML }) {
  const api = folderApi(root);
  const server = http.createServer((req, res) => api(req, res, async () => {
    if (!validHost(req)) return send(res, 421, { error: "Host not allowed" });
    const pathname = req.url.split("?")[0];
    const name = pathname.slice(1).replace(/\/$/, "");
    const route = routes.has(name);
    const asset = /^assets\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name)
      || isLibraryFile(name) || name === "marketplace.json";
    if (!route && !(asset && mime[path.extname(name)])) return send(res, 404, { error: "Not found" });
    if (!["GET", "HEAD"].includes(req.method)) return send(res, 405, { error: "Method not allowed" });
    if (route && name && pathname.endsWith("/")) {
      res.writeHead(308, { ...BASE_HEADERS, Location: "/" + name + req.url.slice(pathname.length) });
      return res.end();
    }
    const file = route ? indexPath : path.join(path.dirname(indexPath), name);
    let body = await fs.readFile(file).catch(() => null);
    if (!body) return send(res, 404, { error: "Missing packaged asset" });
    if (route) body = body.toString().replace("<head>", '<head><meta name="noopolis-folder" content="connected">');
    const headers = isLibraryFile(name) ? { "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" } : {};
    return send(res, 200, body, route ? "text/html; charset=utf-8" : mime[path.extname(name)], headers);
  }));
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  return server;
}

/** Resolve and check the folder (read-only). Returns its real path. */
export async function resolveFolder(folder) {
  const abs = path.resolve(folder ?? process.cwd());
  const real = await fs.realpath(abs).catch(() => {
    throw new BoundaryError(`Folder does not exist: ${abs}`);
  });
  const st = await fs.stat(real);
  if (!st.isDirectory()) throw new BoundaryError(`Not a directory: ${abs}`);
  if (path.parse(real).root === real) throw new BoundaryError("Refusing to open the filesystem root");
  return real;
}

/** Start listening on 127.0.0.1. Resolves { server, url, root }. */
export async function startNoopolis({ folder, port = 0, indexPath } = {}) {
  const root = await resolveFolder(folder);
  const server = createNoopolisServer({ root, indexPath });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  return { server, root, url: `http://127.0.0.1:${server.address().port}/` };
}

/** A Vite plugin that mounts the folder API on the builder's dev server. */
export function developmentFolder(folder) {
  return {
    name: "noopolis-development-folder",
    apply: "serve",
    async configureServer(server) {
      server.middlewares.use(folderApi(await resolveFolder(folder)));
    },
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { name: "noopolis-folder", content: "connected" }, injectTo: "head" }];
    },
  };
}
