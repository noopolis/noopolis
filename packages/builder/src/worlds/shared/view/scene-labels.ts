import type { SceneCamera } from "../layout/scene-camera.ts";

// A placed label's box in canvas pixels.
export interface Occupied { x: number; y: number; w: number; h: number }
export interface LabelOptions { person?: boolean; anchor?: number; room?: boolean; landing?: boolean }

// Name measurements survive camera movement and zoom.
const measurements = new WeakMap<HTMLElement, { key: string; w: number; h: number }>();

export function placeLabel(
  el: HTMLElement,
  point: { x: number; y: number },
  view: Pick<SceneCamera, "w" | "h">,
  occupied: Occupied[],
  { person = false, anchor = 0.82, room = false, landing = false }: LabelOptions = {},
): void {
  const key = [view.w, el.textContent, el.classList.contains("short-delegation"), document.fonts?.status].join("/");
  let item = measurements.get(el);
  if (item?.key !== key) {
    if (el.hidden) el.hidden = false;
    item = { key, w: el.offsetWidth, h: el.offsetHeight };
    measurements.set(el, item);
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
  if (person) {
    const step = item.w + 4;
    const offsets: [number, number][] = [
      [0, 0],
      [-0.65, 0],
      [0.65, 0],
      [0, -0.74],
      [0, 0.74],
      [-1, -0.6],
      [1, -0.6],
      [-1, 0.6],
      [1, 0.6],
      [0, -1.5],
      [0, 1.5],
    ];
    for (const [x, y] of offsets)
      if (tryAt(step * x, step * y)) return;
  }
  if (!el.hidden) el.hidden = true;
}
