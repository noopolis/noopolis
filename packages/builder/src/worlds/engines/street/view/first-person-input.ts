import type { Stride } from "../layout/first-person.ts";
import type { ShotMode } from "../layout/street-shot.ts";

const movement = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright", "shift"]);
export const editable = (target: EventTarget | null): boolean =>
  target instanceof Element && !!target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false]), dialog");

export function firstPersonInput(pane: HTMLElement, mode: () => ShotMode, draw: () => void, signal: AbortSignal) {
  let started = 0;
  const keys = new Set<string>();
  const pressed = (a: string, b: string): number => Number(keys.has(a) || keys.has(b));
  const clear = (): void => keys.clear();
  window.addEventListener("blur", clear, { signal });
  document.addEventListener("visibilitychange", clear, { signal });
  window.addEventListener("focusin", event => { if (editable(event.target)) clear(); }, { signal });
  window.addEventListener("keyup", event => { keys.delete(event.key.toLowerCase()); }, { capture: true, signal });
  window.addEventListener("keydown", event => {
    const key = event.key.toLowerCase();
    if (mode() !== "walk" || !movement.has(key) || event.ctrlKey || event.altKey || event.metaKey ||
        editable(event.target) || !pane.isConnected) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (!keys.size || (keys.size === 1 && keys.has("shift"))) started = performance.now();
    if (event.shiftKey) keys.add("shift");
    keys.add(key);
    draw();
  }, { capture: true, signal });
  return {
    clear,
    elapsed(now: number, dt: number): number { return Math.min(dt, (now - started) / 1000); },
    stride(): Stride {
      return { forward: pressed("w", "arrowup") - pressed("s", "arrowdown"),
        right: pressed("d", "arrowright") - pressed("a", "arrowleft"), run: keys.has("shift") };
    },
  };
}
