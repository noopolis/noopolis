// Shared growing pause for failed world asset loaders: 5 s, 10 s, 20 s, 40 s, 60 s (never ends, capped at 60 s).
// Arms at most one timer across all paused keys so a still or paused scene requests one repaint when a pause ends,
// and requests one repaint when a previously failed key succeeds after recovery.
const BASE_MS = 5_000;
const MAX_MS = 60_000;
const WAKE_PAD_MS = 25;
// Past this many failed keys, those whose pause ended this long ago are forgotten: nobody asks for them any more.
const KEPT_KEYS = 512;
const STALE_MS = 300_000;
const SWEEP_MS = 60_000;
/** Each failed key's tries and the end of its last pause, until it recovers. */
const failures = new Map<string, { step: number; until: number }>();
/** The pauses whose repaint is still owed. */
const wakes = new Map<string, number>();
const listeners = new Set<() => void>();
let wakeTimer: ReturnType<typeof setTimeout> | null = null;
let wakeTarget = Infinity;
let wakeEpoch = 0;
let readyQueued = false;
let nextSweep = 0;

export const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

function notifyListeners(): void {
  wakeEpoch++;
  for (const listener of [...listeners]) listener();
}

function scheduleReady(): void {
  wakeEpoch++;
  if (readyQueued || !listeners.size) return;
  readyQueued = true;
  queueMicrotask(() => {
    readyQueued = false;
    for (const listener of [...listeners]) listener();
  });
}

function cancelWakeTimer(): void {
  if (wakeTimer !== null) {
    clearTimeout(wakeTimer);
    wakeTimer = null;
  }
  wakeTarget = Infinity;
}

function armWakeTimer(): void {
  if (!wakes.size || !listeners.size) {
    cancelWakeTimer();
    return;
  }
  let earliest = Infinity;
  for (const at of wakes.values()) if (at < earliest) earliest = at;
  if (wakeTimer !== null && wakeTarget === earliest) return;
  cancelWakeTimer();
  wakeTarget = earliest;
  const delay = Math.max(0, Math.ceil(earliest - nowMs()) + WAKE_PAD_MS);
  wakeTimer = setTimeout(() => {
    wakeTimer = null;
    wakeTarget = Infinity;
    const now = nowMs();
    for (const [key, at] of wakes) if (at <= now) wakes.delete(key);
    notifyListeners();
    armWakeTimer();
  }, delay);
}

/** Forgets the keys nobody asks for any more. One that waits, or whose repaint is owed, is always kept. */
function forgetStale(now: number): void {
  if (failures.size < KEPT_KEYS || now < nextSweep) return;
  nextSweep = now + SWEEP_MS;
  for (const [key, { until }] of failures) {
    // After a sleep of the computer a pause can be long over and its repaint still to come.
    if (now - until < STALE_MS || (listeners.size && wakes.has(key))) continue;
    failures.delete(key);
    wakes.delete(key);
  }
}

/** Records a failure for `key`, arms the single wake timer, and returns the next retry timestamp. */
export function nextRetryAt(key: string): number {
  const now = nowMs(), step = failures.get(key)?.step ?? 0;
  const until = now + Math.min(MAX_MS, BASE_MS * 2 ** Math.min(step, 10));
  failures.set(key, { step: step + 1, until });
  forgetStale(now);
  wakes.set(key, until);
  armWakeTimer();
  return until;
}

/** Clears backoff for `key` (or all keys when omitted); wakes listeners once when a paused key recovers. */
export function clearRetryPause(key?: string): void {
  if (key === undefined) {
    failures.clear();
    wakes.clear();
    nextSweep = 0;
    cancelWakeTimer();
    return;
  }
  const hadStep = failures.delete(key);
  const hadWake = wakes.delete(key);
  if (hadWake) armWakeTimer();
  if (hadStep || hadWake) scheduleReady();
}

/** True while `key` is inside its current retry pause. */
export function isRetryPaused(key: string): boolean {
  return (wakes.get(key) ?? 0) > nowMs();
}

/** True while any loader is waiting inside a retry pause. */
export function hasRetryPause(): boolean {
  if (!wakes.size) return false;
  const now = nowMs();
  for (const at of wakes.values()) if (at > now) return true;
  return false;
}

/** Monotonic version bumped whenever a pause expires or a retried asset recovers (invalidates stationary caches). */
export const retryWakeVersion = (): number => wakeEpoch;

/** Registers a single-shot repaint callback fired when a retry pause ends or a recovered asset finishes loading. */
export function onRetryWake(listener: () => void): () => void {
  listeners.add(listener);
  armWakeTimer();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) cancelWakeTimer();
  };
}
