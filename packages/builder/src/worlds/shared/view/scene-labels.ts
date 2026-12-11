import type { SceneCamera } from "../layout/index.ts";
import { pickTagOffset } from "./person-tags.ts";

// A placed label's box in canvas pixels.
export interface Occupied { x: number; y: number; w: number; h: number }
export interface LabelOptions { person?: boolean; anchor?: number; room?: boolean; landing?: boolean }

// The offset each person's tag last took, tried first, so a tag that had to step aside stays put while it fits.
const lastOffsets = new WeakMap<HTMLElement, number>();

// Name measurements survive camera movement and zoom.
const measurements = new WeakMap<HTMLElement, { key: string; w: number; h: number }>();
const measureKey = (el: HTMLElement, view: Pick<SceneCamera, "w">): string =>
  [view.w, el.textContent, el.classList.contains("short-delegation"), document.fonts?.status].join("/");
const measure = (el: HTMLElement, key: string): { key: string; w: number; h: number } => {
  const item = { key, w: el.offsetWidth, h: el.offsetHeight };
  measurements.set(el, item);
  return item;
};

/** Measures the labels not measured yet in one layout: shows them all, then reads them all. Measuring each as it is
 *  placed lays the page out again for every label, which a floor of a hundred rooms cannot afford in a frame. */
export function measureLabels(els: readonly HTMLElement[], view: Pick<SceneCamera, "w">): void {
  const stale = els.flatMap((el) => {
    const key = measureKey(el, view);
    return measurements.get(el)?.key === key ? [] : [[el, key] as const];
  });
  for (const [el] of stale) if (el.hidden) el.hidden = false;
  for (const [el, key] of stale) measure(el, key);
}

export function placeLabel(
  el: HTMLElement,
  point: { x: number; y: number },
  view: Pick<SceneCamera, "w" | "h">,
  occupied: Occupied[],
  { person = false, anchor = 0.82, room = false, landing = false }: LabelOptions = {},
): void {
  const key = measureKey(el, view);
  let item = measurements.get(el);
  if (item?.key !== key) {
    if (el.hidden) el.hidden = false;
    item = measure(el, key);
  }
  const tryAt = (dx: number, dy: number): boolean => {
    const { w, h } = item;
    const x = Math.max(2, Math.min(view.w - w - 2, point.x - w / 2 + dx));
    const y = Math.max(1, Math.min(view.h - h - 1, point.y - h * anchor + dy));
    if (occupied.some((a) => x < a.x + a.w + 3 && x + w > a.x - 3 && y < a.y + a.h + 2 && y + h > a.y - 2))
      return false;
    if (el.hidden) el.hidden = false;
    el.style.transform = "translate(" + x + "px," + y + "px)";
    occupied.push({ x, y, w, h });
    return true;
  };
  if (person) {
    const step = item.w + 4, index = pickTagOffset(lastOffsets.get(el), (x, y) => tryAt(step * x, step * y));
    if (index >= 0) lastOffsets.set(el, index);
    else if (!el.hidden) el.hidden = true;
    return;
  }
  if (tryAt(0, 0)) return;
  if (landing) {
    const w = item.w + 4, h = item.h + 4;
    for (const dy of [1, -1, 0, 2, -2])
      for (const dx of [0, -0.85, 0.85, -1.65, 1.65]) if (tryAt(dx * w, dy * h)) return;
  }
  if (room && (tryAt(0, -item.h * 1.1) || tryAt(0, item.h * 1.1))) return;
  if (el.classList.contains("short-delegation")) {
    const step = item.w + 3, height = item.h + 3;
    for (const offset of [-0.65, 0.65, -1.1, 1.1])
      for (const rise of [0, -0.75, 0.75, -1.25, 1.25]) if (tryAt(offset * step, rise * height)) return;
  }
  if (!el.hidden) el.hidden = true;
}
