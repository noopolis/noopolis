import assert from "node:assert/strict";
import { test } from "vitest";
import { applyBlueprint } from "@noopolis/model";
import { canalWard } from "../../../../simulation/catalog/index.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { neighborhoodScene } from "./street-models.ts";
import { createStreetRouter } from "./street-paths.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";
import type { Point3 } from "./street-path-types.ts";
import { waterPoint } from "./amsterdam-water.ts";

function ward(count: number) {
  const project = canalWard(count);
  applyBlueprint(project, project, "amsterdam");
  return project;
}

test("perimeter facades and elm strips enclose the pilot and a planted park occupies the sixth large cell", () => {
  for (const n of [6, 50]) {
    const project = ward(n), layout = cityLayout(project), scene = neighborhoodScene(project, false);
    const [left, right, near, far] = scene.bounds;
    const unowned = scene.mesh.faces.filter(face => !face.owner).flatMap(face => face.points);
    assert.ok(scene.mesh.faces.every(face => face.paint.css !== "rgb(173,168,148)"));
    for (const z of [near, far]) assert.ok(unowned.some(p => Math.abs(p[2]! - z) < .6 && p[1]! > 2.5));
    for (const x of [left, right]) assert.ok(unowned.some(p => Math.abs(p[0]! - x) < 1.5 && p[1]! > 2.5));
    if (n === 6) continue;
    const park = must(layout.canalBelt?.park), paths = scene.streetPaths;
    assert.equal(layout.blocks.length, 5);
    assert.ok(!layout.blocks.some(b => b.x === (park.left + park.right) / 2 && b.z === park.z));
    const faces = must(scene.mesh.owners.get("plantage-park")).faces;
    for (const color of ["rgb(121,151,94)", "rgb(115,159,154)", "rgb(72,94,81)"])
      assert.ok(faces.some(face => face.paint.css === color), color);
    assert.ok(faces.some(face => face.points.some(p => p[1]! > 2.8) && face.paint.rgb[1] > face.paint.rgb[0]));
    const route = createStreetRouter(scene);
    assert.ok(route("home-anvil", "plantage-park", "walk")?.legs.some(e => e.surface === "park-path"));
    assert.ok(paths.walk.edges.some(e => e.surface === "park-path" && e.from[0] > park.left && e.from[2] > park.z));
  }
});

test("nine bridges, a central tram and a bus collector serve three connected canal rings", () => {
  const project = ward(50), belt = must(cityLayout(project).canalBelt);
  const scene = neighborhoodScene(project), paths = scene.streetPaths, router = createStreetRouter(scene);
  assert.deepEqual(belt.canals.map(c => c.name), ["Herengracht", "Keizersgracht", "Prinsengracht"]);
  assert.equal(belt.canals.flatMap(c => c.crossings).length, 9);
  const vocabulary = new Set("alley courtyard sidewalk crossing shared-street quay bike-path bike-bridge access-bridge tram-street ring-road waterway rail park-path entrance doorway pier road bridge".split(" "));
  for (const graph of [paths.walk, paths.road, must(paths.bike), paths.track, paths.river])
    for (const edge of graph.edges) assert.ok(vocabulary.has(edge.surface), edge.surface);
  assert.ok(router.busLines.length && router.railLines.length);
  for (const stop of router.busLines.flatMap(line => line.stops)) {
    assert.ok(stop.path.legs.length && stop.path.legs.every(e => e.surface === "ring-road"));
    assert.ok([...paths.road.nodeAt(stop.ride)!.out.values()].some(e => e.surface === "ring-road"));
  }
  const tram = must(router("home-anvil", "home-copper", "tram"));
  assert.ok(tram.legs.some(leg => leg.mode === "rail" && leg.surface === "tram-street"));
  const radial = belt.canals[0]!.crossings[1]!;
  assert.ok(paths.road.edges.every(e => e.from[0] !== radial || e.to[0] !== radial ||
    e.to[2] <= -9.45 && e.from[2] <= -9.45 || e.to[2] >= belt.canals.at(-1)!.z + 9.45 && e.from[2] >= belt.canals.at(-1)!.z + 9.45));
  const origin = paths.stops.boat![0]!.ride, launch = paths.river.paths(origin, "boat");
  for (const stop of paths.stops.boat!) {
    assert.ok(Number.isFinite(launch.distance(stop.ride)));
    assert.ok(Number.isFinite(paths.walk.paths(paths.ports.get("home-anvil")!.walk).distance(stop.walk)));
  }
  for (const [i, canal] of belt.canals.entries()) {
    const x = canal.crossings[1]!;
    assert.ok(paths.track.nodeAt([x, 0, canal.z]));
    assert.ok(paths.track.edges.every(e => e.surface === "tram-street" && e.from[0] === x));
    assert.ok(paths.road.edges.every(e => e.surface !== "tram-street" && e.surface !== "bike-bridge"));
    if (!i) continue;
    for (const end of [canal.left, canal.right]) {
      const along = must(paths.river.paths(waterPoint(belt.canals[i - 1]!, end), "boat").to(waterPoint(canal, end)));
      assert.equal(along.length, 1);
      assert.equal(along[0]!.surface, "waterway");
    }
  }
});

test("regional composition preserves cycle access, one-way quays and bridge clearance", () => {
  const local = neighborhoodScene(ward(6), false).streetPaths;
  const region = streetNetwork(), move = ([x, y, z]: Point3): Point3 => [10 - z, y + 1, x + 20];
  composeStreetNetwork(region, local, "ward", move);
  for (const [i, edge] of local.river.edges.entries()) {
    assert.equal(region.river.edges[i]!.bridgeClearance, edge.bridgeClearance);
    assert.deepEqual(region.river.edges[i]!.from, move(edge.from));
  }
  const bridge = must(local.bike?.edges.find(e => e.surface === "bike-bridge"));
  for (const [from, to] of [[bridge.from, bridge.to], [bridge.to, bridge.from]] as const) {
    assert.ok(region.bike?.paths(move(from), "bicycle").to(move(to)));
    assert.equal(region.road.paths(move(from), "car").to(move(to)), null);
  }
  const quay = must(local.road.edges.find(e => e.surface === "quay"));
  const at = region.road.nodeAt(move(quay.to))!, back = region.road.nodeAt(move(quay.from))!;
  assert.ok(back.out.has(at) && !at.out.has(back));
});
