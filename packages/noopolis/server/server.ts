// The local folder API is shared by the packaged app and the Vite dev server.
import { randomBytes } from "node:crypto";
import http, { type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { promises as fs } from "node:fs";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { Plugin } from "vite";
import {
  DATA_FILE_MAX_CODE_UNITS,
  DATA_TOTAL_MAX_CODE_UNITS,
  isAllowedWorldSidecarKey,
  isCityFile,
  isLibraryFile,
  legacyPages,
  pagePaths,
  stripWorldSidecars,
} from "@noopolis/model";
import { BoundaryError, cleanRelative, decodeSidecarUtf8, sha256 } from "@noopolis/model/folder";
import { createLiveRunApi, hasValidToken } from "./live-run-api.ts";
import type { LiveRunProbes } from "./live-run-probes.ts";
import {
  loadWorkspace,
  loadWorkspaceSidecar,
  saveWorkspace,
  type SaveRequest,
  type StagedSidecar,
  type WorkspaceView,
} from "./workspace.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = path.resolve(HERE, "..");
// The CLI serves the static build of the builder package.
export const BUILDER_ROOT = path.dirname(createRequire(import.meta.url).resolve("@noopolis/builder/package.json"));
export const INDEX_HTML = path.join(BUILDER_ROOT, "dist", "index.html");
const routes = new Set<string>([...Object.values(pagePaths as Record<string, string>), ...Object.keys(legacyPages)]);
const libraryTab = new RegExp("^" + pagePaths.library + "/[a-z-]+$"), libraryFolder = new RegExp("^" + pagePaths.library + "/");
const mime: Record<string, string> = {
  ".glb": "model/gltf-binary", ".mp4": "video/mp4", ".txt": "text/plain; charset=utf-8",
  ".js": "text/javascript", ".css": "text/css", ".avif": "image/avif", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json",
};
const MAX_BODY = 2 * 1024 * 1024;
const IMMUTABLE_ASSET = /^assets\/[^/]+-[\w-]{6,}\.\w+$/;
const GZIP_MIN_BYTES = 1024 * 1024;
const gzipAsync = promisify(gzip);
const gzipCache = new Map<string, Buffer>();
const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

/** A BoundaryError may carry validation errors and the folder's current view. */
interface FolderError extends BoundaryError { errors?: unknown; current?: WorkspaceView }
type Next = (error?: unknown) => void;
type Middleware = (req: IncomingMessage, res: ServerResponse, next: Next) => unknown;

function send(res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8", headers = {}) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { ...BASE_HEADERS, ...headers, "Content-Type": type, "Content-Length": Buffer.byteLength(data) });
  res.end(data);
}

/** Hosts accepted for this port (DNS-rebinding defence). */
export function allowedHosts(port: number | undefined): Set<string> {
  return new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
}

export function isAllowedOrigin(origin: unknown, port: number | undefined): boolean {
  return typeof origin === "string" && (origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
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

async function readSidecarBody(req: IncomingMessage, label: string, remainingCodeUnits: number): Promise<string> {
  if (remainingCodeUnits <= 0) {
    throw new BoundaryError("World sidecar files exceed the 64 MiB combined limit.", 413);
  }
  const maxBytes = Math.min(3 * DATA_FILE_MAX_CODE_UNITS, 3 * remainingCodeUnits);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > maxBytes) throw new BoundaryError("Request body too large", 413);
    chunks.push(chunk);
  }
  return decodeSidecarUtf8(Buffer.concat(chunks), label, remainingCodeUnits);
}

function publicView(view: WorkspaceView) {
  const { name, key, revision, society, source, target, draft, message, sourceChanged, unmapped } = view;
  const stripped = society ? stripWorldSidecars(society) : undefined;
  const sidecars = stripped && Object.keys(stripped.sidecars).length > 0
    ? Object.fromEntries(Object.entries(stripped.sidecars).map(([rel, text]) => [rel, sha256(text)]))
    : undefined;
  return {
    name,
    key,
    revision,
    society: stripped ? stripped.design : society,
    ...(sidecars ? { sidecars } : {}),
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
export function validHost(req: IncomingMessage): boolean {
  return loopback.has(req.socket.remoteAddress ?? "")
    && allowedHosts(req.socket.localPort).has(String(req.headers.host || "").toLowerCase());
}

export interface FolderApiOptions {
  token?: string | undefined;
  liveRunProbes?: Partial<LiveRunProbes> | undefined;
}

export function folderApi(root: string, options: FolderApiOptions = {}): Middleware {
  const token = options.token ?? randomBytes(32).toString("hex");
  const stagedSidecars = new Map<string, StagedSidecar>();
  const liveRun = createLiveRunApi(root, {
    token,
    validHost,
    isAllowedOrigin,
    readBody,
    send: (res, status, body) => send(res, status, body),
    probes: options.liveRunProbes,
  });
  return async (req, res, next) => {
    const pathname = (req.url ?? "").split("?")[0] ?? "";
    if (pathname.startsWith("/api/live-run/")) {
      await liveRun(req, res);
      return;
    }
    if (pathname !== "/api/workspace" && pathname !== "/api/workspace/sidecar") return next();
    if (!validHost(req)) return send(res, 421, { error: "Host not allowed" });
    if (!hasValidToken(req, token)) return send(res, 401, { error: "Missing or invalid session token" });
    try {
      if (pathname === "/api/workspace/sidecar") {
        const rawPath = new URL(req.url ?? "", "http://127.0.0.1").searchParams.get("path");
        const clean = cleanRelative(rawPath);
        if (!isAllowedWorldSidecarKey(clean)) {
          throw new BoundaryError(`Unsupported world sidecar path: ${String(rawPath)}`, 400);
        }
        if (req.method === "GET") {
          const { text, sha256: digest } = await loadWorkspaceSidecar(root, clean);
          return send(res, 200, text, "text/plain; charset=utf-8", { "X-Noopolis-Sidecar-Sha256": digest });
        }
        if (req.method !== "PUT") return send(res, 405, { error: "Method not allowed" });
        if (!isAllowedOrigin(req.headers.origin, req.socket.localPort))
          return send(res, 403, { error: "Cross-origin or origin-less writes are rejected" });
        const site = req.headers["sec-fetch-site"];
        if (site && site !== "same-origin") return send(res, 403, { error: "Cross-site writes are rejected" });
        let otherStaged = 0;
        for (const [key, entry] of stagedSidecars) {
          if (key !== clean) otherStaged += entry.content.length;
        }
        const content = await readSidecarBody(req, clean, DATA_TOTAL_MAX_CODE_UNITS - otherStaged);
        const digest = sha256(content);
        stagedSidecars.set(clean, { sha256: digest, content });
        return send(res, 200, { path: clean, sha256: digest, codeUnits: content.length });
      }
      if (req.method === "GET") return send(res, 200, publicView((await loadWorkspace(root)).view));
      if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
      if (!isAllowedOrigin(req.headers.origin, req.socket.localPort))
        return send(res, 403, { error: "Cross-origin or origin-less writes are rejected" });
      const site = req.headers["sec-fetch-site"];
      if (site && site !== "same-origin") return send(res, 403, { error: "Cross-site writes are rejected" });
      if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json"))
        return send(res, 415, { error: "Content-Type must be application/json" });
      const body = (await readBody(req) ?? {}) as SaveRequest;
      const saved = await saveWorkspace(root, body, { stagedSidecars });
      stagedSidecars.clear();
      return send(res, 200, publicView(saved));
    } catch (err) {
      if (err instanceof BoundaryError) {
        const { errors, current } = err as FolderError;
        const payload: { error: string; errors?: unknown; current?: ReturnType<typeof publicView> } = { error: err.message };
        if (errors) payload.errors = errors;
        if (current) payload.current = publicView(current);
        return send(res, err.status, payload);
      }
      process.stderr.write(`noopolis: ${(err as Error | undefined)?.stack ?? String(err)}\n`);
      return send(res, 500, { error: "Internal error" });
    }
  };
}

export interface ServerOptions {
  root: string;
  indexPath?: string | undefined;
  token?: string | undefined;
  liveRunProbes?: Partial<LiveRunProbes> | undefined;
}

export function createNoopolisServer({ root, indexPath = INDEX_HTML, token = randomBytes(32).toString("hex"), liveRunProbes }: ServerOptions): Server {
  const api = folderApi(root, { token, liveRunProbes });
  const server = http.createServer((req, res) => api(req, res, async () => {
    if (!validHost(req)) return send(res, 421, { error: "Host not allowed" });
    const url = req.url ?? "/";
    const pathname = url.split("?")[0] ?? "/";
    const page = pathname.slice(1).replace(/\/$/, "");
    // A Library tab has its own path (/library/agents), so a reload lands back on the tab. The page sits one folder
    // down, so the app's relative links from it (./assets/…, library.json) arrive under library/.
    const route = routes.has(page) || libraryTab.test(page);
    const name = route ? page : page.replace(libraryFolder, "");
    const asset = /^(assets|covers)\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name)
      || isLibraryFile(name) || isCityFile(name) || name === "marketplace.json"
      || name === "home/scenes-loop.avif" || name === "home/scenes-loop.mp4"
      || name === "third-party-notices.txt" || name === "font-license.txt";
    const type = mime[path.extname(name)];
    if (!route && !(asset && type)) return send(res, 404, { error: "Not found" });
    if (!["GET", "HEAD"].includes(req.method ?? "")) return send(res, 405, { error: "Method not allowed" });
    if (route && name && pathname.endsWith("/")) {
      res.writeHead(308, { ...BASE_HEADERS, Location: "/" + name + url.slice(pathname.length) });
      return res.end();
    }
    const file = route ? indexPath : path.join(path.dirname(indexPath), name);
    const body = await fs.readFile(file).catch(() => null);
    if (!body) return send(res, 404, { error: "Missing packaged asset" });
    const immutable = !route && IMMUTABLE_ASSET.test(name);
    const wantsGzip = immutable && name.endsWith(".js") && body.length >= GZIP_MIN_BYTES
      && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    let payload: Buffer = body;
    if (wantsGzip) {
      let cached = gzipCache.get(file);
      if (!cached) { cached = await gzipAsync(body); gzipCache.set(file, cached); }
      payload = cached;
    }
    const headers = {
      ...(isLibraryFile(name) ? { "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" } : {}),
      ...(immutable ? { "Cache-Control": "public, max-age=31536000, immutable" } : {}),
      ...(wantsGzip ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}),
    };
    if (route) {
      const meta = `<meta name="noopolis-folder" content="connected"><meta name="noopolis-token" content="${token}">`;
      return send(res, 200, body.toString().replace(/<head\b[^>]*>/i, (open) => open + meta),
        "text/html; charset=utf-8", headers);
    }
    return send(res, 200, payload, type, headers);
  }));
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  return server;
}

/** Resolve and check the folder (read-only). Returns its real path. */
export async function resolveFolder(folder?: string): Promise<string> {
  const abs = path.resolve(folder ?? process.cwd());
  const real = await fs.realpath(abs).catch(() => {
    throw new BoundaryError(`Folder does not exist: ${abs}`);
  });
  const st = await fs.stat(real);
  if (!st.isDirectory()) throw new BoundaryError(`Not a directory: ${abs}`);
  if (path.parse(real).root === real) throw new BoundaryError("Refusing to open the filesystem root");
  return real;
}

export interface StartOptions {
  folder?: string | undefined;
  port?: number;
  indexPath?: string;
  liveRunProbes?: Partial<LiveRunProbes> | undefined;
}

/** Start listening on 127.0.0.1. Resolves { server, url, root, token }. */
export async function startNoopolis({ folder, port = 0, indexPath, liveRunProbes }: StartOptions = {}): Promise<{ server: Server; root: string; url: string; token: string }> {
  const root = await resolveFolder(folder);
  const token = randomBytes(32).toString("hex");
  const server = createNoopolisServer({ root, indexPath, token, liveRunProbes });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  return { server, root, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, token };
}

/** A Vite plugin that mounts the folder API on the builder's dev server. */
export function developmentFolder(folder: string): Plugin {
  const token = randomBytes(32).toString("hex");
  return {
    name: "noopolis-development-folder",
    apply: "serve",
    async configureServer(server) {
      server.middlewares.use(folderApi(await resolveFolder(folder), { token }));
    },
    transformIndexHtml() {
      return [
        { tag: "meta", attrs: { name: "noopolis-folder", content: "connected" }, injectTo: "head" },
        { tag: "meta", attrs: { name: "noopolis-token", content: token }, injectTo: "head" },
      ];
    },
  };
}
