// Where speech bubbles go on screen: each one as close above its speaker's head as it can sit without covering a name,
// a label, another bubble, a face or a card over the canvas. Pure arithmetic, so it runs every frame.
import type { Occupied } from "./scene-labels.ts";

/** A bubble to place: its size, the point its tail touches just above the speaker's head and, once up, where it sat
 * from that point last time. */
export interface SpeechBox {
  w: number; h: number; ax: number; ay: number; kept?: { x: number; y: number };
  /** May give way: when it fits nowhere clear of the cards and other bubbles it is not placed, and its spot says so. */
  yields?: boolean;
}

/** Where a bubble goes; `fits` is false for one that gives way (it takes no room). */
export interface SpeechSpot { x: number; y: number; fits: boolean }

export interface SpeechBounds { w: number; h: number; left?: number; right?: number; top?: number }

const PAD = 3;
// How far a bubble may climb and lean to find room, and then drop below its speaker's head when there is none above; a
// thin line from it keeps it pointing at its speaker.
const LIFTS = 10;
const SIDES = [0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2];

const hits = (x: number, y: number, w: number, h: number, boxes: readonly Occupied[]): boolean =>
  boxes.some((b) => x < b.x + b.w + PAD && x + w > b.x - PAD && y < b.y + b.h + PAD && y + h > b.y - PAD);

interface Line { x1: number; y1: number; x2: number; y2: number }

/** Whether a straight line runs through a box (Liang-Barsky clipping). */
const crosses = (l: Line, b: Occupied): boolean => {
  const dx = l.x2 - l.x1, dy = l.y2 - l.y1;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, l.x1 - b.x], [dx, b.x + b.w - l.x1], [-dy, l.y1 - b.y], [dy, b.y + b.h - l.y1]] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
};

/** The thin line from a bubble to its speaker's head, as the overlay draws it: from its tail, or from its top edge
 * when the bubble sits below the head. */
export const leaderOf = (x: number, y: number, box: SpeechBox): Line =>
  ({ x1: x + Math.max(10, Math.min(box.w - 10, box.ax - x)), y1: box.ay < y ? y : y + box.h, x2: box.ax, y2: box.ay });

/** Places bubbles in order (the caller puts older lines first) and returns each one's top-left corner; each placed
 * bubble is an obstacle for the next. `obstacles` (names, labels, faces) are kept clear when the screen has room;
 * `cards` floating over the view always are, unless nothing else fits. A bubble already up keeps its spot while that stays clear, so it never moves
 * while it is read just because room opened nearer its speaker. */
export function placeSpeech(
  boxes: readonly SpeechBox[], obstacles: readonly Occupied[], bounds: SpeechBounds, cards: readonly Occupied[] = [],
): SpeechSpot[] {
  const left = bounds.left ?? 4, right = bounds.right ?? bounds.w - 4, top = bounds.top ?? 4;
  const placed: Occupied[] = [];
  const leaders: Line[] = [];
  return boxes.map((box) => {
    const clampX = (x: number): number => Math.round(Math.max(left, Math.min(right - box.w, x)));
    const clampY = (y: number): number => Math.round(Math.max(top, Math.min(bounds.h - box.h - 4, y)));
    const step = Math.max(10, Math.round(box.h / 2));
    // Its line to the speaker never runs through another bubble, and it never sits over another bubble's line.
    const tangled = (x: number, y: number): boolean => {
      const own = leaderOf(x, y, box), area = { x, y, w: box.w, h: box.h };
      return placed.some((b) => crosses(own, b)) || leaders.some((l) => crosses(l, area));
    };
    // Above the head first, climbing; then wholly below it (clear of the speaker's face), dropping.
    const rows = [
      ...Array.from({ length: LIFTS }, (_, lift) => box.ay - box.h - lift * step),
      ...Array.from({ length: LIFTS }, (_, drop) => box.ay + step + drop * step),
    ];
    const tries = (avoid: readonly Occupied[], untangled: boolean): { x: number; y: number } | null => {
      for (const row of rows) {
        for (const side of SIDES) {
          const x = clampX(box.ax - box.w / 2 + side * box.w), y = clampY(row);
          if (!hits(x, y, box.w, box.h, avoid) && !(untangled && tangled(x, y))) return { x, y };
        }
      }
      return null;
    };
    const kept = box.kept && { x: clampX(box.ax + box.kept.x), y: clampY(box.ay + box.kept.y) };
    const firm = [...cards, ...placed], all = [...obstacles, ...firm];
    const stays = kept && !hits(kept.x, kept.y, box.w, box.h, all) && !tangled(kept.x, kept.y) ? kept : null;
    // Clear of everything with lines untangled; else clear of everything; on a screen too crowded for that, clear of
    // the cards over the view (which would cut it off) and the other bubbles, over a label if it must; else right
    // above the head.
    const clear = stays ?? tries(all, true) ?? tries(all, false) ?? tries(firm, false);
    if (!clear && box.yields) return { x: clampX(box.ax - box.w / 2), y: clampY(box.ay - box.h), fits: false };
    const at = clear ?? tries(placed, false) ?? { x: clampX(box.ax - box.w / 2), y: clampY(box.ay - box.h) };
    placed.push({ x: at.x, y: at.y, w: box.w, h: box.h });
    leaders.push(leaderOf(at.x, at.y, box));
    return { ...at, fits: true };
  });
}
