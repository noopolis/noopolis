import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { amsterdamGrid, amsterdamJordaan, registryWorld } from "../../../../simulation/catalog/index.ts";
import { romanEmpireScene } from "./roman-empire-scene.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { createStreetRouter } from "./street-paths.ts";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import type { SampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { MeshFace } from "../../../shared/three/city-mesh.ts";

type Point = readonly number[];
const need = <T>(value: T | null | undefined, what = "value"): T => {
  if (value === null || value === undefined) throw new Error("missing " + what);
  return value;
};
const samePoint = (a: Point, b: Point | undefined, epsilon = 0.0001) => !!b && a.every((n, i) => Math.abs(n - (b[i] ?? NaN)) < epsilon);
const interpolate = (a: Point, b: Point, f: number): [number, number, number] =>
  [0, 1, 2].map((i) => (a[i] ?? 0) + ((b[i] ?? 0) - (a[i] ?? 0)) * f) as [number, number, number];
// The route between two sites, which every test here expects to exist.
const route = (router: ReturnType<typeof createStreetRouter>, from: string, to: string, mode: string): SampledPath =>
  need(router(from, to, mode), `${mode} route`);

test("walkers and drivers stay clear of walls and open canal water in both city skins", () => {
  for (const make of [metropolisScene, neighborhoodScene]) {
    const metro = make === metropolisScene;
    const city = make(amsterdamGrid(20)),
      router = createStreetRouter(city),
      network = city.streetPaths;
    const waterX = need(metro ? city.canalX : city.channelX, "water"),
      half = need(metro ? city.canalWidth : city.channelWidth, "water width") / 2;
    const bridgeZ = metro
      ? [...new Set(need(city.blocks).flatMap((b) => [-1, 1].map((s) => b.z + (s * (b.depth + need(city.streetWidth))) / 2)))]
      : [city.bounds[2] + 1.65, ...need(city.zs).map((z) => z + need(city.depth) / 2 + need(city.gap) / 2)];
    const buildings = [...city.buildings.values()].filter((b) => b.kind !== "park");
    const a = buildings.find((b) => b.x < waterX),
      b = buildings.find((b) => b.x > waterX);
    assert.ok(a && b);
    const walk = route(router, a.id, b.id, "Walk"),
      car = route(router, a.id, b.id, "Car");
    assert.ok(walk.legs.some((l) => l.surface === "bridge"));
    assert.ok(walk.legs.some((l) => l.surface === "crossing"));
    assert.ok(car.legs.some((l) => l.mode === "drive"));
    assert.ok(samePoint(walk.at(0).at, a.entrance));
    assert.ok(samePoint(car.at(1).at, b.entrance));
    assert.equal(walk, router(a.id, b.id, "Walk"));
    assert.equal(router(a.id, "nowhere", "Car"), null);
    const stripes = city.mesh.faces.filter((f) => f.paint.css === "rgb(225,220,199)");
    assert.ok(stripes.length > 10);
    const faceContains = (f: MeshFace, x: number, z: number) =>
      x >= Math.min(...f.points.map((p) => p[0] ?? NaN)) - 0.001 &&
      x <= Math.max(...f.points.map((p) => p[0] ?? NaN)) + 0.001 &&
      z >= Math.min(...f.points.map((p) => p[2] ?? NaN)) - 0.001 &&
      z <= Math.max(...f.points.map((p) => p[2] ?? NaN)) + 0.001;
    for (const edge of router.walkways.filter((e) => e.surface === "crossing" && e.length >= 0.6)) {
      const p = interpolate(edge.from, edge.to, 0.38 / Math.max(2, Math.round(edge.length / 0.62)));
      assert.ok(
        stripes.some((f) => faceContains(f, p[0], p[2])),
        "every street crossing is painted at its physical coordinates",
      );
    }
    const trackBeds = city.mesh.faces.filter(face => face.paint.css === "rgb(133,140,130)");
    for (const edge of [...router.walkways, ...network.road.edges, ...network.track.edges]) {
      for (let i = 1; i <= 15; i++) {
        const [x, y, z] = interpolate(edge.from, edge.to, i / 16);
        assert.ok(
          buildings.every(
            (v) =>
              Math.abs(x - v.x) >= v.shell.width / 2 - 0.018 || Math.abs(z - v.z) >= v.shell.depth / 2 - 0.018,
          ),
          edge.surface + " goes through a building",
        );
        if (Math.abs(x - waterX) < half - 0.4 && edge.surface !== "pier") {
          assert.ok(
            edge.surface === "track" ? trackBeds.some(face => faceContains(face, x, z) &&
              face.points.some(p => Math.abs((p[1] ?? NaN) - y) < .03)) :
              bridgeZ.some((row) => Math.abs(z - row) < (metro ? 2.17 : 1.4)),
            edge.surface + " goes through open water",
          );
          assert.ok(y > 0.26, "both traffic and walkers stay on top of the bridge deck");
        }
      }
    }
  }
});

test("a bus and a train board at marked stops and services close on connected lanes", () => {
  const city = metropolisScene(amsterdamGrid(12)),
    router = createStreetRouter(city);
  const a = need(city.places.get("home-de-vries")).building.id,
    b = need(city.places.get("zeedijk-press")).building.id;
  for (const [choice, mode, surface] of [
    ["Bus", "bus", "lane"],
    ["Train", "rail", "track"],
    ["Bicycle", "cycle", "lane"],
  ] as const) {
    const p = route(router, a, b, choice);
    assert.equal(need(p.legs[0]).mode, "walk");
    assert.equal(need(p.legs.at(-1)).mode, "walk");
    const ride = p.legs.filter((l) => l.mode === mode);
    assert.ok(ride.some((l) => l.surface === surface));
    if (mode !== "cycle") {
      const stops = need(city.streetPaths.stops[mode]);
      assert.ok(stops.some((s) => samePoint(s.ride, need(ride[0]).from)));
      assert.ok(stops.some((s) => samePoint(s.ride, need(ride.at(-1)).to)));
      assert.equal(new Set(ride.map((l) => l.rideId)).size, 1);
    }
  }
  assert.ok(router.services.every((s) => s.mode === "rail"));
  assert.ok(router.services.some((s) => s.mode === "rail"));
  for (const service of router.services) {
    assert.ok(samePoint(service.path.at(0).at, service.path.at(1).at));
    assert.ok(!samePoint(service.path.at(0.01).at, service.path.at(0.25).at));
    assert.ok(service.path.legs.every((l) => l.mode === service.mode));
  }
});

test("the park gate and bench share a walkable path", () => {
  const project = amsterdamJordaan({ layout: "metropolis" });
  for (const make of [metropolisScene, neighborhoodScene]) {
    const city = make(project),
      router = createStreetRouter(city);
    const park = need([...city.buildings.values()].find((b) => b.kind === "park"));
    const office = need(city.buildings.get("herengracht-bank"));
    const p = route(router, office.id, park.id, "Walk");
    assert.ok(samePoint(p.at(1).at, park.stay));
    assert.equal(p.legs.at(-1)?.surface, "park-path");
    assert.ok(samePoint(need(p.legs.at(-1)).from, park.entrance));
    for (const rest of need(park.rest))
      assert.ok(router.walkways.some((e) => samePoint(e.from, rest) || samePoint(e.to, rest)));
  }
});

test("a district visit begins and ends on the same public sidewalk in both city skins", () => {
  const project = amsterdamGrid(3, { layout: "metropolis" });
  for (const make of [metropolisScene, neighborhoodScene]) {
    const city = make(project), router = createStreetRouter(city);
    const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
    const here = locate("de-wallen", need(project.people[0]).id);
    const siteId = need(here.siteId);
    const way = route(router, "zeedijk-press", siteId, "Walk");
    assert.ok(samePoint(way.at(1).at, here.at));
    assert.ok(need(city.streetPaths.stops.bus).some(stop => samePoint(stop.walk, here.at)));
  }
});

test("neighborhood park paths circle the ornamental pond", () => {
  const project: Society = amsterdamGrid(1);
  project.outdoorPlaces = [];
  const district = need(project.teams.find(t => t.id === "de-wallen"));
  const home = need(project.teams.find(t => t.id === "home-de-vries"));
  for (let i = 0; i < 3; i++) project.teams.push(
    { ...district, id: "district-" + i, name: "District " + i },
    { ...home, id: "house-" + i, parentId: "district-" + i });
  const city = neighborhoodScene(project), router = createStreetRouter(city);
  const water = city.mesh.faces.find(face => face.paint.css === "rgb(112,175,168)");
  assert.ok(water);
  const cx = water.points.reduce((total, p) => total + (p[0] ?? 0), 0) / water.points.length;
  const cz = water.points.reduce((total, p) => total + (p[2] ?? 0), 0) / water.points.length;
  const ring = router.walkways.filter(edge => edge.surface === "park-path");
  assert.ok(ring.length >= 8);
  for (const edge of ring) for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const [x, , z] = interpolate(edge.from, edge.to, t);
    assert.ok(((x - cx) / 1.61) ** 2 + ((z - cz) / 1.11) ** 2 > 1);
  }
});

test("old Roman towns share their translated local streets and real regional roads", () => {
  const city = romanEmpireScene(registryWorld("society/roman-empire")),
    router = createStreetRouter(city);
  const home = need(city.places.get("rome-household")).building,
    work = need(city.places.get("ostia-workplace")).building;
  for (const mode of ["Walk", "Cart"]) {
    const p = route(router, home.id, work.id, mode);
    assert.ok(samePoint(p.at(0).at, home.entrance));
    assert.ok(samePoint(p.at(1).at, work.entrance));
    assert.ok(p.legs.some((l) => l.surface === "regional-road"));
  }
  assert.equal(router(home.id, work.id, "Train"), null);
});
