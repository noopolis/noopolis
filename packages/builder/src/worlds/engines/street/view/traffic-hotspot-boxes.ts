// Where the traffic chrome's boxes stand, read after the browser lays the page out: the hotspot badges are placed each
// frame right after their text is written, and reading a box then makes the browser lay the whole page out again in the
// middle of the frame. A ResizeObserver reports once the page is laid out, so the boxes are read there, cheaply, and a
// badge that has not been seen yet keeps its estimated size until it has.

/** A box in the space's own coordinates. */
export interface HotspotRect { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export interface HotspotBoxes {
  /** The boxes badges keep clear of (the jump banner and the legend), as last laid out. */
  obstacles(): readonly HotspotRect[];
  /** A badge's size as last laid out, or undefined before it was. */
  size(index: number): { width: number; height: number } | undefined;
}

export function hotspotBoxes(space: HTMLElement, obstacles: readonly HTMLElement[], badges: readonly HTMLElement[],
  signal: AbortSignal): HotspotBoxes {
  let rects: HotspotRect[] = [];
  const sizes: ({ width: number; height: number } | undefined)[] = badges.map(() => undefined);
  const read = (): void => {
    const at = space.getBoundingClientRect();
    rects = [];
    for (const el of obstacles) {
      if (el.hidden) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push({ left: r.left - at.left, top: r.top - at.top, right: r.right - at.left, bottom: r.bottom - at.top });
    }
    badges.forEach((badge, i) => { if (!badge.hidden && badge.offsetWidth) sizes[i] = { width: badge.offsetWidth, height: badge.offsetHeight }; });
  };
  // Without a ResizeObserver (plain Node) the boxes are read on each ask, as before.
  if (typeof ResizeObserver !== "function") return { obstacles: () => (read(), rects), size: (i) => (read(), sizes[i]) };
  const observer = new ResizeObserver(read);
  for (const el of [space, ...obstacles, ...badges]) observer.observe(el);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  return { obstacles: () => rects, size: (i) => sizes[i] };
}
