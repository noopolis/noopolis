import type { SceneCamera } from "../layout/index.ts";
import { HEAD_GAP_PX, pickTagRise } from "./person-tags.ts";

// A placed label's box in canvas pixels.
export interface Occupied { x: number; y: number; w: number; h: number }
export interface LabelOptions { person?: boolean; anchor?: number; room?: boolean; landing?: boolean; edge?: boolean; head?: boolean; focusedSeat?: boolean; padX?: number; padY?: number }

// The transform each label was last given: a label that follows a body every frame writes its style only when it moves.
const transforms = new WeakMap<HTMLElement, string>();

// Name measurements survive camera movement and zoom.
const measurements = new WeakMap<HTMLElement, { key: string; w: number; h: number }>();
const measureKey = (el: HTMLElement, view: Pick<SceneCamera, "w">): string =>
  [view.w, el.textContent, el.classList.contains("short-delegation"), globalThis.document?.fonts?.status].join("/");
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
  { person = false, anchor = 0.82, room = false, landing = false, edge = false, head = false, focusedSeat = false, padX = 3, padY = 2 }: LabelOptions = {},
): void {
  const key = measureKey(el, view);
  let item = measurements.get(el);
  if (item?.key !== key) {
    if (el.hidden) el.hidden = false;
    item = measure(el, key);
  }
  const tryAt = (dx: number, dy: number): boolean => {
    const { w, h } = item;
    const x = Math.round(Math.max(2, Math.min(view.w - w - 2, point.x - w / 2 + dx)));
    // Over a head, the tag's bottom edge stands a fixed gap above the top of the head.
    const y = Math.round(Math.max(1, Math.min(view.h - h - 1, head ? point.y - h - HEAD_GAP_PX + dy : point.y - h * anchor + dy)));
    if (occupied.some((a) => x < a.x + a.w + padX && x + w > a.x - padX && y < a.y + a.h + padY && y + h > a.y - padY))
      return false;
    if (el.hidden) el.hidden = false;
    const transform = "translate(" + x + "px," + y + "px)";
    if (transforms.get(el) !== transform) {
      transforms.set(el, transform);
      el.style.transform = transform;
    }
    occupied.push({ x, y, w, h });
    return true;
  };
  if (edge) {
    // Stay against the edge, outside the centre where the followed person stands.
    // The toolbar and playback bar have already reserved their rectangles.
    const inset = 10, left = inset + item.w / 2, right = view.w - left;
    // A phone has no space beside the head. Keep the picker just above playback.
    if (view.w <= 480 && tryAt(right - point.x, view.h - 116 - item.h - point.y + item.h * anchor)) return;
    for (let gap = inset; gap < view.h / 3; gap += item.h + 6) {
      for (const y of [gap, view.h - item.h - gap]) {
        for (const x of [right, left]) if (tryAt(x - point.x, y - point.y + item.h * anchor)) return;
      }
    }
    el.hidden = true;
    return;
  }
  if (person) {
    if (pickTagRise((rise) => tryAt(0, -rise * item.h)) >= 0) return;
    // In the chosen room each seat is a control. Keep crowded seat names centred and use the space above them.
    if (focusedSeat && item.h > 0) {
      for (let dy = -3 * (item.h + 3); dy >= -point.y - item.h; dy -= item.h + 3)
        if (tryAt(0, dy)) return;
    }
    if (!el.hidden) el.hidden = true;
    return;
  }
  if (tryAt(0, 0)) return;
  if (landing) {
    const w = item.w + 4, h = item.h + 4;
    for (const dy of [1, -1, 0, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6])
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
