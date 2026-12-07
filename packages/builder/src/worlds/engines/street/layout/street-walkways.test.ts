import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamGrid, amsterdamJordaan, registryWorld } from "../../../../simulation/catalog/index.ts";
import { pedestrianGraph, platformWalk } from "./indoor-navigation.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { installStreetNavigation } from "./street-navigation.ts";
import { installPedestrianNavigation } from "./street-pedestrian-navigation.ts";
import { streetContext } from "./street-paths-context.ts";
import type { LiveStreets, LiveStreetsReader } from "../../../../simulation/live/index.ts";
import { transitWaitingPlaces } from "./street-platform-crowd.ts";
import { moveAgents } from "../../../shared/layout/street-walk-routes.ts";
import type { WalkWorld } from "../../../shared/layout/street-walk-routes.ts";
import { MAX_WORLD_UTF8_BYTES, parseProjectWorld, type Society } from "@noopolis/model";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { type Compiled, type NavRoute, type NavWorld, type Navigation, type Ride, type Waypoint } from "./navigation-test-support.ts";
import type { NavigationWorld } from "./street-transit-navigation.ts";
import type { Point3, RoadSection } from "./street-path-types.ts";
import type { WalkNavigation } from "./indoor-navigation.ts";

// The street context the way the live session reads it (simulation/live liveStreets).
const streetsOf = (project: Society): LiveStreetsReader => {
  const read = streetContext(project);
  return () => (read() as LiveStreets | null) ?? undefined;
};


// The installers and crowd planners take the modules' looser world shapes; these are the same object.
const installable = (world: NavWorld | object): NavigationWorld => world as unknown as NavigationWorld;
const walkable = (world: NavWorld): WalkWorld => world as unknown as WalkWorld;

function exportWorld(project: Society): Compiled {
  const files = liveSessionFiles(project, {});
  const session = JSON.parse(must(files["live-session.json"])), source = must(files[session.world]);
  const world = parseProjectWorld(files, session.world).world as unknown as NavWorld;
  return { world, session, bytes: Buffer.byteLength(source) };
}

function streetGraph(world: NavWorld) {
  const { nodes, links } = world.navigation;
  const outgoing = nodes.map(() => new Map<number, string | null>());
  const edges = (node: number) => must(outgoing[node]);
  for (const [from, to, section] of links) edges(from).set(to, section);
  function sections(via: Waypoint[]): (string | null | undefined)[] {
    return via.slice(1).map(([time, node], i) => {
      assert.ok(time > must(via[i])[0]);
      assert.ok(edges(must(via[i])[1]).has(node));
      return edges(must(via[i])[1]).get(node);
    });
  }
  function reachable(start: number, closed: string | null): Set<number> {
    const seen = new Set([start]);
    for (const here of seen) {
      for (const [next, section] of edges(here)) if (section !== closed) seen.add(next);
    }
    return seen;
  }
  return { nodes, sections, reachable, outgoing };
}

test("the school escort has a real sidewalk detour and no alternate entrance to its house", () => {
  const project = amsterdamJordaan({ layout: "metropolis" });
  const walker = must(project.people.find((p) => p.teamIds.includes("home-van-dijk") && p.teamIds.includes("prinsengracht-school")));
  walker.trips = [
    { id: "school-walk", from: "home-van-dijk", to: "prinsengracht-school", departure: "08:00", minutes: 10, mode: "Walk", channels: [] },
    { id: "lunch-park", from: "prinsengracht-school", to: "karthuizer-hofje", departure: "12:15", minutes: 10, mode: "Walk", channels: [] },
    { id: "home-walk", from: "karthuizer-hofje", to: "home-van-dijk", departure: "15:00", minutes: 10, mode: "Walk", channels: [] },
  ];
  const { world } = exportWorld(project), graph = streetGraph(world);
  const route = must(Object.values(world.routes).find(r => r.from === "home-van-dijk" && r.to === "prinsengracht-school"));
  const { via } = must(route.walk), start = must(via[0])[1], end = must(via.at(-1))[1];
  assert.equal(must(via[0])[0], 0);
  assert.equal(must(via.at(-1))[0], 1);
  const sections = graph.sections(via);
  assert.ok(sections.every(id => !id || id.startsWith("walk/")));
  const door = sections.find(id => id?.startsWith("walk/entrance/"));
  const side = must(sections.find(id => id?.startsWith("walk/sidewalk/") && graph.reachable(start, id).has(end)));
  assert.ok(door && sections.includes(side));
  assert.ok(graph.reachable(start, side).has(end));
  assert.ok(!graph.reachable(start, door).has(end));
  assert.ok(graph.reachable(start, null).has(end));
  const bus = must(Object.values(world.services).find(line => line.mode === "bus"));
  const busNode = must(must(must(bus.stops[0]).via[0])[1]);
  assert.ok(!graph.reachable(start, null).has(busNode), "a walker cannot jump from a crossing to the traffic network");
  assert.ok(!graph.reachable(busNode, null).has(start));
  const lunch = must(Object.values(world.routes).find(r => r.to === "karthuizer-hofje")), lunchWalk = must(lunch.walk);
  const bench = must(lunchWalk.via.at(-1)), benchPath = must(graph.sections(lunchWalk.via).at(-1));
  assert.equal(bench[0], 1);
  assert.ok(benchPath.startsWith("walk/park-path/"));
  assert.ok(!graph.reachable(must(lunchWalk.via[0])[1], benchPath).has(bench[1]));
});

test("sidewalk edits cover signed bus and rail transfers and the actual path to private bays", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  if (project.people[0]?.trips?.[0]) project.people[0].trips[0].mode = "Car";
  if (project.people[1]?.trips?.[0]) project.people[1].trips[0].mode = "Bus";
  if (project.people[2]?.trips?.[0]) project.people[2].trips[0].mode = "Train";
  const { world } = exportWorld(project), graph = streetGraph(world);
  const routes = Object.values(world.routes);
  const car = must(routes.flatMap(r => Object.values(r.clearance || {})).find(c => c.body));
  for (const key of ["access", "exit"] as const) {
    const access = car[key].via;
    const at = must(graph.nodes[must((key === "access" ? access.at(-1) : access[0]))[1]]).slice(0, 3);
    const parked = must(key === "access" ? car.path[0] : car.path.at(-1)).slice(1, 4);
    assert.ok(Math.hypot(...at.map((v, i) => v - must(parked[i]))) < 0.001);
    const segments = graph.sections(access);
    assert.ok(segments.some(id => id?.startsWith("walk/")));
    assert.ok(segments.every(id => !id || id.startsWith("walk/")));
  }
  const { city, router } = must(streetContext(project)()), street = city.streetPaths;
  const waiting = transitWaitingPlaces(walkable(world), router), actors = moveAgents(walkable(world));
  for (const [id, route] of Object.entries(world.routes)) {
    const { ride } = route;
    if (!ride?.line) continue;
    const fields: ["access" | "exit", string][] = [["access", ride.board], ["exit", ride.alight]];
    for (const [field, stopId] of fields) {
      const mode = must(world.services[ride.line]).mode, stops = must(mode === "bus" ? street.stops.bus : street.stops.rail);
      const stop = must(stops.find((s: { id: string }) => s.id === stopId.replace(/\/return$/, "")));
      for (const actor of must(actors.get(id))) {
        const via = (ride[field].by_agent?.[actor] || ride[field]).via;
        const endpoint = must(field === "access" ? via.at(-1) : via[0])[1];
        const expected = field === "exit" ? stop.walk : must(waiting(mode as "bus" | "rail", stop, actor)).at;
        assert.ok(expected.every((n: number, i: number) => Math.abs(n - must(must(graph.nodes[endpoint])[i])) < .002));
        assert.ok(graph.sections(via).every(s => !s || s.startsWith("walk/")));
      }
    }
  }
});

test("all city skins expose stable foot sections, including scaled provincial tracks, park paths and crossings", () => {
  const town = amsterdamGrid(12, { layout: "metropolis" }), roman = registryWorld("society/roman-empire");
  for (const project of [town, { ...town, sceneRenderer: "city" }, roman]) {
    const map = must(streetContext(project)()).city.streetPaths, { world } = exportWorld(project);
    const names = new Set(), ids = new Set();
    const graph = new Set(world.navigation.links.map(link => link[2]));
    for (const way of map.walkways) {
      assert.ok(way.id.startsWith("walk/") && !ids.has(way.id) && graph.has(way.id));
      assert.ok(way.halfWidth > 0 && way.points.length > 1 && way.kind === "walkway");
      assert.ok(!names.has(way.label), way.label);
      ids.add(way.id);
      names.add(way.label);
    }
    assert.ok(map.roads.every((r: RoadSection) => r.kind === "road" && !ids.has(r.id)));
    if (project === roman) assert.ok(ids.has("walk/route/latium/ostia"));
    else {
      for (const surface of ["park-path", "bridge", "crossing", "sidewalk", "entrance"])
        assert.ok(map.walkways.some((s: { surface?: string }) => s.surface === surface));
      const crossing = must(map.walkways.find((s: { surface?: string }) => s.surface === "crossing"));
      const sidewalk = must(map.walkways.find((s: { surface?: string }) => s.surface === "sidewalk"));
      const bridge = must(map.walkways.find((s: { surface?: string }) => s.surface === "bridge"));
      const entrance = must(map.walkways.find((s: { surface?: string }) => s.surface === "entrance"));
      assert.ok(crossing.halfWidth > sidewalk.halfWidth && sidewalk.halfWidth > bridge.halfWidth && bridge.halfWidth > entrance.halfWidth);
    }
  }
});

test("an old road-only export acquires pedestrian bindings while a custom navigation graph remains authoritative", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" }), { world, session } = exportWorld(project), getStreets = streetsOf(project);
  const original = structuredClone(world);
  const firstFoot = Math.min(...world.navigation.links.filter(link => link[2]?.startsWith("walk/")).flatMap(([a, b]) => [a, b]));
  world.navigation.links = world.navigation.links.filter(([from, to]) => from < firstFoot && to < firstFoot);
  world.navigation.nodes.length = firstFoot;
  delete world.navigation.single_file;
  delete (world.navigation as Partial<Navigation>).foot_spacing;
  world.navigation.changes = [{ tick: 2, section: "street/1/1", closed: true }];
  for (const route of Object.values(world.routes)) {
    delete (route as Partial<NavRoute>).walk;
    for (const binding of [route.ride, ...Object.values(route.clearance || {})]) {
      if (binding) { delete (binding as Partial<Ride>).access; delete (binding as Partial<Ride>).exit; }
    }
  }
  const custom = structuredClone(world);
  must(custom.navigation.nodes[0])[1] += 1;
  const before = structuredClone(custom);
  assert.equal(installStreetNavigation(installable(custom), session, getStreets, true), false);
  assert.deepEqual(custom, before);
  assert.ok(installStreetNavigation(installable(world), session, getStreets, true));
  assert.ok(installPedestrianNavigation(project, installable(world), session, getStreets));
  assert.deepEqual(world.navigation.nodes, original.navigation.nodes);
  assert.deepEqual(world.navigation.links, original.navigation.links);
  assert.deepEqual(world.routes, original.routes);
  assert.equal(must(must(world.navigation.changes)[0]).section, "street/1/1");
});

test("a legacy Roman world can expose its physical footways before any walking trips are scheduled", () => {
  const project = registryWorld("society/roman-empire"), { world, session } = exportWorld(project);
  assert.equal(Object.keys(world.routes || {}).length, 0);
  const first = Math.min(...world.navigation.links.filter(link => link[2]?.startsWith("walk/")).flatMap(([a, b]) => [a, b]));
  world.navigation.nodes.length = first;
  world.navigation.links = world.navigation.links.filter(([from, to]) => from < first && to < first);
  assert.ok(installStreetNavigation(installable(world), session, streetsOf(project), true));
  assert.ok(world.navigation.links.some(link => link[2] === "walk/route/latium/rome"));
});

test("a platform waiting bay joins the approach before the train door in both directions", () => {
  const pts: [Point3, Point3, Point3, Point3] = [[0, .3, 0], [2, .3, 0], [3, .3, 0], [2, .3, 2]];
  const nav: WalkNavigation = { nodes: pts.slice(0, 3).map(p => [...p, 0]), links: [[0, 1, "walk/sidewalk"], [1, 2, "walk/crossing"]] };
  const graph = pedestrianGraph(nav, 1);
  const slot = { distance: 3, path: { legs: [
    { from: pts[2], to: pts[1], length: 1 }, { from: pts[1], to: pts[3], length: 2 },
  ] } };
  const walk = platformWalk(graph, [[0, 0], [2 / 3, 1], [1, 2]], slot, 3, true);
  assert.deepEqual(walk, [[0, 0], [.5, 1], [1, 3]]);
  const back = platformWalk(graph, [[0, 2], [1 / 3, 1], [1, 0]], slot, 3, false);
  assert.deepEqual(back, [[0, 3], [.5, 1], [1, 0]]);
});

test("a two-way train route boards from a waiting bay and alights at the train door in either direction", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  if (project.people[0]?.trips?.[0]) project.people[0].trips[0].mode = "Train";
  const { world, session } = exportWorld(project), streets = streetsOf(project);
  const entry = must(Object.entries(world.routes).find(([, r]) => r.mode === "train" && r.ride?.line));
  const [id, route] = entry;
  route.direction = "bidirectional";
  delete (must(route.ride) as Partial<Ride>).access;
  delete (must(route.ride) as Partial<Ride>).exit;
  delete (world as Partial<NavWorld>).navigation;
  world.routes = { [id]: route };
  assert.ok(installStreetNavigation(installable(world), session, streets, false));
  assert.ok(installPedestrianNavigation(project, installable(world), session, streets));
  const { router, locate } = must(streetContext(project)()), waits = transitWaitingPlaces(walkable(world), router);
  const ride = must(route.ride), { nodes } = world.navigation, mode = must(world.services[must(ride.line)]).mode;
  for (const actor of must(moveAgents(walkable(world)).get(id))) {
    const from = must(locate(session.anchors?.[route.from] || route.from, actor));
    const to = must(locate(session.anchors?.[route.to] || route.to, actor));
    const journey = must(router.transitJourney(mode, from.siteId, to.siteId, ride));
    const access = ride.access.by_agent?.[actor] || ride.access;
    const exit = ride.exit.by_agent?.[actor] || ride.exit;
    const kind = mode as "bus" | "rail";
    const legs: [Waypoint[] | undefined, readonly number[], readonly number[]][] = [
      [access.via, must(from.at), must(waits(kind, journey.board, actor)).at],
      [exit.via, journey.alight.walk, must(to.at)],
      [exit.reverse_via, must(to.at), must(waits(kind, journey.alight, actor)).at],
      [access.reverse_via, journey.board.walk, must(from.at)],
    ];
    for (const [marks, origin, destination] of legs) {
      assert.ok((marks?.length ?? 0) > 1);
      const ends: [number, readonly number[]][] = [[must(must(marks)[0])[1], origin], [must(must(marks).at(-1))[1], destination]];
      for (const [node, at] of ends)
        assert.ok(at.every((n, i) => Math.abs(n - must(must(nodes[node])[i])) < .002));
      streetGraph(world).sections(must(marks));
    }
  }
});

test("unvisited park standing spots stay out of the compiled world and grid walks mirror in both directions", () => {
  const project = amsterdamGrid(20, { layout: "metropolis", venues: true });
  const { city, router } = must(streetContext(project)());
  const parks = [...city.buildings.values()].filter((b) => b.kind === "park");
  assert.ok(parks.length >= 3);
  const parkWalkways = city.streetPaths.walkways.filter((w) => w.surface === "park-path");
  assert.equal(parkWalkways.length, parks.length, "only each park's entrance path is a public walkway, not every lawn spot");

  const ports = [...city.streetPaths.ports.keys()].slice(0, 20);
  for (let i = 0; i < ports.length; i++) {
    for (let j = i + 1; j < ports.length; j++) {
      const forward = router(ports[i]!, ports[j]!, "walk");
      const backward = router(ports[j]!, ports[i]!, "walk");
      if (!forward || !backward) continue;
      assert.equal(forward.legs.length, backward.legs.length);
      assert.ok(forward.legs.every((leg, k) => {
        const rev = must(backward.legs[backward.legs.length - 1 - k]);
        return leg.from[0] === rev.to[0] && leg.from[2] === rev.to[2] && leg.to[0] === rev.from[0] && leg.to[2] === rev.from[2];
      }), `${ports[i]} <-> ${ports[j]} walks mirror`);
    }
  }

  const { bytes } = exportWorld(project);
  assert.ok(bytes <= MAX_WORLD_UTF8_BYTES, `Amsterdam metropolis compiled to ${bytes} bytes`);
});
