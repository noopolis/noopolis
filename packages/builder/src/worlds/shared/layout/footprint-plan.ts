// The floors of a building on a real footprint: how many storeys its height holds, how the place's rooms spread
// over them, and the stack's shared hall, stairs and interior scale. Pure geometry; floors are drawn by
// footprint-floor.ts from what this fixes.
import { finishSteps, type Steps, type WorkSteps } from "../../core/index.ts";
import { keyhole, lineInside, orientedBox } from "./footprint-geometry.ts";
import type { Point2 } from "./footprint-geometry.ts";
import { nominalRoom } from "./city-interiors.ts";
import { bandsOf, fitFloor, NARROW, prepareFloorGrid } from "./footprint-cells.ts";
import { partsIn } from "./footprint-parts.ts";
import type { PlanRoom } from "./interior-types.ts";
import type { FloorFixtures, FootprintLayout, OpenWell, PlaceFrame } from "./place-frame.ts";
import type { VerticalLink } from "./vertical-links.ts";
import { STAIR_RUN } from "./stairwell.ts";
import { interiorKitVersion } from "./interior-kit.ts";

// About 1.45 units a storey (3.5 m), the ground floor a quarter taller: room over the heads of people at the street's
// scale and over the tallest furniture. A hall wide enough for the stairs and a passer-by, in interior metres.
export const STOREY = 1.45, GROUND = 1.25;
const HALL = 1.5, DOOR_CLEAR = .3;

export interface FootprintInput<R> {
  // The footprint in the world (outer ring counter-clockwise, then courtyards) and where its street door is.
  rings: readonly (readonly Point2[])[];
  door: Point2;
  base: number;
  eave: number;
  kind: string;
  // World units per interior metre the rooms are planned at: the street's scale.
  scale: number;
  // World units per interior metre of the furniture and people inside, when they draw smaller than the plan.
  body?: number;
  // The place's own floors, bottom first.
  floors: readonly (readonly R[])[];
  // A room the place leaves free: its floor and its place on that floor.
  spare(floor: number, slot: number): R;
  // How many storeys to stack instead of as many as the height holds (one for a church's tall nave), one row of rooms
  // or two instead of what the width holds, and whether to fill each floor with spare rooms (false: the place's rooms
  // share each floor between them, as a station's concourse does).
  storeys?: number;
  rows?: 1 | 2;
  fill?: boolean;
  // The plan's x axis in the world instead of the footprint's long side, and a hall of its own width (in units) along
  // the line through a world point instead of a corridor: a landmark whose great hall (a nave, a Burgerzaal) is the
  // spine its rooms open from.
  axis?: Point2;
  hall?: { width: number; through: Point2 };
  // What its floors hold besides their rooms (a station's platforms, a church's pews and organ), once they are planned.
  fixtures?: (frame: PlaceFrame, floors: R[][]) => FloorFixtures[];
  // Explicit floor elevations (base of each floor, plus top of top floor), per-floor ceilings, lifts and guest floor.
  levels?: readonly number[] | undefined;
  ceilings?: readonly number[] | undefined;
  lifts?: readonly VerticalLink[] | undefined;
  guestFloor?: number | undefined;
  // Halls open through several storeys, centred on a world point, half their length along the plan's x axis and half
  // their width across it; and a name for each floor.
  wells?: readonly (Omit<OpenWell, "rect"> & { centre: Point2; half: Point2 })[] | undefined;
  levelNames?: readonly string[] | undefined;
  // Floors whose rooms share one open space, with no walls between them.
  openFloors?: readonly number[] | undefined;
  // When true, suppresses generic cutaway outer wall stubs (used by landmarks drawing their own doorway-split walls).
  noStubs?: boolean | undefined;
  // The middle of each window column on its outer walls, in the world, so someone at a window stands at one.
  windows?: readonly Point2[] | undefined;
  // Stretches of the outline shared with the next flat, in the world: walls with no window in them.
  stairHall?: readonly Point2[] | undefined;
  party?: readonly (readonly [Point2, Point2])[] | undefined;
}

// What a frame keeps of its input as given: authored levels, ceilings, lifts, the guests' floor, wells, floor names and
// party walls.
const framed = <R>(input: FootprintInput<R>, { local }: Footing): Partial<PlaceFrame> => ({
  ...(input.levels && { customLevels: true }),
  ...(input.ceilings && { ceilings: input.ceilings }),
  ...(input.lifts?.length && { lifts: input.lifts }),
  ...(input.guestFloor !== undefined && { guestFloor: input.guestFloor }),
  ...(input.windows?.length && { windows: input.windows.map(local) }),
  ...(input.wells?.length && { wells: input.wells.map(({ centre, half: [hx, hz], ...well }): OpenWell => {
    const [x, z] = local(centre);
    return { ...well, rect: [x - hx, x + hx, z - hz, z + hz] };
  }) }),
  ...(input.levelNames && { levelNames: input.levelNames }),
  ...(input.openFloors?.length && { openFloors: input.openFloors }),
  ...(input.noStubs && { noStubs: true }),
  ...(input.stairHall && { stairHall: input.stairHall.map(local) }),
  ...(input.party?.length && { party: input.party.map(([a, b]): [Point2, Point2] => [local(a), local(b)]) }),
});

// What fixes a footprint's grid: its outline, door, height, kind and scale, and a landmark's axis and hall.
export type FootprintShape = Pick<FootprintInput<unknown>, "rings" | "door" | "base" | "eave" | "kind" | "scale" | "body" | "storeys" | "rows" | "axis"
  | "hall" | "stairHall">;

/** How many storeys a building holds from its floor to its eave. */
export const storeysOf = (base: number, eave: number): number =>
  Math.max(1, Math.round(Math.max(STOREY, eave - base) / STOREY - (GROUND - 1)));

// The longest run of a line across the plan (z constant) inside the footprint.
function run(ring: readonly Point2[], z: number): [number, number] {
  let best: [number, number] = [0, 0];
  for (const span of lineInside(ring, 1, z)) if (span[1] - span[0] > best[1] - best[0]) best = span;
  return best;
}

/** The base of each of `count` storeys from `base` to `eave`, the ground floor a quarter taller, then the eave. */
export function storeyLevels(base: number, eave: number, count: number): number[] {
  const story = Math.max(STOREY, eave - base) / (count + GROUND - 1);
  return Array.from({ length: count + 1 }, (_, i) => base + story * (i ? GROUND + i - 1 : 0));
}

interface Footing { origin: Point2; yaw: number; ring: Point2[]; door: Point2; width: number; hallZ?: number; local(p: Point2): Point2 }

// The box of a ring along a given axis, as orientedBox gives it along the long side.
function boxAlong(ring: readonly Point2[], [ax, az]: Point2): { u: Point2; v: Point2; lo: Point2; hi: Point2 } {
  const length = Math.hypot(ax, az) || 1, u: Point2 = [ax / length, az / length], v: Point2 = [-u[1], u[0]];
  const lo: Point2 = [Infinity, Infinity], hi: Point2 = [-Infinity, -Infinity];
  for (const [x, z] of ring) {
    const a = x * u[0] + z * u[1], b = x * v[0] + z * v[1];
    [lo[0], lo[1], hi[0], hi[1]] = [Math.min(lo[0], a), Math.min(lo[1], b), Math.max(hi[0], a), Math.max(hi[1], b)];
  }
  return { u, v, lo, hi };
}

// The plan frame of a footprint: its origin, its heading along the long side with the street door at -x, and the
// footprint about the origin.
function footingOf(input: FootprintShape): Footing {
  const outer = input.rings[0] ?? [];
  const { u, v, lo, hi } = input.axis ? boxAlong(outer, input.axis) : orientedBox(outer);
  const mid: Point2 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const origin: Point2 = [u[0] * mid[0] + v[0] * mid[1], u[1] * mid[0] + v[1] * mid[1]];
  let yaw = Math.atan2(u[1], u[0]);
  const local = ([x, z]: Point2): Point2 => {
    const c = Math.cos(yaw), s = Math.sin(yaw), dx = x - origin[0], dz = z - origin[1];
    return [c * dx + s * dz, -s * dx + c * dz];
  };
  // The street door stands at the -x end, so the stairs climb at the far end of the hall.
  if (local(input.door)[0] > 0) yaw += Math.PI;
  return { origin, yaw, local, ring: keyhole(input.rings.map((r) => r.map(local))), door: local(input.door), width: hi[1] - lo[1],
    ...(input.hall && { hallZ: local(input.hall.through)[1] }) };
}

/** The frame, storeys and rooms of a footprint. Rooms keep their order; a floor too small for its rooms passes the
 * rest up, the cells a floor's rooms leave and the storeys the place leaves free get spare rooms. */
export const planFootprint = <R extends PlanRoom>(input: FootprintInput<R>): { frame: PlaceFrame; floors: R[][] } =>
  finishSteps(planOn(input, footingOf(input)));

// Planned in steps, each fitting the rooms to a floor once.
function* planOn<R extends PlanRoom>(input: FootprintInput<R>, footing: Footing): WorkSteps<{ frame: PlaceFrame; floors: R[][] }> {
  const storeys = input.storeys ?? storeysOf(input.base, input.eave);
  // A footprint too small for a hall and its rooms at the street's scale is furnished smaller, all of it alike.
  let plan = yield* build(input, footing, Math.min(input.scale, footing.width / (HALL + NARROW + .1)));
  for (let shrink = .85; (plan.floors.length > storeys || plan.cramped) && shrink > .3; shrink -= .15)
    plan = yield* build(input, footing, plan.frame.layout.scale * shrink);
  const { frame, floors } = plan;
  for (let floor = floors.length; floor < storeys; floor++)
    floors.push(input.fill === false ? spares(input, floor, 2) : spares(input, floor, fitFloor(frame, []).free));
  frame.levels.push(...(input.levels ?? storeyLevels(input.base, input.eave, floors.length)));
  Object.assign(frame, framed(input, footing));
  if (input.fixtures) attachFixtures(frame, floors, input.fixtures);
  return { frame, floors };
}

function attachFixtures<Room>(frame: PlaceFrame, floors: Room[][], build: (frame: PlaceFrame, floors: Room[][]) => FloorFixtures[]): void {
  // Finding seats and labels also builds the landmark's geometry. The plan can recreate
  // those faces after a visit instead of retaining every interior for the city's lifetime.
  let version: number, saved: WeakRef<FloorFixtures[]>;
  Object.defineProperty(frame, "fixtures", {
    configurable: true, enumerable: true,
    get() {
      const current = version === interiorKitVersion() && saved.deref();
      if (current) return current;
      const built = build(frame, floors);
      saved = new WeakRef(built);
      version = interiorKitVersion();
      return built;
    },
    set(value: FloorFixtures[]) {
      delete frame.fixtures;
      frame.fixtures = value;
    },
  });
}

// A planned footprint as plain numbers, so a worker can plan it and the page take the plan as it is: its layout, its
// levels and, floor by floor, each room as a pair: one of the place's own rooms (its floor and slot) or a spare room
// (-1 - floor, slot).
export interface FootprintPlan { layout: FootprintLayout; levels: number[]; rooms: number[][] }

export interface LazyFootprint<R> {
  frame: PlaceFrame;
  floors(): R[][];
  // Plans the floors in steps where nothing has yet, first waiting (a yielded promise) for a plan on its way from a
  // worker.
  planning(): Steps<void>;
  levels: number[];
  // The plan as numbers (planning it now if nothing has), and taking such a plan instead of planning.
  plan(): FootprintPlan;
  adopt(plan: FootprintPlan): void;
}

/** A footprint planned on first read: its frame's origin, heading and outline at once, its layout, levels and floors
 * when something asks for them (the building is opened, or the session seats its people) or a plan made elsewhere
 * arrives. `levels` are those of the storeys the height holds, which the planned floors fill unless the rooms need
 * more of them. */
export function lazyFootprint<R extends PlanRoom>(input: FootprintInput<R>, arriving?: () => Promise<void> | undefined): LazyFootprint<R> {
  const footing = footingOf(input), spareAt = new Map<R, [number, number]>();
  const named: FootprintInput<R> = { ...input, spare(floor, slot) {
    const room = input.spare(floor, slot);
    spareAt.set(room, [-1 - floor, slot]);
    return room;
  } };
  let planned: { frame: PlaceFrame; floors: R[][] } | undefined, planning: WorkSteps<{ frame: PlaceFrame; floors: R[][] }> | undefined;
  // Planning goes on where it stopped, whether it runs in steps or at once.
  function* planSteps(): WorkSteps<{ frame: PlaceFrame; floors: R[][] }> {
    const steps = (planning ??= planOn(named, footing));
    // A plan adopted meanwhile ends it.
    while (!planned) {
      const next = steps.next();
      if (next.done) return planned ??= next.value;
      yield;
    }
    return planned;
  }
  const plan = (): { frame: PlaceFrame; floors: R[][] } => planned ?? finishSteps(planSteps());
  const frame: PlaceFrame = { x: footing.origin[0], z: footing.origin[1], yaw: footing.yaw, rings: [footing.ring], ...framed(input, footing),
    get levels() { return plan().frame.levels; }, get layout() { return plan().frame.layout; },
    get fixtures() { return plan().frame.fixtures; } };
  return {
    frame, floors: () => plan().floors, *planning() {
      const coming = planned ? undefined : arriving?.();
      if (coming) yield coming;
      yield* planSteps();
    }, levels: input.levels ? [...input.levels] : storeyLevels(input.base, input.eave, input.storeys ?? storeysOf(input.base, input.eave)),
    plan() {
      const own = new Map<R, [number, number]>();
      input.floors.forEach((rooms, floor) => rooms.forEach((room, slot) => own.set(room, [floor, slot])));
      const { frame: { layout, levels }, floors } = plan();
      return { layout, levels, rooms: floors.map((rooms) => rooms.flatMap((room) => own.get(room) ?? spareAt.get(room) ?? [])) };
    },
    adopt({ layout, levels, rooms }) {
      const room = (floor: number, slot: number): R => floor >= 0 ? input.floors[floor]![slot]! : input.spare(-1 - floor, slot);
      if (planned) return;
      const floors = rooms.map((pairs) => Array.from({ length: pairs.length / 2 }, (_, i) => room(pairs[2 * i]!, pairs[2 * i + 1]!)));
      const made: PlaceFrame = {
        x: frame.x, z: frame.z, yaw: frame.yaw, rings: frame.rings, levels, layout, ...framed(input, footing),
      };
      if (input.fixtures) attachFixtures(made, floors, input.fixtures);
      planned = { frame: made, floors };
    },
  };
}

const spares = <R>(input: FootprintInput<R>, floor: number, count: number): R[] =>
  Array.from({ length: count }, (_, slot) => input.spare(floor, slot));

// The hall line and the interior scale of a footprint at one scale: one row of rooms beside the hall or two either side.
function layoutOf(input: FootprintShape, { ring, door, width, hallZ: spine }: Footing, scale: number): FootprintLayout {
  const [rw, rd] = nominalRoom(input.kind);
  const hallWidth = input.hall?.width ?? HALL * scale, side = door[1] < 0 ? -1 : 1;
  const rows: 1 | 2 = input.rows ?? (spine !== undefined || width >= 1.6 * rd * scale + hallWidth ? 2 : 1);
  // The hall line: along the middle for two rows, else along the door's side, moved in until it runs the length.
  const start = rows === 2 ? 0 : side * (width / 2 - hallWidth / 2);
  const offsets = Array.from({ length: 13 }, (_, i) => rows === 2 ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) * width * .03 : -side * i * width * .03);
  const longest = Math.max(...offsets.map((offset) => { const [a, b] = run(ring, start + offset); return b - a; }));
  const offset = offsets.find((candidate) => { const [a, b] = run(ring, start + candidate); return b - a >= longest * .8; }) ?? 0;
  // The walk in from the street door crosses to the hall line; a door right on that line would make a step too short
  // for the walk network to keep, so the line stands a little off it.
  const lined = start + offset, moved = door[1] + (door[1] > 0 ? -DOOR_CLEAR : DOOR_CLEAR);
  const runLength = (z: number): number => { const [a, b] = run(ring, z); return b - a; };
  const hallZ = spine ?? (Math.abs(lined - door[1]) < DOOR_CLEAR && runLength(moved) >= runLength(lined) * .8 ? moved : lined), hallRun = run(ring, hallZ);
  // The hall may stand in from the side; the rooms beside it must still be a room deep.
  const zs = ring.map((p) => p[1]), farSide = Math.max(hallZ - Math.min(...zs), Math.max(...zs) - hallZ);
  const clampedHall = Math.min(hallWidth, Math.max(0, 2 * farSide - Math.min(farSide * .5, .15)));
  const deepest = farSide - clampedHall / 2;
  const k = Math.max(1e-3, Math.min(scale, deepest / (NARROW + .05)));
  // The stairwell's foot line: its flights and half landing take the hall's far end, or what a short hall leaves.
  const stairX = input.stairHall ? hallRun[1] : Math.max(hallRun[0] + .45 * (hallRun[1] - hallRun[0]), hallRun[1] - (STAIR_RUN + .05) * k);
  return { scale: k, ...(input.body !== undefined && { body: k * input.body / input.scale }), room: [rw, rd], rows,
    hall: [hallZ - clampedHall / 2, hallZ + clampedHall / 2], hallRun, stairX };
}

export interface FootprintGrid { storeys: number; rows: 1 | 2; cells: number }

/** The grid a footprint's floors start from before any room asks for more: its storeys, rows and how many cells a
 * floor has (columns about a room wide), so a place can fit its rooms to it. */
export function footprintGrid(input: FootprintShape): FootprintGrid {
  const footing = footingOf(input), layout = layoutOf(input, footing, Math.min(input.scale, footing.width / (HALL + NARROW + .1)));
  const bare: PlaceFrame = { x: 0, z: 0, yaw: 0, rings: [footing.ring], levels: [], layout };
  const frame: PlaceFrame = { ...bare, layout: { ...layout, columns: baseColumns(bare) } };
  return { storeys: input.storeys ?? storeysOf(input.base, input.eave), rows: layout.rows, cells: fitFloor(frame, []).free };
}

// The hall, columns and the place's own floors at one interior scale.
function* build<R extends PlanRoom>(input: FootprintInput<R>, footing: Footing, scale: number):
  WorkSteps<{ frame: PlaceFrame; floors: R[][]; cramped: boolean }> {
  const layout = layoutOf(input, footing, scale), { origin, yaw, ring } = footing;
  let frame: PlaceFrame = { x: origin[0], z: origin[1], yaw, rings: [ring], levels: [], layout,
    ...(input.stairHall && { stairHall: input.stairHall.map(footing.local) }) };
  if (input.fill !== false) frame = yield* columned(frame, input.floors);
  const floors: R[][] = [];
  // A room no floor holds with seats for all its people.
  let cramped = false;
  for (const rooms of input.floors) {
    if (!rooms.length) floors.push([]);
    for (let rest = [...rooms]; rest.length;) {
      yield;
      const fit = fitFloor(frame, rest), placed = Math.max(1, fit.placed);
      cramped ||= !fit.placed;
      floors.push([...rest.slice(0, placed), ...spares(input, floors.length, placed === rest.length ? fit.free : 0)]);
      rest = rest.slice(placed);
    }
  }
  return { frame, floors, cramped };
}

// How far each band runs along the hall, where it is a room deep.
function bandExtents(frame: PlaceFrame): number[] {
  const k = frame.layout.scale;
  return bandsOf(frame).map((band) => {
    const xs = partsIn(frame, [-Infinity, Infinity, band.z[0], band.z[1]]).flat().map((p) => p[0]);
    return Math.abs(band.z[1] - band.z[0]) >= NARROW * k && xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  });
}
const baseColumns = (frame: PlaceFrame): number[] =>
  bandExtents(frame).map((length) => length ? Math.max(1, Math.round(length / (frame.layout.room[0] * frame.layout.scale))) : 0);

// The columns each band is cut into: about a room wide, narrower where the busiest floor needs more rooms on it.
function* columned(frame: PlaceFrame, floors: readonly (readonly PlanRoom[])[]): WorkSteps<PlaceFrame> {
  const { layout } = frame, k = layout.scale, extents = bandExtents(frame), columns = baseColumns(frame);
  const busiest = floors.reduce<readonly PlanRoom[]>((most, rooms) => rooms.length > most.length ? rooms : most, []);
  const original = frame.stairHall ? [...columns] : undefined;
  let next: PlaceFrame = { ...frame, layout: { ...layout, columns: [...columns] } };
  for (let tries = 0; tries < 24; tries++) {
    yield;
    yield* prepareFloorGrid(next);
    if (fitFloor(next, busiest).placed >= busiest.length) break;
    // Narrow the band whose columns are widest, while they stay wide enough for a room.
    const widths = extents.map((length, b) => length / Math.max(1, columns[b] ?? 1));
    const b = widths.indexOf(Math.max(...widths));
    if (!extents[b] || (widths[b] ?? 0) * columns[b]! / (columns[b]! + 1) < NARROW * k) break;
    columns[b]!++;
    next = { ...frame, layout: { ...layout, columns: [...columns] } };
  }
  if (original && columns.some((count, i) => count !== original[i])) next.layout.homeColumns = original;
  return next;
}
