// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { canalMetropolis, registryWorld } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles, installStreetClearance } from "../../../../simulation/live/index.ts";
import { installStreetNavigation } from "./street-navigation.ts";
import { streetContext } from "../view/street-paths-context.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";

function compile(project) {
  const files = liveSessionFiles(project, {}), session = JSON.parse(files["live-session.json"]);
  const source = files[session.world];
  return { world: parse(source), session, bytes: Buffer.byteLength(source) };
}

const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
function network({ nodes, links }) {
  const out = nodes.map(() => new Map());
  for (const [from, to, section] of links) out[from].set(to, section);
  function check(waypoints, rows) {
    let row = 0;
    assert.ok(waypoints.length > 1);
    for (const [i, [progress, id]] of waypoints.entries()) {
      if (i) {
        assert.ok(progress > waypoints[i - 1][0]);
        assert.ok(out[waypoints[i - 1][1]].has(id), "each consecutive gate uses a declared directed link");
      }
      while (row + 1 < rows.length - 1 && rows[row + 1][0] < progress) row++;
      const [a, b] = rows.slice(row, row + 2), t = (progress - a[0]) / (b[0] - a[0]);
      const expected = a.slice(1, 4).map((v, k) => v + t * (b[k + 1] - v));
      assert.ok(Math.hypot(...expected.map((v, k) => nodes[id][k] - v)) < .0002);
      assert.ok(Math.abs(delta(a[4] + t * delta(a[4], b[4]), nodes[id][3])) < .0002);
    }
  }
  function avoid(via, closed) {
    const start = via[0][1], goal = via.at(-1)[1], queue = [start], prev = new Map([[start, null]]);
    for (let k = 0; k < queue.length && !prev.has(goal); k++) {
      const node = queue[k];
      for (const [next, section] of out[node]) if (section !== closed && !prev.has(next)) {
        prev.set(next, node); queue.push(next);
      }
    }
    if (!prev.has(goal)) return null;
    const result = [goal];
    while (result.at(-1) !== start) result.push(prev.get(result.at(-1)));
    return result.reverse();
  }
  const sections = ids => [...new Set(ids.slice(1).map((id, k) => out[ids[k]].get(id)).filter(Boolean))];
  return { out, check, avoid, sections };
}
const cars = world => Object.values(world.routes || {}).flatMap(route => Object.values(route.clearance || {})).filter(c => c.body);
const buses = world => Object.values(world.services || {}).filter(line => line.mode === "bus").flatMap(line => line.stops);

test("a single block has two lane directions and closing its only passage cannot invent a side street", () => {
  const project = canalMetropolis(1), { world } = compile(project), city = streetContext(project)().city;
  const { roads, road } = city.streetPaths, graph = network(world.navigation);
  assert.equal(roads.length, 4);
  for (const entry of roads) {
    assert.ok(entry.points.length >= 2 && entry.halfWidth > 0 && entry.label);
    const a = entry.points[0], b = entry.points.at(-1);
    const signs = road.edges.filter(e => e.section === entry.id).map(e => Math.sign(
      (b[0] - a[0]) * (e.to[0] - e.from[0]) + (b[2] - a[2]) * (e.to[2] - e.from[2])));
    assert.deepEqual(new Set(signs), new Set([-1, 1]));
  }
  const stop = buses(world)[0], baseline = stop.via.map(row => row[1]);
  graph.check(stop.via, stop.path);
  for (const section of graph.sections(baseline)) assert.equal(graph.avoid(stop.via, section), null);
  assert.ok(graph.avoid(stop.via, "open"));
});

test("a real car and a scheduled bus can skirt a closed block and reconnect at the correct original pose", () => {
  const project = canalMetropolis(12), { world } = compile(project), graph = network(world.navigation);
  const city = streetContext(project)().city;
  const lanes = city.streetPaths.roads.flatMap(r => r.points.slice(1).map((b, i) => ({
    a: r.points[i], b, width: r.halfWidth, bridge: r.label.startsWith("Canal bridge"),
  })));
  for (const [routes, closed] of [[cars(world), "avenue/2/1"], [buses(world), "street/1/2"]]) {
    let detoured = false;
    for (const route of routes) {
      const original = graph.sections(route.via.map(row => row[1]));
      if (!original.includes(closed)) continue;
      const detour = graph.avoid(route.via, closed);
      if (!detour) continue;
      graph.check(route.via, route.path);
      assert.equal(detour[0], route.via[0][1]);
      assert.equal(detour.at(-1), route.via.at(-1)[1]);
      const chosen = graph.sections(detour);
      assert.ok(!chosen.includes(closed) && chosen.some(s => !original.includes(s)));
      for (const [i, id] of detour.slice(1).entries()) {
        const a = world.navigation.nodes[detour[i]], b = world.navigation.nodes[id];
        for (const t of [0, .5, 1]) {
          const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
          const overCanal = city.canalX !== null && Math.abs(x - city.canalX) < city.canalWidth / 2 - .4;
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

test("all 200-resident car and bus bindings agree with both the original motion and the selectable physical roads", () => {
  const project = canalMetropolis(), { world, bytes } = compile(project), { roads } = streetContext(project)().city.streetPaths;
  assert.deepEqual(new Set(world.navigation.links.map(e => e[2]).filter(id => id && !id.startsWith("walk/"))), new Set(roads.map(r => r.id)));
  assert.equal(new Set(roads.map(r => r.label)).size, roads.length);
  const graph = network(world.navigation), vehicles = cars(world), service = buses(world);
  assert.equal(vehicles.length, 20); assert.equal(service.length, 24);
  for (const vehicle of vehicles) {
    graph.check(vehicle.via, vehicle.path);
    assert.ok(vehicle.via[0][0] > 0 && vehicle.via.at(-1)[0] < 1, "walks and bay maneuvers keep the native path");
  }
  for (const stop of service) graph.check(stop.via, stop.path);
  assert.ok(bytes < 1024 * 1024);
});

test("a composed Roman cart keeps its separate return lane and both signed provincial roads", () => {
  const project = registryWorld("society/roman-empire"), driver = project.people[0].id, getStreets = streetContext(project);
  const session = { anchors: { home: "rome-household", work: "ostia-workplace" } };
  const world = {
    presence: { [driver]: "home" }, routes: { visit: { from: "home", to: "work", mode: "cart", direction: "bidirectional", travel_ticks: 3 } },
    rules: { leave: { do: [{ action: "move", route: "visit", agent: driver, to: "work" }] } }
  };
  installStreetClearance(project, world, session, getStreets);
  assert.ok(installStreetNavigation(world, session, getStreets, true));
  const car = world.routes.visit.clearance[driver], graph = network(world.navigation);
  graph.check(car.via, car.path); graph.check(car.reverse_via, car.reverse_path);
  for (const path of [car.via, car.reverse_via]) {
    const parts = graph.sections(path.map(row => row[1]));
    for (const road of ["route/latium/rome", "route/latium/ostia"]) assert.ok(parts.includes(road));
    assert.ok(parts.some(s => s.startsWith("rome/")) && parts.some(s => s.startsWith("ostia/")));
  }
  assert.equal(world.services, undefined);
  assert.ok(getStreets().city.streetPaths.roads.some(r => r.id === "rome/street/1/1" && r.label.includes("Rome")));
  const provinceRoad = getStreets().city.streetPaths.roads.find(r => r.id === "route/latium/ostia");
  assert.equal(provinceRoad.lanes, 1);
  assert.equal(provinceRoad.label, "Latium to Ostia");
});

test("a rotated neighborhood carries each signed street, both lanes and its scaled width into the region", () => {
  const project = canalMetropolis(1);
  project.sceneRenderer = "city";
  const local = streetContext(project)().city.streetPaths;
  const region = streetNetwork();
  const place = ([x, y, z]) => [40 - 2 * z, 5 + 2 * y, 70 + 2 * x];
  composeStreetNetwork(region, local, "north", place, "North Quay");
  for (const street of local.roads) {
    const id = "north/" + street.id, placed = region.roads.find(r => r.id === id);
    assert.deepEqual(placed.points, street.points.map(place));
    assert.ok(Math.abs(placed.halfWidth - street.halfWidth * 2) < .00001);
    assert.equal(placed.label, "North Quay · " + street.label);
    assert.equal(region.road.edges.filter(e => e.section === id).length, local.road.edges.filter(e => e.section === street.id).length);
  }
});

test("folder import keeps explicit navigation and a changed manual car course, and binds an exact older export", () => {
  const project = canalMetropolis(3), { world, session } = compile(project), getStreets = streetContext(project);
  const authored = world.navigation;
  assert.equal(installStreetNavigation(world, session, getStreets, true), false);
  assert.strictEqual(world.navigation, authored);
  delete world.navigation;
  for (const r of [...cars(world), ...buses(world)]) delete r.via;
  const edited = cars(world)[0];
  edited.path[Math.floor(edited.path.length / 2)][2] += 2;
  const before = structuredClone(edited.path);
  assert.ok(installStreetNavigation(world, session, getStreets, true));
  assert.deepEqual(edited.path, before); assert.equal(edited.via, undefined);
  assert.ok(buses(world).every(s => s.via?.length > 1));
  assert.ok(cars(world).some(r => r !== edited && r.via?.length > 1));
});
