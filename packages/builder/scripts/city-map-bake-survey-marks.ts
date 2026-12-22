// Road paint of a surveyed city as the rings its tiles draw. The orthophoto's paint comes ready measured
// (city-map-trace-photo.py). Without it the survey's marking lines (each kind at its width and dash of the German road
// marking rules) and barred areas stand in. Metres from the map's north-west corner.
import { signedArea } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import { lineIndex, ringCentre } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";

interface Look { width: number; dash?: number; gap?: number }
const SOLID: Look = { width: .12 };
// By the survey's line codes: lane, edge, stop, give-way, crossing, junction, cycle and bus lines, parking bays.
const LINES: Record<string, Look> = {
  1: { width: .12, dash: 3, gap: 6 }, 2: SOLID, 3: { width: .5 }, 4: { width: .5, dash: .5, gap: .25 }, 5: { width: .12, dash: .5, gap: .2 },
  6: { width: .12, dash: 1, gap: 1 }, 7: { width: .12, dash: 1, gap: 1 }, 8: { width: .12, dash: 1, gap: .5 }, 9: { width: .25 }, 10: { width: .25 }, 11: SOLID,
};
// Longitude and latitude of the zigzag lines that keep the tram stops' approaches free, read by hand from the 2024 orthophoto.
export const TRACED: Record<string, readonly (readonly (readonly [number, number])[])[]> = {
  berlin: [
    [[13.397691, 52.523802], [13.397727, 52.523811], [13.397735, 52.523795], [13.397758, 52.523807], [13.397763, 52.523790], [13.397787, 52.523801], [13.397793, 52.523786], [13.397814, 52.523795], [13.397823, 52.523783], [13.397842, 52.523791], [13.397852, 52.523780], [13.397871, 52.523787], [13.397878, 52.523775], [13.397883, 52.523785]],
    [[13.398097, 52.523756], [13.398100, 52.523776], [13.398106, 52.523757], [13.398128, 52.523773], [13.398135, 52.523754], [13.398157, 52.523769], [13.398164, 52.523752], [13.398185, 52.523766], [13.398193, 52.523749], [13.398213, 52.523763], [13.398222, 52.523745], [13.398242, 52.523761], [13.398251, 52.523742], [13.398270, 52.523759], [13.398285, 52.523740]],
  ],
};

/** A line's paint as rings: one along each dash. */
export function paintLine(line: readonly Point2[], code: string): Point2[][] {
  const { width, dash = Infinity, gap = 0 } = LINES[code] ?? SOLID, rings: Point2[][] = [], total = line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0);
  let run: Point2[] = [], at = 0;
  const close = (): void => {
    if (run.length > 1) rings.push(ribbon(run, width / 2));
    run = [];
  };
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < .01) continue;
    const point = (d: number): Point2 => [a[0] + (b[0] - a[0]) * d / length, a[1] + (b[1] - a[1]) * d / length];
    for (let d = 0; d < length;) {
      // A line shorter than two dashes is painted through: the survey split it at a dash.
      const phase = total < dash * 1.5 ? 0 : (at + d) % (dash + gap), on = !(phase >= dash), left = dash === Infinity || total < dash * 1.5 ? Infinity : on ? dash - phase : dash + gap - phase;
      const next = Math.min(length, d + Math.max(left, .01));
      if (on) { if (!run.length) run.push(point(d)); run.push(point(next)); }
      if (!on || next < length) close();
      d = next;
    }
    at += length;
  }
  close();
  return rings;
}

/** A line this wide to each side, as a ring. */
export function ribbon(line: readonly Point2[], half: number): Point2[] {
  const sides: [Point2[], Point2[]] = [[], []];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, before = unit(a, p) ?? unit(p, b)!, after = unit(p, b) ?? before;
    // Mitred, but never out past two widths at a sharp turn.
    const nx = -(before[1] + after[1]), nz = before[0] + after[0], size = Math.hypot(nx, nz) || 1, reach = Math.min(2, 2 / size) * half / size;
    sides[0].push([p[0] + nx * reach, p[1] + nz * reach]);
    sides[1].push([p[0] - nx * reach, p[1] - nz * reach]);
  });
  return [...sides[0], ...sides[1].reverse()];
}
const unit = (a: Point2, b: Point2): Point2 | undefined => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return length > 1e-6 ? [(b[0] - a[0]) / length, (b[1] - a[1]) / length] : undefined;
};

/** A barred area's paint: its edge and the slanting bars across it. */
export function paintBarred(ring: readonly Point2[]): Point2[][] {
  const rings = paintLine([...ring, ring[0]!], "2"), across = ring.map(([x, z]) => (x - z) * Math.SQRT1_2), c = Math.SQRT1_2;
  for (let s = Math.min(...across) + .6; s < Math.max(...across); s += 1.5) {
    const cuts: number[] = [];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!, u = across[i]! - s, v = across[(i + 1) % ring.length]! - s;
      if (u < 0 !== v < 0) { const t = u / (u - v); cuts.push(((a[0] + (b[0] - a[0]) * t) + (a[1] + (b[1] - a[1]) * t)) * c); }
    });
    cuts.sort((p, q) => p - q);
    for (let k = 0; k + 1 < cuts.length; k += 2) rings.push(ribbon([cuts[k]!, cuts[k + 1]!].map((r): Point2 => [(s + r) * c, (r - s) * c]), .25));
  }
  return rings;
}

export interface TracedPaint { lines: { line: Point2[]; width: number }[]; areas: Point2[][] }
export interface PaintGround {
  /** Whether a point lies on a road that is painted. */
  road: (p: Point2) => boolean;
  /** Whether a tree, or the middle of a tram track, lies within a reach. */
  tree: (p: Point2, reach: number) => boolean;
  track: (p: Point2, reach: number) => boolean;
}
const lengthOf = (line: readonly Point2[]): number => line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0);

/** The orthophoto's paint without what only shines like it: polished rails, sleepers, bare branches and lone specks. */
export function realPaint({ lines, areas }: TracedPaint, { road, tree, track }: PaintGround): TracedPaint {
  const middle = (line: readonly Point2[]): Point2 => [(line[0]![0] + line.at(-1)![0]) / 2, (line[0]![1] + line.at(-1)![1]) / 2];
  const kept = lines.map(({ line, width }) => ({ width, line: line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) > .02) })).filter(({ line }) => {
    if (line.length < 2 || !road(middle(line))) return false;
    if ([line[0]!, middle(line), line.at(-1)!].every((p) => track(p, .98) && !track(p, .46))) return false;
    return lengthOf(line) > 1.5 || !tree(middle(line), 2.2);
  });
  const long = lineIndex(kept.flatMap(({ line }) => lengthOf(line) > 2 ? [line] : []), 8), at = kept.map(({ line }) => middle(line));
  const cells = new Map<string, number>(), cell = ([x, z]: Point2, i = 0, j = 0): string => (Math.floor(x / 2.5) + i) + "," + (Math.floor(z / 2.5) + j);
  for (const p of at) cells.set(cell(p), (cells.get(cell(p)) ?? 0) + 1);
  const company = (p: Point2): boolean => {
    let others = -1;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) others += cells.get(cell(p, i, j)) ?? 0;
    return others > 0;
  };
  return {
    lines: kept.filter(({ line }, i) => lengthOf(line) > 1 || company(at[i]!)),
    areas: areas.filter((ring) => {
      const p = ringCentre(ring);
      return Math.abs(signedArea(ring)) > .1 && road(p) && !tree(p, 3.5) && !track(p, 1.3) && !!long.near(p, 5);
    }),
  };
}
