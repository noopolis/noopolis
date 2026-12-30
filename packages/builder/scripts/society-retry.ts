/** One budget for all minds using the same endpoint in a headless run.
 * Pauses overlap in wall time. A provider hold never advances simulated time. */
export interface ProviderWait {
  limitMs: number;
  reservedMs: number;
  untilMs: number;
  onWait?: (seconds: number) => void;
}

const retryStatus = new Set([408, 429, 500, 502, 503, 504]);
const sleep = (ms: number, signal?: AbortSignal | null): Promise<void> => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(signal.reason ?? Error("Aborted")); return; }
  const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
  const onAbort = (): void => { clearTimeout(timer); reject(signal?.reason ?? Error("Aborted")); };
  signal?.addEventListener("abort", onAbort, { once: true });
});

export function retryAfterMs(response: Response, now = Date.now()): number {
  if (response.status !== 429 && response.status !== 503) return 0;
  const raw = response.headers.get("retry-after")?.trim() ?? "";
  if (/^\d+$/u.test(raw)) return Math.min(Number(raw) * 1000, Number.MAX_SAFE_INTEGER);
  if (!/^[A-Za-z]{3,9}[, ]/u.test(raw)) return 0;
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - now) : 0;
}

function reserve(wait: ProviderWait | undefined, ms: number): boolean {
  if (!wait) return false;
  const now = Date.now(), until = now + ms;
  const additional = Math.max(0, until - Math.max(now, wait.untilMs));
  if (additional > wait.limitMs - wait.reservedMs) return false;
  if (additional > 0) {
    wait.untilMs = until;
    wait.reservedMs += additional;
    wait.onWait?.(Math.ceil(ms / 1000));
  }
  return true;
}

/** Retry the identical payload. If the server asks for a longer pause than
 * allowed, return the failure instead of retrying before the requested time. */
export async function sendWithBackoff(send: typeof fetch, url: string, init: RequestInit, retries: number, wait?: ProviderWait) {
  const signal = init.signal;
  for (let attempt = 0; ; attempt++) {
    while (wait && wait.untilMs > Date.now()) await sleep(wait.untilMs - Date.now(), signal);
    signal?.throwIfAborted();
    const delay = 500 * Math.pow(2, attempt);
    let response: Response;
    try {
      response = await send(url, init);
    } catch (error) {
      if (signal?.aborted || attempt >= retries) throw error;
      await sleep(delay, signal);
      continue;
    }
    if (response.ok || !retryStatus.has(response.status) || attempt >= retries) return response;
    const pause = retryAfterMs(response);
    if (pause > delay && !reserve(wait, pause)) return response;
    await response.body?.cancel().catch(() => undefined);
    if (pause <= delay) await sleep(delay, signal);
  }
}
