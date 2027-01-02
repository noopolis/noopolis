// The rooms of one footprint floor as cells of a grid that follows the plan frame. The hall runs along x; the floor
// either side of it is cut across x into columns about a room wide, and a column deeper than a room is stacked into
// tiers, those behind the first reached by a lane (a corridor down the column's side). A hall room (a nave, a ticket
// hall, a council hall) takes whole columns from the hall to the outer wall. Rooms take cells in order, nearest the
// hall and the street door first; a room with people only takes a cell its walk can reach. Without columns (a
// station's concourse) each room is one strip of the band, its width by its share. Pure geometry in the plan frame.
import { type WorkSteps } from "../../core/index.ts";
import { carveCloset, closetHosts } from "./footprint-closets.ts";
import { isHallRoom } from "./hall-interiors.ts";
import { lineInside, rectInside } from "./footprint-geometry.ts";
import type { Point2, Rect } from "./footprint-geometry.ts";
import { areaOf, clearRect, cut, partsIn, walksTo } from "./footprint-parts.ts";
import type { PlanRoom } from "./interior-types.ts";
import type { FootprintLayout, PlaceFrame } from "./place-frame.ts";
import { seatCapacity } from "./plan-furnish.ts";

/** In interior metres: a lane's width, the narrowest room, where a seat's aisle meets the walk to the door, and the
 * clear strip along a room's door side that walk runs in. */
export const LANE = 1.7, NARROW = 3.4, APRON = .9, FRONT = APRON + .6;

// A room's piece of the footprint: the cell its walls run around, the convex parts of the footprint in it, the clear
// rectangle its furniture fills, and its door. `door` is +1 when the hall lies toward +z. A room on the hall opens on
// it at (doorX, doorZ); a room behind it opens on its lane, centred at doorX, from doorZ (the room's near edge),
// through its side wall (`side`) or, at the lane's end, through the wall toward the hall.
export interface RoomPiece {
  room: PlanRoom;
  strip: Rect;
  piece: Point2[][];
  rect: Rect;
  door: 1 | -1;
  doorX: number;
  doorZ: number;
  lane?: [number, number] | undefined;
  side: boolean;
  tier: number;
}
export interface FloorCut { pieces: RoomPiece[]; lanes: Rect[] }

interface Band { z: [number, number]; edge: number; far: number; door: 1 | -1 }
type Slot = Omit<RoomPiece, "room"> & { served: boolean; usable: boolean };
interface Column { band: Band; x: [number, number]; tiers: number; depth: number; lane?: [number, number]; reach: number; cells?: Slot[] }
interface Grid { bands: Band[]; columns: Column[]; doors: [number, number] }

/** The two bands either side of the hall: the back one, whose hall lies toward +z, then the front one. */
export function bandsOf(frame: PlaceFrame): Band[] {
  const zs = (frame.rings[0] ?? []).map((p) => p[1]), [h0, h1] = frame.layout.hall;
  return [{ z: [Math.min(...zs), h0], edge: h0, far: Math.min(...zs), door: 1 }, { z: [h1, Math.max(...zs)], edge: h1, far: Math.max(...zs), door: -1 }];
}

/** Where doors can open along the hall: short of its ends and of the stairs. */
export function hallDoors({ layout }: PlaceFrame): [number, number] {
  const k = layout.scale;
  return [layout.hallRun[0] + .3 * k, Math.min(layout.hallRun[1] - .3 * k, layout.stairX - .35 * k)];
}

const hallZ = ({ layout }: PlaceFrame): number => (layout.hall[0] + layout.hall[1]) / 2;
const occupied = (room: PlanRoom): boolean => room.people.length > 0 || !!room.sleepers?.length;
/** How many columns a hall room (or a council hall) takes: about one for each one and a half shares. */
const spanOf = (room: PlanRoom): number => isHallRoom(room.type) || room.type === "council" ? Math.max(1, Math.round((room.share ?? 2) / 1.5)) : 0;

// Kept by layout, which belongs to one frame's footprint: a lazily planned place reads its floors through a frame of
// its own (footprint-plan.ts lazyFootprint) that shares the planned layout, and finds the grid its planning made.
const grids = new WeakMap<FootprintLayout, Grid>();
function gridOf(frame: PlaceFrame): Grid {
  let grid = grids.get(frame.layout);
  if (grid) return grid;
  const bands = bandsOf(frame), doors = hallDoors(frame), columns: Column[] = [];
  bands.forEach((band, b) => {
    const count = frame.layout.columns?.[b] ?? 0;
    if (count > 0) for (const x of columnsOf(frame, band, count, doors)) columns.push(columnOf(frame, band, x));
  });
  grids.set(frame.layout, grid = { bands, columns, doors });
  return grid;
}

// A band cut into `count` columns of about equal width, their edges on the corners of the footprint (a courtyard's, a
// wing's) where one is near, so walls meet them; each column reaches the run of hall its doors open on.
function columnsOf(frame: PlaceFrame, band: Band, count: number, [doorLo, doorHi]: [number, number]): [number, number][] {
  const xs = partsIn(frame, [-Infinity, Infinity, band.z[0], band.z[1]]).flat().map((p) => p[0]);
  if (!xs.length) return [];
  const left = Math.min(...xs), right = Math.max(...xs), target = (right - left) / count, k = frame.layout.scale;
  if (count < 2) return [[left, right]];
  const lo = Math.max(left, doorLo) + .3 * k, hi = Math.min(right, doorHi) - .3 * k;
  const corners = new Set((frame.rings[0] ?? []).filter(([x, z]) => z > band.z[0] + 1e-6 && z < band.z[1] - 1e-6 && x > lo && x < hi).map(([x]) => x));
  const step = target / 8, candidates = [...corners];
  for (let x = lo; x <= hi; x += step) candidates.push(x);
  candidates.sort((p, q) => p - q);
  const narrow = Math.max(NARROW * k, target * .5), bonus = target * target * .3;
  const cost = (width: number): number => width < narrow ? Infinity : (width - target) ** 2;
  // best[j][c]: the cheapest j + 1 edges ending at candidate c.
  const best: number[][] = [], from: number[][] = [];
  for (let j = 0; j < count - 1; j++) {
    best.push([]);
    from.push([]);
    // With squared width error, the cheapest preceding edge can only move right as x
    // increases. Once a later edge is cheaper, the earlier one only falls further behind.
    let first = 0;
    candidates.forEach((x, c) => {
      const own = corners.has(x) ? -bonus : 0;
      if (!j) { best[0]![c] = cost(x - left) + own; from[0]![c] = -1; return; }
      let low = Infinity, at = -1;
      const previous = best[j - 1]!;
      for (let d = first; d < c; d++) {
        const width = x - candidates[d]!;
        if (width < narrow) break;
        const total = previous[d]! + (width - target) ** 2;
        if (total < low) { low = total; at = d; }
      }
      if (at >= 0) first = at;
      best[j]![c] = low + own;
      from[j]![c] = at;
    });
  }
  let end = -1, low = Infinity;
  candidates.forEach((x, c) => { const total = best[count - 2]![c]! + cost(right - x); if (total < low) [low, end] = [total, c]; });
  if (end < 0 || !Number.isFinite(low)) return cut(frame, band.z, Array.from({ length: count }, () => 1), [doorLo, doorHi]);
  const edges = [right];
  for (let j = count - 2, c = end; j >= 0; c = from[j]![c]!, j--) edges.unshift(candidates[c]!);
  edges.unshift(left);
  return edges.slice(0, -1).map((x, i) => [x, edges[i + 1]!]);
}

// A column's depth from the hall, its tiers, and its lane on whichever side runs deepest inside the footprint.
function columnOf(frame: PlaceFrame, band: Band, [xa, xb]: [number, number]): Column {
  const { layout } = frame, k = layout.scale, ring = frame.rings[0] ?? [], dir = -band.door;
  const parts = partsIn(frame, [xa, xb, band.z[0], band.z[1]]);
  const depth = Math.max(0, ...parts.flat().map((p) => Math.abs(p[1] - band.edge)));
  let tiers = Math.max(1, Math.min(8, Math.round(depth / (layout.room[1] * k))));
  const width = LANE * k;
  if (tiers > 1 && (xb - xa - width < NARROW * k || depth / tiers < NARROW * k)) tiers = 1;
  if (tiers === 1) return { band, x: [xa, xb], tiers, depth, reach: 0 };
  const reachAt = (x: number): number => {
    const start = band.edge + dir * 1e-4;
    const span = lineInside(ring, 0, x).find(([s0, s1]) => start >= s0 && start <= s1);
    return span ? (dir > 0 ? span[1] - band.edge : band.edge - span[0]) : 0;
  };
  const sides: [number, number][] = [[xa, xa + width], [xb - width, xb]];
  const reaches = sides.map(([l, r]) => Math.min(reachAt(l + .05 * k), reachAt((l + r) / 2), reachAt(r - .05 * k)));
  const s = reaches[1]! > reaches[0]! + 1e-6 ? 1 : 0;
  return { band, x: [xa, xb], tiers, depth, lane: sides[s]!, reach: reaches[s]! };
}

// The cells of a column, nearest the hall first.
function cellsOf(frame: PlaceFrame, grid: Grid, column: Column): Slot[] {
  if (column.cells) return column.cells;
  const { band, tiers, lane } = column, k = frame.layout.scale, rings = frame.rings, dir = -band.door, step = column.depth / tiers;
  const cells: Slot[] = [];
  for (let tier = 0; tier < tiers; tier++) {
    const near = band.edge + dir * tier * step, far = tier === tiers - 1 ? band.far : band.edge + dir * (tier + 1) * step;
    const last = tier === tiers - 1, beside = lane && !last;
    const x: [number, number] = beside ? (lane[0] <= column.x[0] + 1e-9 ? [lane[1], column.x[1]] : [column.x[0], lane[0]]) : column.x;
    const strip: Rect = [x[0], x[1], Math.min(near, far), Math.max(near, far)];
    const piece = partsIn(frame, strip);
    const base = { strip, piece, door: band.door, tier };
    if (!tier) {
      const found = clearRect(rings, x, near, far, grid.doors, (at, from) => walksTo(rings, at, from, hallZ(frame)));
      cells.push({ ...base, rect: found.rect, doorX: found.doorX, doorZ: near, side: false, served: found.served, usable: usable(found.rect, piece, k, rings) });
      continue;
    }
    const laneX = ((lane?.[0] ?? 0) + (lane?.[1] ?? 0)) / 2, whole = rectInside(strip, rings);
    const rect = whole ? strip : clearRect(rings, x, near, far, [laneX, laneX], null).rect;
    const reached = column.reach >= tier * step + (APRON + .2) * k;
    cells.push({ ...base, rect, doorX: laneX, doorZ: near, lane, side: !last, served: whole && reached, usable: usable(rect, piece, k, rings) });
  }
  return column.cells = cells;
}

const usable = (rect: Rect, piece: Point2[][], k: number, rings: readonly (readonly Point2[])[]): boolean =>
  rect[1] - rect[0] >= 2 * k && rect[3] - rect[2] >= 2 * k && areaOf(piece) >= (NARROW * k) ** 2 * .5 && rectInside(rect, rings);

// A hall room over a run of columns, from the hall to the outer wall.
function spanSlot(frame: PlaceFrame, grid: Grid, run: Column[]): Slot {
  const band = run[0]!.band, x: [number, number] = [run[0]!.x[0], run.at(-1)!.x[1]], rings = frame.rings;
  const strip: Rect = [x[0], x[1], band.z[0], band.z[1]], piece = partsIn(frame, strip);
  const found = clearRect(rings, x, band.edge, band.far, grid.doors, (at, from) => walksTo(rings, at, from, hallZ(frame)));
  return { strip, piece, rect: found.rect, door: band.door, doorX: found.doorX, doorZ: band.edge, side: false, tier: 0,
    served: found.served, usable: usable(found.rect, piece, frame.layout.scale, rings) };
}

export interface FloorFit extends FloorCut { placed: number; free: number }

/** Builds a frame's grid and column cells in steps so huge footprints never block a frame. */
export function* prepareFloorGrid(frame: PlaceFrame): WorkSteps<void> {
  const grid = gridOf(frame);
  for (let i = 0; i < grid.columns.length; i++) {
    if (i > 0 && i % 3 === 0) yield;
    cellsOf(frame, grid, grid.columns[i]!);
  }
}

/** The floor's rooms on the grid: how many of them fit in order, and how many cells are left for spare rooms. */
export function fitFloor(frame: PlaceFrame, rooms: readonly PlanRoom[]): FloorFit {
  // Keep the original bays on flats that still fit. A sibling floor may need narrower bays for a child's room.
  if (frame.layout.homeColumns && rooms.some(room => room.type === "living")) {
    const { homeColumns, ...layout } = frame.layout;
    const wide = fitFloor({ ...frame, layout: { ...layout, columns: homeColumns } }, rooms);
    if (wide.placed === rooms.length) return wide;
  }
  const grid = gridOf(frame);
  if (!grid.columns.length) return { ...strips(frame, rooms), placed: rooms.length, free: 0 };
  const slots: (Slot | undefined)[] = rooms.map(() => undefined), taken = new Set<Column>();
  const runs = (count: number): Column[][] => grid.bands.flatMap((band) => {
    const own = grid.columns.filter((column) => column.band === band), size = Math.min(count, own.length);
    return own.flatMap((_, i) => i + size <= own.length && own.slice(i, i + size).every((c) => !taken.has(c)) ? [own.slice(i, i + size)] : []);
  });
  const spanning = rooms.flatMap((room, i) => spanOf(room) ? [i] : []);
  for (const i of spanning) {
    const options = runs(spanOf(rooms[i]!));
    // One hall room takes the best run; several stand side by side from the street door in their order.
    const area = (run: Column[]): number => areaOf(partsIn(frame, [run[0]!.x[0], run.at(-1)!.x[1], run[0]!.band.z[0], run[0]!.band.z[1]]));
    // The roomiest run, the middle of the building over its ends.
    const mid = (grid.doors[0] + grid.doors[1]) / 2, half = Math.max(1e-6, (grid.doors[1] - grid.doors[0]) / 2);
    const score = (run: Column[]): number => area(run) * (1 - .5 * Math.abs((run[0]!.x[0] + run.at(-1)!.x[1]) / 2 - mid) / half);
    const run = spanning.length === 1 ? options.reduce<Column[] | undefined>((best, option) => !best || score(option) > score(best) * 1.02 ? option : best, undefined)
      : options[0];
    if (!run) return { ...strips(frame, rooms), placed: 0, free: 0 };
    for (const column of run) taken.add(column);
    slots[i] = spanSlot(frame, grid, run);
  }
  // A room whose people no single cell seats takes the fewest columns that do, nearest the street door.
  const k = frame.layout.scale, seats = (room: PlanRoom, slot: Slot): number =>
    seatCapacity(room, (slot.rect[1] - slot.rect[0]) / k, (slot.rect[3] - slot.rect[2]) / k, FRONT);
  const free = (): Slot[] => grid.columns.filter((column) => !taken.has(column)).flatMap((column) => cellsOf(frame, grid, column))
    .filter((cell) => cell.usable).sort((a, b) => a.tier - b.tier || a.strip[0] - b.strip[0]);
  for (const [i, room] of rooms.entries()) {
    if (slots[i] || !room.people.length || free().some((c) => c.served && seats(room, c) >= room.people.length)) continue;
    let found: { run: Column[]; slot: Slot } | undefined;
    for (let count = 1; !found && count <= grid.columns.length; count++)
      for (const run of runs(count)) {
        const slot = spanSlot(frame, grid, run);
        if (slot.served && slot.usable && seats(room, slot) >= room.people.length) { found = { run, slot }; break; }
      }
    if (!found) return { ...strips(frame, rooms), placed: i, free: 0 };
    for (const column of found.run) taken.add(column);
    slots[i] = found.slot;
  }
  const cells = free();
  const used = new Set<Slot>();
  let placed = 0;
  for (const [i, room] of rooms.entries()) {
    if (slots[i] || room.closet) { placed = i + 1; continue; }
    const cell = cells.find((c) => !used.has(c) && (c.served || !occupied(room)) && seats(room, c) >= room.people.length);
    if (!cell) break;
    used.add(cell);
    slots[i] = cell;
    placed = i + 1;
  }
  // Closets are carved from the room after them, or take a cell of their own where none holds them.
  for (const [i, room] of rooms.entries()) {
    if (i >= placed || !room.closet) continue;
    let carved = false;
    for (const [host, far] of closetHosts(rooms, i, placed, (j) => !!slots[j])) {
      const cut = carveCloset(frame, slots[host]!, room, grid.doors, far);
      if (!cut) continue;
      [slots[host], slots[i], carved] = [cut.host, { ...cut.closet, served: true, usable: true }, true];
      break;
    }
    const cell = carved ? undefined : cells.find((c) => !used.has(c));
    if (cell) used.add(slots[i] = cell);
    else if (!carved) placed = i;
  }
  if (placed < rooms.length) return { ...strips(frame, rooms), placed, free: 0 };
  const lanes: Rect[] = [];
  for (const column of grid.columns) {
    if (taken.has(column) || !column.lane) continue;
    const deepest = column.cells?.filter((c) => used.has(c) && c.lane).map((c) => c.doorZ) ?? [];
    if (!deepest.length) continue;
    const edge = column.band.edge, to = column.band.door > 0 ? Math.min(...deepest) : Math.max(...deepest);
    lanes.push([column.lane[0], column.lane[1], Math.min(edge, to), Math.max(edge, to)]);
  }
  const pieces = rooms.map((room, i): RoomPiece => {
    const { strip, piece, rect, door, doorX, doorZ, lane, side, tier } = slots[i]!;
    return { room, strip, piece, rect, door, doorX, doorZ, lane, side, tier };
  });
  return { pieces, lanes, placed, free: cells.filter((c) => !used.has(c)).length };
}

// Each room one strip of its band, as wide as its share: one row of rooms beside the hall or two either side of it.
function strips(frame: PlaceFrame, rooms: readonly PlanRoom[]): FloorCut {
  const { rings, layout } = frame, [hall0, hall1] = layout.hall, doors = hallDoors(frame);
  const [back, front] = bandsOf(frame) as [Band, Band];
  const bands = layout.rows === 2 || hall0 + hall1 < 0 ? [back, front] : [back];
  const half = Math.ceil(rooms.length / 2);
  const rows = layout.rows === 2 ? [rooms.slice(0, half), rooms.slice(half)] : hall0 + hall1 < 0 ? [[], [...rooms]] : [[...rooms]];
  const pieces = bands.flatMap((band, row) => {
    const own = rows[row] ?? [];
    return cut(frame, band.z, own.map((room) => room.share ?? 1 + room.people.length / 4), doors).map(([xa, xb], i): RoomPiece => {
      const found = clearRect(rings, [xa, xb], band.edge, band.far, doors, (at, from) => walksTo(rings, at, from, hallZ(frame)));
      return { room: own[i]!, strip: [xa, xb, band.z[0], band.z[1]], piece: partsIn(frame, [xa, xb, band.z[0], band.z[1]]),
        rect: found.rect, door: band.door, doorX: found.doorX, doorZ: band.edge, side: false, tier: 0 };
    });
  });
  return { pieces, lanes: [] };
}

const cuts = new WeakMap<FootprintLayout, WeakMap<readonly PlanRoom[], FloorCut>>();
/** The rooms of one floor as pieces of the footprint, about the plan origin, with the lanes they open on. */
export function floorCut(frame: PlaceFrame, rooms: readonly PlanRoom[]): FloorCut {
  let byFloor = cuts.get(frame.layout);
  if (!byFloor) cuts.set(frame.layout, byFloor = new WeakMap());
  let found = byFloor.get(rooms);
  if (!found) {
    const { pieces, lanes } = fitFloor(frame, rooms);
    byFloor.set(rooms, found = { pieces, lanes });
  }
  return found;
}

/** The rooms of one floor as pieces of the footprint, about the plan origin. */
export const roomPieces = (frame: PlaceFrame, rooms: readonly PlanRoom[]): RoomPiece[] => floorCut(frame, rooms).pieces;
