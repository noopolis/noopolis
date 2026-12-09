import assert from "node:assert/strict";
import { test } from "vitest";
import {
  MAX_WORLD_UTF8_BYTES, applyBlueprint, parseProjectWorld, sceneLayout, setSkin, streetWorldSource, teamFields, utf8ByteLength,
  type SimWorld, type Society,
} from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { skins } from "../../../core/skins.ts";
import * as cityLayoutModule from "../../../shared/layout/city-layout.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { drawnStreetModel } from "../three/street-drawing.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { neighborhoodScene } from "./street-models.ts";
import { createStreetRouter } from "./street-paths.ts";
import type { StreetNetwork } from "./street-path-types.ts";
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
  return { source, world: parseProjectWorld(files, session.world).world as unknown as CompiledWorld };
}

function parcel({ id, x, z, side, entrance, shell: { width, depth, base, height } }: StreetBuilding) {
  return { id, x, z, side, width, depth, base, height, entrance };
}

function streetGeometry(network: StreetNetwork) {
  const { walk, road, bike, track, river, roads, walkways, ports, parking, stops, gate, gateLanes, lamps } = network;
  return { graphs: [walk, road, must(bike), track, river].map(graph => graph.edges), roads, walkways,
    ports: [...ports], parking: [...parking], stops, gate, gateLanes, lampPositions: lamps.map(lamp => lamp.base) };
}

test("Amsterdam keeps byte-identical parcel geometry, networks and Simfile across street skins", () => {
  const project = asAmsterdam(amsterdamSociety());
  // The Amsterdam layout is the real map: every skin draws the same places, streets and Simfile on it.
  const baseline = cityMapScene(project, true, false, { ...letters, architecture: "amsterdam" });
  const expected = [...baseline.buildings.values()].map(parcel);
  const paths = JSON.stringify(streetGeometry(baseline.streetPaths));
  const original = compileWorld(project).source;
  for (const skin of ["city", "berlin", "tokyo"]) {
    const dressed = structuredClone(project);
    setSkin(dressed, dressed, skin);
    assert.equal(sceneLayout(dressed), "amsterdam");
    const art = must(skins.get(skin));
    const rendered = must(drawnStreetModel(sceneLayout(dressed), art))(dressed);
    const built = [...rendered.buildings.values()].map(parcel);
    assert.deepEqual(built, expected, skin);
    assert.ok(JSON.stringify(streetGeometry(rendered.streetPaths)) === paths, skin + " street geometry");
    assert.ok(compileWorld(dressed).source === original, skin + " Simfile and navigation");
  }
});

test("Tokyo and Berlin skins retain districts, and a district asking for the Amsterdam layout in a grid world is a grid district", () => {
  const project = asAmsterdam(amsterdamSociety());
  const district = must(project.teams.find(t => t.id === "de-wallen"));
  const other = must(project.teams.find(t => t.id === "centrum"));
  district.sceneRenderer = "tokyo";
  other.sceneRenderer = "berlin";
  project.teams.push({ ...teamFields("oost", "Oost", null), sceneRenderer: "amsterdam", groupType: "Circle" });
  const layout = cityLayout(project);
  for (const id of [district.id, other.id, "oost"]) {
    assert.ok(layout.districts.has(id));
    assert.equal(layout.places.has(id), false);
  }
  // Each district spreads its homes evenly over its blocks, however many civic places add blocks.
  for (const id of new Set(layout.blocks.map(b => b.district.id))) {
    const counts = layout.blocks.filter(b => b.district.id === id).map(b => b.homes.length);
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `${id} homes per block ${counts.join(",")}`);
    assert.equal(counts.reduce((a, b) => a + b, 0), [...layout.places.values()].filter(p => p.district === id && p.kind === "house").length);
  }

  // Only a whole world runs on the real map; inside a grid world the district keeps the grid (and may dress it).
  applyBlueprint(project, project, "city");
  const lots = (city: ReturnType<typeof cityLayout>) => [...city.places.values()].map(({ id, x, z, side, shell, entrance }) =>
    ({ id, x, z, side, shell, entrance }));
  const grid = cityLayout(project), drawnGrid = neighborhoodScene(project, false);
  other.worldLayout = "amsterdam";
  assert.equal(sceneLayout(project), "city");
  const asked = cityLayout(project);
  assert.deepEqual(lots(asked), lots(grid));
  assert.deepEqual(asked.blocks.map(b => [b.district.id, b.x, b.z, b.frontages]), grid.blocks.map(b => [b.district.id, b.x, b.z, b.frontages]));
  const asking = neighborhoodScene(project, false);
  assert.deepEqual([...asking.buildings.values()].map(parcel), [...drawnGrid.buildings.values()].map(parcel));
  const ways = ({ walk, road, roads, walkways }: StreetNetwork) => JSON.stringify([walk.edges, road.edges, roads, walkways]);
  assert.equal(ways(asking.streetPaths), ways(drawnGrid.streetPaths));
  const route = createStreetRouter(asking), home = (id: string) => must(grid.blocks.find(b => b.district.id === id)?.homes[0]).id;
  for (const mode of ["walk", "drive", "cycle"]) assert.ok(route(home(district.id), home(other.id), mode), mode);
});

test("Amsterdam 20-household society on the real map resolves every compiled trip on its network", () => {
  const project = asAmsterdam(amsterdamSociety());
  const scene = cityMapScene(project);
  assert.equal([...scene.buildings.values()].filter(b => b.kind === "house").length, 20);
  const { world } = compileWorld(project);
  const routes = Object.values(world.routes);
  assert.ok(routes.length > 40);
  const router = createStreetRouter(scene);
  for (const route of routes) {
    const title = route.mode + " " + route.from + " to " + route.to;
    if (route.from.startsWith("hub-") || route.to.startsWith("hub-")) {
      assert.ok(route.ride?.line && !route.ride.blocked, title);
      continue;
    }
    assert.ok(router(route.from, route.to, route.mode), title);
    if (route.mode === "walk") assert.ok(!route.walk?.blocked && (route.walk?.via?.length ?? 0) > 1, title);
    // On the real map a bicycle rides between doors without a parked body (no clearance), so it needs only its route.
    else if (route.mode === "bicycle") continue;
    else assert.ok(route.ride?.line && !route.ride.blocked, title);
  }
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
  const parsed = parseProjectWorld(files, session.world).world as unknown as CompiledWorld;
  assert.ok(parsed.navigation.links.some(([, , section]) => section?.startsWith("walk/alley/")));
});
