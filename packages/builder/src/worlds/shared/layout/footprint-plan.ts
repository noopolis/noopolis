// The floors of a building on a real footprint: how many storeys its height holds, how the place's rooms spread
// over them, and the stack's shared hall, stairs and interior scale. Pure geometry; floors are drawn by
// footprint-floor.ts from what this fixes.
import { keyhole, lineInside, orientedBox, ringArea } from "./footprint-geometry.ts";
import type { Point2 } from "./footprint-geometry.ts";
import { nominalRoom } from "./city-interiors.ts";
import type { FootprintLayout, PlaceFrame } from "./place-frame.ts";

// About 1.3 units a storey, the ground floor a fifth taller; a hall wide enough for the stairs and a passer-by.
export const STOREY = 1.3;
const GROUND = 1.2, HALL = 1.8, STAIR_SCALE = .88, DOOR_CLEAR = .3, HALL_STOREY = 1.6 * STOREY;

export interface FootprintInput<R> {
  // The footprint in the world (outer ring counter-clockwise, then courtyards) and where its street door is.
  rings: readonly (readonly Point2[])[];
  door: Point2;
  base: number;
  eave: number;
  kind: string;
  // The place's own floors, bottom first.
  floors: readonly (readonly R[])[];
  // A room of an upper floor the place leaves free: its floor and its place on that floor.
  spare(floor: number, slot: number): R;
  // How many storeys to stack instead of as many as the height holds (one for a church's tall nave), and one row
  // of rooms or two instead of what fits the furniture best.
  storeys?: number;
  rows?: 1 | 2;
}

/** How many storeys a building holds from its floor to its eave. */
export const storeysOf = (base: number, eave: number): number =>
  Math.max(1, Math.round(Math.max(STOREY, eave - base) / STOREY - (GROUND - 1)));

// The longest run of a line across the plan (z constant) inside the footprint.
function run(ring: readonly Point2[], z: number): [number, number] {
  let best: [number, number] = [0, 0];
  for (const span of lineInside(ring, 1, z)) if (span[1] - span[0] > best[1] - best[0]) best = span;
  return best;
}

/** The frame, storeys and room spread of a footprint. Rooms keep their order; a floor too small for its rooms
 * passes the rest up, and the storeys the place leaves free get spare rooms. */
export function planFootprint<R extends { people: readonly unknown[] }>(input: FootprintInput<R>): { frame: PlaceFrame; floors: R[][] } {
  const outer = input.rings[0] ?? [];
  const { u, v, lo, hi } = orientedBox(outer);
  const mid: Point2 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const origin: Point2 = [u[0] * mid[0] + v[0] * mid[1], u[1] * mid[0] + v[1] * mid[1]];
  let yaw = Math.atan2(u[1], u[0]);
  const local = ([x, z]: Point2): Point2 => {
    const c = Math.cos(yaw), s = Math.sin(yaw), dx = x - origin[0], dz = z - origin[1];
    return [c * dx + s * dz, -s * dx + c * dz];
  };
  // The street door stands at the -x end, so the stairs climb at the far end of the hall.
  if (local(input.door)[0] > 0) yaw += Math.PI;
  const ring = keyhole(input.rings.map((r) => r.map(local))), rings = [ring], door = local(input.door);
  const length = hi[0] - lo[0], width = hi[1] - lo[1];

  const height = Math.max(STOREY, input.eave - input.base);
  const storeys = input.storeys ?? storeysOf(input.base, input.eave);
  const [rw, rd] = nominalRoom(input.kind);
  const fill = Math.sqrt(Math.min(1, ringArea(ring) / Math.max(1e-6, length * width)));
  const fit = (count: number, rows: number): number =>
    Math.min(width * fill / (rows * rd + HALL), length * fill / (Math.ceil(count / rows) * rw));
  const cap = height / (storeys + GROUND - 1) / 2.3;
  const scaleOf = (count: number): number => Math.min(cap, Math.max(fit(count, 1), count >= 2 ? fit(count, 2) : 0));
  const most = Math.max(1, ...input.floors.map((rooms) => rooms.length));
  const need = (count: number): number => input.floors.reduce((sum, rooms) => sum + Math.max(1, Math.ceil(rooms.length / count)), 0);
  // As many rooms a floor as fit without shrinking the furniture much, then fewer floors if the height runs out.
  let perFloor = most;
  while (perFloor > 1 && scaleOf(perFloor) < .85 * scaleOf(1)) perFloor--;
  while (perFloor < most && need(perFloor) > storeys) perFloor++;
  const floors: R[][] = [];
  for (const rooms of input.floors) {
    if (!rooms.length) floors.push([]);
    for (let i = 0; i < rooms.length; i += perFloor) floors.push(rooms.slice(i, i + perFloor));
  }
  for (let floor = floors.length; floor < storeys; floor++)
    floors.push(Array.from({ length: Math.min(2, perFloor) }, (_, slot) => input.spare(floor, slot)));

  const story = height / (floors.length + GROUND - 1);
  const levels = [input.base];
  for (let i = 0; i < floors.length; i++) levels.push(input.base + story * (i ? GROUND + i : GROUND));
  const busiest = Math.max(1, ...floors.map((rooms) => rooms.length));
  const rows: 1 | 2 = input.rows ?? (busiest >= 2 && fit(busiest, 2) > fit(busiest, 1) * 1.05 ? 2 : 1);
  // A floor of set storeys may stand far taller than a storey (a nave); its furniture keeps about a storey's size.
  const scale = Math.min(Math.min(story, input.storeys ? HALL_STOREY : Infinity) / 2.3, fit(busiest, rows));
  const hallWidth = HALL * scale, side = door[1] < 0 ? -1 : 1;
  // The hall line: along the middle for two rows, else along the door's side, moved in until it runs the length.
  const start = rows === 2 ? 0 : side * (width / 2 - hallWidth / 2);
  const offsets = Array.from({ length: 13 }, (_, i) => rows === 2 ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * width * .03 : -side * i * width * .03);
  const longest = Math.max(...offsets.map((offset) => { const [a, b] = run(ring, start + offset); return b - a; }));
  const offset = offsets.find((candidate) => { const [a, b] = run(ring, start + candidate); return b - a >= longest * .8; }) ?? 0;
  // The walk in from the street door crosses to the hall line; a door right on that line would make a step too short
  // for the walk network to keep, so the line stands a little off it.
  const lined = start + offset, moved = door[1] + (door[1] > 0 ? -DOOR_CLEAR : DOOR_CLEAR);
  const runLength = (z: number): number => { const [a, b] = run(ring, z); return b - a; };
  const hallZ = Math.abs(lined - door[1]) < DOOR_CLEAR && runLength(moved) >= runLength(lined) * .8 ? moved : lined, hallRun = run(ring, hallZ);
  const layout: FootprintLayout = {
    scale, room: [rw, rd], rows, hall: [hallZ - hallWidth / 2, hallZ + hallWidth / 2], hallRun,
    stairX: hallRun[1] - 1.1 * STAIR_SCALE * scale,
  };
  return { frame: { x: origin[0], z: origin[1], yaw, rings, levels, layout }, floors };
}
