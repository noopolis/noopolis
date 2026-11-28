import assert from "node:assert/strict";
import test from "node:test";
import { parse } from "yaml";
import { canalMetropolis } from "./canal-ward.js";
import { liveSessionFiles } from "./live-design.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { installStreetNavigation } from "./street-navigation.js";
import { installPedestrianNavigation } from "./street-pedestrian-navigation.js";
import { streetContext } from "./street-paths-context.js";

function exportWorld(project) {
  const files = liveSessionFiles(project, {});
  const session = JSON.parse(files["live-session.json"]), source = files[session.world];
  return { world: parse(source), session, bytes: Buffer.byteLength(source) };
}

function streetGraph(world) {
  const { nodes, links } = world.navigation;
  const outgoing = nodes.map(() => new Map());
  for (const [from, to, section] of links) outgoing[from].set(to, section);
  function sections(via) {
    return via.slice(1).map(([time, node], i) => {
      assert.ok(time > via[i][0]);
      assert.ok(outgoing[via[i][1]].has(node));
      return outgoing[via[i][1]].get(node);
    });
  }
  function reachable(start, closed) {
    const seen = new Set([start]);
    for (const here of seen) {
      for (const [next, section] of outgoing[here]) if (section !== closed) seen.add(next);
    }
    return seen;
  }
  return { nodes, sections, reachable, outgoing };
}

test("the school escort has a real sidewalk detour and no alternate entrance to its house", () => {
  const project = canalMetropolis(1), { world } = exportWorld(project), graph = streetGraph(world);
  const route = Object.values(world.routes).find(r => r.from === "home-alder" && r.to === "lockside-school");
  const { via } = route.walk, start = via[0][1], end = via.at(-1)[1];
  assert.equal(via[0][0], 0);
  assert.equal(via.at(-1)[0], 1);
  const sections = graph.sections(via);
  assert.ok(sections.every(id => !id || id.startsWith("walk/")));
  const door = sections.find(id => id?.startsWith("walk/entrance/")), side = "walk/sidewalk/-afu.0/-afu.8wa";
  assert.ok(door && sections.includes(side));
  assert.ok(graph.reachable(start, side).has(end));
  assert.ok(!graph.reachable(start, door).has(end));
  assert.ok(graph.reachable(start, null).has(end));
  const bus = Object.values(world.services).find(line => line.mode === "bus");
  const busNode = bus.stops[0].via[0][1];
  assert.ok(!graph.reachable(start, null).has(busNode), "a walker cannot jump from a crossing to the traffic network");
  assert.ok(!graph.reachable(busNode, null).has(start));
  const lunch = Object.values(world.routes).find(r => r.to === "lockside-park");
  const bench = lunch.walk.via.at(-1), benchPath = graph.sections(lunch.walk.via).at(-1);
  assert.equal(bench[0], 1);
  assert.ok(benchPath.startsWith("walk/park-path/"));
  assert.ok(!graph.reachable(lunch.walk.via[0][1], benchPath).has(bench[1]));
});

test("sidewalk edits cover signed bus and rail transfers and the actual path to private bays", () => {
  const project = canalMetropolis(3), { world } = exportWorld(project), graph = streetGraph(world);
  const routes = Object.values(world.routes);
  const car = routes.flatMap(r => Object.values(r.clearance || {})).find(c => c.body);
  for (const key of ["access", "exit"]) {
    const access = car[key].via;
    const at = graph.nodes[(key === "access" ? access.at(-1) : access[0])[1]].slice(0, 3);
    const parked = (key === "access" ? car.path[0] : car.path.at(-1)).slice(1, 4);
    assert.deepEqual(at, parked);
    const segments = graph.sections(access);
    assert.ok(segments.some(id => id?.startsWith("walk/")));
    assert.ok(segments.every(id => !id || id.startsWith("walk/")));
  }
  const street = streetContext(project)().city.streetPaths;
  for (const { ride } of routes.filter(r => r.ride && !r.ride.blocked)) {
    for (const [field, stopId] of [["access", ride.board], ["exit", ride.alight]]) {
      const via = ride[field].via;
      const stops = world.services[ride.line].mode === "bus" ? street.stops.bus : street.stops.rail;
      const stop = stops.find(s => s.id === stopId.replace(/\/return$/, ""));
      assert.ok(via.some(([, id]) => Math.hypot(...stop.walk.map((n, i) => n - graph.nodes[id][i])) < .002));
      assert.ok(graph.sections(via).every(id => !id || id.startsWith("walk/")));
    }
  }
});

test("all city skins expose stable foot sections, including scaled provincial tracks, park paths and crossings", () => {
  const town = canalMetropolis(12), roman = romanEmpire();
  for (const project of [town, { ...town, sceneRenderer: "city" }, roman]) {
    const map = streetContext(project)().city.streetPaths, { world } = exportWorld(project);
    const names = new Set(), ids = new Set();
    const graph = new Set(world.navigation.links.map(link => link[2]));
    for (const way of map.walkways) {
      assert.ok(way.id.startsWith("walk/") && !ids.has(way.id) && graph.has(way.id));
      assert.ok(way.halfWidth > 0 && way.points.length > 1 && way.kind === "walkway");
      assert.ok(!names.has(way.label), way.label);
      ids.add(way.id);
      names.add(way.label);
    }
    assert.ok(map.roads.every(r => r.kind === "road" && !ids.has(r.id)));
    if (project === roman) assert.ok(ids.has("walk/route/latium/ostia"));
    else for (const surface of ["park-path", "bridge", "crossing", "sidewalk", "entrance"])
      assert.ok(map.walkways.some(s => s.surface === surface));
  }
});

test("an old road-only export acquires pedestrian bindings while a custom navigation graph remains authoritative", () => {
  const project = canalMetropolis(3), { world, session } = exportWorld(project), getStreets = streetContext(project);
  const original = structuredClone(world);
  const firstFoot = Math.min(...world.navigation.links.filter(link => link[2]?.startsWith("walk/")).flatMap(link => link.slice(0, 2)));
  world.navigation.links = world.navigation.links.filter(([from, to]) => from < firstFoot && to < firstFoot);
  world.navigation.nodes.length = firstFoot;
  delete world.navigation.single_file;
  delete world.navigation.foot_spacing;
  world.navigation.changes = [{ tick: 2, section: "street/1/1", closed: true }];
  for (const route of Object.values(world.routes)) {
    delete route.walk;
    for (const binding of [route.ride, ...Object.values(route.clearance || {})]) {
      if (binding) { delete binding.access; delete binding.exit; }
    }
  }
  const custom = structuredClone(world);
  custom.navigation.nodes[0][1] += 1;
  const before = structuredClone(custom);
  assert.equal(installStreetNavigation(custom, session, getStreets, true), false);
  assert.deepEqual(custom, before);
  assert.ok(installStreetNavigation(world, session, getStreets, true));
  assert.ok(installPedestrianNavigation(project, world, session, getStreets));
  assert.deepEqual(world.navigation.nodes, original.navigation.nodes);
  assert.deepEqual(world.navigation.links, original.navigation.links);
  assert.deepEqual(world.routes, original.routes);
  assert.equal(world.navigation.changes[0].section, "street/1/1");
});

test("a legacy Roman world can expose its physical footways before any walking trips are scheduled", () => {
  const project = romanEmpire(), { world, session } = exportWorld(project);
  assert.equal(Object.keys(world.routes || {}).length, 0);
  const first = Math.min(...world.navigation.links.filter(link => link[2]?.startsWith("walk/")).flatMap(link => link.slice(0, 2)));
  world.navigation.nodes.length = first;
  world.navigation.links = world.navigation.links.filter(([from, to]) => from < first && to < first);
  assert.ok(installStreetNavigation(world, session, streetContext(project), true));
  assert.ok(world.navigation.links.some(link => link[2] === "walk/route/latium/rome"));
});
