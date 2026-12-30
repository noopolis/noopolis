// Central retry for transient own-origin network/5xx failures (429, 500, 502, 503, 504) on dynamic
// imports and GET fetches, plus stale-release detection when hashed build assets return 404.
// Installed once at app and worker boot; zero extra requests when loads succeed on the first try.

export const RETRY_DELAYS: readonly number[] = [400, 1500, 4000];
const HASHED_ASSET = /\/assets\/[^/]+-[\w-]{6,}\.\w+$/;

export interface LoadRetryOptions {
  readonly delays?: readonly number[];
  readonly baseHref?: string;
  readonly onStaleRelease?: () => void;
}

type DynamicImporter = (specifier: string, baseUrl?: string) => Promise<unknown>;
type RetryHost = typeof globalThis & { __nImp?: DynamicImporter };

const isRetryStatus = (s: number): boolean => s === 429 || (s >= 500 && s <= 504 && s !== 501);
const isHttp = (u: URL): boolean => u.protocol === "http:" || u.protocol === "https:";

/** Appends or replaces the cache-busting retry attempt parameter on a URL. */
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
  const fail = (): unknown => signal?.reason ?? new DOMException("", "AbortError");
  if (signal?.aborted) return Promise.reject(fail());
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const stop = (): void => { clearTimeout(timer); reject(fail()); };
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
    const own = ownHttpUrl(typeof input === "string" ? input : req ? req.url : input.href, options.baseHref ?? globalThis.location?.href);
    if (!own || own.pathname.startsWith("/api/")) return baseFetch(input, init);
    const signal = init?.signal ?? req?.signal;
    for (let i = 0; ; i++) {
      try {
        const res = await baseFetch(i ? (req ? new Request(withRetryParam(own.href, i), req) : withRetryParam(own.href, i)) : input, init);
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

/** Wraps dynamic `import()` with backoff retries, a changed query string, and 404 stale-release detection. */
export function createRetryImport(
  importer: (url: string) => Promise<unknown>,
  baseFetch: typeof fetch | undefined,
  options: LoadRetryOptions = {},
): DynamicImporter {
  const delays = options.delays ?? RETRY_DELAYS;
  return async (specifier: string, baseUrl?: string): Promise<unknown> => {
    const resolved = (specifier[0] === "." || specifier[0] === "/") && baseUrl?.startsWith("http")
      ? new URL(specifier, baseUrl).href : specifier;
    try {
      return await importer(resolved);
    } catch (firstError) {
      const own = ownHttpUrl(resolved, options.baseHref ?? globalThis.location?.href);
      if (!own) throw firstError;
      let last: unknown = firstError, probed = false;
      for (let i = 1; i <= delays.length; i++) {
        await sleep(delays[i - 1]!);
        const nextUrl = withRetryParam(own.href, i);
        try {
          return await importer(nextUrl);
        } catch (error) {
          last = error;
          if (!probed && baseFetch && HASHED_ASSET.test(own.pathname)) {
            probed = true;
            if (await baseFetch(nextUrl, { method: "HEAD" }).then((r) => r.status, () => 0) === 404) {
              options.onStaleRelease?.();
              throw error;
            }
          }
        }
      }
      throw last;
    }
  };
}

let installed = false, staleNotified = false, onStale: (() => void) | undefined;

/** Installs global fetch and dynamic-import retry once per realm (window or worker). */
export function installLoadRetry(options: LoadRetryOptions = {}): void {
  if (options.onStaleRelease) onStale = options.onStaleRelease;
  if (installed) return;
  installed = true;
  const host: RetryHost = globalThis;
  const onStaleRelease = (): void => { if (!staleNotified) { staleNotified = true; onStale?.(); } };
  const nativeFetch = typeof host.fetch === "function" ? host.fetch.bind(host) : undefined;
  const opts: LoadRetryOptions = { ...options, onStaleRelease };
  if (nativeFetch) host.fetch = createRetryFetch(nativeFetch, opts);
  host.__nImp = createRetryImport((url) => import(/* @vite-ignore */ url), nativeFetch, opts);
  if (typeof host.addEventListener === "function" && typeof host.document !== "undefined") {
    host.addEventListener("vite:preloadError", (e) => { if (staleNotified) e.preventDefault(); });
  }
}

/** Cooldown gate so a layer whose load still failed can ask again later without looping every frame. */
export const LAYER_RETRY_MS = 5_000;
export const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
