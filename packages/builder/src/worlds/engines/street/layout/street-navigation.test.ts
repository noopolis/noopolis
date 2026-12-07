import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamGrid, registryWorld } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles, installStreetClearance } from "../../../../simulation/live/index.ts";
import { installStreetNavigation } from "./street-navigation.ts";
import { streetContext } from "./street-paths-context.ts";
import type { LiveStreets, LiveStreetsReader } from "../../../../simulation/live/index.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";
import { parseProjectWorld, type Society } from "@noopolis/model";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { type Clearance, type Compiled, type NavWorld, type Navigation, type PathRow, type Stop, type Waypoint } from "./navigation-test-support.ts";
import type { NavigationWorld } from "./street-transit-navigation.ts";
import type { PathEdge, Point3, RoadSection } from "./street-path-types.ts";
import type { Course } from "./navigation-test-support.ts";

// The street context the way the live session reads it (simulation/live liveStreets).
const streetsOf = (project: Society): LiveStreetsReader => {
  const read = streetContext(project);
  return () => (read() as LiveStreets | null) ?? undefined;
};


// The installers take the module's looser world shape; this is the same object.
const installable = (world: NavWorld | object): NavigationWorld => world as unknown as NavigationWorld;

function compile(project: Society): Compiled {
  const files = liveSessionFiles(project, {}), session = JSON.parse(must(files["live-session.json"]));
  const source = must(files[session.world]);
  const world = parseProjectWorld(files, session.world).world as unknown as NavWorld;
  return { world, session, bytes: Buffer.byteLength(source) };
}

const delta = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
function network({ nodes, links }: Navigation) {
  const out = nodes.map(() => new Map<number, string | null>());
  const edges = (node: number) => must(out[node]);
  for (const [from, to, section] of links) edges(from).set(to, section);
  function check(waypoints: Waypoint[], rows: PathRow[]): void {
    let row = 0;
    assert.ok(waypoints.length > 1);
    for (const [i, [progress, id]] of waypoints.entries()) {
      if (i) {
        assert.ok(progress > must(waypoints[i - 1])[0]);
        assert.ok(edges(must(waypoints[i - 1])[1]).has(id), "each consecutive gate uses a declared directed link");
      }
      while (row + 1 < rows.length - 1 && must(rows[row + 1])[0] < progress) row++;
      const a = must(rows[row]), b = must(rows[row + 1]), t = (progress - a[0]) / (b[0] - a[0]);
      const expected = a.slice(1, 4).map((v, k) => v + t * (must(b[k + 1]) - v));
      assert.ok(Math.hypot(...expected.map((v, k) => must(must(nodes[id])[k]) - v)) < .0002);
      assert.ok(Math.abs(delta(a[4] + t * delta(a[4], b[4]), must(nodes[id])[3])) < .0002);
    }
  }
  function avoid(via: Waypoint[], closed: string): number[] | null {
    const start = must(via[0])[1], goal = must(via.at(-1))[1], queue = [start], prev = new Map<number, number | null>([[start, null]]);
    for (let k = 0; k < queue.length && !prev.has(goal); k++) {
      const node = must(queue[k]);
      for (const [next, section] of edges(node)) if (section !== closed && !prev.has(next)) {
        prev.set(next, node); queue.push(next);
      }
    }
    if (!prev.has(goal)) return null;
    const result = [goal];
    while (result.at(-1) !== start) result.push(must(prev.get(must(result.at(-1)))));
    return result.reverse();
  }
  const sections = (ids: number[]): string[] => [...new Set(ids.slice(1).map((id, k) => edges(must(ids[k])).get(id)).filter((section): section is string => !!section))];
  return { out, check, avoid, sections };
}
const cars = (world: NavWorld): Clearance[] => Object.values(world.routes || {}).flatMap(route => Object.values(route.clearance || {})).filter(c => c.body);
const buses = (world: NavWorld): Stop[] => Object.values(world.services || {}).filter(line => line.mode === "bus").flatMap(line => line.stops);

test("a single block has two lane directions and closing its only passage cannot invent a side street", () => {
  const project = amsterdamGrid(1, { layout: "metropolis" }), { world } = compile(project), city = must(streetContext(project)()).city;
  const { road } = city.streetPaths, graph = network(world.navigation);
  // The bus terminal's driveway is its own place, apart from the block's four streets.
  const roads = city.streetPaths.roads.filter((entry: RoadSection) => !entry.id.startsWith("terminal/"));
  assert.equal(roads.length, 4);
  for (const entry of roads) {
    assert.ok(entry.points.length >= 2 && entry.halfWidth > 0 && entry.label);
    const a = must(entry.points[0]), b = must(entry.points.at(-1));
    const signs = road.edges.filter((e: PathEdge) => e.section === entry.id).map((e: PathEdge) => Math.sign(
      (b[0] - a[0]) * (e.to[0] - e.from[0]) + (b[2] - a[2]) * (e.to[2] - e.from[2])));
    assert.deepEqual(new Set(signs), new Set([-1, 1]));
  }
  const stop = must(buses(world)[0]), baseline = stop.via.map(row => row[1]);
  graph.check(stop.via, stop.path);
  for (const section of graph.sections(baseline)) assert.equal(graph.avoid(stop.via, section), null);
  assert.ok(graph.avoid(stop.via, "open"));
});

test("a real car and a scheduled bus can skirt a closed block and reconnect at the correct original pose", () => {
  const project = amsterdamGrid(12, { layout: "metropolis" });
  for (const person of project.people.slice(0, 12)) if (person.trips?.[0]) person.trips[0].mode = "Car";
  const { world } = compile(project), graph = network(world.navigation);
  const city = must(streetContext(project)()).city;
  const lanes: { a: Point3; b: Point3; width: number; bridge: boolean }[] = city.streetPaths.roads.flatMap((r: RoadSection) => r.points.slice(1).map((b: Point3, i: number) => ({
    a: must(r.points[i]), b, width: r.halfWidth, bridge: r.label.startsWith("Canal bridge"),
  })));
  const closures: [Course[], string][] = [[cars(world), "avenue/2/1"], [buses(world), "street/1/2"]];
  for (const [routes, closed] of closures) {
    let detoured = false;
    for (const route of routes) {
      const original = graph.sections(route.via.map(row => row[1]));
      if (!original.includes(closed)) continue;
      const detour = graph.avoid(route.via, closed);
      if (!detour) continue;
      graph.check(route.via, route.path);
      assert.equal(detour[0], must(route.via[0])[1]);
      assert.equal(detour.at(-1), must(route.via.at(-1))[1]);
      const chosen = graph.sections(detour);
      assert.ok(!chosen.includes(closed) && chosen.some(s => !original.includes(s)));
      for (const [i, id] of detour.slice(1).entries()) {
        const a = must(world.navigation.nodes[must(detour[i])]), b = must(world.navigation.nodes[id]);
        for (const t of [0, .5, 1]) {
          const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
          const overCanal = city.canalX != null && Math.abs(x - city.canalX) < (city.canalWidth ?? 0) / 2 - .4;
          assert.ok(lanes.some(({ a, b, width, bridge }) => {
            if (overCanal && !bridge) return false;
            const dx = b[0] - a[0], dz = b[2] - a[2], f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)));
            return Math.hypot(x - a[0] - f * dx, z - a[2] - f * dz) <= width;
          }), "every detour pose lies on a modeled carriageway or its actual canal bridge");
        }
      }
      detoured = true;
      break;
    }
    assert.ok(detoured, "a signed route around " + closed);
  }
});

test("all Amsterdam-grid car and bus bindings agree with both the original motion and the selectable physical roads", () => {
  const project = amsterdamGrid(20, { layout: "metropolis" }), { world, bytes } = compile(project), { roads } = must(streetContext(project)()).city.streetPaths;
  assert.deepEqual(new Set(world.navigation.links.map(e => e[2]).filter(id => id && !id.startsWith("walk/"))), new Set(roads.map((r: RoadSection) => r.id)));
  assert.equal(new Set(roads.map((r: RoadSection) => r.label)).size, roads.length);
  const graph = network(world.navigation), vehicles = cars(world), service = buses(world);
  assert.ok(vehicles.length > 20, "cars and bicycles both bind road clearance navigation");
  assert.ok(service.length >= 10, "bus circuit installs curb stops plus the terminal bay");
  for (const vehicle of vehicles) {
    graph.check(vehicle.via, vehicle.path);
    assert.ok(must(vehicle.via[0])[0] > 0 && must(vehicle.via.at(-1))[0] < 1, "walks and bay maneuvers keep the native path");
  }
  for (const stop of service) graph.check(stop.via, stop.path);
  assert.ok(bytes < 1024 * 1024);
});

test("a composed Roman cart keeps its separate return lane and both signed provincial roads", () => {
  const project = registryWorld("society/roman-empire"), driver = must(project.people[0]).id, getStreets = streetsOf(project);
  const session = { anchors: { home: "rome-household", work: "ostia-workplace" } };
  const world = {
    presence: { [driver]: "home" }, routes: { visit: { from: "home", to: "work", mode: "cart", direction: "bidirectional", travel_ticks: 3 } },
    rules: { leave: { do: [{ action: "move", route: "visit", agent: driver, to: "work" }] } }
  };
  installStreetClearance(project, world, session, getStreets);
  assert.ok(installStreetNavigation(installable(world), session, getStreets, true));
  const compiled = world as unknown as NavWorld;
  const car = must(must(compiled.routes.visit).clearance?.[driver]), graph = network(compiled.navigation);
  graph.check(car.via, car.path); graph.check(must(car.reverse_via), must(car.reverse_path));
  for (const path of [car.via, must(car.reverse_via)]) {
    const parts = graph.sections(path.map(row => row[1]));
    for (const road of ["route/latium/rome", "route/latium/ostia"]) assert.ok(parts.includes(road));
    assert.ok(parts.some(s => s.startsWith("rome/")) && parts.some(s => s.startsWith("ostia/")));
  }
  assert.equal(compiled.services, undefined);
  assert.ok(must(getStreets()).city.streetPaths.roads.some((r: RoadSection) => r.id === "rome/street/1/1" && r.label.includes("Rome")));
  const provinceRoad = must(must(getStreets()).city.streetPaths.roads.find((r: RoadSection) => r.id === "route/latium/ostia"));
  assert.equal(provinceRoad.lanes, 1);
  assert.equal(provinceRoad.label, "Latium to Ostia");
});

test("a rotated neighborhood carries each signed street, both lanes and its scaled width into the region", () => {
  const project = amsterdamGrid(1, { layout: "metropolis" });
  project.sceneRenderer = "city";
  const local = must(streetContext(project)()).city.streetPaths;
  const region = streetNetwork();
  const place = ([x, y, z]: Point3): Point3 => [40 - 2 * z, 5 + 2 * y, 70 + 2 * x];
  composeStreetNetwork(region, local, "north", place, "North Quay");
  for (const street of local.roads as RoadSection[]) {
    const id = "north/" + street.id, placed = must(region.roads.find(r => r.id === id));
    assert.deepEqual(placed.points, street.points.map(place));
    assert.ok(Math.abs(placed.halfWidth - street.halfWidth * 2) < .00001);
    assert.equal(placed.label, "North Quay · " + street.label);
    assert.equal(region.road.edges.filter((e: PathEdge) => e.section === id).length, local.road.edges.filter((e: PathEdge) => e.section === street.id).length);
  }
});

test("folder import keeps explicit navigation and a changed manual car course, and binds an exact older export", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  for (const person of project.people.slice(0, 3)) if (person.trips?.[0]) person.trips[0].mode = "Car";
  const { world, session } = compile(project), getStreets = streetsOf(project);
  const authored = world.navigation;
  assert.equal(installStreetNavigation(installable(world), session, getStreets, true), false);
  assert.strictEqual(world.navigation, authored);
  delete (world as Partial<NavWorld>).navigation;
  for (const r of [...cars(world), ...buses(world)]) delete (r as Partial<Course>).via;
  const edited = must(cars(world)[0]);
  must(edited.path[Math.floor(edited.path.length / 2)])[2] += 2;
  const before = structuredClone(edited.path);
  assert.ok(installStreetNavigation(installable(world), session, getStreets, true));
  assert.deepEqual(edited.path, before); assert.equal(edited.via, undefined);
  assert.ok(buses(world).every(s => (s.via?.length ?? 0) > 1));
  assert.ok(cars(world).some(r => r !== edited && (r.via?.length ?? 0) > 1));
});
