// Balconies where a street photo shows them (layout/surveyed-fronts.ts Rail), over the window columns they span: behind
// iron bars, a parapet or glass, straight or swung out in a curve, and in one piece round a corner of short walls.
import type { MapBuilding } from "../layout/city-map-data.ts";
import { hasPart, Rail, type FrontGrid } from "../layout/surveyed-fronts.ts";
import type { DressedShell } from "./city-backdrop-porteno.ts";
import { columns } from "./city-backdrop-front-frame.ts";
import { rgb, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import type { WallShell } from "./city-backdrop-wall-pieces.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

type Hung = NonNullable<MapBuilding["balconies"]>[number];
// A middle tone takes the colour of its house; a light, a red and a dark one stay (shared/three/house-color-chunks.ts).
const TONES = [[Rail.white, rgb("#e6e4de")], [Rail.red, rgb("#a8452f")], [Rail.glass, rgb("#a3bfcc")], [Rail.plaster, rgb("#b9b6ad")]] as const;
const SLAB = rgb("#d8d0bf"), IRON = rgb("#202223"), DEPTH = 0.4, FLUSH = 0.03, HEIGHT = 0.42, STEP = 0.35, END = 0.1;
/** Iron bars, 28 cm from one to the next. */
const BAR = 0.018, BAR_STEP = 0.117;

interface Spot { x: number; z: number; nx: number; nz: number }
interface Run { edge: number; toEnd: boolean; fromStart: boolean; floors: number; spots: Spot[] }

/** The runs of neighbouring columns with a balcony along one wall, as spots on it with the way out of it. */
function runsOn(shell: DressedShell & Partial<WallShell>, wall: ExposedEdge, { edge, columns: on, floors }: Hung): Run[] {
  const { bay, count } = columns(shell, wall), ux = (wall.b[0] - wall.a[0]) / wall.length, uz = (wall.b[1] - wall.a[1]) / wall.length, runs: Run[] = [];
  for (let c = 0; c < count; c++) {
    if (!(on >> c & 1)) continue;
    const first = c;
    while (c + 1 < count && on >> (c + 1) & 1) c++;
    // It ends beside its outer windows, but goes on round a corner.
    const s0 = (first + (first ? END : 0)) * bay, length = (c + 1 - (c < count - 1 ? END : 0)) * bay - s0, steps = Math.max(1, Math.ceil(length / STEP));
    runs.push({ edge, fromStart: first === 0, toEnd: c === count - 1, floors, spots: Array.from({ length: steps + 1 }, (_, i) => {
      const s = s0 + length * i / steps;
      return { x: wall.a[0] + ux * s, z: wall.a[1] + uz * s, nx: uz, nz: -ux };
    }) });
  }
  return runs;
}

/** Joins the runs that meet at a corner: the spot they share looks out between the two walls. */
function joined(runs: readonly Run[], edges: number): Run[] {
  const after = (a: Run): Run | undefined => a.toEnd ? runs.find((b) => b !== a && b.fromStart && b.floors === a.floors && b.edge === (a.edge + 1) % edges) : undefined;
  const followers = new Set(runs.map(after));
  return runs.filter((run) => !followers.has(run)).map((run) => {
    const spots = [...run.spots];
    for (let next = after(run); next; next = after(next)) {
      const corner = spots.pop()!, [start, ...rest] = next.spots, nx = corner.nx + start!.nx, nz = corner.nz + start!.nz, size = Math.hypot(nx, nz) || 1;
      spots.push({ ...corner, nx: nx / size, nz: nz / size }, ...rest);
    }
    return { ...run, spots };
  });
}

type Flat = readonly [number, number];

/** What closes a balcony between two points of its edge, over its floor at `y`. */
function rail(sink: BackdropSink, floors: number, [px, pz]: Flat, [rx, rz]: Flat, y: number, light: number): void {
  const upright = (ax: number, az: number, bx: number, bz: number, lo: number, hi: number, color: Rgb): void => {
    sink.quad([ax, lo, az], [bx, lo, bz], [bx, hi, bz], [ax, hi, az], color, light);
    sink.quad([bx, lo, bz], [ax, lo, az], [ax, hi, az], [bx, hi, bz], color, light * 0.6);
  };
  const tone = TONES.find(([bit]) => hasPart(floors, bit))?.[1], glass = hasPart(floors, Rail.glass);
  if (tone) {
    upright(px, pz, rx, rz, y - (glass ? 0 : 0.08), y + HEIGHT, tone);
    return upright(px, pz, rx, rz, y + HEIGHT, y + HEIGHT + 0.03, glass ? IRON : SLAB);
  }
  const length = Math.hypot(rx - px, rz - pz), bars = Math.max(1, Math.round(length / BAR_STEP)), wide = BAR / length;
  for (let i = 0; i < bars; i++) {
    const t = (i + 0.5) / bars, x = px + (rx - px) * t, z = pz + (rz - pz) * t;
    upright(x, z, x + (rx - px) * wide, z + (rz - pz) * wide, y + 0.04, y + HEIGHT, IRON);
  }
  for (const lo of [y + 0.04, y + HEIGHT]) upright(px, pz, rx, rz, lo, lo + 0.022, IRON);
}

export function drawHungBalconies(sink: BackdropSink, shell: DressedShell & Partial<WallShell>, exposed: readonly ExposedEdge[], hung: readonly Hung[], { ground, storey }: Pick<FrontGrid, "ground" | "storey">,
  under: number | ((front: ExposedEdge) => number)): void {
  const walls = new Map(exposed.map((e) => [e.index, e]));
  const runs = hung.flatMap((h) => { const wall = walls.get(h.edge); return wall ? runsOn(shell, wall, h) : []; });
  for (const { edge, floors, spots } of joined(runs, shell.building.rings[0]?.length ?? 0)) {
    const eave = typeof under === "number" ? under : under(walls.get(edge)!), round = hasPart(floors, Rail.round), flush = hasPart(floors, Rail.flush);
    const last = spots.length - 1, depth = flush ? FLUSH : DEPTH, reach = spots.map((_, i) => depth * (round ? 1.6 * Math.sqrt(Math.sin(Math.PI * i / last)) : 1));
    const line: Flat[] = spots.map(({ x, z, nx, nz }, i) => [x + nx * reach[i]!, z + nz * reach[i]!]);
    // A straight one has two sides; a curve starts and ends on the wall.
    const foot = round || flush ? spots : [spots[0]!, ...spots, spots[last]!];
    if (foot !== spots) { line.unshift([spots[0]!.x, spots[0]!.z]); line.push([spots[last]!.x, spots[last]!.z]); }
    for (let n = 0, y = shell.floor + ground; y + storey < eave + 0.3 && n < 8; y += storey, n++) {
      if (!(floors >> n & 1)) continue;
      for (let i = 0; i + 1 < line.length; i++) {
        const p = line[i]!, r = line[i + 1]!, a = foot[i]!, b = foot[i + 1]!, length = Math.hypot(r[0] - p[0], r[1] - p[1]);
        if (length < 1e-3) continue;
        const light = wallLight((r[1] - p[1]) / length, (p[0] - r[0]) / length);
        rail(sink, floors, p, r, y + 0.03, light);
        if (flush) continue;
        sink.quad([p[0], y - 0.07, p[1]], [r[0], y - 0.07, r[1]], [r[0], y + 0.03, r[1]], [p[0], y + 0.03, p[1]], SLAB, light);
        sink.quad([b.x, y - 0.07, b.z], [a.x, y - 0.07, a.z], [p[0], y - 0.07, p[1]], [r[0], y - 0.07, r[1]], SLAB, 0.62);
        sink.quad([a.x, y + 0.03, a.z], [b.x, y + 0.03, b.z], [r[0], y + 0.03, r[1]], [p[0], y + 0.03, p[1]], SLAB, 0.9);
      }
    }
  }
}
