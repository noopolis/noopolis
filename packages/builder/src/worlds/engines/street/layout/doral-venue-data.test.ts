// Verifies Trump National Doral Miami venue geometry, heights, golf landscape, trees, December sun date,
// and G20 plenary fixtures against OpenStreetMap, Miami-Dade open data, and public summit records.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, inFootprint, type PlaceFrame } from "../../../shared/layout/index.ts";
import { doralG20Summit } from "../../../../simulation/summit/index.ts";
import { streetSunContext } from "../view/street-live-helpers.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { useMeasuredDoral } from "./doral-venue-test-support.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityById } from "./city-registry.ts";
import { DEFAULT_PLENARY_SEATS, doralBallroomFixtures, seatAngles } from "./doral-venue-plenary.ts";

// The measured set of the detailed look.
useMeasuredDoral();

test("Doral villa lodges match 3-storey Lidar heights and core landmarks resolve bespoke builders", () => {
  const map = cityMap("doral");
  for (const name of ["Lodge 1", "Lodge 2", "Lodge 3", "Lodge 4", "Lodge 5", "Lodge 6", "Lodge 7", "Lodge 8", "Lodge 10", "Trump National Doral Miami"]) {
    const b = map.buildings.find((entry) => entry.name === name);
    assert.ok(b, "missing " + name);
    const heightM = b.top * CITY_UNIT;
    assert.ok(heightM >= 8 && heightM <= 12.5, `${name} height ${heightM.toFixed(1)} m outside 3-storey resort range`);
    assert.ok(mapLandmark(map, b), `${name} must use bespoke villa landmark builder`);
  }
  const city = cityById("doral");
  for (const areaId of ["doral-clubhouse", "doral-porte-cochere", "doral-spa-canopy"]) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
    assert.ok(area, "missing unnamed landmark area " + areaId);
    const b = map.buildings.find((entry) => !entry.name && !entry.hidden && entry.partOf === undefined && inFootprint(area.at, entry.rings));
    assert.ok(b && mapLandmark(map, b), "missing bespoke landmark builder for " + areaId);
    const solids = citySolids();
    const top = mapLandmark(map, b)!.draw(solids, map, b);
    assert.ok(solids.faces.length > 40 && top > 1.5, `${areaId} drew ${solids.faces.length} faces to ${top}`);
  }
});

test("Doral lakes stay uncovered by blanket grass and include OSM fairways, greens, bunkers, and palms", () => {
  const map = cityMap("doral");
  // No giant golf-course blanket grass cover may paint over the resort lakes.
  for (const c of map.cover) {
    if (c.kind !== "grass") continue;
    const outer = c.rings[0] ?? [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of outer) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    assert.ok(!((maxX - minX) > 150 && (maxZ - minZ) > 150 && minX < -100), "giant blanket grass cover buries resort lakes");
  }
  const fairways = map.cover.filter((c) => c.kind === "pitch").length;
  const greens = map.cover.filter((c) => c.kind === "garden").length;
  const bunkers = map.cover.filter((c) => c.kind === "playground").length;
  assert.ok(fairways >= 15, `expected >= 15 OSM fairways in bounds, got ${fairways}`);
  assert.ok(greens >= 50, `expected >= 50 OSM greens/tees, got ${greens}`);
  assert.ok(bunkers >= 100, `expected >= 100 OSM sand bunkers, got ${bunkers}`);
  assert.ok(map.trees.length >= 1700, `expected >= 1700 mapped trees, got ${map.trees.length}`);
  const palms = (map.treeKinds ?? []).filter((k) => k === "palm").length;
  assert.ok(palms >= 600, `expected >= 600 palms, got ${palms}`);
  // No resort tree may poke through the Main Clubhouse, Legends Ballroom, Spa, or Villa Lodge roofs.
  const resortBuildings = map.buildings.filter((b) => b.partOf === undefined && !b.hidden &&
    b.centre[0] > -245 && b.centre[0] < -95 && b.centre[1] > -65 && b.centre[1] < 120);
  for (const t of map.trees) {
    if (t[0] < -250 || t[0] > -90 || t[1] < -70 || t[1] > 125) continue;
    for (const b of resortBuildings) {
      assert.ok(!inFootprint(t, b.rings), `tree at [${t[0].toFixed(1)}, ${t[1].toFixed(1)}] pokes through ${b.name ?? "resort building"}`);
    }
  }
});

test("Doral defaults to mid-December Miami sun and plenary uses 39 seats with clean deduped labels", () => {
  const sun = streetSunContext(doralG20Summit(), "doral");
  assert.equal(sun.dayOfYear, 348, "Doral should default to December 14 (day 348)");
  assert.equal(sun.timeZone, "America/New_York");

  const angles = seatAngles(5, 2.5, DEFAULT_PLENARY_SEATS.length, -Math.PI / 2);
  assert.equal(angles.length, 39);
  assert.ok(angles[1]! < angles[0]!, "seat 1 steps clockwise (to the chair's right)");

  const frame: PlaceFrame = {
    rings: [[[-16, -11], [16, -11], [16, 11], [-16, 11]]],
    layout: { hall: [-10, 10], hallRun: [-15, 15], side: 1, along: 0, width: 20, rooms: [], entries: [] },
  } as unknown as PlaceFrame;
  const floors = doralBallroomFixtures(frame);
  const labels = floors.flatMap((f) => f.labels.map((l) => l.name));
  assert.ok(labels.every((l) => !/inferred|Secret Service/i.test(l)), "plenary labels must be clean: " + labels.join(", "));
  assert.ok(floors[0]!.faces.length > 400, "plenary floor 0 should draw rich table, chairs, backdrop, and 23 flags");

  // Verify Legends Ballroom spare room names do not duplicate across the first 10 breakout slots.
  const map = cityMap("doral");
  const ballroom = map.buildings.find((b) => b.name === "Legends Ballroom")!;
  const plan = mapLandmark(map, ballroom)!.plan(map, ballroom, []);
  const seen = new Set<string>();
  for (let slot = 0; slot < 10; slot++) {
    const name = plan.spare(0, slot).name;
    assert.ok(!seen.has(name), "duplicate Legends Ballroom room label: " + name);
    assert.ok(!/Secret Service/i.test(name), "unsourced room label: " + name);
    seen.add(name);
  }
});
