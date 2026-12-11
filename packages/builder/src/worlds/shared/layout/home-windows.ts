// Where someone stands at a home room's window: inside an outer wall of the building, a step in from it, facing out,
// clear of the furniture the room recorded, two side by side where the wall is long enough (a couple at the window).
// Room metres (plan-furnish-home.ts): x across the room about its middle, z toward its door side. Pure geometry.
import type { PlacedFixture } from "./city-solids.ts";
import { homeStand, type HomePlace } from "./home-place.ts";
import { fixtureFootprint, isFixtureName } from "./interior-kit.ts";

type Point2 = readonly [number, number];
// How far in from the wall one stands, the room kept clear around the feet, the gap between two people, the step along
// the wall, and how close to the room's door a window spot may be.
const IN = .5, CLEAR = .28, APART = .62, STEP = .2, DOOR = 1.1;
// Half the run of wall a screen takes (home-screen.ts hangs a TV about a metre wide).
const SCREEN = .6;

/** Up to two places at the windows of a room `width` by `depth`: `outer` are the building's outer walls and `door` the
 * room's door, in room metres; `fixtures` what the room's furnishing recorded; `street` the way the street front faces,
 * whose windows come first
 * when two can stand there. */
export function windowPlaces(outer: readonly (readonly [Point2, Point2])[], width: number, depth: number,
  fixtures: readonly PlacedFixture[], door?: Point2, street?: Point2): HomePlace[] {
  const blocks = fixtures.flatMap((f) => {
    const x = f.at[0] ?? 0, z = f.at[2] ?? 0;
    if (f.watch) return [[x - SCREEN, x + SCREEN, z - SCREEN, z + SCREEN] as const];
    return isFixtureName(f.name) ? [fixtureFootprint(f.name, [x, f.at[1] ?? 0, z], f.heading, f.scale)] : [];
  });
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
      // Nearest the middle of what is free, and a second beside the first where it fits.
      const mid = run[Math.floor(run.length / 2)]!, pair = run.find((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) >= APART - 1e-6 &&
        Math.hypot(p[0] - mid[0], p[1] - mid[1]) <= APART + STEP);
      const front = street && -nx * street[0] - nz * street[1] > .7 ? 500 : 0;
      const at = pair ? [mid, pair] : [mid], score = at.length * 1000 + front + run.length;
      if (!best || score > best.score) best = { at, heading: Math.atan2(-nz, -nx), score };
    }
  }
  const heading = best?.heading ?? 0;
  return (best?.at ?? []).map(([x, z]) => ({ ...homeStand(x, z, heading), window: true }));
}
