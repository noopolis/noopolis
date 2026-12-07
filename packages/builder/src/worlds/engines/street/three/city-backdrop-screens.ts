// Stacked billboards and LED screens on the facades that face a city's screened open spaces (layout/city-map-screens.ts:
// Times Square's plazas). Each column of the wall stacks framed screens of varied heights from above the shopfronts up
// to the stack's rise, some with a headline band across them. The screens glow in their own colours: saturated by day,
// bright after dusk.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { ScreenFront } from "../layout/city-map-screens.ts";
import { hashOf, rgb, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";

const SCREENS: readonly Rgb[] = ["#ff2d55", "#14c8ff", "#ffd60a", "#2bd96b", "#c45cff", "#ff8a1f", "#f4f6ff", "#2f7bff", "#ff4fa3"]
  .map(rgb);
const FRAME = rgb("#16181c"), COPY_LIGHT = rgb("#fbfbff"), COPY_DARK = rgb("#20232a");
// Where the stack starts over the ground floor, the gap between screens and how far each layer stands off the wall, in units.
const BASE = 1.5, GAP = 0.22, OFF = [0.1, 0.16, 0.2] as const;

// A colour the vertex shader reads as glowing in its own hue (a negative blue below -2.5, shader-chunks.ts).
const own = ([r, g, b]: Rgb): Rgb => [r, g, -3 - b];

// One flat panel on the wall from along s0 to s1 and y0 to y1, `off` out from it, seen from both sides.
function panel(sink: BackdropSink, a: Point2, u: Point2, n: Point2, s: readonly [number, number], y0: number, y1: number,
  off: number, color: Rgb): void {
  const at = (along: number, y: number) => [a[0] + u[0] * along + n[0] * off, y, a[1] + u[1] * along + n[1] * off] as const;
  const p = at(s[0], y0), q = at(s[1], y0), r = at(s[1], y1), t = at(s[0], y1);
  sink.quad(p, q, r, t, color);
  sink.quad(p, t, r, q, color);
}

/** Draws the screens on the wall from a to b of a building standing from `floor` to `top`, `rise` units high at most. */
export function drawScreenStack(sink: BackdropSink, a: Point2, b: Point2, floor: number, top: number, rise: number, seed: number): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const y0 = floor + BASE, y1 = Math.min(top - 0.4, floor + rise);
  if (len < 2.4 || y1 - y0 < 1.4) return;
  const u: Point2 = [dx / len, dz / len], n: Point2 = [u[1], -u[0]];
  const columns = Math.max(1, Math.round(len / 9)), width = len / columns;
  for (let c = 0; c < columns; c++) {
    const s0 = c * width + 0.25, s1 = (c + 1) * width - 0.25;
    for (let y = y0, k = 0; y < y1 - 1; k++) {
      const h = hashOf(seed * 97 + c * 13 + k), top1 = Math.min(y1, y + 1.8 + (h % 6) * 0.75);
      panel(sink, a, u, n, [s0, s1], y, top1, OFF[0], FRAME);
      panel(sink, a, u, n, [s0 + 0.15, s1 - 0.15], y + 0.15, top1 - 0.15, OFF[1], own(SCREENS[h % SCREENS.length]!));
      const tall = top1 - y, accent = own(SCREENS[(h >>> 8) % SCREENS.length]!), ink = own((h >>> 12) % 2 ? COPY_LIGHT : COPY_DARK);
      switch ((h >>> 4) % 4) {
        case 0: // a headline band across the foot
          panel(sink, a, u, n, [s0 + 0.5, s1 - 0.5], y + 0.35, y + 0.35 + tall * 0.18, OFF[2], accent);
          break;
        case 1: // two lines of copy across the top
          for (const line of [0.72, 0.58]) panel(sink, a, u, n, [s0 + 0.6, s0 + (s1 - s0) * 0.7], y + tall * line, y + tall * (line + 0.07), OFF[2], ink);
          break;
        case 2: // a brand block and its line
          panel(sink, a, u, n, [s0 + 0.5, s0 + 0.5 + tall * 0.45], y + tall * 0.3, y + tall * 0.75, OFF[2], accent);
          panel(sink, a, u, n, [s0 + 0.9 + tall * 0.45, s1 - 0.6], y + tall * 0.46, y + tall * 0.56, OFF[2], ink);
          break;
      }
      y = top1 + GAP;
    }
  }
}

/** The callback that screens a building's walls by its outline edge, when it has screened edges. */
export function screenWalls(sink: BackdropSink, front: ScreenFront | undefined, shell: { floor: number; top: number; building: { index: number } }):
  ((a: Point2, b: Point2, edge: number) => void) | undefined {
  if (!front) return undefined;
  return (a, b, edge) => {
    if (front.edges.has(edge)) drawScreenStack(sink, a, b, shell.floor, shell.top, front.rise, shell.building.index * 31 + edge);
  };
}
