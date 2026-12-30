// Shared growing pause for failed world asset layers: 5 s, 10 s, 20 s ... up to 5 min.
const BASE_MS = 5_000;
const MAX_MS = 300_000;
const steps = new Map<string, number>();

export const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

export function nextRetryAt(key: string): number {
  const step = steps.get(key) ?? 0;
  if (steps.size >= 512 && !steps.has(key)) steps.clear();
  steps.set(key, step + 1);
  return nowMs() + Math.min(MAX_MS, BASE_MS * 2 ** Math.min(step, 10));
}

export function clearRetryPause(key?: string): void {
  if (key === undefined) steps.clear();
  else steps.delete(key);
}
