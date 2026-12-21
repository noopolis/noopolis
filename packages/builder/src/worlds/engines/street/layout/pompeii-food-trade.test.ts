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
  POMPEII_BAKERY_SPECS, POMPEII_HOSPITIA_SPECS, POMPEII_SPACE_ALIASES, POMPEII_THERMOPOLIA_SPECS,
  POMPEII_UNBOUND_RECORDED_BARS,
} from "./pompeii-food-trade-data.ts";
import { POMPEII_FIT_NOTES, type FitRecord } from "./pompeii-food-trade-fit.ts";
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

// Recorded rows with no P-LOD id: the count is kept, the host plot is a reconstruction.
const NO_PLOD_HOSTS: Readonly<Record<string, string>> = { "I.11.11": "r1-i11-p12", "V.3.thermopolium": "r5-i3-p10" };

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

/** True when `roomId` is reached from the street through the plan's doors. */
function reachableFromStreet(plan: NonNullable<ReturnType<typeof pompeiiHouse>>, roomId: string): boolean {
  const seen = new Set<string>(["street"]);
  const queue = ["street"];
  while (queue.length) {
    const here = queue.shift()!;
    for (const [a, b] of plan.doors) {
      const next = a === here ? b : b === here ? a : undefined;
      if (next && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return seen.has(roomId);
}

const noteKey = (r: FitRecord): string => `${r.plan}/${r.room}/${r.fixture}`;
// A drop is always a shortfall; a shrink counts only for attested fixtures (reconstructed sizes are fitted to the room).
const isShortfall = (r: FitRecord): boolean => r.placed < r.wanted || (r.attested && r.scale < 0.999);

/** Every fit record of every food-trade plan, drawn at detail with the cutaway wall cap. */
function allFitRecords(): FitRecord[] {
  const out: FitRecord[] = [];
  const seen = new Set<string>();
  for (const b of pomMap.buildings) {
    const pid = !b.hidden && !b.outline ? housePlotId(b) : undefined;
    if (!pid || seen.has(pid)) continue;
    const plan = pompeiiHouse(b);
    if (!plan || !(b.use === "shop" || POMPEII_THERMOPOLIA_SPECS[pid] || POMPEII_BAKERY_SPECS[pid] || POMPEII_HOSPITIA_SPECS[pid])) continue;
    seen.add(pid);
    pompeiiHouseMesh(plan, true, undefined, { wallCap: 3.05, onFit: (r) => out.push(r) });
  }
  return out;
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
    for (const r of plan.rooms) {
      if (r.counter && !r.upper) assert.ok(reachableFromStreet(plan, r.id), `${pid} counter room ${r.id} must be reachable from the street`);
    }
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

test("every recorded dolia count sits on the counter of its own P-LOD parcel", () => {
  const src = JSON.parse(
    readFileSync(new URL("../../../../../scripts/pompeii-sources/shops-thermopolia.json", import.meta.url), "utf8"),
  ) as { thermopolia: ThermoSourceRow[] };
  const counterOf = (hostPid: string, prefix: string) => {
    const b = buildingByPlot(hostPid);
    assert.ok(b, `no building for host plot ${hostPid}`);
    const plan = pompeiiHouse(b)!;
    const rooms = plan.rooms.filter((r) => !r.upper && r.counter);
    assert.equal(rooms.length, 1, `${hostPid} carries exactly one counter`);
    assert.ok(rooms[0]!.id.startsWith(prefix), `counter of ${hostPid} must sit in its own parcel rooms (${prefix}*), got ${rooms[0]!.id}`);
    return rooms[0]!.counter!;
  };
  const shapeOf = (row: ThermoSourceRow): string =>
    row.counter_shape.startsWith("U") ? "U" : row.counter_shape.startsWith("straight") ? "straight" : "L";

  const tally = { bound: 0, reconstructed: 0, unbound: 0, unrecorded: 0 };
  for (const row of src.thermopolia) {
    const plod = row.plod_id?.replace("urn:p-lod:id:", "") ?? null;
    if (row.dolia_count === null) {
      // Unverified rows (VII.2.33, VII.5.17): a reconstructed default counter, never an attested count.
      const spec = plod ? POMPEII_THERMOPOLIA_SPECS[plod] : undefined;
      if (spec) assert.equal(spec.attested, false, `${row.address} has no recorded count and must stay reconstructed`);
      tally.unrecorded++;
      continue;
    }
    if (!plod) {
      const host = NO_PLOD_HOSTS[row.address];
      assert.ok(host, `${row.address} needs a reconstructed host`);
      assert.equal(POMPEII_THERMOPOLIA_SPECS[host]!.attested, false, `${row.address} has no P-LOD id: reconstructed, not attested`);
      assert.equal(counterOf(host, "").dolia, row.dolia_count, `${row.address} recorded count`);
      tally.reconstructed++;
      continue;
    }
    const unbound = POMPEII_UNBOUND_RECORDED_BARS[row.address];
    if (unbound) {
      assert.equal(unbound.dolia, row.dolia_count);
      assert.equal(buildingByPlot(plod), undefined, `${row.address} (${plod}) is listed unbound but has a building`);
      tally.unbound++;
      continue;
    }
    const alias = POMPEII_SPACE_ALIASES[plod];
    const host = alias?.host ?? plod;
    const spec = POMPEII_THERMOPOLIA_SPECS[host]!;
    assert.equal(spec.attested, true, `${row.address} (${plod}) is recorded with a P-LOD id: attested`);
    assert.equal(spec.parcel ?? host, plod, `${row.address} counter must belong to parcel ${plod}`);
    const counter = counterOf(host, alias?.prefix ?? "");
    assert.equal(counter.dolia, row.dolia_count, `${row.address} (${plod}) dolia count`);
    assert.equal(counter.shape ?? (counter.straight ? "straight" : "L"), shapeOf(row), `${row.address} (${plod}) counter shape`);
    tally.bound++;
  }
  assert.deepEqual(tally, { bound: 13, reconstructed: 2, unbound: 1, unrecorded: tally.unrecorded }, "all 16 recorded rows accounted for");

  // No spec may claim an attested count without a recorded parcel: every attested spec has a JSON row with its P-LOD id.
  const recordedParcels = new Set(src.thermopolia.filter((r) => r.dolia_count !== null && r.plod_id).map((r) => r.plod_id!.replace("urn:p-lod:id:", "")));
  for (const [host, spec] of Object.entries(POMPEII_THERMOPOLIA_SPECS)) {
    if (spec.attested) assert.ok(recordedParcels.has(spec.parcel ?? host), `${host} is attested without a recorded parcel`);
  }
});

test("no attested fixture is dropped or shrunk without a documented record", () => {
  const records = allFitRecords();
  assert.ok(records.length > 500, `expected fit records for the food-trade plans, got ${records.length}`);
  for (const r of records) {
    if (r.fixture === "mills") assert.equal(r.wanted, Math.min(4, Math.max(2, POMPEII_BAKERY_SPECS[r.plan]!.mills)), `${r.plan} must want its recorded mill count`);
  }
  const shortfalls = new Set(records.filter(isShortfall).map(noteKey));
  const documented = new Set(Object.keys(POMPEII_FIT_NOTES));
  const undocumented = [...shortfalls].filter((k) => !documented.has(k));
  const stale = [...documented].filter((k) => !shortfalls.has(k));
  assert.deepEqual(undocumented, [], "every dropped or shrunk fixture must be listed in POMPEII_FIT_NOTES with its room size");
  assert.deepEqual(stale, [], "POMPEII_FIT_NOTES lists only fixtures that are really short");
  // Attested counts (recorded dolia, recorded mills) are never part of the exceptions.
  const attestedDrops = records.filter((r) => r.attested && (r.fixture === "dolia" || r.fixture === "mills") && r.placed < r.wanted);
  assert.deepEqual(attestedDrops.map(noteKey), [], "an attested dolia or mill count dropped");
});

test("domus hybrids keep their domestic finishes and couches", () => {
  const hybrids = Object.entries({ ...POMPEII_THERMOPOLIA_SPECS, ...POMPEII_BAKERY_SPECS }).filter(([, s]) => s.domusHybrid);
  assert.ok(hybrids.length >= 12, `expected the domus-hybrid plans, got ${hybrids.length}`);
  const SHOP_FLOOR = "#b58670", TAVERN_OAK = "#b58555";
  let domestic = 0;
  for (const [pid] of hybrids) {
    const b = buildingByPlot(pid);
    if (!b) continue;
    const plan = pompeiiHouse(b)!;
    const mesh = pompeiiHouseMesh(plan, true);
    for (const r of plan.rooms) {
      if (r.upper || !["atrium", "tablinum", "peristyle", "cubiculum", "triclinium"].includes(r.use)) continue;
      domestic++;
      const floor = mesh.owners.get(`${plan.id}/${r.id}/floor`)?.faces[0]?.paint;
      assert.notEqual(JSON.stringify(floor), JSON.stringify(SHOP_FLOOR), `${pid} ${r.use} ${r.id} must keep its domestic floor`);
      const tavern = mesh.owners.get(`${plan.id}/${r.id}/fittings`)?.faces.some((f) => JSON.stringify(f.paint) === JSON.stringify(TAVERN_OAK));
      assert.notEqual(tavern, true, `${pid} ${r.use} ${r.id} must keep couches, not tavern tables`);
    }
  }
  assert.ok(domestic >= 20, `expected domestic rooms in the hybrids, got ${domestic}`);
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
  // Appended parcels (Mensa Ponderaria, the space-only thermopolium VII.4.4) come last: no earlier building index moves.
  const tail = pomMap.buildings.slice(-2).map((b) => b.index);
  assert.ok(tail.includes(mensa.site.building.index), "Mensa Ponderaria is appended at the end of the building list");
  const vii44 = buildingByPlot("r7-i4-p4");
  assert.ok(vii44 && tail.includes(vii44.index), "thermopolium VII.4.4 (r7-i4-p4) is appended at the end of the building list");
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
