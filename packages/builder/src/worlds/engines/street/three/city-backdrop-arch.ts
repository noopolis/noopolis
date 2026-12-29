// The arches of a passage: a building that stands over a street closes both mouths of the passage under it with a wall,
// and the wall has the opening that the street photos show, round or flatter, in a ring of stones. A wall of cut stone
// (layout/surveyed-fronts.ts `ashlar`) has its joints from the facade shader; the stones of its ring fan out.
import { CITY_UNIT } from "@noopolis/model";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { PassageArch } from "../layout/city-map-buildings.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { hasPart, Stucco } from "../layout/surveyed-fronts.ts";
import { blankWall } from "./city-backdrop-facades.ts";
import { at, frameOf, type Frame } from "./city-backdrop-front-frame.ts";
import { CUT } from "../../../shared/three/index.ts";
import type { FacadeSink } from "./city-backdrop-sink.ts";
import type { WallShell } from "./city-backdrop-wall-pieces.ts";

const DEEP = 1.3 / CITY_UNIT, RING = 0.5 / CITY_UNIT, PROUD = 0.05 / CITY_UNIT, COURSE = 0.16 / CITY_UNIT, STEPS = 14;
/** The ring of a wall of cut stone: how deep its stones are, how many stand in it, and where the shader finds one stone
 *  a course and no upright joint (shared/three/front-kind-chunks.ts CUT). */
const CUT_RING = 1.1 / CITY_UNIT, STONES = 21, MID_STONE = CUT.wide / 4;

/** The straight front of a ring that a mouth lies on, over all its edges in one line, and the mouth's place along it. */
export function mouthOf(ring: readonly Point2[], [x, z]: Point2): { a: Point2; b: Point2; length: number; middle: number } | undefined {
  const n = ring.length, corner = (i: number): Point2 => ring[((i % n) + n) % n]!;
  const off = (i: number, [px, pz]: Point2): number => {
    const [ax, az] = corner(i), [bx, bz] = corner(i + 1);
    return Math.abs((bx - ax) * (pz - az) - (bz - az) * (px - ax)) / (Math.hypot(bx - ax, bz - az) || 1);
  };
  const within = (i: number): boolean => {
    const [ax, az] = corner(i), [bx, bz] = corner(i + 1), t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1);
    return t >= -0.01 && t <= 1.01;
  };
  const edges = ring.map((_, i) => i).filter(within).sort((i, j) => off(i, [x, z]) - off(j, [x, z])), edge = edges[0];
  if (edge === undefined || off(edge, [x, z]) > 0.4) return undefined;
  let first = edge, last = edge + 1;
  while (edge - first < n - 2 && off(edge, corner(first - 1)) < 0.2) first--;
  while (last - edge < n - 1 && off(edge, corner(last + 1)) < 0.2) last++;
  const a = corner(first), b = corner(last), length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { a, b, length, middle: ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / length };
}

/** Half an ellipse over the opening, from one spring to the other: how far along, how high, and which way is outward. */
const curve = ({ width, spring, crown }: PassageArch, middle: number): { s: number; y: number; out: Point2 }[] =>
  Array.from({ length: STEPS + 1 }, (_, i) => {
    const turn = Math.PI * i / STEPS, half = width / 2, rise = crown - spring, x = -Math.cos(turn), y = Math.sin(turn);
    const nx = x / half, ny = y / rise, l = Math.hypot(nx, ny);
    return { s: middle + half * x, y: GROUND_Y + spring + rise * y, out: [nx / l, ny / l] };
  });

export function drawPassageArches(sink: FacadeSink, shell: WallShell, arch: PassageArch, stucco = 0): void {
  if (!arch.width) return; // A flat bridge, with nothing under it.
  for (const mouth of arch.mouths) {
    const wall = mouthOf(shell.building.rings[0] ?? [], mouth);
    if (!wall || arch.width > wall.length) continue;
    const { a, b, length, middle } = wall, f = frameOf({ index: 0, a, b, length }), line = curve(arch, middle);
    const s0 = Math.max(0, line[0]!.s), s1 = Math.min(length, line[STEPS]!.s), spring = GROUND_Y + arch.spring, foot = shell.floor;
    const cut = hasPart(stucco, Stucco.ashlar), deep = cut ? CUT_RING : RING, quad = quads(sink, shell, f, cut ? Stucco.ashlar : undefined);
    for (const [out, light] of [[0, f.light], [-DEEP, 0.72]] as const) {
      quad([0, out, GROUND_Y], [s0, out, GROUND_Y], [s0, out, foot], [0, out, foot], light);
      quad([s1, out, GROUND_Y], [length, out, GROUND_Y], [length, out, foot], [s1, out, foot], light);
      for (let i = 0; i < STEPS; i++) { const p = line[i]!, r = line[i + 1]!; quad([p.s, out, p.y], [r.s, out, r.y], [r.s, out, foot], [p.s, out, foot], light); }
    }
    for (const s of [s0, s1]) quad([s, 0, GROUND_Y], [s, -DEEP, GROUND_Y], [s, -DEEP, spring], [s, 0, spring], f.light * 0.86);
    for (let i = 0; i < STEPS; i++) {
      const p = line[i]!, r = line[i + 1]!, over = (q: typeof p): [number, number] => [q.s + q.out[0] * deep, Math.min(foot, q.y + q.out[1] * deep)];
      const stone = cut ? [i, i + 1].map((n): Point2 => [MID_STONE, CUT.foot + n * STONES * CUT.high / STEPS]) : undefined;
      quad([p.s, PROUD, p.y], [p.s, -DEEP, p.y], [r.s, -DEEP, r.y], [r.s, PROUD, r.y], 0.7, stone && [stone[0]!, stone[0]!, stone[1]!, stone[1]!]);
      const [ps, py] = over(p), [rs, ry] = over(r);
      quad([p.s, PROUD, p.y], [r.s, PROUD, r.y], [rs, PROUD, ry], [ps, PROUD, py], f.light * (cut || i % 2 ? 1 : 0.94), stone && [stone[0]!, stone[1]!, stone[1]!, stone[0]!]);
      quad([ps, PROUD, py], [rs, PROUD, ry], [rs, 0, ry], [ps, 0, py], f.light);
    }
    if (cut) { // The string course over it.
      const low = foot - COURSE, still = Array.from({ length: 4 }, (): Point2 => [MID_STONE, CUT.foot + CUT.high / 2]);
      quad([0, 0, low], [length, 0, low], [length, COURSE, low], [0, COURSE, low], 0.6, still);
      quad([0, COURSE, low], [length, COURSE, low], [length, COURSE, foot], [0, COURSE, foot], f.light * 1.12, still);
      quad([0, COURSE, foot], [length, COURSE, foot], [length, 0, foot], [0, 0, foot], 1.12, still);
    }
  }
}

export type Spot = readonly [along: number, out: number, y: number];
/** Bare wall in the paint of the house, as two triangles; `stone` sets where the shader finds each corner on the wall. */
export function quads(sink: FacadeSink, shell: WallShell, f: Frame, finish?: number): (a: Spot, b: Spot, c: Spot, d: Spot, light: number, stone?: readonly Point2[]) => void {
  return (a, b, c, d, light, stone) => {
    const { code, bay } = blankWall(shell.seed, light, !!shell.front);
    const corners = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [s, out, y] = corners[i]!, [along, up] = stone?.[i] ?? [(s + out) / bay, y - GROUND_Y];
      sink.vertex(...at(f, s, out, y), shell.wall, light, along, up, shell.top - GROUND_Y, code, finish);
    }
  };
}
