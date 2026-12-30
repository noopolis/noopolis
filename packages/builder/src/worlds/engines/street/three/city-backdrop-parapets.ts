// Balconies behind a parapet, as a street photo shows them (layout/surveyed-fronts.ts Parapet): one long front over the
// window columns it spans, straight or swung out in a curve, and in one piece round a corner of short walls.
import type { MapBuilding } from "../layout/city-map-data.ts";
import { hasPart, Parapet, type FrontGrid } from "../layout/surveyed-fronts.ts";
import type { DressedShell } from "./city-backdrop-porteno.ts";
import { columns } from "./city-backdrop-front-frame.ts";
import { rgb, wallLight, type BackdropSink } from "./city-backdrop-sink.ts";
import type { WallShell } from "./city-backdrop-wall-pieces.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

type Hung = NonNullable<MapBuilding["balconies"]>[number];
// A middle tone takes the colour of its house, a light one and a red one stay (shared/three/house-color-chunks.ts).
const TONES = [[Parapet.white, rgb("#e6e4de")], [Parapet.red, rgb("#a8452f")], [Parapet.plaster, rgb("#b9b6ad")]] as const;
const CAP = rgb("#d8d0bf"), DEPTH = 0.4, HEIGHT = 0.42, STEP = 0.35;

export const hasParapet = (floors: number): boolean => floors >= Parapet.plaster;

interface Spot { x: number; z: number; nx: number; nz: number }
interface Run { edge: number; toEnd: boolean; fromStart: boolean; floors: number; spots: Spot[] }

/** The runs of neighbouring columns with a balcony along one wall, as spots on it with the way out of it. */
function runsOn(shell: DressedShell & Partial<WallShell>, wall: ExposedEdge, { edge, columns: on, floors }: Hung): Run[] {
  const { bay, count } = columns(shell, wall), ux = (wall.b[0] - wall.a[0]) / wall.length, uz = (wall.b[1] - wall.a[1]) / wall.length, runs: Run[] = [];
  for (let c = 0; c < count; c++) {
    if (!(on >> c & 1)) continue;
    const first = c;
    while (c + 1 < count && on >> (c + 1) & 1) c++;
    const s0 = first * bay, length = (c + 1 - first) * bay, steps = Math.max(1, Math.ceil(length / STEP));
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

export function drawParapets(sink: BackdropSink, shell: DressedShell & Partial<WallShell>, exposed: readonly ExposedEdge[], hung: readonly Hung[], { ground, storey }: Pick<FrontGrid, "ground" | "storey">,
  under: number | ((front: ExposedEdge) => number)): void {
  const walls = new Map(exposed.map((e) => [e.index, e]));
  const runs = hung.flatMap((h) => { const wall = walls.get(h.edge); return wall && hasParapet(h.floors) ? runsOn(shell, wall, h) : []; });
  for (const { edge, floors, spots } of joined(runs, shell.building.rings[0]?.length ?? 0)) {
    const eave = typeof under === "number" ? under : under(walls.get(edge)!), tone = TONES.find(([bit]) => hasPart(floors, bit))?.[1] ?? TONES[2][1];
    const last = spots.length - 1, reach = spots.map((_, i) => DEPTH * (hasPart(floors, Parapet.round) ? 1.6 * Math.sqrt(Math.sin(Math.PI * i / last)) : 1));
    const line = spots.map(({ x, z, nx, nz }, i) => [x + nx * reach[i]!, z + nz * reach[i]!] as const);
    // A straight one has two sides; a curve starts and ends on the wall.
    const foot = hasPart(floors, Parapet.round) ? spots : [spots[0]!, ...spots, spots[last]!];
    if (foot !== spots) { line.unshift([spots[0]!.x, spots[0]!.z]); line.push([spots[last]!.x, spots[last]!.z]); }
    for (let n = 0, y = shell.floor + ground; y + storey < eave - 0.2 && n < 8; y += storey, n++) {
      if (!(floors >> n & 1)) continue;
      const lo = y - 0.08, hi = y + HEIGHT;
      for (let i = 0; i + 1 < line.length; i++) {
        const [px, pz] = line[i]!, [rx, rz] = line[i + 1]!, a = foot[i]!, b = foot[i + 1]!, length = Math.hypot(rx - px, rz - pz);
        if (length < 1e-3) continue;
        const light = wallLight((rz - pz) / length, (px - rx) / length);
        sink.quad([px, lo, pz], [rx, lo, rz], [rx, hi, rz], [px, hi, pz], tone, light);
        sink.quad([px, hi, pz], [rx, hi, rz], [rx, hi + 0.04, rz], [px, hi + 0.04, pz], CAP, light);
        sink.quad([rx, hi, rz], [px, hi, pz], [px, lo, pz], [rx, lo, rz], tone, light * 0.6);
        sink.quad([b.x, lo, b.z], [a.x, lo, a.z], [px, lo, pz], [rx, lo, rz], CAP, 0.62);
        sink.quad([a.x, y + 0.03, a.z], [b.x, y + 0.03, b.z], [rx, y + 0.03, rz], [px, y + 0.03, pz], CAP, 0.9);
      }
    }
  }
}
