// Central retry for transient own-origin network/5xx failures (429, 500, 502, 503, 504) on dynamic
// imports and GET fetches, plus stale-release detection when hashed build assets return 404.
// Module chunks are always fetched and imported under their single bare URL so no module runs twice.
import { clearRetryPause, nextRetryAt, nowMs } from "./retry-pause.ts";

export const RETRY_DELAYS: readonly number[] = [400, 1500, 4000];
export const BOOT_RETRY_KEY = "noopolis:boot-retry";
const HASHED_ASSET = /\/assets\/[^/]+-[\w-]{6,}\.\w+$/;

export interface LoadRetryOptions {
  readonly delays?: readonly number[];
  readonly baseHref?: string;
  readonly onStaleRelease?: () => void;
}

type DynamicImporter = (specifier: string, baseUrl?: string, deps?: readonly string[]) => Promise<unknown>;
type RetryHost = typeof globalThis & { __nImp?: DynamicImporter };

const isRetryStatus = (s: number): boolean => s === 429 || (s >= 500 && s <= 504 && s !== 501);
const isHttp = (u: URL): boolean => /^https?:$/.test(u.protocol);
const isStaleError = (e: unknown): boolean => e instanceof Error && e.message.startsWith("stale:");

/** Appends or replaces the cache-busting retry attempt parameter on a data URL. */
export function withRetryParam(rawUrl: string, attempt: number): string {
  const url = new URL(rawUrl);
  url.searchParams.set("_r", String(attempt));
  return url.href;
}

/** Resolves `raw` against `baseHref` when both are same-origin http(s); otherwise returns null. */
export function ownHttpUrl(raw: string, baseHref?: string): URL | null {
  if (!baseHref) return null;
  try {
    const base = new URL(baseHref), url = new URL(raw, base);
    return isHttp(base) && isHttp(url) && url.origin === base.origin ? url : null;
  } catch {
    return null;
  }
}

export const isHashedAssetPath = (pathname: string): boolean => HASHED_ASSET.test(pathname);

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  const abort = (): unknown => signal?.reason ?? new DOMException("", "AbortError");
  if (signal?.aborted) return Promise.reject(abort());
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const stop = (): void => { clearTimeout(timer); reject(abort()); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Wraps `baseFetch` to retry own-origin GET static-file requests on 429/5xx and lost connections. */
export function createRetryFetch(baseFetch: typeof fetch, options: LoadRetryOptions = {}): typeof fetch {
  const delays = options.delays ?? RETRY_DELAYS;
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = input instanceof Request ? input : null;
    if ((init?.method ?? req?.method ?? "GET").toUpperCase() !== "GET") return baseFetch(input, init);
    const own = ownHttpUrl(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, options.baseHref ?? globalThis.location?.href);
    if (!own || own.pathname.startsWith("/api/")) return baseFetch(input, init);
    const signal = init?.signal ?? req?.signal;
    for (let i = 0; ; i++) {
      try {
        const next = i ? withRetryParam(own.href, i) : "";
        const res = await baseFetch(next ? (req ? new Request(next, req) : next) : input, init);
        if (res.status === 404 && HASHED_ASSET.test(own.pathname)) { options.onStaleRelease?.(); return res; }
        if (!isRetryStatus(res.status) || i >= delays.length || signal?.aborted) return res;
        void res.body?.cancel().catch(() => {});
      } catch (error) {
        if (signal?.aborted || (error instanceof Error && error.name === "AbortError") || i >= delays.length) throw error;
      }
      await sleep(delays[i]!, signal);
    }
  };
}

/** Warms each chunk and its static imports via fetch under their single bare URL, then runs import() once.
 *  After a failed burst, enforces a growing pause (5 s..5 min) and returns the same rejected promise without
 *  making requests during the pause. */
export function createRetryImport(
  importer: (url: string) => Promise<unknown>,
  baseFetch: typeof fetch | undefined,
  options: LoadRetryOptions = {},
): DynamicImporter {
  const delays = options.delays ?? RETRY_DELAYS;
  const warmed = new Set<string>();
  const warming = new Map<string, Promise<void>>();
  const inFlight = new Map<string, Promise<unknown>>();
  const cooldowns = new Map<string, { until: number; rejected: Promise<unknown> }>();

  const warmFile = (url: string, pathname: string): Promise<void> => {
    if (!baseFetch || warmed.has(url)) return Promise.resolve();
    const active = warming.get(url);
    if (active) return active;
    const task = (async () => {
      for (let i = 0; ; i++) {
        let retry = i < delays.length, failure: unknown;
        try {
          const res = await baseFetch(url, i ? { credentials: "same-origin", cache: "reload" } : { credentials: "same-origin" });
          if (res.status === 404 && HASHED_ASSET.test(pathname)) {
            options.onStaleRelease?.();
            throw new Error("stale:" + url);
          }
          if (res.ok) {
            await res.arrayBuffer();
            warmed.add(url);
            return;
          }
          void res.body?.cancel().catch(() => {});
          if (!isRetryStatus(res.status)) retry = false;
          failure = new Error("fetch " + res.status + ": " + url);
        } catch (error) {
          if (isStaleError(error)) throw error;
          failure = error;
        }
        if (!retry) throw failure;
        await sleep(delays[i]!);
      }
    })().finally(() => { warming.delete(url); });
    warming.set(url, task);
    return task;
  };

  return (specifier: string, baseUrl?: string, deps?: readonly string[]): Promise<unknown> => {
    if (!/^(?:[./]|https?:)/.test(specifier)) return importer(specifier);
    const httpBase = baseUrl?.startsWith("http") ? baseUrl : undefined;
    const resolved = /^[./]/.test(specifier) && httpBase ? new URL(specifier, httpBase).href : specifier;
    const own = ownHttpUrl(resolved, options.baseHref ?? globalThis.location?.href);
    if (!own) return importer(resolved);
    const active = inFlight.get(resolved);
    if (active) return active;
    const paused = cooldowns.get(resolved);
    if (paused && nowMs() < paused.until) return paused.rejected;
    const pauseKey = "imp:" + resolved;
    const files: Array<{ href: string; pathname: string }> = [{ href: own.href, pathname: own.pathname }];
    if (deps) {
      const depBase = httpBase ?? resolved;
      for (const dep of deps) {
        const depOwn = ownHttpUrl(dep, depBase);
        if (depOwn && depOwn.origin === own.origin) files.push({ href: depOwn.href, pathname: depOwn.pathname });
      }
    }
    let promise!: Promise<unknown>;
    promise = Promise.resolve().then(async () => {
      try {
        await Promise.all(files.map((file) => warmFile(file.href, file.pathname)));
        const mod = await importer(resolved);
        clearRetryPause(pauseKey);
        cooldowns.delete(resolved);
        return mod;
      } catch (error) {
        cooldowns.set(resolved, { until: isStaleError(error) ? Infinity : nextRetryAt(pauseKey), rejected: promise });
        throw error;
      } finally {
        inFlight.delete(resolved);
      }
    });
    promise.catch(() => {});
    inFlight.set(resolved, promise);
    return promise;
  };
}

let installed = false, staleNotified = false, onStale: (() => void) | undefined;

/** True once a hashed build asset returned 404 in this tab, signalling a newer release replaced it. */
export const isStaleRelease = (): boolean => staleNotified;

/** Installs global fetch and dynamic-import retry once per realm (window or worker). */
export function installLoadRetry(options: LoadRetryOptions = {}): void {
  if (options.onStaleRelease) onStale = options.onStaleRelease;
  try { globalThis.sessionStorage?.removeItem(BOOT_RETRY_KEY); } catch { /* opaque origin or worker */ }
  if (installed) return;
  installed = true;
  const host: RetryHost = globalThis;
  const onStaleRelease = (): void => { if (!staleNotified) { staleNotified = true; onStale?.(); } };
  const nativeFetch = typeof host.fetch === "function" ? host.fetch.bind(host) : undefined;
  const opts: LoadRetryOptions = { ...options, onStaleRelease };
  if (nativeFetch) host.fetch = createRetryFetch(nativeFetch, opts);
  host.__nImp = createRetryImport((url) => import(/* @vite-ignore */ url), nativeFetch, opts);
}
