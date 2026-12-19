// Polygon-contained fixture placement for the Pompeii food-trade interiors (layout layer: zero three.js).
// A fixture is either placed whole inside its P-LOD room or reported: nothing is dropped or shrunk without a FitRecord.
import { clipRing, ringArea } from "../../../shared/layout/index.ts";
import type { MapBox as Rect } from "./city-map-buildings.ts";
import type { HouseRoom } from "./ancient-house-plan.ts";
import { boxOf } from "./city-map-plane.ts";

export interface RoomPlacement {
  readonly x: number;
  readonly z: number;
  readonly hw: number;
  readonly hd: number;
}

export type FitFixture = "dolia" | "counter" | "mills" | "oven" | "rack" | "counter-taberna" | "lararium";

/** One fixture group in one room: `placed` of `wanted` units drawn at `scale` of true size. */
export interface FitRecord {
  readonly plan: string;
  readonly room: string;
  readonly fixture: FitFixture;
  readonly attested: boolean;
  readonly wanted: number;
  readonly placed: number;
  readonly scale: number;
  readonly roomW: number;
  readonly roomD: number;
}

export type FitReport = (r: Omit<FitRecord, "plan">) => void;

/** Reports one fixture group; `report` is optional so draw functions stay usable without a collector. */
export function reportFit(
  report: FitReport | undefined, room: HouseRoom, fixture: FitFixture, attested: boolean,
  wanted: number, placed: number, scale: number,
): void {
  if (!report) return;
  const [l, r, n, f] = boxOf(room.ring);
  report({ room: room.id, fixture, attested, wanted, placed, scale, roomW: +(r - l).toFixed(2), roomD: +(f - n).toFixed(2) });
}

const PAD = 0.035;
const DENSE = 24;

/** True when `box` ([minX, maxX, minZ, maxZ]) lies wholly inside the room ring and clear of its holes. */
function inside(room: HouseRoom, box: Rect): boolean {
  const want = (box[1] - box[0]) * (box[3] - box[2]);
  return Math.abs(ringArea(clipRing(room.ring, box))) > want - 1e-4
    && !room.holes?.some((h) => ringArea(clipRing(h, box)) > 1e-4);
}

/** True when a rectangle of half-sizes `hw` x `hd` centred on (x, z) lies wholly inside the room. */
export function fitsAt(room: HouseRoom, x: number, z: number, hw: number, hd: number): boolean {
  return inside(room, [x - hw, x + hw, z - hd, z + hd]);
}

/** Arm rectangle of a composite fixture, relative to the composite's minimum corner. */
export interface FitArm { readonly dx: number; readonly dz: number; readonly w: number; readonly d: number }

/**
 * Finds a corner for a composite fixture of overall size `w` x `d` whose every arm lies inside the room.
 * Tries the preferred fractions first, then a dense scan ordered by distance to the first preference.
 * `skin` grows every arm on all sides so rims, facades and trim stay inside the room too.
 */
export function fitArms(
  room: HouseRoom, w: number, d: number, arms: readonly FitArm[],
  xFracs: readonly number[] = [0.5, 0.25, 0.75, 0.1, 0.9], zFracs: readonly number[] = [0.2, 0.5, 0.8, 0.08, 0.92, 0.35, 0.65],
  skin = 0,
): { x0: number; z0: number } | undefined {
  const [l, r, n, f] = boxOf(room.ring);
  const spanX = r - l - w, spanZ = f - n - d;
  if (spanX < -1e-6 || spanZ < -1e-6) return undefined;
  const ok = (x0: number, z0: number): boolean =>
    arms.every((a) => inside(room, [x0 + a.dx - skin, x0 + a.dx + a.w + skin, z0 + a.dz - skin, z0 + a.dz + a.d + skin]));
  const at = (i: number, j: number): [number, number] => [l + spanX * i, n + spanZ * j];
  for (const j of zFracs) for (const i of xFracs) {
    const [x0, z0] = at(i, j);
    if (ok(x0, z0)) return { x0, z0 };
  }
  const pi = xFracs[0] ?? 0.5, pj = zFracs[0] ?? 0.5;
  const grid: [number, number][] = [];
  for (let a = 0; a <= DENSE; a++) for (let b = 0; b <= DENSE; b++) grid.push([a / DENSE, b / DENSE]);
  grid.sort((p, q) => Math.hypot(p[0] - pi, p[1] - pj) - Math.hypot(q[0] - pi, q[1] - pj));
  for (const [i, j] of grid) {
    const [x0, z0] = at(i, j);
    if (ok(x0, z0)) return { x0, z0 };
  }
  return undefined;
}

/** A single rectangle of half-sizes `hw` x `hd` inside the room, centred on the returned point. */
export function fitRoomRect(
  room: HouseRoom, hw: number, hd: number,
  xFracs?: readonly number[], zFracs?: readonly number[],
): RoomPlacement | undefined {
  const pw = hw + PAD, pd = hd + PAD;
  const hit = fitArms(room, 2 * pw, 2 * pd, [{ dx: 0, dz: 0, w: 2 * pw, d: 2 * pd }], xFracs, zFracs);
  return hit && { x: hit.x0 + pw, z: hit.z0 + pd, hw, hd };
}

// Attested fixtures that are placed in full but drawn smaller than life size. Nothing is dropped: every count matches
// the record. Each entry gives the draw scale, the room size and the real limit. The test fails when an attested fixture
// falls short without an entry here, or when an entry is no longer short.
export const POMPEII_FIT_NOTES: Readonly<Record<string, string>> = {
  "r1-i3-p27/h/oven": "1 of 1 oven at scale 0.86, turned a quarter turn; room 5.88 x 10.45 m, the full pad fits in no orientation and 0.86 is the largest turned fit",
  "r1-i8-p7/1/mills": "2 of 2 mills at scale 0.72; room 3.65 x 5.84 m, the oven stays full size and the mill pair shares the rest with 0.62 m oven clearance, so it shrinks",
  "r6-i5-p15/3/mills": "2 of 2 mills at scale 0.85; room 5.31 x 9.54 m, the oven is turned to stay full size and the mill pair shares the rest of the room",
  "r6-i6-p4/3/mills": "2 of 2 mills at scale 0.85; room 5.26 x 6.71 m, the mill pair shares the room with the oven block and its 0.62 m clearance",
  "r9-i7-p24/front/counter": "1 of 1 L counter at scale 0.84; room 4.62 x 4.42 m, the largest L that keeps its arms and trim inside the room polygon",
  "r9-i7-p24/front/dolia": "6 of 6 dolia at scale 0.84; room 4.62 x 4.42 m, the jars follow the scaled counter",
};
