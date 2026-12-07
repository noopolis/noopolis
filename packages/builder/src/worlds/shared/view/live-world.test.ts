import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields } from "@noopolis/model";
import { buildingLayout } from "../layout/building-layout.ts";
import { romanRegionalFixture } from "../../engines/street/layout/roman-regional-test-fixture.ts";
import { romanEmpireScene } from "../../engines/street/layout/roman-empire-scene.ts";
import { metropolisScene, neighborhoodScene } from "../../engines/street/layout/street-models.ts";
import { buildingMesh } from "../three/building-mesh.ts";
import { cutawayBuilder } from "../three/city-cutaway.ts";
import { summitScene } from "../../engines/building/view/summit-scene.ts";
import { blankProject, canalWard, presets, projectFromTemplate } from "../../../simulation/catalog/index.ts";
import { visibleSpans } from "../three/city-mesh.ts";
import { sceneCamera as cityCamera } from "../layout/scene-camera.ts";
import type { Point3 } from "../layout/street-turns.ts";
import { placeAt } from "./scene-picking.ts";
import { buildingLocator, graphLocator, streetLocator } from "../layout/live-anchors.ts";
import type { Anchor, Placed } from "../layout/live-anchor-types.ts";
import { streetNavigation } from "../layout/street-site-navigation.ts";
import { agentPose, liveSummary, normalizeLiveFrame, routePoint, routeWaypoint } from "../../contract/live-frame.ts";
import { createStreetRouter } from "../../engines/street/layout/street-paths.ts";
import { streetPose } from "../../engines/street/three/street-movement.ts";
import { summitWorld } from "../../../simulation/summit/index.ts";

const near = (a: readonly number[], b: readonly number[], slack = 1e-9): boolean =>
  a.every((v, i) => Math.abs(v - (b[i] ?? NaN)) <= slack);
const must = <T>(value: T | null | undefined): T => {
  assert.ok(value !== null && value !== undefined, "the value is there");
  return value;
};
// An anchor that puts an agent on stage, with the fields its walk reads.
const placed = (anchor: Anchor): Placed => {
  assert.ok(!anchor.offstage, "the anchor is on stage");
  return anchor;
};
const inShell = (at: readonly number[], b: { x: number; z: number; shell: { width: number; depth: number } }): boolean =>
  Math.abs((at[0] ?? NaN) - b.x) <= b.shell.width / 2 && Math.abs((at[2] ?? NaN) - b.z) <= b.shell.depth / 2;

test("a frame is cleaned once and a trip becomes a stay at either end", () => {
  assert.equal(normalizeLiveFrame(null), null);
  const frame = must(normalizeLiveFrame({
    tick: 4, loop: 1,
    agents: [
      { id: "a", from: "x", to: "y", progress: 0.5, bend: -0.2 },
      { id: "b", from: "x", to: "y", progress: 1 },
      { id: "c", from: "x", to: "y", progress: 0 },
      { id: "d", place: "home" },
      { id: "a", place: "duplicate" }, { place: "nobody" },
    ],
    weather: { cloud: 2, rain: -1, wet: 0.5, sun: NaN, wind: 0.25, direction: -90 },
  }));
  assert.deepEqual(frame.agents.map((a) => [a.id, a.moving, a.place]),
    [["a", true, undefined], ["b", false, "y"], ["c", false, "x"], ["d", false, "home"]]);
  assert.deepEqual(frame.weather, { cloud: 1, rain: 0, wet: 0.5, sun: 0, wind: 0.25, direction: 270 });
  assert.equal(must(normalizeLiveFrame({ agents: [] })).weather, null);
  assert.equal(liveSummary(frame), "Live preview. 1 agent travelling. 3 agents in place. overcast, wet ground, breeze.");
});

test("a route passes through a waypoint beside its midpoint at the signed bend fraction", () => {
  const a: Point3 = [0, 0, 0], b: Point3 = [10, 2, 0];
  assert.ok(near(routePoint(a, b, 0, 0.3), a));
  assert.ok(near(routePoint(a, b, 1, 0.3), b));
  assert.ok(near(routePoint(a, b, 0.5, 0), [5, 1, 0]));
  assert.ok(near(routeWaypoint(a, b, 0.3), [5, 1, 3]));
  assert.ok(near(routePoint(a, b, 0.5, 0.3), [5, 1, 3]));
  assert.ok(near(routePoint(a, b, 0.5, -0.3), [5, 1, -3]));
  assert.ok(routePoint(a, b, 0.25, 0.3)[2] > 0 && routePoint(a, b, 0.25, 0.3)[2] < 3);
});

test("hidden figures leave the remaining vertex ranges in order", () => {
  const figures = new Map<string, [number, number][]>([["a", [[6, 12], [30, 36]]], ["b", [[12, 18]]]]);
  assert.deepEqual(visibleSpans(figures, new Set(), 0, 40), [[0, 40]]);
  assert.deepEqual(visibleSpans(figures, new Set(["a"]), 0, 40), [[0, 6], [12, 30], [36, 40]]);
  assert.deepEqual(visibleSpans(figures, new Set(["a", "b"]), 10, 33), [[18, 30]]);
});

test("each seated robot is a separate figure in the opened floor and can be left out of picking", () => {
  const scene = neighborhoodScene(canalWard(3)), home = must(scene.places.get("home-anvil")).building;
  const cut = must(cutawayBuilder(scene.mesh)(home, 0, 1, 0));
  const seat = must(cut.inside?.seats[0]), id = seat.p.id;
  const spans = must(cut.mesh?.figures.get(id));
  assert.ok(spans.length, "the robot has its own vertex range");
  const figureFaces = must(cut.mesh).faces.filter((f) => f.figure === id);
  assert.equal(spans.reduce((n, [a, b]) => n + b - a, 0), figureFaces.length * 6);
  assert.ok(must(must(cut.mesh).owners.get(id)).faces.length >= figureFaces.length);
  const camera = cityCamera([home.x - 4, home.x + 4, home.z - 4, home.z + 4], 3,
    { yaw: 0, tilt: 0.9, zoom: 1, orbitPan: { x: 0, y: 0 } }, 900, 700, true);
  const head = camera.project(seat.at);
  assert.equal(placeAt(scene.mesh, camera, head.x, head.y, cut), id);
  assert.notEqual(placeAt(scene.mesh, camera, head.x, head.y, { ...cut, hidden: new Set([id]) }), id);
  const blending = { ...cut, layers: cut.layers.map(part => ({ ...part, hidden: new Set([id]) })) };
  assert.notEqual(placeAt(scene.mesh, camera, head.x, head.y, blending), id);
});

test("commuters share each modeled entrance on either side of the street", () => {
  const project = canalWard(3);
  for (const model of [metropolisScene, neighborhoodScene]) {
    const city = model(project);
    const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
    const facings = new Set<number>();
    for (const site of city.places.values()) {
      const building = site.building;
      const facing = model === metropolisScene ? building.side : -building.side;
      const [x = NaN, , z = NaN] = must(placed(locate(site.id, must(site.members[0]).id)).door);
      const offset = model === neighborhoodScene && building.kind === "house" ? building.shell.width * 0.2 : 0;
      assert.equal(x, building.x + offset);
      assert.ok((z - building.z) * facing > building.shell.depth / 2);
      assert.deepEqual(placed(locate(site.id, "visitor")).door, building.entrance);
      facings.add(facing);
    }
    assert.equal(facings.size, 2);
  }
});

test("street keys resolve to seats, rooms, doors and regions of the mounted Roman world", () => {
  const project = romanRegionalFixture(), scene = romanEmpireScene(project);
  const { resolve } = streetNavigation(scene, project);
  const locate = streetLocator(scene, project, resolve);
  const home = must(scene.places.get("rome-household")), work = must(scene.places.get("rome-workplace"));
  const seat = placed(locate("rome-household", "tessera-01"));
  assert.equal(seat.seated, true);
  assert.equal(must(seat.inside).id, home.building.id);
  assert.ok(inShell(seat.at, home.building));
  assert.ok(!inShell(must(seat.door), home.building), "the door stands on the street");
  assert.deepEqual(locate(project.id, "tessera-01"), seat, "the project ID is the agent's home");
  assert.equal(locate("no-such-place", "tessera-01").offstage, true);
  const desk = placed(locate("rome-workplace", "tessera-01"));
  assert.equal(must(desk.inside).id, work.building.id);
  assert.ok(desk.seated && inShell(desk.at, work.building));
  // A building with a nested plan lists its rooms by key.
  const room: unknown = work.building.plan.rooms?.[0];
  const roomKey = typeof room === "object" && room !== null && "key" in room && typeof room.key === "string" ? room.key : undefined;
  if (roomKey) assert.equal(must(placed(locate(roomKey, "tessera-01")).inside).id, work.building.id);
  const visitor = placed(locate("ostia-household", "tessera-01"));
  assert.equal(visitor.seated, false);
  assert.ok(inShell(visitor.at, must(scene.places.get("ostia-household")).building));
  const field = placed(locate("ostia", "tessera-01"));
  assert.equal(field.inside, undefined);
  assert.deepEqual(field.at, must(scene.streetPaths.ports.get("ostia")).walk, "a region visit stops at its walkable gate");

  const trip = { id: "tessera-01", from: "rome-household", to: "ostia-workplace", bend: 0.25, moving: true };
  const start = agentPose({ ...trip, progress: 0.05 }, locate), middle = agentPose({ ...trip, progress: 0.5 }, locate);
  const straight = agentPose({ ...trip, progress: 0.5, bend: 0 }, locate), end = agentPose({ ...trip, progress: 0.97 }, locate);
  assert.equal(must(start.inside).id, home.building.id);
  assert.equal(middle.inside, undefined);
  assert.equal(must(end.inside).id, must(scene.places.get("ostia-workplace")).building.id);
  const from = must(seat.door), to = must(placed(locate("ostia-workplace", "tessera-01")).door);
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const [mx = NaN, , mz = NaN] = must(middle.at), [sx = NaN, , sz = NaN] = must(straight.at);
  const offset = Math.hypot(mx - sx, mz - sz);
  assert.ok(Math.abs(offset - 0.25 * length) < 1e-6, "the waypoint is a quarter of the trip to the side");
  assert.equal(must(middle.trail).length, 3);
  assert.deepEqual(agentPose({ id: "tessera-01", place: "rome-household", moving: false }, locate).at, seat.at);
});

test("a visitor enters through the city's gate and an unmapped destination stays outside the scene", () => {
  const project = canalWard(2);
  for (const build of [neighborhoodScene, metropolisScene]) {
    const city = build(project), route = createStreetRouter(city);
    const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
    const worker = must(project.people[0]), work = must(worker.teamIds[1]);
    const gate = placed(locate(project.id, "visitor"));
    const siteId = must(gate.siteId);
    assert.deepEqual(must(route(siteId, work, "Walk")).at(0).at, gate.at);
    assert.ok(must(route(siteId, work, "Car")).legs.some(leg => leg.mode === "drive"));
    const absent = streetPose({ id: worker.id, from: work, to: "unplaced", moving: true, mode: "walk", progress: .5 }, locate, route);
    assert.equal(absent.offstage, true);
    assert.equal(absent.unrouted, true);
  }
});

test("building keys resolve to desks, rooms on their floors and the plaza outside", () => {
  const office = projectFromTemplate(must(presets.find((p) => p.id === "preset-ward-assembly")));
  const b = buildingLayout(office), locate = buildingLocator(b, office);
  const room = must(b.rooms.find((r) => r.people.length)), person = must(room.people[0]);
  const other = must(b.rooms.find((r) => r !== room && !r.people.includes(person)));
  const desk = placed(locate(room.groupId, person.id));
  assert.equal(desk.seated, true);
  assert.deepEqual(desk.inside, { id: b.root.id, floor: room.floor });
  assert.ok(Math.abs(desk.at[0] - room.x) < b.rw / 2 && Math.abs(desk.at[2] - room.z) < b.rd / 2);
  assert.deepEqual(locate(office.id, person.id), desk);
  assert.deepEqual(locate(room.key, person.id), desk);
  const visit = placed(locate(other.key, person.id));
  assert.equal(visit.seated, false);
  assert.equal(must(visit.inside).floor, other.floor);
  assert.ok(Math.abs(visit.at[0] - other.x) < b.rw / 2 && Math.abs(visit.at[2] - other.z) < b.rd / 2);
  assert.equal(visit.at[1], 0.57 + other.floor * b.story + 0.16);
  const outside = placed(locate("somewhere-else", "stranger"));
  assert.ok(!outside.inside && outside.at[2] > b.depth / 2);
  const scene = buildingMesh(b, room.floor, 0);
  assert.ok(must(scene.mesh.figures.get(person.id)).length, "the desk figure can be suppressed");

  const summit = summitWorld("G20"), sb = buildingLayout(summit), decks = summitScene(sb, 0, false, false);
  const upper = must(sb.rooms.find((r) => r.floor > 0 && r.people.length));
  const label = must(decks.labels.find((l) => l.room === upper));
  const [cx = NaN, , cz = NaN] = must(label.center), shift: [number, number] = [cx - upper.x, cz - upper.z];
  const upperPerson = must(upper.people[0]);
  const moved = placed(buildingLocator(sb, summit, (floor) => (floor === upper.floor ? shift : [0, 0]))(upper.key, upperPerson.id));
  const seat = must(decks.seats.find((s) => s.p.id === upperPerson.id));
  const [seatX = NaN, , seatZ = NaN] = seat.at;
  assert.ok(near([moved.at[0], moved.at[2]], [seatX, seatZ], 1e-6), "a summit seat follows its separated deck");
});

test("graph keys fall back to the nearest visible group and keep a member at its own node", () => {
  const project = blankProject("Graph", "organization", "building");
  project.id = "p";
  project.teams = [teamFields("g", "G"), teamFields("inner", "Inner", "g"), teamFields("h", "H")];
  project.people = [{ id: "a", name: "A", role: "", story: "", goal: "", instructions: "", traits: [], tools: [], trips: [], teamIds: ["g"] }];
  const visible = [{ id: "g", x: 100, y: 80, body: { w: 60 } }, { id: "h", x: 300, y: 90, body: { w: 60 } }, { id: "a", x: 140, y: 120 }];
  const locate = graphLocator(project, visible, "p");
  assert.deepEqual(locate("g", "a"), { at: [140, 0, 120], seated: true });
  assert.deepEqual(locate("p", "a"), { at: [140, 0, 120], seated: true });
  const visiting = placed(locate("h", "a"));
  assert.ok(!visiting.seated && Math.hypot(visiting.at[0] - 300, visiting.at[2] - 90) < 60);
  assert.deepEqual(locate("inner/1", "a"), locate("inner", "a"));
  assert.equal(placed(locate("inner", "a")).seated, true, "a hidden subgroup is shown at its visible parent");
});
