// Where someone stands at a home room's window: inside an outer wall of the building, a step in from it (the sill that
// far ahead), facing out, before one of the wall's windows when its columns are known, clear of the furniture the room
// recorded, two side by side where the wall is long enough (a couple at the window, or at two).
// Room metres (plan-furnish-home.ts): x across the room about its middle, z toward its door side. Pure geometry.
import type { PlacedFixture } from "./city-solids.ts";
import { homeStand, type HomePlace } from "./home-place.ts";
import { fixtureFootprint, isFixtureName, type FixtureName } from "./interior-kit.ts";

type Point2 = readonly [number, number];
// How far in from the wall one stands, the room kept clear around the feet, the gap between two people, the step along
// the wall, and how close to the room's door a window spot may be.
const IN = .5, CLEAR = .28, APART = .62, STEP = .2, DOOR = 1.1;
// Either side of a window's middle, in window columns, for two at one window.
const SHARE = .16;

/** Up to two places at the windows of a room `width` by `depth`: `outer` are the building's outer walls and `door` the
 * room's door, in room metres; `fixtures` what the room's furnishing recorded; `street` the way the street front faces,
 * whose windows come first when two can stand there; `bay` the width of the facade's window columns. */
export function windowPlaces(outer: readonly (readonly [Point2, Point2])[], width: number, depth: number,
  fixtures: readonly PlacedFixture[], door?: Point2, street?: Point2, bay?: number): HomePlace[] {
  const blocks = fixtures.filter((f) => isFixtureName(f.name))
    .map((f) => fixtureFootprint(f.name as FixtureName, [f.at[0] ?? 0, f.at[1] ?? 0, f.at[2] ?? 0], f.heading, f.scale));
  const inside = (x: number, z: number): boolean => Math.abs(x) <= width / 2 - CLEAR && Math.abs(z) <= depth / 2 - CLEAR;
  const clear = (x: number, z: number): boolean => blocks.every(([l, r, n, f]) => x + CLEAR <= l || x - CLEAR >= r || z + CLEAR <= n || z - CLEAR >= f) &&
    (!door || Math.hypot(x - door[0], z - door[1]) >= DOOR);
  let best: { at: [number, number][]; heading: number; score: number } | undefined;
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
      // Before the wall's windows (its columns `bay` apart, as the facade draws them) where one is free: two at two
      // windows side by side, else both at one; elsewhere, nearest the middle of what is free and a second beside it.
      const columns = bay ? Math.max(1, Math.round(length / bay)) : 0, gap = columns ? length / columns : 0;
      const point = (t: number): [number, number] => [a[0] + ux * t + nx * IN, a[1] + uz * t + nz * IN];
      const free = (t: number): boolean => { const [x, z] = point(t); return t > 0 && t < length && inside(x, z) && clear(x, z); };
      const at = columns ? beforeWindows(Array.from({ length: columns }, (_, c) => (c + .5) * gap).filter(free), gap, free).map(point) : [];
      if (!at.length) {
        const mid = run[Math.floor(run.length / 2)]!, apart = (p: readonly number[]): number => Math.hypot(p[0]! - mid[0], p[1]! - mid[1]);
        const pair = run.find((p) => apart(p) >= APART - 1e-6 && apart(p) <= APART + STEP);
        at.push([mid[0], mid[1]], ...pair ? [[pair[0], pair[1]] as [number, number]] : []);
      }
      const front = street && -nx * street[0] - nz * street[1] > .7 ? 500 : 0;
      const score = at.length * 1000 + front + run.length;
      if (!best || score > best.score) best = { at, heading: Math.atan2(-nz, -nx), score };
    }
  }
  const heading = best?.heading ?? 0;
  return (best?.at ?? []).map(([x, z]) => ({ ...homeStand(x, z, heading, false, { kind: "stand", sill: IN }), window: true }));
}

// Along a wall, where two stand before its free windows (at `columns` along it, `gap` apart): the middle one and the next
// when both are free, else both at the middle one; one alone where only that fits.
function beforeWindows(columns: readonly number[], gap: number, free: (t: number) => boolean): number[] {
  const mid = columns[Math.floor(columns.length / 2)];
  if (mid === undefined) return [];
  const next = columns.find((t) => Math.abs(Math.abs(t - mid) - gap) < 1e-6);
  if (next !== undefined) return [mid, next];
  // Either side of its middle, or as near that as the furniture lets them stand.
  const side = SHARE * gap, centre = [0, .5, -.5].map((k) => mid + k * side).find((c) => free(c - side) && free(c + side));
  return centre === undefined ? [mid] : [centre - side, centre + side];
}
