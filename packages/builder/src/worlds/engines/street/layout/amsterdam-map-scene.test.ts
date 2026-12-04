import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamSociety } from "../../../../simulation/catalog/amsterdam-society.ts";
import { amsterdamMap } from "./amsterdam-map-data.ts";
import { ringArea } from "./amsterdam-map-plane.ts";
import { amsterdamMapScene } from "./amsterdam-map-scene.ts";

const scene = amsterdamMapScene(amsterdamSociety(), true, true);
const map = amsterdamMap();
const near = (a: readonly number[], b: readonly number[], reach: number): boolean => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) <= reach;
const named = (name: string) => map.buildings.find((b) => b.name === name)!;

test("the map covers the old centre with real buildings, water, streets and rails", () => {
  assert.ok(map.buildings.length > 15000, map.buildings.length + " buildings");
  assert.ok(map.water.length > 50 && map.ways.length > 5000 && map.rails.length > 300 && map.trees.length > 3000);
  for (const name of ["Oude Kerk", "Westerkerk", "Noorderkerk", "Zuiderkerk", "Koninklijk Paleis", "Centraal Station"])
    assert.ok(named(name), name + " is on the map");
});

test("every place stands on a real building or open ground, each its own", () => {
  const society = amsterdamSociety();
  assert.equal(scene.buildings.size, society.teams.filter((t) => t.parentId).length + (society.outdoorPlaces?.length ?? 0));
  assert.equal(scene.mapSkip?.size !== undefined && scene.mapSkip.size >= 30, true);
  const oudeKerk = scene.buildings.get("oude-kerk")!, stadhuis = scene.buildings.get("stadhuis")!;
  assert.ok(scene.mapSkip?.has(named("Oude Kerk").index) && scene.mapSkip.has(named("Koninklijk Paleis").index));
  assert.ok(near([oudeKerk.x, 0, oudeKerk.z], [named("Oude Kerk").centre[0], 0, named("Oude Kerk").centre[1]], 15));
  assert.ok(near([stadhuis.x, 0, stadhuis.z], [named("Koninklijk Paleis").centre[0], 0, named("Koninklijk Paleis").centre[1]], 15));
  // Homes stand on the street of their address.
  const visser = scene.buildings.get("home-visser")!;
  const singel = map.ways.filter((way) => way.name === "Singel").flatMap((way) => way.points);
  assert.ok(singel.some(([x, z]) => Math.hypot(x - visser.entrance[0], z - visser.entrance[2]) < 12), "Singel 140 opens on the Singel");
});

test("every door is a port on one connected walk network, and the networks stay small", () => {
  const { walk, ports } = scene.streetPaths, gate = ports.get(amsterdamSociety().id)!;
  const fromGate = walk.paths(gate.walk);
  for (const [id, port] of ports) assert.ok(Number.isFinite(fromGate.distance(port.walk)), id + " is reachable on foot");
  assert.ok(walk.nodes.size < 4000, walk.nodes.size + " walk nodes");
  assert.ok(scene.streetPaths.road.nodes.size < 2000, scene.streetPaths.road.nodes.size + " road nodes");
});

test("trams run on the real tram tracks, buses stop in bays and trains pass Centraal", () => {
  const { stops, track } = scene.streetPaths;
  assert.ok((stops.rail?.length ?? 0) >= 4 && track.edges.length > 20);
  assert.ok((stops.bus?.length ?? 0) >= 4);
  for (const stop of stops.bus ?? []) assert.ok(scene.streetPaths.road.nodeAt(stop.ride), stop.id + " is on the road graph");
  const centraal = named("Centraal Station");
  assert.ok((scene.scenery?.length ?? 0) >= 2);
  for (const train of scene.scenery ?? []) assert.ok(train.path.legs.some((leg) =>
    Math.hypot(leg.from[0] - centraal.centre[0], leg.from[2] - centraal.centre[1]) < 60), train.id + " passes Centraal");
  assert.ok(scene.landmarks?.some((landmark) => landmark.name === "Centraal Station"));
});

test("the district outlines wrap their places", () => {
  for (const [id, footprint] of scene.districtFootprints ?? []) {
    assert.ok(ringArea(footprint.loops[0]!) > 100, id);
    const district = scene.districts.get(id)!;
    for (const place of district.places) {
      const [l, r, n, f] = footprint.bounds;
      assert.ok(place.x >= l && place.x <= r && place.z >= n && place.z <= f, id + " holds " + place.id);
    }
  }
});
