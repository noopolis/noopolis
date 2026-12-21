import type { Occupied } from "./scene-labels.ts";

const HUD_SELECTOR = [
  ".v33-tools-bar",
  ".v33-building-bar",
  ".v33-build-mode",
  ".v33-build-shelf",
  ".v33-dock-panel:not(.v33-tool-dock-build)",
  ".live-strip",
  ".live-panel",
  ".timeline-drawer",
  ".map-dock",
  ".world-hud",
  ".traffic-legend-card",
  ".traffic-jump-banner",
  ".inspector.v33-sheet",
  ".city-story-card",
  ".city-director-offer",
  ".gesture-hint",
].join(", ");

const HUD_PAD = 6;

/** Collects visible floating HUD chrome rectangles in `space`-relative CSS pixels so world labels never collide with them. */
export function collectHudObstacles(space: HTMLElement): Occupied[] {
  const sr = space.getBoundingClientRect();
  if (sr.width <= 0 || sr.height <= 0) return [];
  const root = space.closest<HTMLElement>(".shell") ?? space.closest<HTMLElement>(".map-panel") ?? space.parentElement;
  if (!root) return [];
  const obstacles: Occupied[] = [];
  for (const el of root.querySelectorAll<HTMLElement>(HUD_SELECTOR)) {
    if (el.hidden) continue;
    const style = globalThis.getComputedStyle?.(el);
    if (style && (style.display === "none" || style.visibility === "hidden" || style.opacity === "0")) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const left = Math.max(0, r.left - sr.left - HUD_PAD);
    const top = Math.max(0, r.top - sr.top - HUD_PAD);
    const right = Math.min(sr.width, r.right - sr.left + HUD_PAD);
    const bottom = Math.min(sr.height, r.bottom - sr.top + HUD_PAD);
    if (right > left && bottom > top) obstacles.push({ x: left, y: top, w: right - left, h: bottom - top });
  }
  return obstacles;
}

/** Triggers a coalesced callback when floating HUD docks, build shelves, or inspector sheets open, close, or resize. */
export function watchHudLayout(space: HTMLElement, onChange: () => void, signal: AbortSignal): void {
  if (typeof MutationObserver === "undefined") return;
  const root = space.closest<HTMLElement>(".shell") ?? space.closest<HTMLElement>(".map-panel");
  if (!root) return;
  let raf = 0;
  const schedule = (): void => {
    if (raf || signal.aborted) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!signal.aborted && space.isConnected) onChange();
    });
  };
  const mo = new MutationObserver((records) => {
    for (const rec of records) {
      const target = rec.target instanceof Element ? rec.target : null;
      if (!target || target.closest(".orbit-nodes")) continue;
      if (target.closest(".v33-tools-host, .live-mount, .inspector, .map-dock, .city-director-offer, .city-story-card") || target === root) {
        schedule();
        return;
      }
    }
  });
  mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "data-v33-open-tool"] });
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
  const toolsHost = root.querySelector<HTMLElement>(".v33-tools-host");
  if (ro && toolsHost) ro.observe(toolsHost);
  signal.addEventListener("abort", () => {
    if (raf) cancelAnimationFrame(raf);
    mo.disconnect();
    ro?.disconnect();
  }, { once: true });
}
