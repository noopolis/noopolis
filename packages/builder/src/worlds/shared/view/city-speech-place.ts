// Where speech bubbles go on screen: each one as close above its speaker's head as it can sit without covering another
// bubble, a face, a card over the canvas or (when there is room) a label. Pure arithmetic, so it runs every frame.
import type { Occupied } from "./scene-labels.ts";

/** A bubble to place: its size and the point its tail touches, just above the speaker's head. */
export interface SpeechBox { w: number; h: number; ax: number; ay: number }

/** What a bubble may not cover: `hard` boxes never (faces, cards, other bubbles), `soft` ones only when nothing else fits. */
export interface SpeechObstacles { hard: readonly Occupied[]; soft: readonly Occupied[] }

export interface SpeechBounds { w: number; h: number; left?: number; right?: number; top?: number }

const PAD = 3;
const LIFTS = 9;

const hits = (x: number, y: number, w: number, h: number, boxes: readonly Occupied[]): boolean =>
  boxes.some((b) => x < b.x + b.w + PAD && x + w > b.x - PAD && y < b.y + b.h + PAD && y + h > b.y - PAD);

/** Places bubbles in order (the newest first, so it stays nearest its speaker and older lines stack above it, reading
 * top to bottom). Returns each bubble's top-left corner; it also lands in `placed` as a hard box for the next ones. */
export function placeSpeech(boxes: readonly SpeechBox[], obstacles: SpeechObstacles, bounds: SpeechBounds): { x: number; y: number }[] {
  const left = bounds.left ?? 4, right = bounds.right ?? bounds.w - 4, top = bounds.top ?? 4;
  const placed: Occupied[] = [];
  return boxes.map((box) => {
    const clampX = (x: number): number => Math.round(Math.max(left, Math.min(right - box.w, x)));
    const clampY = (y: number): number => Math.round(Math.max(top, Math.min(bounds.h - box.h - 4, y)));
    const natural = { x: clampX(box.ax - box.w / 2), y: clampY(box.ay - box.h) };
    const step = Math.max(10, Math.round(box.h / 2));
    const tries = (hard: readonly Occupied[], soft: readonly Occupied[]): { x: number; y: number } | null => {
      for (let lift = 0; lift < LIFTS; lift++) {
        for (const side of [0, -0.4, 0.4]) {
          const x = clampX(box.ax - box.w / 2 + side * box.w), y = clampY(box.ay - box.h - lift * step);
          if (!hits(x, y, box.w, box.h, hard) && !hits(x, y, box.w, box.h, soft)) return { x, y };
        }
      }
      return null;
    };
    const hard = [...obstacles.hard, ...placed];
    // Clear of everything; else clear of bubbles, faces and cards over labels; else above the head regardless.
    const at = tries(hard, obstacles.soft) ?? tries(hard, []) ?? tries(placed, []) ?? natural;
    placed.push({ x: at.x, y: at.y, w: box.w, h: box.h });
    return at;
  });
}
