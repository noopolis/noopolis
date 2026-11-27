import assert from "node:assert/strict";
import test from "node:test";
import { buildingLayout } from "./building-layout.js";
import { buildingMesh } from "./building-mesh.js";
import { canalWard } from "./canal-ward.js";
import { cutawayBuilder } from "./city-cutaway.js";
import { visibleSpans } from "./city-mesh.js";
import { cityCamera, placeAt } from "./city-painter.js";
import { buildingLocator, graphLocator, streetLocator } from "./live-anchors.js";
import { agentPose, liveSummary, normalizeLiveFrame, routePoint, routeWaypoint } from "./live-frame.js";
import { paintWeather, screenHull, weatherPlan } from "./live-weather.js";
import { presets } from "./presets.js";
import { projectFromTemplate } from "./projects.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { romanEmpireScene } from "./roman-empire-scene.js";
import { metropolisScene, neighborhoodScene } from "./street-models.js";
import { streetNavigation } from "./street-world-navigation.js";
import { createStreetRouter } from "./street-paths.js";
import { streetPose } from "./street-movement.js";
import { summitScene } from "./summit-scene.js";
import { summitWorld } from "./summit-worlds.js";

const near = (a, b, slack = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) <= slack);

test("a frame is cleaned once and a trip becomes a stay at either end", () => {
  assert.equal(normalizeLiveFrame(null), null);
  const frame = normalizeLiveFrame({
    tick: 4, loop: 1,
    agents: [
      { id: "a", from: "x", to: "y", progress: 0.5, bend: -0.2 },
      { id: "b", from: "x", to: "y", progress: 1 },
      { id: "c", from: "x", to: "y", progress: 0 },
      { id: "d", place: "home" },
      { id: "a", place: "duplicate" }, { place: "nobody" },
    ],
    weather: { cloud: 2, rain: -1, wet: 0.5, sun: NaN, wind: 0.25, direction: -90 },
  });
  assert.deepEqual(frame.agents.map((a) => [a.id, a.moving, a.place]),
    [["a", true, undefined], ["b", false, "y"], ["c", false, "x"], ["d", false, "home"]]);
  assert.deepEqual(frame.weather, { cloud: 1, rain: 0, wet: 0.5, sun: 0, wind: 0.25, direction: 270 });
  assert.equal(normalizeLiveFrame({ agents: [] }).weather, null);
  assert.equal(liveSummary(frame), "Live preview. 1 agent travelling. 3 agents in place. overcast, wet ground, breeze.");
});

test("a route passes through a waypoint beside its midpoint at the signed bend fraction", () => {
  const a = [0, 0, 0], b = [10, 2, 0];
  assert.ok(near(routePoint(a, b, 0, 0.3), a));
  assert.ok(near(routePoint(a, b, 1, 0.3), b));
  assert.ok(near(routePoint(a, b, 0.5, 0), [5, 1, 0]));
  assert.ok(near(routeWaypoint(a, b, 0.3), [5, 1, 3]));
  assert.ok(near(routePoint(a, b, 0.5, 0.3), [5, 1, 3]));
  assert.ok(near(routePoint(a, b, 0.5, -0.3), [5, 1, -3]));
  assert.ok(routePoint(a, b, 0.25, 0.3)[2] > 0 && routePoint(a, b, 0.25, 0.3)[2] < 3);
});

test("hidden figures leave the remaining vertex ranges in order", () => {
  const figures = new Map([["a", [[6, 12], [30, 36]]], ["b", [[12, 18]]]]);
  assert.deepEqual(visibleSpans(figures, new Set(), 0, 40), [[0, 40]]);
  assert.deepEqual(visibleSpans(figures, new Set(["a"]), 0, 40), [[0, 6], [12, 30], [36, 40]]);
  assert.deepEqual(visibleSpans(figures, new Set(["a", "b"]), 10, 33), [[18, 30]]);
});

test("each seated robot is a separate figure in the opened floor and can be left out of picking", () => {
  const scene = neighborhoodScene(canalWard(3)), home = scene.places.get("home-anvil").building;
  const cut = cutawayBuilder(scene.mesh)(home, 0, 1, 0);
  const seat = cut.inside.seats[0], id = seat.p.id;
  const spans = cut.mesh.figures.get(id);
  assert.ok(spans.length, "the robot has its own vertex range");
  const figureFaces = cut.mesh.faces.filter((f) => f.figure === id);
  assert.equal(spans.reduce((n, [a, b]) => n + b - a, 0), figureFaces.length * 6);
  assert.ok(cut.mesh.owners.get(id).faces.length >= figureFaces.length);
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
    const facings = new Set();
    for (const site of city.places.values()) {
      const building = site.building;
      const facing = model === metropolisScene ? building.side : -building.side;
      const [x, , z] = locate(site.id, site.members[0].id).door;
      const offset = model === neighborhoodScene && building.kind === "house" ? building.shell.width * 0.2 : 0;
      assert.equal(x, building.x + offset);
      assert.ok((z - building.z) * facing > building.shell.depth / 2);
      assert.deepEqual(locate(site.id, "visitor").door, building.entrance);
      facings.add(facing);
    }
    assert.equal(facings.size, 2);
  }
});

test("street keys resolve to seats, rooms, doors and regions of the mounted Roman world", () => {
  const project = romanEmpire(), scene = romanEmpireScene(project);
  const { resolve } = streetNavigation(scene, project);
  const locate = streetLocator(scene, project, resolve);
  const home = scene.places.get("rome-household"), work = scene.places.get("rome-workplace");
  const inShell = (at, b) => Math.abs(at[0] - b.x) <= b.shell.width / 2 && Math.abs(at[2] - b.z) <= b.shell.depth / 2;
  const seat = locate("rome-household", "tessera-01");
  assert.equal(seat.seated, true);
  assert.equal(seat.inside.id, home.building.id);
  assert.ok(inShell(seat.at, home.building));
  assert.ok(!inShell(seat.door, home.building), "the door stands on the street");
  assert.deepEqual(locate(project.id, "tessera-01"), seat, "the project ID is the agent's home");
  assert.equal(locate("no-such-place", "tessera-01").offstage, true);
  const desk = locate("rome-workplace", "tessera-01");
  assert.equal(desk.inside.id, work.building.id);
  assert.ok(desk.seated && inShell(desk.at, work.building));
  const room = work.building.plan.rooms?.[0];
  if (room?.key) assert.equal(locate(room.key, "tessera-01").inside.id, work.building.id);
  const visitor = locate("ostia-household", "tessera-01");
  assert.equal(visitor.seated, false);
  assert.ok(inShell(visitor.at, scene.places.get("ostia-household").building));
  const field = locate("ostia", "tessera-01");
  assert.equal(field.inside, undefined);
  assert.deepEqual(field.at, scene.streetPaths.ports.get("ostia").walk, "a region visit stops at its walkable gate");

  const trip = { id: "tessera-01", from: "rome-household", to: "ostia-workplace", bend: 0.25, moving: true };
  const start = agentPose({ ...trip, progress: 0.05 }, locate), middle = agentPose({ ...trip, progress: 0.5 }, locate);
  const straight = agentPose({ ...trip, progress: 0.5, bend: 0 }, locate), end = agentPose({ ...trip, progress: 0.97 }, locate);
  assert.equal(start.inside.id, home.building.id);
  assert.equal(middle.inside, undefined);
  assert.equal(end.inside.id, scene.places.get("ostia-workplace").building.id);
  const from = seat.door, to = locate("ostia-workplace", "tessera-01").door;
  const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const offset = Math.hypot(middle.at[0] - straight.at[0], middle.at[2] - straight.at[2]);
  assert.ok(Math.abs(offset - 0.25 * length) < 1e-6, "the waypoint is a quarter of the trip to the side");
  assert.equal(middle.trail.length, 3);
  assert.deepEqual(agentPose({ id: "tessera-01", place: "rome-household", moving: false }, locate).at, seat.at);
});

test("a visitor enters through the city's gate and an unmapped destination stays outside the scene", () => {
  const project = canalWard(2);
  for (const build of [neighborhoodScene, metropolisScene]) {
    const city = build(project), route = createStreetRouter(city);
    const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
    const worker = project.people[0], work = worker.teamIds[1];
    const gate = locate(project.id, "visitor");
    assert.deepEqual(route(gate.siteId, work, "Walk").at(0).at, gate.at);
    assert.ok(route(gate.siteId, work, "Car").legs.some(leg => leg.mode === "drive"));
    const absent = streetPose({ id: worker.id, from: work, to: "unplaced", moving: true, mode: "walk", progress: .5 }, locate, route);
    assert.equal(absent.offstage, true);
    assert.equal(absent.unrouted, true);
  }
});

test("building keys resolve to desks, rooms on their floors and the plaza outside", () => {
  const office = projectFromTemplate(presets.find((p) => p.id === "preset-ward-assembly"));
  const b = buildingLayout(office), locate = buildingLocator(b, office);
  const room = b.rooms.find((r) => r.people.length), person = room.people[0];
  const other = b.rooms.find((r) => r !== room && !r.people.includes(person));
  const desk = locate(room.groupId, person.id);
  assert.equal(desk.seated, true);
  assert.deepEqual(desk.inside, { id: b.root.id, floor: room.floor });
  assert.ok(Math.abs(desk.at[0] - room.x) < b.rw / 2 && Math.abs(desk.at[2] - room.z) < b.rd / 2);
  assert.deepEqual(locate(office.id, person.id), desk);
  assert.deepEqual(locate(room.key, person.id), desk);
  const visit = locate(other.key, person.id);
  assert.equal(visit.seated, false);
  assert.equal(visit.inside.floor, other.floor);
  assert.ok(Math.abs(visit.at[0] - other.x) < b.rw / 2 && Math.abs(visit.at[2] - other.z) < b.rd / 2);
  assert.equal(visit.at[1], 0.57 + other.floor * b.story + 0.16);
  const outside = locate("somewhere-else", "stranger");
  assert.ok(!outside.inside && outside.at[2] > b.depth / 2);
  const scene = buildingMesh(b, room.floor, 0);
  assert.ok(scene.mesh.figures.get(person.id).length, "the desk figure can be suppressed");

  const summit = summitWorld("G20"), sb = buildingLayout(summit), decks = summitScene(sb, 0, false, false);
  const upper = sb.rooms.find((r) => r.floor > 0 && r.people.length);
  const label = decks.labels.find((l) => l.room === upper);
  const shift = [label.center[0] - upper.x, label.center[2] - upper.z];
  const moved = buildingLocator(sb, summit, (floor) => (floor === upper.floor ? shift : [0, 0]))(upper.key, upper.people[0].id);
  const seat = decks.seats.find((s) => s.p.id === upper.people[0].id);
  assert.ok(near([moved.at[0], moved.at[2]], [seat.at[0], seat.at[2]], 1e-6), "a summit seat follows its separated deck");
});

test("graph keys fall back to the nearest visible group and keep a member at its own node", () => {
  const project = { id: "p", teams: [{ id: "g" }, { id: "inner", parentId: "g" }, { id: "h" }],
    people: [{ id: "a", teamIds: ["g"] }] };
  const visible = [{ id: "g", x: 100, y: 80, body: { w: 60 } }, { id: "h", x: 300, y: 90, body: { w: 60 } }, { id: "a", x: 140, y: 120 }];
  const locate = graphLocator(project, visible, "p");
  assert.deepEqual(locate("g", "a"), { at: [140, 0, 120], seated: true });
  assert.deepEqual(locate("p", "a"), { at: [140, 0, 120], seated: true });
  const visiting = locate("h", "a");
  assert.ok(!visiting.seated && Math.hypot(visiting.at[0] - 300, visiting.at[2] - 90) < 60);
  assert.deepEqual(locate("inner/1", "a"), locate("inner", "a"));
  assert.equal(locate("inner", "a").seated, true, "a hidden subgroup is shown at its visible parent");
});

const view = (yaw = -0.65) => {
  const camera = cityCamera([-40, 40, -30, 30], 5, { yaw, tilt: 0.64, zoom: 1, orbitPan: { x: 0, y: 0 } }, 900, 600);
  return { w: 900, h: 600, project: camera.project, ground: 0 };
};
const sky = (values) => ({ cloud: 0, rain: 0, wet: 0, sun: 0, wind: 0, direction: 0, ...values });

test("weather follows its inputs and repeats for the same tick", () => {
  const calm = weatherPlan(sky({}), view(), 3);
  assert.deepEqual([calm.streaks.length, calm.clouds.length, calm.puddles.length, calm.veil, calm.light], [0, 0, 0, 0, 0]);
  const drizzle = weatherPlan(sky({ rain: 0.2 }), view(), 3), storm = weatherPlan(sky({ rain: 1, cloud: 1, wet: 1 }), view(), 3);
  assert.ok(drizzle.streaks.length > 10 && storm.streaks.length > drizzle.streaks.length * 3);
  assert.ok(storm.streak.dy > drizzle.streak.dy);
  assert.equal(Math.abs(drizzle.streak.dx), 0, "still air lets rain fall straight down");
  assert.ok(storm.veil > 0.3 && storm.clouds.length > 0);
  assert.ok(weatherPlan(sky({ cloud: 1 }), view(), 3).clouds.length > weatherPlan(sky({ cloud: 0.25 }), view(), 3).clouds.length);
  const damp = weatherPlan(sky({ wet: 0.3 }), view(), 3).puddles, soaked = storm.puddles;
  assert.ok(damp.length > 0 && soaked.length > damp.length * 2);
  assert.ok(damp.every((p) => p.ripple === 0) && soaked.some((p) => p.ripple > 0));
  assert.ok(weatherPlan(sky({ sun: 1 }), view(), 3).light > 4 * weatherPlan(sky({ sun: 1, cloud: 1 }), view(), 3).light);
  assert.deepEqual(weatherPlan(sky({ rain: 0.6, wet: 0.5, cloud: 0.5, wind: 0.5 }), view(), 7),
    weatherPlan(sky({ rain: 0.6, wet: 0.5, cloud: 0.5, wind: 0.5 }), view(), 7));
  assert.notDeepEqual(weatherPlan(sky({ rain: 0.6 }), view(), 7).streaks, weatherPlan(sky({ rain: 0.6 }), view(), 8).streaks);
});

test("rain leans with the wind in scene coordinates, whatever the camera heading", () => {
  const dry = sky({ wind: 0.9, direction: 90 });
  const windOnly = weatherPlan(dry, view(), 1);
  assert.equal(windOnly.streaks.length, 0);
  assert.ok(windOnly.leaves.length > 0);
  assert.notDeepEqual(windOnly.leaves, weatherPlan(dry, view(), 2).leaves);
  const east = weatherPlan(sky({ rain: 0.8, wind: 1, direction: 90 }), view(0), 1);
  const west = weatherPlan(sky({ rain: 0.8, wind: 1, direction: 270 }), view(0), 1);
  const light = weatherPlan(sky({ rain: 0.8, wind: 0.3, direction: 90 }), view(0), 1);
  assert.ok(east.streak.dx > 5 && Math.abs(east.streak.dx + west.streak.dx) < 1e-9);
  assert.ok(light.streak.dx > 0 && light.streak.dx < east.streak.dx / 2);
  const turned = weatherPlan(sky({ rain: 0.8, wind: 1, direction: 90 }), view(Math.PI), 1);
  assert.ok(turned.streak.dx < -5, "an eastward wind points left once the camera faces south");
  const eastOnScreen = view(0).project([1, 0, 0]).x - view(0).project([0, 0, 0]).x;
  assert.ok(eastOnScreen > 0 && east.lean.x > 0.99);
});

function recorder() {
  const calls = [];
  const gradient = { addColorStop() {} };
  return new Proxy({ calls }, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "createRadialGradient") return () => gradient;
      return (...args) => calls.push([key, ...args, target.globalCompositeOperation || "source-over"]);
    },
    set(target, key, value) { target[key] = value; return true; },
  });
}

test("the weather stays outside an opened interior and disappears at deep interior zoom", () => {
  const hull = screenHull([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }, { x: 2, y: 2 }]);
  assert.equal(hull.length, 4);
  const room = [[-3, 0, -3], [3, 0, -3], [3, 0, 3], [-3, 0, 3], [-3, 2, -3], [3, 2, 3]];
  const ctx = recorder();
  const plan = paintWeather(ctx, { ...view(), masks: [{ points: room, alpha: 0.8 }] }, sky({ rain: 1, cloud: 1, wet: 1, sun: 0.4 }), 2);
  assert.ok(plan.streaks.length);
  const cut = ctx.calls.filter((call) => call.at(-1) === "destination-out").map((call) => call[0]);
  assert.deepEqual(cut.filter((name) => name === "fill"), ["fill"]);
  assert.ok(ctx.calls.findLast((call) => call[0] === "stroke").at(-1) === "source-over");
  assert.ok(ctx.calls.findIndex((call) => call.at(-1) === "destination-out") > ctx.calls.findLastIndex((call) => call[0] === "stroke"));
  const indoors = recorder();
  assert.equal(paintWeather(indoors, { ...view(), outdoor: 0 }, sky({ rain: 1 }), 2), null);
  assert.equal(indoors.calls.length, 0);
});
