// Fault-injecting static server and virtual-clock shim shared by load-retry-browser.test.ts.
import assert from "node:assert/strict";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import type { Page } from "playwright-core";

const dist = process.env["NOOPOLIS_DIST"]
  ? path.resolve(process.env["NOOPOLIS_DIST"]) + path.sep
  : fileURLToPath(new URL("../dist/", import.meta.url));
const mime: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".avif": "image/avif", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".txt": "text/plain", ".glb": "model/gltf-binary", ".bin": "application/octet-stream", ".ktx2": "image/ktx2",
};

export type FaultMode = "clean" | "first-503" | "random-5" | "stale-404" | "custom";
export type FaultFn = (info: { pathname: string; url: string; isHtml: boolean; count: number }) => number | null;
export interface ReqLog { pathname: string; url: string; status: number; ts: number; hasRetry: boolean }

export interface FaultServer {
  origin: string;
  setStale(on: boolean): void;
  setFault(fn: FaultFn | null): void;
  resetSeen(): void;
  stats(): { total: number; retries: number; injected503: number; logs: ReqLog[] };
  close(): Promise<void>;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function serveFaultyDist(mode: FaultMode, seed = 20261230): Promise<FaultServer> {
  if (!existsSync(path.join(dist, "index.html"))) throw Error("Build the builder first: pnpm build");
  const seen = new Map<string, number>();
  const gzipCache = new Map<string, Buffer>();
  const logs: ReqLog[] = [];
  const nextRand = mulberry32(seed);
  let total = 0, retries = 0, injected503 = 0, stale = false, faultFn: FaultFn | null = null;

  const server = createServer((req, res) => {
    const parsed = new URL(req.url ?? "/", "http://site");
    const pathname = decodeURIComponent(parsed.pathname);
    let file = path.join(dist, pathname);
    if (!file.startsWith(dist)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) return void res.writeHead(404).end();

    total++;
    const hasRetry = parsed.searchParams.has("_r");
    if (hasRetry) retries++;
    const isHtml = path.extname(file) === ".html";
    const count = (seen.get(pathname) ?? 0) + 1;
    seen.set(pathname, count);
    const log = (status: number) => logs.push({ pathname, url: req.url ?? pathname, status, ts: Date.now(), hasRetry });

    const custom = faultFn?.({ pathname, url: req.url ?? pathname, isHtml, count }) ?? null;
    if (custom !== null) {
      if (custom === 503) injected503++;
      log(custom);
      res.writeHead(custom, { "content-type": "text/plain", "cache-control": "no-store" }).end("fault");
      return;
    }
    if (mode === "stale-404" && stale && !isHtml && pathname.includes("/assets/")) {
      log(404);
      res.writeHead(404, { "content-type": "text/plain", "cache-control": "no-store" }).end("stale");
      return;
    }
    if (!isHtml && mode === "first-503" && count === 1) {
      injected503++;
      log(503);
      res.writeHead(503, { "content-type": "text/plain", "cache-control": "no-store" }).end("transient");
      return;
    }
    if (!isHtml && mode === "random-5" && nextRand() < 0.05) {
      injected503++;
      log(503);
      res.writeHead(503, { "content-type": "text/plain", "cache-control": "no-store" }).end("random-503");
      return;
    }
    log(200);
    const cache = isHtml ? "no-store" : "public, max-age=600";
    const size = statSync(file).size;
    const contentType = mime[path.extname(file)] ?? "application/octet-stream";
    if (pathname.endsWith(".js") && size >= 1024 * 1024 && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
      let gz = gzipCache.get(file);
      if (!gz) { gz = gzipSync(readFileSync(file)); gzipCache.set(file, gz); }
      res.writeHead(200, { "content-type": contentType, "cache-control": cache, "content-encoding": "gzip", "content-length": String(gz.length) });
      return void res.end(req.method === "HEAD" ? undefined : gz);
    }
    res.writeHead(200, { "content-type": contentType, "cache-control": cache, "content-length": String(size) });
    if (req.method === "HEAD") return void res.end();
    createReadStream(file).pipe(res);
  });

  return new Promise((done) => server.listen(0, "127.0.0.1", () => {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    done({
      origin: `http://127.0.0.1:${port}/`,
      setStale(on: boolean) { stale = on; },
      setFault(fn: FaultFn | null) { faultFn = fn; },
      resetSeen() { seen.clear(); },
      stats: () => ({ total, retries, injected503, logs: [...logs] }),
      close: () => new Promise((closed) => server.close(() => closed())),
    });
  }));
}

export function assertSingleModuleAddress(logs: readonly ReqLog[], label: string): void {
  const byPath = new Map<string, Set<string>>();
  for (const entry of logs) {
    if (!entry.pathname.endsWith(".js")) continue;
    assert.equal(entry.hasRetry, false, `${label}: JS module must never carry ?_r (${entry.url})`);
    if (entry.status !== 200) continue;
    let urls = byPath.get(entry.pathname);
    if (!urls) byPath.set(entry.pathname, (urls = new Set()));
    urls.add(entry.url);
  }
  const doubled = [...byPath.entries()].filter(([, urls]) => urls.size > 1);
  assert.deepEqual(doubled, [], `${label}: JS module loaded under two addresses`);
}

export async function installFastClock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const pNow = performance.now.bind(performance), dNow = Date.now.bind(Date);
    const origSet = window.setTimeout.bind(window), origClr = window.clearTimeout.bind(window);
    let offset = 0, id = 100000;
    const timers = new Map<number, { due: number; fn: TimerHandler; args: unknown[]; real: number }>();
    const vNow = () => pNow() + offset;
    performance.now = () => vNow();
    Date.now = () => dNow() + offset;
    window.setTimeout = ((fn: TimerHandler, ms = 0, ...args: unknown[]) => {
      const delay = Number(ms) || 0;
      if (delay < 300) return origSet(fn, delay, ...args);
      const myId = id++, due = vNow() + delay;
      const real = origSet(() => { if (timers.delete(myId) && typeof fn === "function") fn(...args); }, delay);
      timers.set(myId, { due, fn, args, real });
      return myId;
    }) as typeof window.setTimeout;
    window.clearTimeout = (tid) => {
      const e = timers.get(Number(tid));
      if (e) { origClr(e.real); timers.delete(Number(tid)); } else origClr(tid);
    };
    (window as unknown as { __step: (ms: number) => number }).__step = (ms: number) => {
      offset += ms;
      const now = vNow(), due = [...timers.entries()].filter(([, e]) => e.due <= now);
      for (const [k, e] of due) { timers.delete(k); origClr(e.real); if (typeof e.fn === "function") e.fn(...e.args); }
      return due.length;
    };
  });
}
