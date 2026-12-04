import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { parse } from "yaml";
import {
  MAX_WORLD_UTF8_BYTES, applyBlueprint, sceneLayout, setSkin, streetWorldSource, teamFields, utf8ByteLength,
  type SimWorld, type Society,
} from "@noopolis/model";
import { canalWard, registryDocument } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { skins } from "../../../contract/skins.ts";
import { canalWidth } from "../../../shared/layout/amsterdam-layout.ts";
import * as cityLayoutModule from "../../../shared/layout/city-layout.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { asMesh } from "../../../shared/three/city-mesh.ts";
import { cutawayBuilder } from "../../../shared/three/city-cutaway.ts";
import { drawnStreetModel } from "../three/street-drawing.ts";
import { bridgeHalfSpan, bridgeSidewalkOffset, quayRoadOffset } from "./amsterdam-paths.ts";
import { neighborhoodScene } from "./street-models.ts";
import { createStreetRouter } from "./street-paths.ts";
import type { Point3, StreetNetwork } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

interface CompiledRoute {
  from: string;
  to: string;
  mode?: string;
  travel_ticks: number;
  walk?: { via?: [number, number][]; blocked?: boolean };
  ride?: { line: string; blocked?: boolean };
  clearance?: Record<string, unknown>;
}

interface CompiledWorld {
  routes: Record<string, CompiledRoute>;
  navigation: {
    nodes: number[][];
    links: [number, number, string?][];
  };
}

const { cityLayout } = cityLayoutModule;
const letters = { roofName() {}, parkName() {}, boardName() {} };

function asAmsterdam(project: Society): Society {
  const copy = structuredClone(project);
  applyBlueprint(copy, copy, "amsterdam");
  return copy;
}

function compileWorld(project: Society): { source: string; world: CompiledWorld } {
  const files = liveSessionFiles(project, {});
  const session = JSON.parse(must(files["live-session.json"])) as { world: string; warnings: string[] };
  const source = must(files[session.world]);
  assert.ok(utf8ByteLength(source) <= MAX_WORLD_UTF8_BYTES, "compiled Simfile fits within 1 MB UTF-8 cap");
  assert.deepEqual(session.warnings, []);
  return { source, world: parse(source) as CompiledWorld };
}

function parcel({ id, x, z, side, entrance, lotWidth, attachedLeft, attachedRight,
  shell: { width, depth, base, height } }: StreetBuilding) {
  return { id, x, z, side, width, depth, base, height, lotWidth, entrance, attachedLeft, attachedRight };
}

function assertFacadeBounds(scene: ReturnType<typeof neighborhoodScene>) {
  for (const { id, x, shell: { width, base, height } } of scene.buildings.values()) {
    const { min, max } = must(scene.mesh.owners.get(id));
    assert.ok(min[0]! >= x - width / 2 - 1e-8 && max[0]! <= x + width / 2 + 1e-8, id + " stays inside its lot");
    assert.ok(max[1]! <= base + height + 1e-8, id + " stays inside its shell height");
  }
}

function streetGeometry(network: StreetNetwork) {
  const { walk, road, bike, track, river, roads, walkways, ports, parking, stops, gate, gateLanes, lamps } = network;
  return { graphs: [walk, road, must(bike), track, river].map(graph => graph.edges), roads, walkways,
    ports: [...ports], parking: [...parking], stops, gate, gateLanes, lampPositions: lamps.map(lamp => lamp.base) };
}

test.each([6, 50])("Ward %i keeps byte-identical parcel geometry, networks and Simfile across street skins", count => {
  const project = asAmsterdam(canalWard(count));
  const baseline = neighborhoodScene(project, true, false, { ...letters, architecture: "amsterdam" });
  const expected = [...baseline.buildings.values()].map(parcel);
  assertFacadeBounds(baseline);
  const paths = JSON.stringify(streetGeometry(baseline.streetPaths));
  const original = compileWorld(project).source;
  if (count === 50) assert.ok(utf8ByteLength(original) <= MAX_WORLD_UTF8_BYTES - 65536, "Ward 50 keeps 64 KiB of headroom");
  for (const skin of ["city", "berlin", "tokyo"]) {
    const dressed = structuredClone(project);
    setSkin(dressed, dressed, skin);
    assert.equal(sceneLayout(dressed), "amsterdam");
    const art = must(skins.get(skin));
    const rendered = must(drawnStreetModel(sceneLayout(dressed), art))(dressed);
    const built = [...rendered.buildings.values()].map(parcel);
    assert.deepEqual(built, expected, skin);
    assertFacadeBounds(neighborhoodScene(dressed, false, false, { ...letters, architecture: art.artSet }));
    assert.ok(JSON.stringify(streetGeometry(rendered.streetPaths)) === paths, skin + " street geometry");
    assert.ok(compileWorld(dressed).source === original, skin + " Simfile and navigation");
  }
});

test("City art on the canal belt has modern facades and quays", () => {
  const project = asAmsterdam(canalWard(6));
  const draw = (id: string) => must(drawnStreetModel("amsterdam", must(skins.get(id))))(project);
  const dutch = draw("amsterdam"), city = draw("city");
  assert.equal(dutch.dressedAs, "amsterdam");
  assert.equal(city.dressedAs, undefined);
  const colors = (faces: typeof city.mesh.faces) => new Set(faces.map(face => face.paint.css));
  const modernColors = colors(city.mesh.faces);
  const dutchColors = colors(dutch.mesh.faces);
  for (const color of ["rgb(246,242,232)", "rgb(43,42,41)", "rgb(180,81,65)", "rgb(132,71,56)"]) {
    assert.ok(dutchColors.has(color), color);
    assert.equal(modernColors.has(color), false, color);
  }
  for (const b of city.buildings.values()) {
    if (b.kind !== "house") continue;
    const owner = must(city.mesh.owners.get(b.id));
    assert.ok(owner.faces.some(face => face.paint.css === "rgb(93,101,100)"), b.id + " has a modern flat roof");
  }
});

test("Tokyo and Berlin skins retain districts, and explicit district layouts can differ", () => {
  const project = asAmsterdam(canalWard(20));
  const district = must(project.teams.find(t => t.id === "lockside"));
  const other = must(project.teams.find(t => t.id === "reedbank"));
  district.sceneRenderer = "tokyo";
  other.sceneRenderer = "berlin";
  project.teams.push({ ...teamFields("jordaan", "Jordaan", null), sceneRenderer: "amsterdam", groupType: "Circle" });
  const layout = cityLayout(project);
  for (const id of [district.id, other.id, "jordaan"]) {
    assert.ok(layout.districts.has(id));
    assert.equal(layout.places.has(id), false);
  }
  assert.ok(layout.blocks.filter(b => b.homes.length).every(b => b.homes.length === 10 && b.layout === "amsterdam"));
  district.worldLayout = "city";
  const mixed = cityLayout(project);
  const plain = must(mixed.blocks.find(b => b.district.id === district.id));
  const canal = must(mixed.blocks.find(b => b.district.id === other.id));
  assert.equal(plain.layout, "city");
  assert.ok(plain.homes.every(p => p.lotWidth === undefined));
  assert.equal(canal.layout, "amsterdam");
  assert.deepEqual(new Set(canal.homes.map(p => p.lotWidth)), new Set([2.3, 2.7, 3.1]));
  const scene = neighborhoodScene(project, false);
  const route = createStreetRouter(scene);
  for (const mode of ["walk", "drive", "cycle"]) assert.ok(route(plain.homes[0]!.id, canal.homes[0]!.id, mode), mode);

  applyBlueprint(project, project, "city");
  other.worldLayout = "amsterdam";
  assert.ok(cityLayout(project).canalBelt, "a district can bring the canal belt into a City layout");
});

test("Ward 6 fronts both sides of its canal and every bridge serves both banks", () => {
  const project = asAmsterdam(canalWard(6));
  const layout = cityLayout(project), belt = must(layout.canalBelt);
  assert.equal(belt.canals.length, 1);
  assert.ok(canalWidth >= 9.5 && canalWidth <= 10.5);
  const { z, crossings } = belt.canals[0]!;
  assert.ok(crossings.length >= 2);
  const scene = neighborhoodScene(project, true), network = scene.streetPaths;
  const houses = [...scene.buildings.values()].filter(b => b.kind === "house");
  for (const side of [-1, 1]) {
    const bank = houses.filter(h => h.side === side);
    assert.equal(bank.length, 3);
    const frontage = must(layout.blocks[0]!.canalBlock?.fronts.find(f => f.side === side));
    for (const house of bank) {
      assert.ok((house.entrance[2] - z) * side > canalWidth / 2);
      assert.ok((house.entrance[2] - house.z) * side < 0);
      assert.ok((frontage.quay - z) * side < (house.entrance[2] - z) * side);
      assert.ok(house.shell.depth >= 4.8 && house.shell.depth <= 5.4);
      assert.ok(house.shell.height >= 3.4 && house.shell.height <= 4.3);
    }
    const civic = [...scene.buildings.values()].filter(b => b.kind !== "house" && b.side === side);
    assert.equal(civic.length, 1);
    assert.ok((civic[0]!.entrance[2] - civic[0]!.z) * side < 0);
    const garden = frontage.gardenZ;
    assert.ok(network.walk.edges.some(e => e.surface === "courtyard" && e.from[2] === garden));
    assert.ok(network.roads.every(r => !r.points.every(p => p[2] === garden)));
  }
  const route = createStreetRouter(scene);
  const [north, south] = [-1, 1].map(side => houses.find(h => h.side === side)!);
  const direct = must(route(north!.id, south!.id, "bicycle"));
  assert.ok(direct.legs.some(e => e.mode === "cycle" && e.surface === "bike-bridge"));
  const drive = must(route(north!.id, south!.id, "car"));
  assert.ok(drive.legs.some(e => e.surface === "access-bridge"));
  assert.ok(network.road.edges.every(e => e.surface !== "bike-bridge"));
  const other = houses.filter(h => h.side === -1)[1]!;
  const cycle = must(route(other.id, north!.id, "bicycle"));
  assert.ok(cycle.legs.some(e => e.surface === "bike-path" && e.from[0] > e.to[0]));
  assert.ok(cycle.length < must(route(other.id, north!.id, "car")).length);
  assert.ok(network.road.edges.filter(e => e.surface === "quay").every(e =>
    (e.to[0]-e.from[0]) * Math.sign(z-e.from[2]) > 0));
  const boat = must(network.river.paths(network.stops.boat![0]!.ride, "boat").to(network.stops.boat!.at(-1)!.ride));
  assert.equal(boat.filter(e => e.bridgeClearance !== undefined).length, 2);
  assert.ok(route(north!.id, south!.id, "boat")?.legs.some(e => e.mode === "boat"));
  const arch = boat.find(e => e.bridgeClearance !== undefined)!;
  arch.bridgeClearance = .5;
  assert.throws(() => createStreetRouter(scene), /bridge clearance/);
  assert.equal(network.river.paths(arch.from, "boat").to(arch.to), null);
  const reach = boat.find(e => e.surface === "waterway" && e.to[0] !== e.from[0] && e.to[2] !== e.from[2])!;
  assert.ok(Math.abs(Math.atan2(reach.to[2]-reach.from[2],reach.to[0]-reach.from[0])*180/Math.PI-15.5) < .001);
  const commutes = Object.values(compileWorld(project).world.routes);
  assert.ok(commutes.some(trip => trip.mode === "walk" && route(trip.from, trip.to, "walk")?.legs.some(leg => leg.surface?.endsWith("-bridge"))));
  for (const x of crossings) {
    const wx = x + bridgeSidewalkOffset, sample = (side: number): Point3 => [wx, 0, z + side * bridgeHalfSpan];
    const bridge = must(network.walk.paths(sample(-1)).to(sample(1)));
    assert.ok(bridge.some(edge => edge.surface.endsWith("-bridge")));
    assert.ok(Number.isFinite(network.walk.paths(sample(-1)).distance(north!.entrance)));
    assert.ok(Number.isFinite(network.walk.paths(sample(1)).distance(south!.entrance)));
    const road = must(network.roads.find(r => r.surface === "bridge" && r.points[0]?.[0] === x));
    assert.ok(road.points[0]![2] < z - canalWidth / 2 && road.points.at(-1)![2] > z + canalWidth / 2);
    for (const [side, house] of [[-1, north!], [1, south!]] as const) {
      const end: Point3 = [x, 0, z + side * quayRoadOffset];
      assert.ok(Number.isFinite(network.road.paths(end).distance(must(network.ports.get(house.id)?.drive))));
    }
  }
});

test("attached Amsterdam canal houses share a 0m parcel boundary and open independent inner half-wall cutaways", () => {
  const project = asAmsterdam(canalWard(6));
  const scene = neighborhoodScene(project, false, false, { ...letters, architecture: "amsterdam" });
  const mesh = asMesh(scene.mesh);

  const houses = [...scene.buildings.values()].filter((b) => b.kind === "house");
  assert.equal(houses.length, 6);

  // Locate two attached adjacent row houses on the same frontage.
  const left = houses.find((h) => h.attachedRight && h.lotWidth !== undefined);
  assert.ok(left, "expected at least one row house with an attached right neighbor");
  assert.deepEqual(new Set(houses.map(h => h.facadeVariant)), new Set([0, 1, 2, 3, 4]));
  for (const side of [-1, 1]) {
    const row = houses.filter(h => h.side === side).sort((a, b) => a.x - b.x);
    assert.ok(row.every((h, i) => !i || row[i-1]!.facadeVariant !== h.facadeVariant));
    assert.deepEqual(new Set(row.map(h => h.lotWidth)), new Set([2.3, 2.7, 3.1]));
  }
  const lotWidth = must(left.lotWidth);
  const right = houses.find(
    (h) => h.id !== left.id && h.side === left.side && Math.abs(h.x - left.x - (lotWidth + must(h.lotWidth))/2) < 1e-6,
  );
  assert.ok(right, "expected matching adjacent attached neighbor at exact 0m side gap");
  assert.equal(right.attachedLeft, true);
  assert.notEqual(left.lotWidth, right.lotWidth);

  const boundaryX = left.x + lotWidth / 2;
  assert.ok(Math.abs(boundaryX - (right.x - must(right.lotWidth) / 2)) < 1e-9, "0m shared parcel boundary");

  // Every face of each house stays strictly inside its own half of the party boundary.
  const leftOwner = must(mesh.owners.get(left.id));
  const rightOwner = must(mesh.owners.get(right.id));
  assert.ok(leftOwner.max[0]! <= boundaryX + 1e-9, "left house geometry never bleeds across boundary");
  assert.ok(rightOwner.min[0]! >= boundaryX - 1e-9, "right house geometry never bleeds across boundary");
  assert.ok(
    left.shell.end <= right.shell.first || right.shell.end <= left.shell.first,
    "attached houses own disjoint mesh vertex spans",
  );

  // Snapshot neighbor faces before opening cutaways.
  const rightFacesBefore = rightOwner.faces.length;
  const leftFacesBefore = leftOwner.faces.length;
  const cut = cutawayBuilder(mesh);

  for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const openLeft = cut(left, 0, 1, yaw);
    assert.ok(openLeft, "left house opens cleanly");
    assert.equal(openLeft.first, left.shell.first);
    assert.equal(openLeft.end, left.shell.end);
    assert.equal(must(mesh.owners.get(right.id)).faces.length, rightFacesBefore, "opening left house leaves right neighbor intact");
    for (const face of openLeft.inside.faces) for (const p of face.points) {
      assert.ok(Math.abs(p[0]! - left.x) <= lotWidth / 2 + 1e-6);
      assert.ok(Math.abs(p[2]! - left.z) <= left.shell.depth / 2 + 1e-6);
    }
    assert.ok(openLeft.mesh.owners.has(left.id));
    assert.equal(openLeft.mesh.owners.has(right.id), false, "left cutaway mesh never claims neighbor faces");

    const openRight = cut(right, 0, 1, yaw);
    assert.ok(openRight, "right house opens cleanly");
    assert.equal(openRight.first, right.shell.first);
    assert.equal(openRight.end, right.shell.end);
    assert.equal(must(mesh.owners.get(left.id)).faces.length, leftFacesBefore, "opening right house leaves left neighbor intact");
    assert.ok(openRight.mesh.owners.has(right.id));
    assert.equal(openRight.mesh.owners.has(left.id), false, "right cutaway mesh never claims neighbor faces");
  }
});

test("Ward 50 has double-sided garden islands and every compiled trip resolves on the network", () => {
  const project = asAmsterdam(canalWard(50));
  const layout = cityLayout(project), belt = must(layout.canalBelt), scene = neighborhoodScene(project);
  assert.equal(layout.districts.size, 5);
  assert.equal([...scene.buildings.values()].filter(b => b.kind === "house").length, 50);
  assert.ok(belt.canals.length >= 2 && belt.canals.length <= 3);
  assert.equal(scene.streetPaths.roads.filter(r => r.surface === "bridge").length,
    belt.canals.reduce((sum, canal) => sum + canal.crossings.length, 0));
  const [a, b] = belt.canals;
  const garden = (a!.z + b!.z) / 2;
  const island = layout.blocks.flatMap(block => block.canalBlock?.fronts ?? []).filter(f => f.gardenZ === garden);
  assert.ok(island.some(f => f.side === 1));
  assert.ok(island.some(f => f.side === -1));
  assert.ok(scene.streetPaths.walkways.some(w => w.surface === "courtyard" && w.points.every(p => p[2] === garden)));
  assert.ok(!scene.streetPaths.roads.some(r => r.points.every(p => p[2] === garden)));

  const { world } = compileWorld(project);
  const routes = Object.values(world.routes);
  assert.ok(routes.length > 100);
  const router = createStreetRouter(scene);
  for (const route of routes) {
    const title = route.mode + " " + route.from + " to " + route.to;
    assert.ok(router(route.from, route.to, route.mode), title);
    if (route.mode === "walk") assert.ok(!route.walk?.blocked && (route.walk?.via?.length ?? 0) > 1, title);
    else if (route.mode === "bicycle") {
      const clearances = Object.values(route.clearance ?? {});
      assert.ok(clearances.length && clearances.every(c => c && typeof c === "object" &&
        !("blocked" in c && c.blocked) && "via" in c && Array.isArray(c.via) && c.via.length > 1), title);
    }
    else assert.ok(route.ride?.line && !route.ride.blocked, title);
  }
});

test("opening only the steegjes shortens actual walking trips and keeps the car network identical", () => {
  const project = asAmsterdam(canalWard(50));
  // These existing work trips cross an island. Hold the schedule and mode
  // fixed in both runs and change only whether the alley is open.
  const worker = must(project.people.find(person => person.teamIds.includes("home-copper") &&
    person.teamIds.includes("foundry-works") && person.trips?.some(trip => trip.mode === "Bus")));
  for (const trip of worker.trips!) trip.mode = "Walk";
  const openScene = neighborhoodScene(project, false);
  const closedScene = neighborhoodScene(project, false, false, undefined, { alleys: false });
  assert.deepEqual(openScene.bounds, closedScene.bounds);
  assert.deepEqual([...openScene.buildings.values()].map(parcel), [...closedScene.buildings.values()].map(parcel));
  // Parking approach pins may be placed differently when a footway opens.
  // The driving network must still span exactly the same street sections.
  assert.deepEqual(openScene.streetPaths.roads, closedScene.streetPaths.roads);
  assert.ok(!closedScene.streetPaths.walkways.some(w => w.surface === "alley"));
  assert.ok(!openScene.streetPaths.road.edges.some(e => e.surface === "alley"));
  const open = compileWorld(project).world;
  const override = vi.spyOn(cityLayoutModule, "cityLayout").mockImplementation(s => cityLayout(s, { alleys: false }));
  let closed: CompiledWorld;
  try {
    closed = compileWorld(project).world;
  } finally {
    override.mockRestore();
  }
  const links = new Set(open.navigation.links.filter(([, , section]) => section?.startsWith("walk/alley/"))
    .map(([from, to]) => from + "/" + to));
  const openRouter = createStreetRouter(openScene), closedRouter = createStreetRouter(closedScene);
  const closedByTrip = new Map(Object.values(closed.routes).filter(r => r.mode === "walk").map(r => [r.from + "/" + r.to, r]));
  const shorter = Object.values(open.routes).filter(route => {
    const via = route.walk?.via;
    if (route.mode !== "walk" || !via?.slice(1).some(([, to], i) => links.has(via[i]![1] + "/" + to))) return false;
    const detour = must(closedByTrip.get(route.from + "/" + route.to));
    const direct = must(openRouter(route.from, route.to, "walk"));
    const longer = must(closedRouter(route.from, route.to, "walk"));
    assert.ok(direct.length <= longer.length + 1e-8);
    const drive = must(openRouter(route.from, route.to, "drive"));
    assert.ok(drive.legs.every(leg => leg.mode === "walk" || leg.surface !== "alley"));
    return direct.length < longer.length - 1e-8 && route.travel_ticks < detour.travel_ticks;
  });
  assert.ok(shorter.length > 0, "alley links reduce scheduled walking time on paired routes");
});

test("UTF-8 1 MB Simfile cap passes at 1,048,576 bytes and rejects at 1,048,577 bytes with multi-byte text", () => {
  const text = "Grachtengordel: Herengracht café Straße 東京 🚲 ";
  const chunkBytes = utf8ByteLength(text);
  const make = (label: string): SimWorld => ({
    clock: {},
    places: { p: { label } },
    navigation: { nodes: [[0, 0, 0, 0], [1, 0, 1, 0]], links: [[0, 1, "walk/alley/0/1"]] },
  });
  const seed = text.repeat(Math.floor((MAX_WORLD_UTF8_BYTES - 512) / chunkBytes));
  let lo = 0, hi = 1024;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    try {
      streetWorldSource(make(seed + "x".repeat(mid)));
      lo = mid;
    } catch {
      hi = mid - 1;
    }
  }
  const label = seed + "x".repeat(lo);

  const ok = streetWorldSource(make(label));
  assert.equal(utf8ByteLength(ok), MAX_WORLD_UTF8_BYTES);
  assert.ok(ok.length < MAX_WORLD_UTF8_BYTES, "UTF-16 length stays strictly below UTF-8 byte cap");
  assert.throws(() => streetWorldSource(make(label + "x")), RangeError);
});

test("registry skin/amsterdam preview compiles cleanly under the 1 MB UTF-8 cap with true Amsterdam layout", () => {
  const doc = registryDocument("skin/amsterdam");
  assert.equal(sceneLayout(doc), "amsterdam");
  const files = liveSessionFiles(doc, {});
  const session = JSON.parse(must(files["live-session.json"])) as { world: string };
  const source = must(files[session.world]);
  assert.ok(utf8ByteLength(source) <= MAX_WORLD_UTF8_BYTES);
  const parsed = parse(source) as CompiledWorld;
  assert.ok(parsed.navigation.links.some(([, , section]) => section?.startsWith("walk/alley/")));
});
