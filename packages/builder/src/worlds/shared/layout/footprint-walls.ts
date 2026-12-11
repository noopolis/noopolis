// The partition walls of a footprint floor, collected room by room and drawn once: walls on one line join, doors cut
// gaps in them, and nothing stands where the line runs along the outer wall or outside the footprint (the building's
// own walls stand there). Plan coordinates about the frame's origin.
import type { MeshSink } from "./city-solids.ts";
import { lineInside } from "./footprint-geometry.ts";
import type { PlaceFrame } from "./place-frame.ts";
import type { Point3 } from "./interior-types.ts";

type Span = [number, number];
// A line of constant x (axis 0) or z (axis 1), its walls and their height, and the doors in it.
interface Line { axis: 0 | 1; at: number; spans: Span[]; gaps: Span[]; height: number }

const WALL = "#e4d8bd", SKIRTING = "#a8946f", THICK = .05, SIDE = .04;

// Sorted, joined intervals.
function union(spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1);
    if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
const intersect = (a: readonly Span[], b: readonly Span[]): Span[] =>
  a.flatMap(([a0, a1]) => b.flatMap(([b0, b1]): Span[] => Math.min(a1, b1) > Math.max(a0, b0) ? [[Math.max(a0, b0), Math.min(a1, b1)]] : []));
function subtract(spans: readonly Span[], cuts: readonly Span[]): Span[] {
  let rest: Span[] = [...spans];
  for (const [c0, c1] of cuts) rest = rest.flatMap(([a, b]): Span[] => {
    const pieces: Span[] = [[a, Math.min(b, c0)], [Math.max(a, c1), b]];
    return pieces.filter(([p, q]) => q - p > 1e-6);
  });
  return rest;
}

export class FloorWalls {
  private readonly lines = new Map<string, Line>();
  private readonly drawn: { a: Point3; b: Point3 }[] = [];
  private readonly frame: PlaceFrame;
  private readonly bottom: number;
  constructor(frame: PlaceFrame, bottom: number) {
    this.frame = frame;
    this.bottom = bottom;
  }

  private line(axis: 0 | 1, at: number, height: number): Line {
    const key = axis + ":" + at.toFixed(4);
    let line = this.lines.get(key);
    if (!line) this.lines.set(key, line = { axis, at, spans: [], gaps: [], height });
    line.height = Math.min(line.height, height);
    return line;
  }

  /** A wall along x = at (axis 0) or z = at (axis 1), from `from` to `to` along the other axis. */
  add(axis: 0 | 1, at: number, from: number, to: number, height: number): void {
    if (to - from > 1e-6) this.line(axis, at, height).spans.push([from, to]);
  }

  /** A door `half` either side of `centre` in the wall along that line. */
  gap(axis: 0 | 1, at: number, centre: number, half: number): void {
    const key = axis + ":" + at.toFixed(4), line = this.lines.get(key);
    (line ?? this.line(axis, at, Infinity)).gaps.push([centre - half, centre + half]);
  }

  /** Draws the walls into `m` and keeps their top edges. */
  draw(m: MeshSink): void {
    const ring = this.frame.rings[0] ?? [];
    for (const { axis, at, spans, gaps, height } of this.lines.values()) {
      if (!spans.length || !Number.isFinite(height)) continue;
      // Only where the footprint lies on both sides: an interior wall, not the facade.
      const inside = intersect(union(lineInside(ring, axis, at - SIDE)), union(lineInside(ring, axis, at + SIDE)));
      for (const [a, b] of subtract(intersect(union(spans), inside), union(gaps))) {
        if (b - a < .05) continue;
        const mid = (a + b) / 2;
        if (axis === 0) m.box(at, this.bottom, mid, THICK, height - this.bottom, b - a, WALL);
        else m.box(mid, this.bottom, at, b - a, height - this.bottom, THICK, WALL);
        // A skirting board along the foot of the wall on both sides.
        const k = this.bottom / .12, skirt = .1 * k, out = THICK / 2 + .006;
        if (height - this.bottom > skirt * 2) for (const s of [-1, 1]) {
          if (axis === 0) m.box(at + s * out, this.bottom, mid, .012, skirt, b - a, SKIRTING);
          else m.box(mid, this.bottom, at + s * out, b - a, skirt, .012, SKIRTING);
        }
        this.drawn.push(axis === 0 ? { a: [at, height, a], b: [at, height, b] } : { a: [a, height, at], b: [b, height, at] });
      }
    }
  }

  /** The top edges of the walls drawn, for the cutaway's outlines. */
  edges(): [Point3, Point3][] {
    return this.drawn.map(({ a, b }) => [a, b]);
  }
}
