// Whoever a square puts where a wall is finds the same free place as by trying them all, one after the other, but without asking for each.
import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { loadCityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { clearObstacles } from "../layout/street-square-apart.ts";
import type { CrowdPlaceArea } from "../layout/street-crowd-index.ts";
import { CITY_UNIT } from "@noopolis/model";
import { outdoorAreas } from "./park-activity.ts";

const APART = .56 / CITY_UNIT;
type Block = (x: number, z: number) => boolean;
interface Pose { readonly id: string; readonly x: number; readonly y: number; readonly z: number; readonly heading: number; readonly moving: boolean; readonly activity: string }

/** Every place tried in turn, for each person: eight to a ring, then sixteen, then round the middle of the square. */
function slow(poses: Pose[], area: CrowdPlaceArea, blocked: Block): Pose[] {
  const maxR = 2 * Math.hypot(area.halfW, area.halfD), dropped = new Set<number>(), unresolved: number[] = [];
  const taken: Block = (x, z) => blocked(x, z) || area.obstructed!(x, z);
  const find = (i: number, cx: number, cz: number, first: number, last: number, grows: (radius: number) => number, spokes: number): boolean => {
    for (let radius = first; radius <= last; radius = grows(radius)) for (let j = 0, n = radius ? spokes : 1; j < n; j++) {
      const angle = spokes === 8 ? j * Math.PI / 4 : j * Math.PI * 2 / n, x = cx + radius * Math.cos(angle), z = cz + radius * Math.sin(angle);
      if (!pointInRing([x, z], area.ring!) || taken(x, z) || poses.some((p, k) => k !== i && !dropped.has(k) && (p.x - x) ** 2 + (p.z - z) ** 2 < APART ** 2)) continue;
      poses[i] = { ...poses[i]!, x, z, y: area.y + (area.rise?.(x, z) ?? 0) };
      return true;
    }
    return false;
  };
  for (const [i, { x, z, activity }] of poses.entries()) if (activity !== "sitting" && taken(x, z) && !find(i, x, z, APART / 2, maxR, (r) => r * 1.5, 8)) unresolved.push(i);
  for (const i of unresolved) if (!find(i, poses[i]!.x, poses[i]!.z, APART / 2, Math.max(4, maxR * 1.5), (r) => r * 1.35, 16)
    && !find(i, area.x, area.z, 0, Math.max(4, maxR * .75), (r) => r ? r * 1.4 : APART, 12)) dropped.add(i);
  return poses.filter((_, i) => !dropped.has(i));
}
const random = (seed: number) => (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
/** People all over a square and a little beside it, some of them walking, some at its benches. */
const crowd = (area: CrowdPlaceArea, count: number, next: () => number): Pose[] => Array.from({ length: count }, (_, i) => ({ id: "p" + i, x: area.x + (next() - .5) * 2.1 * area.halfW, y: area.y,
  z: area.z + (next() - .5) * 2.1 * area.halfD, heading: 0, moving: i % 3 === 0, activity: i % 11 ? "browsing" : "sitting" }));
const road: Block = (x, z) => Math.abs(Math.sin(x / 9) + Math.cos(z / 13)) < .05;

let squares: CrowdPlaceArea[] = [];
beforeAll(async () => {
  await loadCityMap("rome");
  squares = outdoorAreas(cityMapScene(romeSociety(), false, false)).filter((area) => area.walled && area.ring);
}, 60_000);

test("on the squares of Rome everybody finds the place a full search finds, first and again, whatever the road", () => {
  let moved = 0;
  for (const [n, area] of squares.entries()) {
    const next = random(n + 1), standing = crowd(area, 60, next);
    for (const blocked of [road, () => false, road]) for (let again = 0; again < 2; again++) {
      // Those who walk are elsewhere each time, those who stand are not.
      const poses = standing.map((p) => p.moving ? { ...p, x: p.x + next(), z: p.z - next() } : p), want = slow([...poses], area, blocked);
      assert.deepEqual(clearObstacles([...poses], area, blocked), want, area.id);
      moved += want.filter((p) => !poses.includes(p as typeof poses[number])).length;
    }
  }
  assert.ok(squares.length >= 8 && moved > 300, `${squares.length} squares, ${moved} people moved`);
}, 30_000);

test("more people in one line than are kept each find their own place", () => {
  const area = squares.reduce((a, b) => b.halfD > a.halfD ? b : a);
  for (let i = 0; i < 1500; i++) {
    const pose = { id: "p", x: area.x, y: area.y, z: area.z + (i / 750 - 1) * area.halfD, heading: 0, moving: false, activity: "browsing" };
    assert.deepEqual(clearObstacles([pose], area, road), slow([pose], area, road), String(i));
  }
});

test("as far as a place is walled in, nothing round it is free", () => {
  let sure = 0;
  for (const [n, area] of squares.entries()) {
    const next = random(n + 50);
    for (let i = 0; i < 150; i++) {
      const x = area.x + (next() - .5) * 3 * area.halfW, z = area.z + (next() - .5) * 3 * area.halfD, far = area.walled!(x, z);
      if (far <= 0) continue;
      sure++;
      for (let k = 0; k < 24; k++) { const r = (far - 1e-6) * (k % 4 ? next() : 1), a = next() * 7; assert.ok(area.obstructed!(x + r * Math.cos(a), z + r * Math.sin(a)), `${area.id} ${x}, ${z}, ${r} of ${far}`); }
    }
  }
  assert.ok(sure > 200, `${sure} places walled in`);
}, 30_000);

test("the second plan of a square asks for few walls", () => {
  let first = 0, second = 0, full = 0;
  for (const [n, area] of squares.entries()) {
    let asked = 0;
    const counted: CrowdPlaceArea = { ...area, obstructed: (x, z) => { asked++; return area.obstructed!(x, z); } }, poses = crowd(area, 90, random(n + 9));
    const count = (job: () => unknown): number => { asked = 0; job(); return asked; };
    full += count(() => slow([...poses], counted, road));
    first += count(() => clearObstacles([...poses], counted, road));
    second += count(() => clearObstacles([...poses], counted, road));
  }
  assert.ok(first < full / 2 && second < full / 4, `${full} in a full search, ${first} at first, ${second} again`);
});
