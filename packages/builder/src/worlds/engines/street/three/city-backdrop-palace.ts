// The parts that stand out of a palace front (layout/surveyed-fronts.ts): the main cornice with its railing and the
// course over the base all round the building, and pilasters through the upper floors, over the middle part of each long
// front or over the whole of it. The facade shader draws the windows, their pediments and the stones of the base.
import { Front, hasPart, SHADER_GRID } from "../layout/surveyed-fronts.ts";
import { columns, frameOf, ledge } from "./city-backdrop-front-frame.ts";
import type { DressedShell } from "./city-backdrop-porteno.ts";
import type { BackdropSink, Rgb } from "./city-backdrop-sink.ts";
import type { WallShell } from "./city-backdrop-wall-pieces.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

// How far the parts of one front lie behind each other at most, how long a front with a middle part is, and how many
// window columns stand between the pilasters of a front without a part of its own in the middle.
const DEPTH = 3.5, LONG = 12, MIDDLE = 5;
const PILASTER = 0.3, PROUD = 0.13;
// The light stone of the mouldings and how much of it they have (as front-kind-chunks.ts): most on a red wall.
const LIGHT: Rgb = [0.86, 0.8, 0.68];

interface Run { edge: ExposedEdge; first: number; last: number } // Window columns with a pilaster on both sides.

/** Where the pilasters stand: the middle part of each long side of the building, or all of it. */
export function pilasterRuns(exposed: readonly ExposedEdge[], whole: boolean, count: (edge: ExposedEdge) => number): Run[] {
  const left = [...exposed].filter((e) => e.length >= 2.4).sort((a, b) => b.length - a.length), runs: Run[] = [];
  while (left.length) {
    const main = left[0]!, ux = (main.b[0] - main.a[0]) / main.length, uz = (main.b[1] - main.a[1]) / main.length;
    const out = (e: ExposedEdge): number => e.a[0] * uz - e.a[1] * ux, along = (p: readonly [number, number]): number => p[0] * ux + p[1] * uz;
    const same = left.filter((e) => ((e.b[0] - e.a[0]) * ux + (e.b[1] - e.a[1]) * uz) / e.length > 0.97), front = Math.max(...same.map(out));
    for (const e of same) left.splice(left.indexOf(e), 1);
    const side = same.filter((e) => out(e) > front - DEPTH);
    const from = Math.min(...side.map((e) => along(e.a))), to = Math.max(...side.map((e) => along(e.b))), mid = (from + to) / 2;
    if (to - from < LONG) continue;
    if (whole) { for (const edge of side) runs.push({ edge, first: 0, last: count(edge) }); continue; }
    const edge = side.find((e) => along(e.a) <= mid && along(e.b) >= mid);
    if (!edge) continue;
    const n = count(edge), first = edge.length <= 0.62 * (to - from) || n <= MIDDLE ? 0 : Math.round((mid - along(edge.a)) / edge.length * n - MIDDLE / 2);
    runs.push({ edge, first, last: first ? first + MIDDLE : n });
  }
  return runs;
}

/** Dresses a palace on every open side. */
export function drawPalaceFront(sink: BackdropSink, shell: DressedShell & Partial<WallShell>, exposed: readonly ExposedEdge[], under: number | ((front: ExposedEdge) => number)): void {
  const front = shell.front ?? 0, { ground } = shell.grid ?? SHADER_GRID, base = shell.floor + ground;
  const [r, g, b] = shell.wall ?? LIGHT, share = r > 1.2 * g ? 0.6 : 0.3;
  const mixed = (own: number, i: 0 | 1 | 2): number => own + (LIGHT[i] - own) * share, stone: Rgb = [mixed(r, 0), mixed(g, 1), mixed(b, 2)];
  const eaveOf = (e: ExposedEdge): number => typeof under === "number" ? under : under(e);
  for (const e of exposed) {
    if (e.length < 0.15) continue;
    const f = frameOf(e), eave = eaveOf(e), band = (depth: number, y0: number, y1: number): void => ledge(sink, f, -depth, e.length + depth, depth, y0, y1, stone);
    if (eave < base + 1) continue;
    band(0.12, base - 0.1, base + 0.02);
    band(0.16, eave - 0.42, eave - 0.26);
    band(0.32, eave - 0.26, eave - 0.04);
    if (!hasPart(front, Front.railing)) continue;
    band(0.14, eave + 0.3, eave + 0.38);
    const { bay, count } = columns(shell, e);
    for (let c = 0; c <= count; c++) ledge(sink, f, c * bay - 0.12, c * bay + 0.12, 0.13, eave - 0.04, eave + 0.3, stone);
  }
  if (!hasPart(front, Front.pilasters | Front.colonnade)) return;
  for (const { edge, first, last } of pilasterRuns(exposed, hasPart(front, Front.colonnade), (e) => columns(shell, e).count)) {
    const f = frameOf(edge), { bay } = columns(shell, edge), top = eaveOf(edge) - 0.42, low = base + 0.02;
    if (top < low + 1) continue;
    for (let c = first; c <= last; c++) {
      const s = Math.max(PILASTER / 2, Math.min(edge.length - PILASTER / 2, c * bay)), box = (half: number, depth: number, y0: number, y1: number): void => ledge(sink, f, s - half, s + half, depth, y0, y1, stone);
      box(PILASTER / 2 + 0.05, PROUD + 0.04, low, low + 0.16);
      box(PILASTER / 2, PROUD, low + 0.16, top - 0.28);
      box(PILASTER / 2 + 0.06, PROUD + 0.05, top - 0.28, top);
    }
  }
}
