// Streets the survey leaves out between its own (roads rebuilt since, building sites, tunnel mouths): the map's
// carriageways and pavements there, as areas that lie under the survey's, and the kerbs between them. Worked out on a
// raster of half metres, in metres from the map's north-west corner.
import { signedArea } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import type { SurveyMaterial } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { boxOf, type Rings } from "./city-map-bake-survey-geometry.ts";

export const CELL = .5;
/** Holes and corners between carriageways up to twice this wide are road too (m). */
const CLOSE = 3;
/** How far a piece reaches under the survey's areas and the houses beside it (cells), and its smallest size (cells). */
const UNDER = 2, LEAST = 12;
const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const DRIVEN = 1, RAISED = 2, HOUSE = 4, WATER = 8, LANE = 16, WALK = 32, ROAD_FILL = 64, WALK_FILL = 128;
const SURVEYED = DRIVEN | RAISED, TAKEN = SURVEYED | HOUSE | WATER;

export interface GapWorld {
  width: number;
  depth: number;
  driven: readonly Rings[];
  raised: readonly Rings[];
  houses: readonly Rings[];
  water: readonly Rings[];
  trees: readonly Point2[];
  /** The surveyed kerbs, the pavement at their positive normal. */
  kerbs: readonly (readonly Point2[])[];
  /** The map's carriageways: their middle, half their width and how wide a pavement each side has. */
  lanes: readonly { line: readonly Point2[]; half: number; walk: number }[];
  /** What stretches of these are paved with (city-map-bake-survey-surfaces.ts). */
  paved?: readonly { line: readonly Point2[]; half: number; material: SurveyMaterial }[];
}
export interface Gaps {
  road: Rings[];
  walk: Rings[];
  /** The parts of the road that are not asphalt, to lie over it. */
  paved: { rings: Rings; material: SurveyMaterial }[];
  /** The new kerbs, the pavement at their positive normal. */
  kerbs: Point2[][];
  /** Whether a point lies this deep (m) in the carriageway, surveyed or filled in. */
  inRoad: (p: Point2, deep: number) => boolean;
}

// Chamfer distance in thirds of a cell to the nearest cell `from` holds, up to 255.
function distances(cells: Uint8Array, across: number, from: (cell: number) => boolean): Uint8Array {
  const out = new Uint8Array(cells.length).fill(255);
  for (let i = 0; i < cells.length; i++) if (from(cells[i]!)) out[i] = 0;
  const pass = (start: number, end: number, step: number): void => {
    for (let i = start; i !== end; i += step) {
      const best = Math.min(out[i]!, (out[i - step] ?? 255) + 3, (out[i - step * across] ?? 255) + 3, (out[i - step * (across + 1)] ?? 255) + 4, (out[i - step * (across - 1)] ?? 255) + 4);
      out[i] = best;
    }
  };
  pass(0, cells.length, 1);
  pass(cells.length - 1, -1, -1);
  return out;
}

const smooth = (ring: Point2[], off: number): Point2[] => {
  let points = ring.map((a, i): Point2 => { const b = ring[(i + 1) % ring.length]!; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; });
  for (let pass = 0; pass < 4; pass++) points = points.map((p, i): Point2 => {
    const a = points.at(i - 1)!, b = points[(i + 1) % points.length]!;
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
  });
  // Douglas and Peucker from the two points farthest apart along the ring.
  const half = points.length >> 1, simple = (from: number, to: number): Point2[] => {
    const a = points[from]!, b = points[to % points.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let far = 0, at = -1;
    for (let i = from + 1; i < to; i++) {
      const p = points[i]!, gap = length > .01 ? Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / length : Math.hypot(p[0] - a[0], p[1] - a[1]);
      if (gap > far) [far, at] = [gap, i];
    }
    return far > off ? [...simple(from, at), ...simple(at, to)] : [a];
  };
  return [...simple(0, half), ...simple(half, points.length)];
};

type Inside = (column: number, row: number) => boolean;
type Side = readonly [column: number, row: number, side: number];
// Each piece of a mask: its cells, and the sides where it ends (up, right, down, left from 0 to 3).
function* piecesOf(inside: Inside, across: number, down: number): Generator<{ cells: number[]; sides: Side[] }> {
  const seen = new Uint8Array(across * down);
  for (let row = 0; row < down; row++) for (let column = 0; column < across; column++) {
    if (seen[row * across + column] || !inside(column, row)) continue;
    const cells = [row * across + column], sides: Side[] = [];
    seen[cells[0]!] = 1;
    for (let n = 0; n < cells.length; n++) {
      const c = cells[n]! % across, r = Math.floor(cells[n]! / across);
      STEPS.forEach(([dc, dr], side) => {
        const i = c + dc, j = r + dr;
        if (i < 0 || j < 0 || i >= across || j >= down || !inside(i, j)) sides.push([c, r, side]);
        else if (!seen[j * across + i]) { seen[j * across + i] = 1; cells.push(j * across + i); }
      });
    }
    yield { cells, sides };
  }
}

/** The outlines of a mask's pieces in metres, each with its holes, smoothed to within `off`; pieces of fewer cells than `least` go. */
export function outlines(inside: Inside, across: number, down: number, off = .27, least = LEAST): Rings[] {
  const found: Rings[] = [];
  for (const { cells, sides } of piecesOf(inside, across, down)) {
    if (cells.length < least) continue;
    // The sides as edges with the piece on their right, by the corner they start from.
    const edges = new Map<number, number>();
    for (const [c, r, side] of sides) {
      const x = c + +(side === 1 || side === 2), z = r + +(side === 2 || side === 3), key = z * (across + 1) + x;
      edges.set(key, (edges.get(key) ?? 0) | 1 << side);
    }
    const rings: Rings = [];
    for (const [start] of edges) while (edges.get(start)) {
      const ring: Point2[] = [];
      let key = start, side = -1;
      do {
        const ways = edges.get(key) ?? 0;
        // Where two corners of the piece touch, the outline stays with its own cell.
        const next = side < 0 ? [0, 1, 2, 3].find((s) => ways & 1 << s)! : [(side + 1) % 4, side, (side + 3) % 4].find((s) => ways & 1 << s);
        if (next === undefined) break;
        side = next;
        edges.set(key, ways & ~(1 << side));
        ring.push([key % (across + 1) * CELL, Math.floor(key / (across + 1)) * CELL]);
        key += [1, across + 1, -1, -across - 1][side]!;
      } while (key !== start);
      const soft = smooth(ring, off);
      if (soft.length > 2) rings.push(soft);
    }
    rings.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
    if (rings.length) found.push([rings[0]!, ...rings.slice(1).filter((hole) => Math.abs(signedArea(hole)) > 1)]);
  }
  return found;
}

const clamp = (v: number, most: number): number => Math.max(0, Math.min(most, v));

/** Calls `each` for every cell of a raster whose middle lies in an area. */
export function fillCells(rings: Rings, across: number, down: number, each: (cell: number) => void): void {
  const [, , near, far] = boxOf(rings[0]!);
  for (let row = clamp(Math.ceil(near / CELL - .5), down); row < down && (row + .5) * CELL <= far; row++) {
    const z = (row + .5) * CELL, cuts: number[] = [];
    for (const ring of rings) ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      if (a[1] > z !== b[1] > z) cuts.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    });
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2)
      for (let c = clamp(Math.ceil(cuts[k]! / CELL - .5), across), end = clamp(Math.ceil(cuts[k + 1]! / CELL - .5), across); c < end; c++) each(row * across + c);
  }
}

export function fillGaps(world: GapWorld): Gaps {
  const across = Math.ceil(world.width / CELL), down = Math.ceil(world.depth / CELL), cells = new Uint8Array(across * down);
  const lay = (rings: Rings, bit: number): void => fillCells(rings, across, down, (cell) => { cells[cell]! |= bit; });
  // A line as wide as given: every cell nearer than that to it.
  const sweep = (line: readonly Point2[], reach: number, each: (cell: number) => void): void => {
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]!, b = line[i + 1]!, [l, r, n, f] = boxOf([a, b]), dx = b[0] - a[0], dz = b[1] - a[1], square = dx * dx + dz * dz || 1;
      for (let row = clamp(Math.floor((n - reach) / CELL), down); row < down && row * CELL < f + reach; row++)
        for (let c = clamp(Math.floor((l - reach) / CELL), across); c < across && c * CELL < r + reach; c++) {
          const x = (c + .5) * CELL, z = (row + .5) * CELL, along = ((x - a[0]) * dx + (z - a[1]) * dz) / square, t = clamp(along, 1);
          // The ends stay straight.
          if ((i === 0 && along < 0) || (i + 2 === line.length && along > 1)) continue;
          if (Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < reach) each(row * across + c);
        }
    }
  };
  const draw = (line: readonly Point2[], reach: number, bit: number): void => sweep(line, reach, (cell) => { cells[cell]! |= bit; });
  for (const [all, bit] of [[world.driven, DRIVEN], [world.raised, RAISED], [world.houses, HOUSE], [world.water, WATER]] as const) for (const rings of all) lay(rings, bit);
  for (const { line, half, walk } of world.lanes) {
    if (walk) draw(line, half + walk, WALK);
    draw(line, half, LANE);
  }
  // Bridges carry the lane over water.
  for (let i = 0; i < cells.length; i++) if (cells[i]! & LANE && cells[i]! & WATER) cells[i]! &= ~WATER;
  const lane = (cell: number): boolean => !!(cell & LANE) && !(cell & (SURVEYED | WATER)), third = 3 / CELL;
  const toRoad = distances(cells, across, (cell) => !!(cell & DRIVEN) && !(cell & RAISED) || lane(cell)), toLane = distances(cells, across, lane);
  const wide = Uint8Array.from(toRoad, (d) => +(d > CLOSE * third)), toOpen = distances(wide, across, (open) => !!open);
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]!;
    // A lane may pass under a house.
    if (lane(cell)) cells[i]! |= ROAD_FILL;
    if (lane(cell) || cell & TAKEN) continue;
    if (toLane[i]! <= CLOSE * third && toOpen[i]! > CLOSE * third) cells[i]! |= ROAD_FILL;
    else if (cell & WALK) cells[i]! |= WALK_FILL;
  }
  const at = (c: number, r: number): number => c < 0 || r < 0 || c >= across || r >= down ? 0 : cells[r * across + c]!;
  // The map's pavement in front of the surveyed one lies past the real kerb: that is road, but where a tree stands.
  const planted = new Set(world.trees.map(([x, z]) => Math.floor(z / CELL) * across + Math.floor(x / CELL)));
  const stones = lineIndex(world.kerbs, 12), beforeKerb = (cell: number): boolean => {
    const p: Point2 = [(cell % across + .5) * CELL, (Math.floor(cell / across) + .5) * CELL], near = stones.near(p, 3);
    if (!near) return false;
    const a = world.kerbs[near.line]![near.segment]!, b = world.kerbs[near.line]![near.segment + 1]!;
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0;
  };
  for (const { cells: piece, sides } of piecesOf((c, r) => !!(at(c, r) & WALK_FILL), across, down)) {
    const beside = (bit: number): number => sides.filter(([c, r, side]) => at(c + STEPS[side]![0], r + STEPS[side]![1]) & bit).length / sides.length;
    const before = beside(RAISED) > .3 && beside(DRIVEN | ROAD_FILL) > .25 || piece.filter(beforeKerb).length > piece.length / 2;
    if (before && !piece.some((i) => planted.has(i))) for (const i of piece) cells[i]! ^= WALK_FILL | ROAD_FILL;
  }
  // Each piece reaches a little under what lies over it, so no slit shows.
  const spread = (fill: number, over: number, of = cells): Rings[] => {
    const near = distances(of, across, (cell) => !!(cell & fill));
    return outlines((c, r) => { const i = r * across + c, cell = cells[i]!; return !!(of[i]! & fill) || !!(cell & over) && !(cell & WATER) && near[i]! <= UNDER * 3; }, across, down);
  };
  const road = spread(ROAD_FILL, SURVEYED | HOUSE), walk = spread(WALK_FILL, SURVEYED | HOUSE | ROAD_FILL), kerbs: Point2[][] = [];
  for (const rings of road) for (const ring of rings) {
    // The pavement lies outside: walk the ring with its inside on the left of the positive normal.
    const hole = ring !== rings[0], points = signedArea(ring) > 0 !== hole ? [...ring].reverse() : ring;
    let run: Point2[] = [];
    const end = (): void => { if (run.length > 2) kerbs.push(run); run = []; };
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!, b = points[(i + 1) % points.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.round(length));
      for (let k = 0; k < steps; k++) {
        const x = a[0] + (b[0] - a[0]) * (k + .5) / steps, z = a[1] + (b[1] - a[1]) * (k + .5) / steps, out = .8 / (length || 1);
        if (at(Math.floor((x - (b[1] - a[1]) * out) / CELL), Math.floor((z + (b[0] - a[0]) * out) / CELL)) & WALK_FILL) run.push(...(k === 0 && run.length ? [a] : []), [x, z]);
        else end();
      }
    }
    end();
  }
  // Setts and pavers reach to the kerb beside their lane, and end where an asphalt lane crosses.
  const stretches = world.paved ?? [], paved = [...new Set(stretches.map(({ material }) => material))].flatMap((material) => {
    if (material === "asphalt") return [];
    const stone = new Uint8Array(cells.length);
    for (const lane of stretches) if (lane.material === material) sweep(lane.line, lane.half + CLOSE, (cell) => { if (cells[cell]! & ROAD_FILL) stone[cell] = 1; });
    for (const lane of stretches) if (lane.material === "asphalt") sweep(lane.line, lane.half, (cell) => { stone[cell] = 0; });
    return spread(1, SURVEYED | HOUSE, stone).map((rings) => ({ rings, material }));
  });
  const toEdge = distances(cells, across, (cell) => !(cell & ROAD_FILL) && !(cell & DRIVEN && !(cell & RAISED)));
  return { road, walk, paved, kerbs, inRoad: ([x, z], deep) => {
    const c = Math.floor(x / CELL), r = Math.floor(z / CELL);
    return c >= 0 && r >= 0 && c < across && r < down && toEdge[r * across + c]! > deep * third;
  } };
}
