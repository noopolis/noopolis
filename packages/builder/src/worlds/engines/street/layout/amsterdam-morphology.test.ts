import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import {
  MAX_WORLD_UTF8_BYTES, applyBlueprint, sceneLayout, setLayout, setSkin, streetWorldSource, teamFields, utf8ByteLength,
  type SimWorld, type Society,
} from "@noopolis/model";
import { canalWard, registryDocument } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { asMesh } from "../../../shared/three/city-mesh.ts";
import { cutawayBuilder } from "../../../shared/three/city-cutaway.ts";
import { neighborhoodScene } from "./street-models.ts";
import { createStreetRouter } from "./street-paths.ts";
import { streetContext } from "./street-paths-context.ts";
import { neighborhoodBlockTrees } from "./street-trees.ts";
import type { Point3, RoadSection } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

interface CompiledRoute {
  from: string;
  to: string;
  mode?: string;
  travel_ticks: number;
  walk?: { via: [number, number][] };
}

interface CompiledWorld {
  routes: Record<string, CompiledRoute>;
  navigation: {
    nodes: number[][];
    links: [number, number, string?][];
  };
}

function asAmsterdam(project: Society): Society {
  const copy = structuredClone(project);
  applyBlueprint(copy, copy, "amsterdam");
  return copy;
}

function compileWorld(project: Society): CompiledWorld {
  const files = liveSessionFiles(project, {});
  const session = JSON.parse(must(files["live-session.json"])) as { world: string };
  const source = must(files[session.world]);
  assert.ok(utf8ByteLength(source) <= MAX_WORLD_UTF8_BYTES, "compiled Simfile fits within 1 MB UTF-8 cap");
  return parse(source) as CompiledWorld;
}

function pointToSegmentDistance(px: number, pz: number, a: Point3, b: Point3): number {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-9) return Math.hypot(px - a[0], pz - a[2]);
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[2]) * dz) / lenSq));
  return Math.hypot(px - (a[0] + t * dx), pz - (a[2] + t * dz));
}

test("amsterdam registers in townSkin so nested amsterdam districts remain districts in cityLayout", () => {
  const project = asAmsterdam(canalWard(10));
  const district = must(project.teams.find((t) => t.id === "lockside"));
  district.sceneRenderer = "amsterdam";
  const subDistrict = { ...teamFields("jordaan", "Jordaan", null), sceneRenderer: "amsterdam", groupType: "Circle" };
  project.teams.push(subDistrict);

  const layout = cityLayout(project);
  assert.equal(layout.layout, "amsterdam");
  assert.ok(layout.districts.has("lockside"), "amsterdam-skinned district stays a district");
  assert.ok(layout.districts.has("jordaan"), "empty amsterdam district is retained like city");
  assert.equal(layout.places.has("lockside"), false, "district is not turned into a workplace building");
  assert.equal(layout.places.has("jordaan"), false, "empty amsterdam district is not turned into a building");
});

test("attached Amsterdam canal houses share a 0m parcel boundary and open independent inner half-wall cutaways", () => {
  const project = asAmsterdam(canalWard(10));
  const scene = neighborhoodScene(project, false, false, { roofName() {}, parkName() {}, boardName() {} });
  const mesh = asMesh(scene.mesh);

  const houses = [...scene.buildings.values()].filter((b) => b.kind === "house");
  assert.equal(houses.length, 10);

  // Locate two attached adjacent row houses on the same frontage.
  const left = houses.find((h) => h.attachedRight && h.lotWidth !== undefined);
  assert.ok(left, "expected at least one row house with an attached right neighbor");
  const lotWidth = must(left.lotWidth);
  const right = houses.find(
    (h) => h.id !== left.id && h.side === left.side && Math.abs(h.x - left.x - lotWidth) < 1e-6,
  );
  assert.ok(right, "expected matching adjacent attached neighbor at exact 0m side gap");
  assert.equal(right.attachedLeft, true);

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

test("walkable pedestrian-only steegjes exist in the walk graph, stay off car lanes, and reduce Simfile commutes", () => {
  const detachedCity = canalWard(50);
  const amsterdam = asAmsterdam(canalWard(50));
  assert.equal(sceneLayout(detachedCity), "city");
  assert.equal(sceneLayout(amsterdam), "amsterdam");

  const cityCtx = must(streetContext(detachedCity)());
  const amsCtx = must(streetContext(amsterdam)());

  // Detached city has zero alleys; Amsterdam has walkable steegjes.
  assert.equal(cityCtx.city.streetPaths.walkways.some((w) => w.surface === "alley"), false);
  const alleys = amsCtx.city.streetPaths.walkways.filter((w) => w.surface === "alley");
  assert.ok(alleys.length >= 10, `expected at least 10 steegje walkway sections, got ${alleys.length}`);
  assert.ok(alleys.every((w) => w.id.startsWith("walk/alley/") && w.halfWidth > 0));

  // Alleys never appear in the road graph or car lanes.
  assert.equal(amsCtx.city.streetPaths.road.edges.some((e) => e.surface === "alley"), false);
  assert.equal(amsCtx.city.streetPaths.roads.some((r) => r.id.includes("alley")), false);
  const alleyXs = new Set(alleys.map((w) => Math.round(must(w.points[0])[0] * 100)));
  for (const edge of amsCtx.city.streetPaths.road.edges) {
    const vertical = Math.abs(edge.from[0] - edge.to[0]) < 1e-4;
    if (!vertical) continue;
    assert.equal(
      alleyXs.has(Math.round(edge.from[0] * 100)),
      false,
      "no vertical car lane runs along a pedestrian steegje",
    );
  }

  // Trees stay clear of all Amsterdam walkways, alleys, and buildings.
  const layout = cityLayout(amsterdam);
  const trees = neighborhoodBlockTrees(layout);
  assert.ok(trees.length > 0);
  const allBuildings = [...amsCtx.city.buildings.values()];
  for (const tree of trees) {
    for (const walk of amsCtx.city.streetPaths.walkways as RoadSection[]) {
      for (let i = 1; i < walk.points.length; i++) {
        const dist = pointToSegmentDistance(tree.x, tree.z, walk.points[i - 1]!, walk.points[i]!);
        const margin = dist - (walk.halfWidth + tree.radius);
        assert.ok(margin >= 0.45, `tree too close to ${walk.surface} (${margin.toFixed(3)}m)`);
      }
    }
    for (const b of allBuildings as StreetBuilding[]) {
      const overlaps =
        Math.abs(tree.x - b.x) < b.shell.width / 2 + tree.radius &&
        Math.abs(tree.z - b.z) < b.shell.depth / 2 + tree.radius;
      assert.equal(overlaps, false, `tree overlaps ${b.name}`);
    }
  }

  // Compile both worlds to real Simfile YAML and measure pedestrian routes & commute ticks.
  const cityWorld = compileWorld(detachedCity);
  const amsWorld = compileWorld(amsterdam);

  const alleyLinks = new Set(
    amsWorld.navigation.links.filter(([, , section]) => section?.startsWith("walk/alley/")).map(([a, b]) => `${a}/${b}`),
  );
  assert.ok(alleyLinks.size > 0, "Simfile NavigationSpec exports walk/alley links");

  // Confirm pedestrians actually traverse steegje alleys in compiled Simfile routes.
  let alleyRoutes = 0;
  for (const route of Object.values(amsWorld.routes)) {
    const via = route.walk?.via;
    if (!via) continue;
    const usesAlley = via.slice(1).some(([, to], i) => alleyLinks.has(`${must(via[i])[1]}/${to}`));
    if (usesAlley) alleyRoutes++;
  }
  assert.ok(alleyRoutes > 0, "compiled Amsterdam pedestrian routes traverse steegje alleys");

  // Compare walking commute distance and Simfile travel_ticks between Amsterdam and detached City.
  const cityRouter = createStreetRouter(cityCtx.city);
  const amsRouter = createStreetRouter(amsCtx.city);
  const walkTicks = (w: CompiledWorld): number =>
    Object.values(w.routes)
      .filter((r) => (r.mode ?? "walk").toLowerCase() === "walk")
      .reduce((sum, r) => sum + r.travel_ticks, 0);

  const cityWalkTicks = walkTicks(cityWorld);
  const amsWalkTicks = walkTicks(amsWorld);
  assert.ok(
    amsWalkTicks < cityWalkTicks,
    `expected Amsterdam total walk ticks (${amsWalkTicks}) < detached city walk ticks (${cityWalkTicks})`,
  );

  // Measure paired walk route lengths directly across all scheduled walk pairs.
  let cityDist = 0;
  let amsDist = 0;
  let compared = 0;
  for (const route of Object.values(amsWorld.routes)) {
    if ((route.mode ?? "walk").toLowerCase() !== "walk") continue;
    const a = amsRouter(route.from, route.to, "walk");
    const c = cityRouter(route.from, route.to, "walk");
    if (!a || !c) continue;
    amsDist += a.length;
    cityDist += c.length;
    compared++;
  }
  assert.ok(compared > 0);
  assert.ok(amsDist < cityDist, `expected Amsterdam walk distance (${amsDist.toFixed(1)}m) < city (${cityDist.toFixed(1)}m)`);

  // Verify cars stay strictly on road/parking edges and never touch an alley.
  const drivePair = Object.values(amsWorld.routes).find((r) => r.from !== r.to);
  assert.ok(drivePair);
  const driveTrip = amsRouter(drivePair.from, drivePair.to, "drive");
  assert.ok(driveTrip && driveTrip.legs.length > 0);
  assert.equal(driveTrip.legs.some((leg) => leg.mode !== "walk" && leg.surface === "alley"), false);

  // Verify setLayout switches an Amsterdam-dressed City project to real Amsterdam morphology cleanly.
  const switched = structuredClone(detachedCity);
  setSkin(switched, switched, "amsterdam");
  assert.equal(sceneLayout(switched), "city");
  setLayout(switched, switched, "amsterdam");
  assert.equal(sceneLayout(switched), "amsterdam");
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
