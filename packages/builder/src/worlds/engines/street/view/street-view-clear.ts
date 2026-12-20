// The part of the street view no control covers: the world card, the map controls, the playback dock and any sheet
// over the map, so marks drawn on the map stay readable and clear of them.

// A box in view pixels, measured from the view's top left.
export interface ViewBox { left: number; top: number; right: number; bottom: number }

const area = (b: ViewBox): number => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);

// What takes the pointer over the view: the panel's and pane's own controls, or the children of a layer that lets
// the pointer through (the playback dock, the tools row); and the gesture hint while it shows, whose words a mark
// would hide.
function controls(space: HTMLElement): DOMRect[] {
  const pane = space.parentElement, panel = space.closest(".map-panel");
  const layers = [...(panel?.children ?? []), ...(pane && pane !== panel ? pane.children : [])];
  const takes = (el: Element): boolean => getComputedStyle(el).pointerEvents !== "none"
    || (el.classList.contains("gesture-hint") && Number(getComputedStyle(el).opacity) > 0);
  return layers.filter((el) => el !== space && !el.contains(space))
    .flatMap((el) => takes(el) ? [el] : [...el.children].filter(takes))
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
}

/** The largest part of the view left clear once each covering control trims the side that loses the least. */
export function viewClear(space: HTMLElement): ViewBox {
  const at = space.getBoundingClientRect();
  let clear: ViewBox = { left: 0, top: 0, right: at.width, bottom: at.height };
  for (const r of controls(space)) {
    const c = { left: r.left - at.left, top: r.top - at.top, right: r.right - at.left, bottom: r.bottom - at.top };
    if (c.right <= clear.left || c.left >= clear.right || c.bottom <= clear.top || c.top >= clear.bottom) continue;
    const trims: ViewBox[] = [
      { ...clear, left: c.right }, { ...clear, right: c.left }, { ...clear, top: c.bottom }, { ...clear, bottom: c.top },
    ];
    clear = trims.reduce((best, t) => (area(t) > area(best) ? t : best));
  }
  return clear;
}
