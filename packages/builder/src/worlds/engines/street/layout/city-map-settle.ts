// The map's buildings settled as it is decoded, so no two the view draws stand in each other. OpenStreetMap maps some
// buildings twice over: a building part filed under a large outline when a smaller building holds it (the smaller one
// then drawn whole over its own parts), a building wholly inside another (a wing or a yard mapped again), a building
// laid across several others (a metro station's hall under the houses, a complex mapped round its houses, a car port
// over a yard) and neighbours whose walls cross. A part goes to the smallest building holding it; a building laid
// across others is hidden; a building inside another is hidden when no taller (nothing of it shows) and otherwise
// stands on the other's roof; of two whose walls cross, one is cut back to the other's wall. What two drawn buildings
// still share stays under SLIVER.
import { footprintOverlap, keepLeft, pointInRing, ringArea } from "../../../shared/layout/index.ts";
import type { MapBox, MapBuilding } from "./city-map-buildings.ts";
import type { Point2 } from "./street-path-types.ts";

/** Ground two drawn buildings may share, in square units (about three square metres): where mapped walls meet. */
export const SLIVER = 0.5;
// How much of a footprint must lie inside another for it to stand inside it.
const INSIDE = 0.9;
// How much of the smaller of two footprints the other must cover to count as laid across it.
const ACROSS = 0.25;
// How much of a building cut back to a neighbour's wall must stand for the cut to be taken over hiding it.
const KEEP = 0.75;
// Buildings worked through between pauses: a few milliseconds' work, since a page decodes the map a slice a task.
const PACE = 200;

export type BuildingsIn = (box: MapBox) => readonly MapBuilding[];

/** Whether the view draws a building: neither an outline its parts draw nor hidden. */
export const drawnBuilding = (b: MapBuilding): boolean => !b.outline && !b.hidden && (b.rings[0]?.length ?? 0) >= 3;

const area = (b: MapBuilding): number => ringArea(b.rings[0] ?? []);
const sameWhole = (a: MapBuilding, b: MapBuilding): boolean => a.partOf !== undefined && a.partOf === b.partOf;
const boxesMeet = (a: MapBox, b: MapBox): boolean => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];

/** The ground two drawn buildings share where they also share height (parts of one building are left alone), or 0. */
export function sharedGround(a: MapBuilding, b: MapBuilding): number {
  if (a === b || sameWhole(a, b) || !boxesMeet(a.box, b.box)) return 0;
  if (Math.min(a.top, b.top) <= Math.max(a.base, b.base)) return 0;
  return footprintOverlap(a.rings, b.rings);
}

/** Settles `buildings` in place, pausing as it goes. `around` finds the buildings whose box meets a box. */
export function* settleBuildings(buildings: readonly MapBuilding[], around: BuildingsIn, landmarks?: ReadonlySet<string>): Generator<void, void, void> {
  yield* rehomeParts(buildings, around);
  // Each drawn building's overlaps with the drawn buildings after it.
  const overlaps = new Map<MapBuilding, { other: MapBuilding; ground: number }[]>();
  const note = (a: MapBuilding, other: MapBuilding, ground: number): void => {
    const list = overlaps.get(a);
    if (list) list.push({ other, ground });
    else overlaps.set(a, [{ other, ground }]);
  };
  for (const [i, a] of buildings.entries()) {
    if (i % PACE === PACE - 1) yield;
    if (!drawnBuilding(a)) continue;
    for (const b of around(a.box)) {
      if (b.index <= a.index || !drawnBuilding(b)) continue;
      const ground = sharedGround(a, b);
      if (ground <= SLIVER) continue;
      note(a, b, ground);
      note(b, a, ground);
    }
  }
  yield;
  // Laid across two or more other plain buildings, through the walls of one at least: an outline mapped as a
  // building, or a hall under the street. (A building part is mapped with care; its overlaps are settled in pairs.)
  for (const [b, list] of overlaps) {
    if (b.name && landmarks?.has(b.name)) continue;
    const shares = list.filter(({ other }) => other.partOf === undefined)
      .map(({ other, ground }) => ground / Math.min(area(b), area(other))).filter((share) => share >= ACROSS);
    if (b.partOf === undefined && shares.length >= 2 && shares.some((share) => share < INSIDE)) b.hidden = true;
  }
  // Each pair once, from its smaller building: inside the other, it is hidden or stands on its roof; across the
  // other's wall, the lower of the two is cut back to the other's wall, or else the higher to the lower's, or else
  // the smaller is hidden.
  for (const [b, list] of overlaps) for (const { other, ground } of list) {
    if (b.hidden || other.hidden || area(b) > area(other) || (area(b) === area(other) && b.index < other.index)) continue;
    if (ground >= INSIDE * area(b)) {
      if (b.top <= other.top) b.hidden = true;
      else b.base = Math.max(b.base, other.top);
      continue;
    }
    if (sharedGround(b, other) <= SLIVER) continue;
    const [lower, higher] = other.top < b.top ? [other, b] : [b, other];
    if (!trim(lower, higher) && !trim(higher, lower)) b.hidden = true;
  }
  if (landmarks) {
    let visited = 0;
    for (const building of overlaps.keys()) {
      if (++visited % PACE === 0) yield;
      if (!drawnBuilding(building)) continue;
      for (const neighbour of around(building.box)) {
        if (!drawnBuilding(neighbour) || sharedGround(building, neighbour) <= SLIVER) continue;
        const [lower, higher] = building.top < neighbour.top ? [building, neighbour] : [neighbour, building];
        if (!trim(lower, higher, .6)) trim(higher, lower, .6);
      }
    }
  }
  hideBuriedParts(buildings);
}

// Hides parts of one outline that lie wholly inside a sibling part in both footprint and height (duplicate or
// same-height nested OSM parts that only z-fight); taller parts rising out of a lower part stay untouched.
function hideBuriedParts(buildings: readonly MapBuilding[]): void {
  const solid = (b: MapBuilding): number => ringArea(b.rings[0] ?? []) - b.rings.slice(1).reduce((s, h) => s + ringArea(h), 0);
  for (const whole of buildings) {
    if (!whole.outline || !whole.parts || whole.parts.length < 2) continue;
    const parts = whole.parts.map((index) => buildings[index]).filter((p): p is MapBuilding => !!p && !p.hidden && !p.shed);
    for (const a of parts) {
      if (a.hidden) continue;
      const areaA = solid(a);
      if (areaA <= 0) continue;
      for (const b of parts) {
        if (b === a || b.hidden || !boxesMeet(a.box, b.box)) continue;
        if (a.base < b.base - 1e-4 || a.top > b.top + 1e-4) continue;
        const sameSpan = Math.abs(a.base - b.base) <= 1e-4 && Math.abs(a.top - b.top) <= 1e-4;
        const areaB = solid(b);
        if (sameSpan && (areaA > areaB + 1e-4 || (Math.abs(areaA - areaB) <= 1e-4 && a.index < b.index))) continue;
        if (footprintOverlap(a.rings, b.rings) >= INSIDE * areaA) {
          a.hidden = true;
          break;
        }
      }
    }
    whole.parts = whole.parts.filter((index) => !buildings[index]?.hidden);
  }
}

// Cuts a building back to the outer side of one of the other's walls, the one that keeps most of it, when that
// leaves at most a sliver shared and most of the building standing.
function trim(b: MapBuilding, keep: MapBuilding, minimum = KEEP): boolean {
  const wall = keep.rings[0] ?? [];
  let best: { rings: Point2[][]; kept: number } | undefined;
  for (let i = 0; i < wall.length; i++) {
    const p = wall[i]!, q = wall[(i + 1) % wall.length]!;
    if (p[0] === q[0] && p[1] === q[1]) continue;
    // Outside the wall is to its right: the left of the wall run backwards.
    const rings = b.rings.map((ring) => crossings(ring, q, p) <= 2 ? keepLeft(ring, q, p) : []);
    if ((rings[0]?.length ?? 0) < 3) continue;
    // Never drop a courtyard hole that still lies inside the trimmed outer ring: filling a hole expands the building.
    if (b.rings.slice(1).some((hole, j) => (rings[j + 1]?.length ?? 0) < 3 && footprintOverlap([hole], [rings[0]!]) > SLIVER / 2)) continue;
    const kept = rings.filter((ring, j) => j === 0 || ring.length >= 3);
    const standing = ringArea(kept[0]!) - kept.slice(1).reduce((sum, ring) => sum + ringArea(ring), 0);
    if (footprintOverlap(kept, keep.rings) <= SLIVER / 2 && standing > (best?.kept ?? 0)) best = { rings: kept, kept: standing };
  }
  if (!best || best.kept < minimum * area(b)) return false;
  const outer = best.rings[0]!;
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity, x = 0, z = 0;
  for (const [px, pz] of outer) {
    [l, r, n, f] = [Math.min(l, px), Math.max(r, px), Math.min(n, pz), Math.max(f, pz)];
    [x, z] = [x + px / outer.length, z + pz / outer.length];
  }
  Object.assign(b, { rings: best.rings, box: [l, r, n, f], centre: [x, z] });
  return true;
}

// How many times a ring crosses the line through p and q: a cut that crosses it more often splits it in pieces.
function crossings(ring: readonly Point2[], p: Point2, q: Point2): number {
  const left = (a: Point2): boolean => (q[0] - p[0]) * (a[1] - p[1]) - (q[1] - p[1]) * (a[0] - p[0]) >= 0;
  return ring.filter((a, i) => left(a) !== left(ring[(i + 1) % ring.length]!)).length;
}

// A part goes to the smallest plain building holding it: the bake files it under the first outline holding its middle,
// which may hold the building it belongs to as well.
function* rehomeParts(buildings: readonly MapBuilding[], around: BuildingsIn): Generator<void, void, void> {
  const moved = new Set<MapBuilding>(), outlines = new Set(buildings.filter((b) => b.outline));
  for (const [i, part] of buildings.entries()) {
    if (i % PACE === PACE - 1) yield;
    const whole = part.partOf === undefined ? undefined : buildings[part.partOf];
    if (!whole) continue;
    const [x, z] = part.centre;
    let home = whole;
    for (const b of around([x, x, z, z]))
      if (b !== whole && b.partOf === undefined && !outlines.has(b) && area(b) < area(home) && pointInRing(part.centre, b.rings[0] ?? [])
        && footprintOverlap(part.rings, b.rings) >= INSIDE * area(part)) home = b;
    if (home === whole) continue;
    whole.parts = (whole.parts ?? []).filter((index) => index !== part.index);
    home.outline = true;
    home.parts = [...home.parts ?? [], part.index];
    part.partOf = home.index;
    moved.add(whole);
  }
  // An outline left with no parts draws itself again.
  for (const whole of moved) if (!whole.parts?.length) {
    delete whole.outline;
    delete whole.parts;
  }
}
