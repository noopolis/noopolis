// Regression guards for Pompeii AD 79 food-and-trade interiors (thermopolia, cauponae, tabernae,
// bakeries, Lupanar, hospitia), recorded dolia counts, unblocked walk-graph doors, Mensa Ponderaria
// parcel binding, and Rome/Athens/Amsterdam controls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  amsterdamSociety, athensSociety, pompeiiSociety, romeSociety,
} from "../../../../simulation/cities/index.ts";
import { floorInWorld, inFootprint, pointInRing, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { nearestOnRing } from "./city-map-plane.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import {
  POMPEII_BAKERY_SPECS, POMPEII_HOSPITIA_SPECS, POMPEII_THERMOPOLIA_SPECS,
} from "./pompeii-food-trade-data.ts";
import { withPompeiiDomusVisits } from "./pompeii-house-cutaway.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { housePlotId, pompeiiHouse } from "./pompeii-house-plan.ts";
import { POMPEII_EXCLUDED_ADDRESSES } from "./pompeii-paintings-inscriptions.ts";

interface ThermoSourceRow {
  address: string;
  plod_id: string | null;
  counter_shape: string;
  dolia_count: number | null;
}

const BANNED_TITLES = new Set([
  "Canal house", "Apartment block", "Office building", "Church", "Shop", "Workshop",
  "Warehouse", "Railway station", "Houseboat", "Ruin",
]);

const RECORDED_ALIAS_HOSTS: Readonly<Record<string, string>> = {
  "I.8.8": "r1-i8-p9",
  "I.11.11": "r1-i11-p12",
  "V.3.thermopolium": "r5-i3-p10",
  "VI.8.8": "r6-i8-p12",
  "VI.8.9": "r6-i8-p12",
  "VI.10.1": "r6-i10-p2",
  "VII.2.44": "r7-i2-p35",
  "VII.4.4": "r7-i4-p3",
};

const pomMap = cityMap("pompeii");
const pomProject = pompeiiSociety();
const pomLayout = cityMapLayout(pomProject);
const pomScene = cityMapScene(pomProject, false, false);
const pomSkip = pomScene.mapSkip ?? new Set<number>();
const pomVisits = withPompeiiDomusVisits(pomMap, mapVisits(pomMap, pomSkip), (b) => !!mapLandmark(pomMap, b));

function buildingByPlot(pid: string): MapBuilding | undefined {
  return pomMap.buildings.find((b) => !b.hidden && !b.outline && housePlotId(b) === pid);
}

function isPointBlockedByNeighbor(pt: Point2, self: MapBuilding): boolean {
  const ring = self.rings[0];
  if (!ring?.length) return false;
  const hit = nearestOnRing(pt, ring);
  let [nx, nz] = hit.normal;
  if (pointInRing([hit.at[0] + nx * 0.05, hit.at[1] + nz * 0.05], ring)) { nx = -nx; nz = -nz; }
  const probe: Point2 = [hit.at[0] + nx * 0.35, hit.at[1] + nz * 0.35];
  return pomMap.buildingsNear(probe[0], probe[1]).some(
    (o) => o.index !== self.index && !o.hidden && !o.outline && inFootprint(probe, o.rings),
  );
}

test("every Pompeii food-trade, bakery, Lupanar and hospitium building has AD 79 interiors, Roman arch, zero modern kits or desks and zero out-of-room vertices", () => {
  const targetBuildings = pomMap.buildings.filter((b) => {
    if (b.hidden || b.outline || b.partOf !== undefined) return false;
    const pid = housePlotId(b);
    if (!pid) return false;
    return Boolean(
      POMPEII_THERMOPOLIA_SPECS[pid] || POMPEII_BAKERY_SPECS[pid] || POMPEII_HOSPITIA_SPECS[pid]
      || pid === "r7-i12-p18" || pid === "r7-i12-p20" || b.use === "shop",
    );
  });
  assert.ok(targetBuildings.length >= 500, `expected >= 500 food-trade buildings, got ${targetBuildings.length}`);

  const placeByBuildingIdx = new Map<number, string>();
  for (const p of pomLayout.placed) {
    if (p.site.building) placeByBuildingIdx.set(p.site.building.index, p.site.place.id);
  }

  let checkedCutaways = 0;
  let outRoomVerts = 0;
  for (const b of targetBuildings) {
    const pid = housePlotId(b)!;
    const plan = pompeiiHouse(b);
    assert.ok(plan, `missing house plan for ${pid}`);

    const placeId = placeByBuildingIdx.get(b.index);
    const sb = placeId ? pomScene.buildings.get(placeId) : pomVisits.open(mapBuildingId(b.index))?.building;
    assert.ok(sb && sb.frame && sb.plan?.floors?.length, `cutaway missing for ${pid}`);
    checkedCutaways++;

    assert.equal(sb.cityArchitecture, "roman", `${pid} (${sb.name}) must set cityArchitecture=roman`);
    assert.equal(BANNED_TITLES.has(sb.name), false, `${pid} must not carry banned modern title "${sb.name}"`);

    const fl = floorInWorld(sb, 0);
    assert.equal(fl.fixtures?.length ?? 0, 0, `${pid} must emit zero modern kit fixtures`);
    assert.equal(
      fl.seats.some((s) => s.station === "Writing table"),
      false,
      `${pid} (${sb.name}) must never receive a writing desk`,
    );
    const cutFix = sb.frame.fixtures?.[0];
    assert.ok(
      cutFix?.replacesFloor && (cutFix.faces.length + (cutFix.cutawayFaces?.().length ?? 0)) > 0,
      `${pid} (${sb.name}) cutaway must render real P-LOD interior geometry`,
    );

    // Verify type-appropriate fixtures and zero strict out-of-room vertices in detail mesh.
    const wallCap = pid === "r7-i12-p20" ? 3.65 : 3.05;
    const mesh = pompeiiHouseMesh(plan, true, undefined, { wallCap });
    let fittingFaces = 0;
    for (const r of plan.rooms) {
      if (r.upper) continue;
      const own = mesh.owners.get(`${plan.id}/${r.id}/fittings`);
      if (!own) continue;
      fittingFaces += own.faces.length;
      for (const f of own.faces) {
        for (const p of f.points) {
          if (!pointInRing([p[0]!, p[2]!], r.ring)) outRoomVerts++;
        }
      }
    }
    const specialFix = (mesh.owners.get(`${plan.id}/fixtures`)?.faces.length ?? 0)
      + (mesh.owners.get("r7-i12-p20/g/latrine")?.faces.length ?? 0);
    assert.ok(fittingFaces + specialFix > 0, `${pid} (${sb.name}) must contain AD 79 type fixtures`);
  }
  assert.equal(outRoomVerts, 0, `expected 0 out-of-room fixture vertices, got ${outRoomVerts}`);
  assert.ok(checkedCutaways >= 500, `checked ${checkedCutaways} cutaways`);

  // Hero building P-LOD plan fidelity checks.
  const placidus = pompeiiHouse(buildingByPlot("r1-i8-p9")!)!;
  assert.equal(placidus.rooms.length, 10, "Vetutius Placidus carries all 10 surveyed P-LOD rooms");
  assert.equal(placidus.rooms.find((r) => r.id === "1")?.counter?.dolia, 12, "Placidus counter carries 12 dolia");
  assert.equal(placidus.rooms.find((r) => r.id === "1")?.counter?.shape, "U", "Placidus counter is U-shaped");

  const modestus = pompeiiHouse(buildingByPlot("r7-i1-p36")!)!;
  assert.equal(modestus.rooms.length, 11, "Bakery of Modestus carries all 11 surveyed P-LOD rooms");
  assert.ok(modestus.rooms.some((r) => r.id === "b" && r.use === "bakery"), "Modestus room b is mill/oven court");

  const asellina = pompeiiHouse(buildingByPlot("r9-i11-p2")!)!;
  assert.equal(asellina.rooms.length, 3, "Caupona of Asellina carries all 3 P-LOD rooms (IX.11.2-3)");
  assert.equal(asellina.rooms.find((r) => r.id === "1")?.counter?.dolia, 4, "Asellina counter carries 4 dolia");

  const hermes = pompeiiHouse(buildingByPlot("r1-i1-p8")!)!;
  assert.equal(hermes.rooms.length, 12, "Hospitium of Hermes carries all 12 P-LOD rooms including wagon yard and stable");

  // Lupanar (VII.12.18 & VII.12.20): 5 ground-floor cells with masonry beds only, stair + latrine, zero erotic art/graffiti.
  const lup = pompeiiHouse(buildingByPlot("r7-i12-p18")!)!;
  assert.equal(lup.rooms.filter((r) => !r.upper && r.use === "cubiculum").length, 5, "Lupanar has 5 ground-floor cells");
  assert.ok(POMPEII_EXCLUDED_ADDRESSES.has("VII.12.18") && POMPEII_EXCLUDED_ADDRESSES.has("VII.12.20"));
  const lupCut = pomScene.buildings.get("vii-12-18-lupanar")!;
  const lupLabels = floorInWorld(lupCut, 0).labels.map((l) => l.name);
  assert.ok(lupLabels.includes("Cella I") && lupLabels.includes("Cella V") && lupLabels.includes("Central Corridor"));
  const lupMeshCut = pompeiiHouseMesh(lup, true, undefined, { wallCap: 3.05 });
  const lupMaxY = Math.max(...lupMeshCut.faces.flatMap((f) => f.points.map((p) => p[1]!)));
  assert.ok(lupMaxY <= 3.1, `Lupanar ground cutaway omits upper floor and vault (maxY=${lupMaxY.toFixed(2)})`);
});

test("excavated thermopolia counters and dolia counts match shops-thermopolia.json", () => {
  const src = JSON.parse(
    readFileSync(new URL("../../../../../scripts/pompeii-sources/shops-thermopolia.json", import.meta.url), "utf8"),
  ) as { thermopolia: ThermoSourceRow[] };

  let directCount = 0;
  let recordedChecked = 0;
  for (const row of src.thermopolia) {
    const rawPid = row.plod_id?.replace("urn:p-lod:id:", "");
    const hostPid = RECORDED_ALIAS_HOSTS[row.address] ?? rawPid;
    if (!hostPid) continue;
    const b = buildingByPlot(hostPid);
    if (!b) continue;
    const plan = pompeiiHouse(b);
    assert.ok(plan, `missing house plan for thermopolium ${row.address} (${hostPid})`);
    const barRoom = plan.rooms.find((r) => !r.upper && r.counter);
    assert.ok(barRoom?.counter, `missing dolia counter for ${row.address} (${hostPid})`);
    if (rawPid && b && housePlotId(b) === rawPid) directCount++;

    if (row.dolia_count !== null) {
      recordedChecked++;
      // VI.8.8 (3) and VI.8.9 (4) share merged host parcel r6-i8-p12 (uses 4-dolium VI.8.9 counter).
      const wantDolia = row.address === "VI.8.8" ? 4 : row.dolia_count;
      assert.equal(barRoom.counter.dolia, wantDolia, `${row.address} (${hostPid}) dolia count`);
      const wantShape = row.counter_shape.startsWith("U") ? "U" : row.counter_shape.startsWith("straight") ? "straight" : "L";
      assert.equal(barRoom.counter.shape ?? (barRoom.counter.straight ? "straight" : "L"), wantShape, `${row.address} (${hostPid}) counter shape`);
    }
  }
  assert.ok(directCount >= 75, `expected >= 75 direct P-LOD thermopolia with counters, got ${directCount}`);
  assert.equal(recordedChecked, 16, `expected all 16 recorded-dolia entries verified, got ${recordedChecked}`);
});

test("blocked thermopolium and bakery doors connect cleanly to the walk graph and Mensa Ponderaria binds to r7-i7-p31", () => {
  // 1. Named four thermopolia from fix-list + formerly blocked house doors.
  const requiredUnblockedPlots = [
    "r9-i11-p2", "r7-i12-p15", "r7-i15-p5", "r7-i7-p18",
    "r5-i4-p6", "r5-i1-p17", "r6-i1-p1", "r7-i12-p33", "r7-i12-p35",
  ];
  const walkWays = pomMap.ways
    .filter((w) => ["main", "street", "pedestrian", "footway", "steps"].includes(w.kind));
  const nearestWalkM = (p: Point2): number => {
    let best = Infinity;
    for (const w of walkWays) {
      for (let i = 0; i < w.points.length - 1; i++) {
        const [ax, az] = w.points[i]!, [bx, bz] = w.points[i + 1]!;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2)) : 0;
        const d = Math.hypot(p[0] - (ax + t * dx), p[1] - (az + t * dz)) * CITY_UNIT;
        if (d < best) best = d;
      }
    }
    return best;
  };
  for (const pid of requiredUnblockedPlots) {
    const b = buildingByPlot(pid);
    assert.ok(b, `missing building for ${pid}`);
    const plan = pompeiiHouse(b)!;
    const sdoors = plan.doors.filter(([from]) => from === "street");
    assert.ok(sdoors.length >= 1, `${pid} has at least one street door`);
    const openDoor = sdoors.find((d) => !isPointBlockedByNeighbor(plan.world(d[2], d[3]), b));
    assert.ok(openDoor, `${pid} street door must not probe into a neighbor`);
    const distM = nearestWalkM(plan.world(openDoor[2], openDoor[3]));
    assert.ok(distM <= 18, `${pid} street door is ${distM.toFixed(1)} m from walk graph`);
  }

  // 2. Society entrances for all thermopolia, bakeries, tabernae, Lupanar, and hospitia connect to walk graph cleanly.
  const placedFoodTrade = pomLayout.placed.filter((p) => {
    const pid = p.site.building ? housePlotId(p.site.building) : undefined;
    return Boolean(pid && (POMPEII_THERMOPOLIA_SPECS[pid] || POMPEII_BAKERY_SPECS[pid] || POMPEII_HOSPITIA_SPECS[pid] || pid === "r7-i12-p18"));
  });
  assert.ok(placedFoodTrade.length >= 15, `expected >= 15 placed food-trade society buildings, got ${placedFoodTrade.length}`);
  for (const p of placedFoodTrade) {
    const b = p.site.building!;
    assert.equal(
      isPointBlockedByNeighbor([p.entrance[0], p.entrance[2]], b),
      false,
      `society entrance for ${p.site.place.id} must not be blocked by a neighbor`,
    );
    const curbDistM = Math.hypot(p.entrance[0] - p.curb[0], p.entrance[2] - p.curb[1]) * CITY_UNIT;
    assert.ok(curbDistM <= 24, `${p.site.place.id} entrance-to-curb distance ${curbDistM.toFixed(1)} m`);
  }

  // 3. Mensa Ponderaria (VII.7.31) bound to its own dedicated parcel r7-i7-p31 (~7 m2), not VII.7.30 (554 m2).
  const mensa = pomLayout.placed.find((p) => p.site.place.id === "vii-7-31-mensa-ponderaria");
  assert.ok(mensa?.site.building, "vii-7-31-mensa-ponderaria placed on map");
  assert.equal(mensa.site.building.name, "Mensa Ponderaria");
  const areaM2 = Math.abs(ringArea(mensa.site.building.rings[0]!)) * CITY_UNIT ** 2;
  assert.ok(areaM2 >= 4 && areaM2 <= 12, `Mensa Ponderaria parcel area ${areaM2.toFixed(2)} m2 should match ~7 m2 recess`);
  assert.notEqual(housePlotId(mensa.site.building), "r7-i7-p30", "Mensa Ponderaria must not bind to VII.7.30");
});

test("controls: Rome, Athens and Amsterdam remain unchanged by Pompeii food-trade interiors", () => {
  const ams = cityMapScene(amsterdamSociety(), false, false);
  let amsKits = 0;
  for (const b of ams.buildings.values()) {
    if (!b.frame || !b.plan?.floors?.length) continue;
    assert.notEqual(b.cityArchitecture, "roman");
    amsKits += floorInWorld(b, 0).fixtures?.length ?? 0;
  }
  assert.ok(amsKits > 50, `Amsterdam modern kits intact (${amsKits})`);

  const ath = cityMapScene(athensSociety(), false, false);
  let athKits = 0;
  for (const b of ath.buildings.values()) {
    if (!b.frame || !b.plan?.floors?.length) continue;
    assert.notEqual(b.cityArchitecture, "roman");
    athKits += floorInWorld(b, 0).fixtures?.length ?? 0;
  }
  assert.ok(athKits > 20, `Athens modern kits intact (${athKits})`);

  const rome = cityMapScene(romeSociety(), false, false);
  let romeRoman = 0;
  for (const b of rome.buildings.values()) {
    if (!b.frame || !b.plan?.floors?.length) continue;
    assert.equal(b.cityArchitecture, "roman");
    assert.equal(floorInWorld(b, 0).fixtures?.length ?? 0, 0);
    romeRoman++;
  }
  assert.ok(romeRoman >= 30, `Rome Roman interiors intact (${romeRoman})`);
});
