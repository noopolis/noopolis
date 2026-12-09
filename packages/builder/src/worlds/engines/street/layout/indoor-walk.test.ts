import assert from "node:assert/strict";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/catalog/index.ts";
import { floorInWorld } from "../../../shared/layout/city-floors.ts";
import { anchorsOnly } from "../../../shared/three/city-mesh.ts";
import { indoorEdges, pedestrianGraph } from "./indoor-navigation.ts";
import { indoorWalk } from "../../../shared/layout/indoor-walk.ts";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { streetPose } from "../three/street-movement.ts";
import { createStreetRouter } from "./street-paths.ts";
import type { Society, Team } from "@noopolis/model";
import { must } from "../../../shared/layout/layout-test-support.ts";
import type { Point3 } from "../../../shared/layout/street-turns.ts";
import type { WalkAnchor, WalkNavigation } from "./indoor-navigation.ts";

// What these tests read of a resolved anchor, a walked pose and a drawn floor.
type Route = ((progress: number) => { at: number[] }) & { legs: { a: { at: number[] }; b: { at: number[] } }[] };
interface Spot { at: number[]; siteId: string; seated?: boolean; interiorScale: number; door: number[]; indoor(from?: Spot, to?: Spot): Route }
interface Walked { at: number[]; scale?: number; surface?: string; inside?: { id: string; floor: number } }
interface DrawnFloor { base: number; stairs: { foot: Point3; top: Point3 }; partitions: [Point3, Point3][]; passages: { door: Point3 }[] }

const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - must(b[i])));
const sequence = <T>(items: T[]): T[] => items.filter((value, i) => !i || items[i - 1] !== value);

test("only the narrow side of a facade door shares a passage between arriving and departing walkers", () => {
  const floor = { index: 0, sy: 1, base: .2, hallZ: 0, passages: [{ bounds: [0, 6, 1, 5], door: [3, .2, 1] }] };
  function through(x: number) {
    const entrance: Point3 = [x, .13, 5.4], building = { id: "school", entrance };
    const room = { at: [2, .2, 3], inside: { id: building.id, floor: 0 }, indoor: indoorWalk(building, () => floor as unknown as ReturnType<Parameters<typeof indoorWalk>[1]>) };
    // The router and the edge planner name the walker slightly differently; both read the same anchor.
    const anchor = room as unknown as WalkAnchor;
    const enter = indoorEdges(undefined, anchor), leave = indoorEdges(anchor, undefined);
    const nav: WalkNavigation = { nodes: [], links: [] }, graph = pedestrianGraph(nav, 1);
    graph.gates(enter, 0, 1);
    graph.gates(leave, 0, 1);
    graph.finish();
    return { nav, enter, leave };
  }
  const { nav, enter, leave } = through(0);
  const section = must(enter[0]).single;
  assert.match(section || "", /^walk\/threshold\/school\//);
  assert.equal(must(leave.at(-1)).single, section);
  assert.deepEqual(nav.single_file, [section]);
  const [first, second] = nav.links.filter(edge => edge[2] === section);
  const [a, b] = must(first), [c, d] = must(second);
  assert.deepEqual([a, b], [d, c]);
  assert.equal(through(3).nav.single_file, undefined);
});

function trace(project: Society, render: typeof metropolisScene, id: string, from: string, to: string) {
  const city = render(project), route = createStreetRouter(city);
  const resolve = streetLocator(city, project, streetNavigation(city, project).resolve);
  const spotOf = (key: string, who: string): Spot => resolve(key, who) as unknown as Spot;
  const start = spotOf(from, id), end = spotOf(to, id), person = must(project.people.find(p => p.id === id));
  const locate = ((key: string | undefined) => (key === from ? start : end)) as unknown as Parameters<typeof streetPose>[1];
  const scale = render === neighborhoodScene ? .7 : 1;
  const poses = Array.from({ length: 1201 }, (_, i): Walked => streetPose({
    id, from, to, mode: "walk", moving: true, progress: i / 1200,
  }, locate, route, person, scale) as unknown as Walked);
  const floors = new Map<string, DrawnFloor>();
  for (const p of poses.filter(p => p.inside)) {
    const { id: building, floor: index } = must(p.inside), key = building + "/" + index;
    if (!floors.has(key)) floors.set(key, floorInWorld(must(city.buildings?.get(building)) as unknown as Parameters<typeof floorInWorld>[0], index, anchorsOnly) as unknown as DrawnFloor);
    const floor = must(floors.get(key));
    for (const [a, b] of floor.partitions) {
      const [px = 0, , pz = 0] = p.at;
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[2]) * dz) / (dx * dx + dz * dz)));
      const gap = Math.hypot(px - a[0] - dx * t, pz - a[2] - dz * t);
      assert.ok(gap > .025, id + " walked into a physical partition on " + key);
    }
  }
  assert.ok(distance(must(poses[0]).at, start.at) < .00001);
  assert.ok(distance(must(poses.at(-1)).at, end.at) < .00001);
  assert.equal(must(poses[0]).scale, Math.min(scale, start.interiorScale));
  assert.equal(must(poses.at(-1)).scale, Math.min(scale, end.interiorScale));
  if (start.siteId !== end.siteId) assert.ok(poses.some(p => !p.inside && p.scale === scale));
  for (let i = 1; i < poses.length; i++)
    assert.ok(distance(must(poses[i]).at, must(poses[i - 1]).at) < .23, "the path stays continuous across each threshold");
  return { city, poses, floors, start, end };
}

test("an upstairs resident walks down to the street, and another climbs two floors to get home", () => {
  const project = gridSociety(3, { layout: "metropolis" });
  const down = trace(project, metropolisScene, "samir-patel", "home-2", "north-clinic");
  assert.ok(down.start.seated && down.end.seated);
  assert.ok(down.poses.some(p => p.inside?.id === down.end.siteId && p.surface === "aisle"));
  assert.deepEqual(down.start.indoor(down.start, down.start)(.5).at, down.start.at);
  assert.deepEqual(sequence(down.poses.filter(p => p.inside?.id === down.start.siteId).map(p => must(p.inside).floor)), [1, 0]);
  const onStairs = down.poses.filter(p => p.surface === "stairs" || p.surface === "landing");
  const low = must(down.floors.get(down.start.siteId + "/0")), high = must(down.floors.get(down.start.siteId + "/1"));
  const mid = [(low.stairs.foot[0] + high.stairs.top[0]) / 2, (low.base + high.base) / 2,
    (low.stairs.foot[2] + high.stairs.top[2]) / 2];
  assert.ok(onStairs.some(p => distance(p.at, mid) < .12), "the floor change occurs over the drawn staircase");
  assert.ok(down.poses.some(p => distance(p.at, down.start.door) < .02));
  assert.ok(down.poses.some(p => distance(p.at, down.end.door) < .02));
  const up = trace(project, metropolisScene, "clara-silva", "north-bakery", "home-3");
  assert.deepEqual(sequence(up.poses.filter(p => p.inside?.id === up.end.siteId).map(p => must(p.inside).floor)), [0, 1, 2]);
  const neighborhood = trace(project, neighborhoodScene, "samir-patel", "home-2", "north-clinic");
  assert.ok(neighborhood.poses.some(p => p.surface === "doorway"));
});

test("visits between apartments stay inside, and a workplace's departments connect through their actual doors", () => {
  const project = gridSociety(3, { layout: "metropolis" });
  const visit = trace(project, metropolisScene, "samir-patel", "home-2", "home-3");
  assert.ok(visit.poses.every(p => p.inside?.id === visit.start.siteId));
  assert.deepEqual(sequence(visit.poses.map(p => must(p.inside).floor)), [1, 2]);
  const office = must(project.teams.find(team => team.id === "north-press"));
  office.sceneRenderer = "building";
  for (const id of ["reporting", "editing"]) project.teams.push({ id, name: id, parentId: office.id, groupType: "Team" } as Team);
  for (const p of project.people) if (p.teamIds.includes(office.id))
    p.teamIds = [must(p.teamIds[0]), p.id === "nora-lin" ? "editing" : "reporting"];
  const meeting = trace(project, metropolisScene, "nora-lin", "editing", "reporting");
  assert.ok(meeting.poses.every(p => p.inside?.id === office.id && p.inside.floor === 0));
  const floor = must(meeting.floors.get(office.id + "/0"));
  assert.equal(floor.passages.length, 2);
  for (const { door } of floor.passages)
    assert.ok(meeting.poses.some(p => distance(p.at, door) < .025), "visit passes through the center of the room's opening");
});

test("a student entering a classroom from the street keeps clear of every other desk on the way", () => {
  const project = gridSociety(20, { layout: "metropolis" });
  for (const child of project.people.filter(p => p.householdRole === "child").slice(0, 8)) {
    child.teamIds = [must(child.teamIds[0]), "north-school"];
  }
  const city = metropolisScene(project);
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const clearOf = ([px = 0, , pz = 0]: number[], [ax = 0, , az = 0]: number[], [bx = 0, , bz = 0]: number[]): number => {
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(px - ax - t * dx, pz - az - t * dz);
  };
  const students = project.people.filter(p => p.teamIds?.includes("north-school"));
  const seats = students.map(p => ({ id: p.id, spot: locate("north-school", p.id) as unknown as Spot })).filter(s => s.spot.seated);
  assert.ok(seats.length >= 8, "the school seats its students");
  const tight: string[] = [];
  for (const { id, spot } of seats) {
    const body = .65 * spot.interiorScale;
    const walks: [Spot | undefined, Spot | undefined][] = [[undefined, spot], [spot, undefined]];
    for (const [from, to] of walks)
      for (const { a, b } of spot.indoor(from, to).legs)
        for (const other of seats) if (other.id !== id && Math.abs(must(other.spot.at[1]) - must(a.at[1])) < .5 &&
          clearOf(other.spot.at, a.at, b.at) < body - 1e-6)
          tight.push(id + " passes " + other.id);
  }
  assert.deepEqual(tight, [], "a seated classmate would hold everyone behind them at the door for hours");
});
