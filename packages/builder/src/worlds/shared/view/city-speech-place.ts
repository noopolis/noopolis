// Where speech bubbles go on screen: each one as close above its speaker's head as it can sit without covering a name,
// a label, another bubble, a face or a card over the canvas. Pure arithmetic, so it runs every frame.
import type { Occupied } from "./scene-labels.ts";

/** A bubble to place: its size, the point its tail touches just above the speaker's head and, once up, where it sat
 * from that point last time. */
export interface SpeechBox { w: number; h: number; ax: number; ay: number; kept?: { x: number; y: number } }

export interface SpeechBounds { w: number; h: number; left?: number; right?: number; top?: number }

const PAD = 3;
// How far a bubble may climb and lean to find room; a thin line from its tail keeps it pointing at its speaker.
const LIFTS = 10;
const SIDES = [0, -0.4, 0.4, -0.8, 0.8];

const hits = (x: number, y: number, w: number, h: number, boxes: readonly Occupied[]): boolean =>
  boxes.some((b) => x < b.x + b.w + PAD && x + w > b.x - PAD && y < b.y + b.h + PAD && y + h > b.y - PAD);

/** Places bubbles in order (the caller puts older lines first) and returns each one's top-left corner; each placed
 * bubble is an obstacle for the next. A bubble already up keeps its spot while that stays clear, so it never moves
 * while it is read just because room opened nearer its speaker. */
export function placeSpeech(boxes: readonly SpeechBox[], obstacles: readonly Occupied[], bounds: SpeechBounds): { x: number; y: number }[] {
  const left = bounds.left ?? 4, right = bounds.right ?? bounds.w - 4, top = bounds.top ?? 4;
  const placed: Occupied[] = [];
  return boxes.map((box) => {
    const clampX = (x: number): number => Math.round(Math.max(left, Math.min(right - box.w, x)));
    const clampY = (y: number): number => Math.round(Math.max(top, Math.min(bounds.h - box.h - 4, y)));
    const step = Math.max(10, Math.round(box.h / 2));
    const tries = (avoid: readonly Occupied[]): { x: number; y: number } | null => {
      for (let lift = 0; lift < LIFTS; lift++) {
        for (const side of SIDES) {
          const x = clampX(box.ax - box.w / 2 + side * box.w), y = clampY(box.ay - box.h - lift * step);
          if (!hits(x, y, box.w, box.h, avoid)) return { x, y };
        }
      }
      return null;
    };
    const kept = box.kept && { x: clampX(box.ax + box.kept.x), y: clampY(box.ay + box.kept.y) };
    const stays = kept && !hits(kept.x, kept.y, box.w, box.h, [...obstacles, ...placed]) ? kept : null;
    // Clear of everything; on a screen too crowded for that, clear of the other bubbles; else right above the head.
    const at = stays ?? tries([...obstacles, ...placed]) ?? tries(placed) ?? { x: clampX(box.ax - box.w / 2), y: clampY(box.ay - box.h) };
    placed.push({ x: at.x, y: at.y, w: box.w, h: box.h });
    return at;
  });
}
