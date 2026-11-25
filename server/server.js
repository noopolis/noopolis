// Loopback-only HTTP server: GET / serves the packaged index.html,
// /api/workspace reads and saves the selected folder.
import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BoundaryError } from "./fsafe.js";
import { loadWorkspace, saveWorkspace } from "./workspace.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = path.resolve(HERE, "..");
export const INDEX_HTML = path.join(PACKAGE_ROOT, "index.html");
const assets = new Map([
  ["/canvas.html", "text/html"],
  ["/agents.html", "text/html"],
  ["/people.html", "text/html"],
  ["/marketplace.html", "text/html"],
  ["/library.html", "text/html"],
  ["/app.css", "text/css"],
  ["/app.js", "text/javascript"],
]);
const MAX_BODY = 2 * 1024 * 1024;
const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function send(res, status, body, type = "application/json; charset=utf-8") {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { ...BASE_HEADERS, "Content-Type": type, "Content-Length": Buffer.byteLength(data) });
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

export function createNoopolisServer({ root, indexPath = INDEX_HTML }) {
  const server = http.createServer(async (req, res) => {
    try {
      const port = server.address()?.port;
      if (!allowedHosts(port).has(String(req.headers.host ?? "").toLowerCase())) {
        return send(res, 421, { error: "Host not allowed" });
      }
      const url = new URL(req.url, `http://127.0.0.1:${port}`);
      const home = url.pathname === "/" || url.pathname === "/index.html";
      if (home || assets.has(url.pathname)) {
        if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed" });
        const type = home ? "text/html" : assets.get(url.pathname);
        const file = home ? indexPath : path.join(path.dirname(indexPath), url.pathname.slice(1));
        let body = await fs.readFile(file, "utf8").catch(() => null);
        if (body === null) return send(res, 404, { error: "Missing packaged asset" });
        if (type === "text/html")
          body = body.replace("<head>", '<head><meta name="noopolis-folder" content="connected">');
        return send(res, 200, req.method === "HEAD" ? "" : body, type + "; charset=utf-8");
      }
      if (url.pathname !== "/api/workspace") return send(res, 404, { error: "Not found" });
      if (req.method === "GET") {
        const state = await loadWorkspace(root);
        return send(res, 200, publicView(state.view));
      }
      if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
      if (!isAllowedOrigin(req.headers.origin, port))
        return send(res, 403, { error: "Cross-origin or origin-less writes are rejected" });
      const site = req.headers["sec-fetch-site"];
      if (site && site !== "same-origin") return send(res, 403, { error: "Cross-site writes are rejected" });
      if (
        !String(req.headers["content-type"] ?? "")
          .toLowerCase()
          .startsWith("application/json")
      ) {
        return send(res, 415, { error: "Content-Type must be application/json" });
      }
      const body = await readBody(req);
      const view = await saveWorkspace(root, body ?? {});
      return send(res, 200, publicView(view));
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
  });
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
