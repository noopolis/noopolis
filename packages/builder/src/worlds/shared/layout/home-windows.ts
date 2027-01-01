// Where someone stands at a home room's window: inside an outer wall of the building, a step in from it (the sill that
// far ahead), facing out, before one of the wall's windows when the facade's are known, clear of the furniture the room
// recorded, two side by side where the wall is long enough, and more at the other free windows for a larger household.
// Room metres (plan-furnish-home.ts): x across the room about its middle, z toward its door side. Pure geometry.
import type { PlacedFixture } from "./city-solids.ts";
import { metres } from "./vehicle-sizes.ts";
import { homeStand, STANDING_PHONE_REACH, type HomePlace } from "./home-place.ts";
import { fixtureFootprint, isFixtureName, type FixtureName } from "./interior-kit.ts";

type Point2 = readonly [number, number];
// How far in from the wall one stands, the room kept clear around the feet, the gap between two people, the step along
// the wall, and how close to the room's door a window spot may be.
const IN = .5, CLEAR = .28, APART = .62, STEP = .2, DOOR = 1.1;
// The most people one window wall gives a spot to; either side of a window's middle, in window columns, for two at one
// window; how far off a wall a window may lie and be its, and the column width taken where a wall has one window.
const MOST = 4, SHARE = .16, ON_WALL = .35, BAY = 1.1;

/** Places at the windows of a room (two side by side, then up to MOST across the available walls) `width` by `depth`: `outer` are the building's outer walls and `door` the
 * room's door, in room metres; `fixtures` what the room's furnishing recorded; `street` the way the street front faces,
 * whose windows come first when two can stand there; `windows` the middle of each window column the facade draws. */
export function windowPlaces(outer: readonly (readonly [Point2, Point2])[], width: number, depth: number,
  fixtures: readonly PlacedFixture[], door?: Point2, street?: Point2, windows?: readonly Point2[]): HomePlace[] {
  const blocks = fixtures.filter((f) => isFixtureName(f.name))
    .map((f) => fixtureFootprint(f.name as FixtureName, [f.at[0] ?? 0, f.at[1] ?? 0, f.at[2] ?? 0], f.heading, f.scale));
  const inside = (x: number, z: number): boolean => Math.abs(x) <= width / 2 - CLEAR && Math.abs(z) <= depth / 2 - CLEAR;
  const clear = (x: number, z: number): boolean => blocks.every(([l, r, n, f]) => x + CLEAR <= l || x - CLEAR >= r || z + CLEAR <= n || z - CLEAR >= f) &&
    (!door || Math.hypot(x - door[0], z - door[1]) >= DOOR);
  const walls: { at: Point2[]; run: Point2[]; heading: number; score: number }[] = [];
  for (const [a, b] of outer) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < .6) continue;
    const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length;
    // The wall's side that faces into the room: the one whose step in from its middle lands inside it.
    for (const side of [1, -1]) {
      const nx = -uz * side, nz = ux * side, run: [number, number][] = [];
      for (let t = STEP; t <= length - STEP; t += STEP) {
        const x = a[0] + ux * t + nx * IN, z = a[1] + uz * t + nz * IN;
        if (inside(x, z) && clear(x, z)) run.push([x, z]);
      }
      if (!run.length) continue;
      // Before the wall's windows (as the facade draws them) where one is free: two at two windows side by side, else both
      // at one; elsewhere, nearest the middle of what is free and a second beside it.
      const point = (t: number): [number, number] => [a[0] + ux * t + nx * IN, a[1] + uz * t + nz * IN];
      const free = (t: number): boolean => { const [x, z] = point(t); return t > 0 && t < length && inside(x, z) && clear(x, z); };
      const columns = (windows ?? []).filter(([x, z]) => Math.abs((x - a[0]) * uz - (z - a[1]) * ux) < ON_WALL)
        .map(([x, z]) => (x - a[0]) * ux + (z - a[1]) * uz).filter((t) => t > 0 && t < length).sort((p, q) => p - q);
      const gap = columns.slice(1).reduce((least, t, c) => Math.min(least, t - columns[c]!), Infinity);
      const at = beforeWindows(columns.filter(free), gap < Infinity ? gap : BAY, free).map(point);
      if (!at.length) {
        const mid = run[Math.floor(run.length / 2)]!, apart = (p: readonly number[]): number => Math.hypot(p[0]! - mid[0], p[1]! - mid[1]);
        const pair = run.find((p) => apart(p) >= APART - 1e-6 && apart(p) <= APART + STEP);
        at.push([mid[0], mid[1]], ...pair ? [[pair[0], pair[1]] as [number, number]] : []);
      }
      const front = street && -nx * street[0] - nz * street[1] > .7 ? 500 : 0;
      const score = at.length * 1000 + front + run.length;
      walls.push({ at, run, heading: Math.atan2(-nz, -nx), score });
    }
  }
  walls.sort((a, b) => b.score - a.score);
  const best = walls[0];
  if (!best) return [];
  // Leave the deepest curtain fold and four centimetres clear of an outstretched phone.
  const back = Math.max(0, metres(.342 + STANDING_PHONE_REACH + .04) - IN);
  const stand = ([x, z]: Point2, heading: number): HomePlace => {
    const place = homeStand(x, z, heading, false, { kind: "stand", sill: IN });
    const px = x - back * Math.cos(heading), pz = z - back * Math.sin(heading);
    place.window = true;
    if (inside(px, pz) && clear(px, pz)) place.phoneAt = [px, place.at[1], pz];
    return place;
  };
  const chosen = best.at.map(p => stand(p, best.heading));
  const apart = (p: Point2): boolean => chosen.every(q => Math.hypot(p[0] - q.at[0], p[1] - q.at[2]) >= APART - 1e-6);
  for (const wall of walls) {
    const [x, z] = wall.at[0]!;
    const distance = (p: Point2): number => Math.hypot(p[0] - x, p[1] - z);
    for (const p of [...wall.at, ...wall.run.sort((a, b) => distance(a) - distance(b))]) {
      if (chosen.length >= MOST) return chosen;
      if (apart(p)) chosen.push(stand(p, wall.heading));
    }
  }
  return chosen;
}

// Along a wall, where two stand before its free windows (at `columns` along it, `gap` apart): the middle one and the next
// when both are free, else both at the middle one; one alone where only that fits.
function beforeWindows(columns: readonly number[], gap: number, free: (t: number) => boolean): number[] {
  const mid = columns[Math.floor(columns.length / 2)];
  if (mid === undefined) return [];
  const next = columns.find((t) => t !== mid && Math.abs(t - mid) < gap * 1.05);
  if (next !== undefined) return [mid, next];
  // Either side of its middle, or as near that as the furniture lets them stand.
  const side = SHARE * gap, centre = [0, .5, -.5].map((k) => mid + k * side).find((c) => free(c - side) && free(c + side));
  return centre === undefined ? [mid] : [centre - side, centre + side];
}
