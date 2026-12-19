// Guard tests for Pompeii sacred buildings (14 active, excl. Isis), civic halls (33), Macellum (1) and Basilica (1).
// Verifies true-scale AD 79 interiors, zero cross-type fixtures, walk-graph door reachability and city controls.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  amsterdamSociety, athensSociety, pompeiiSociety, romeSociety,
} from "../../../../simulation/cities/index.ts";
import { bodyScale, floorInWorld, inFootprint, planFootprint } from "../../../shared/layout/index.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { forumMetres } from "./pompeii-forum-frame.ts";
import type { StreetBuilding } from "./street-scene.ts";

function lastClippedCount(frame: NonNullable<StreetBuilding["frame"]>): number {
  const reg = (globalThis as Record<symbol, unknown>)[Symbol.for("noopolis.pompeii.clipRegistry")];
  return reg instanceof WeakMap ? Number(reg.get(frame) ?? 0) : 0;
}

function pompeiiWorld() {
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const map = cityMap("pompeii");
  const skip = scene.mapSkip ?? new Set<number>();
  const visits = mapVisits(map, skip);
  return { scene, map, skip, visits };
}

function mapVisitByName(
  map: ReturnType<typeof cityMap>,
  visits: ReturnType<typeof mapVisits>,
  skip: ReadonlySet<number>,
  name: string,
): StreetBuilding {
  const mb = map.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && !skip.has(b.index) && b.name === name);
  assert.ok(mb, `map building found by name: ${name}`);
  const opened = visits.open(mapBuildingId(mb.index));
  assert.ok(opened?.building.frame, `map visit opens with frame: ${name}`);
  return opened.building;
}

function assertCleanOpenMonument(
  b: StreetBuilding,
  expectedLabels: readonly string[],
  minFaces: number,
  bannedPattern?: RegExp,
): void {
  assert.ok(b.frame, `${b.id} (${b.name}) has frame`);
  assert.ok(b.frame.openFloors?.includes(0), `${b.id} (${b.name}) uses open floor 0`);
  assert.equal(b.finish?.hall, undefined, `${b.id} (${b.name}) has no checkerboard hall finish`);
  const paveY = b.frame.fixtures?.[0]?.faces[0]?.points[0]?.[1] ?? -Infinity;
  const slabTop = 0.13 * bodyScale(b.frame.layout);
  assert.ok(paveY > slabTop, `${b.id} (${b.name}) paving (${paveY.toFixed(4)}) clears generic room slab (${slabTop.toFixed(4)})`);
  const fl = floorInWorld(b, 0);
  assert.equal(lastClippedCount(b.frame), 0, `${b.id} (${b.name}) must have zero footprint-clipped excavated elements`);
  assert.equal(fl.partitions.length, 0, `${b.id} (${b.name}) has zero interior office partitions`);
  assert.equal(fl.fixtures?.length ?? 0, 0, `${b.id} (${b.name}) has zero modern kit fixtures`);
  assert.ok(fl.faces.length >= minFaces, `${b.id} (${b.name}) has >= ${minFaces} faces (got ${fl.faces.length})`);
  const labels = fl.labels.map((l) => l.name);
  for (const exp of expectedLabels) {
    assert.ok(labels.includes(exp), `${b.id} (${b.name}) missing "${exp}" in [${labels.join(", ")}]`);
  }
  if (bannedPattern) {
    for (const lb of labels) {
      assert.equal(bannedPattern.test(lb), false, `${b.id} (${b.name}) has banned cross-type label "${lb}"`);
    }
  }
}

test("all 14 active Pompeii temples and sanctuaries (excluding Temple of Isis) have AD 79 sacred interiors", () => {
  const { scene, map, skip, visits } = pompeiiWorld();
  const sacredChecks: ReadonlyArray<[string, readonly string[], number]> = [
    ["temple-of-jupiter", ["Capitoline Triad Cult Base", "Hexastyle Pronaos", "Forum Sacrificial Altar", "Sub-Podium Aerarium Vaults"], 700],
    ["temple-of-apollo", ["Cella & Cult Base of Apollo", "Luna Marble Altar", "Marble Sundial Column", "Peribolos Portico"], 1200],
    ["vii-4-1-fortuna-augusta", ["Apsidal Cult Base of Fortuna", "Tetrastyle Pronaos", "Split Stair & Altar"], 550],
    ["vii-9-2-temple-of-vespasian", ["Bull-Sacrifice Marble Altar", "Temple of Genius Augusti", "Priests' Service Rooms"], 500],
    ["vii-9-3-public-lares", ["Apse of the Public Lares", "Central Sanctuary Altar", "North Exedra", "South Exedra"], 600],
    ["viii-1-3-temple-of-venus", ["Cella of Venus Pompeiana", "Forecourt Altar", "Corinthian Peribolos"], 1100],
  ];
  for (const [id, labels, minFaces] of sacredChecks) {
    const sb = scene.buildings.get(id);
    assert.ok(sb, `society sanctuary exists: ${id}`);
    assertCleanOpenMonument(sb, labels, minFaces, /basilica|arena|tribunal|office|church/i);
    assert.equal(floorInWorld(sb, 0).seats.some((s) => s.station === "Writing table"), false, `${id} has no writing table`);
  }
  // Jupiter: sub-podium aerarium vaults sit strictly below the podium top and Capitoline Triad cult base.
  const jupFl = floorInWorld(scene.buildings.get("temple-of-jupiter")!, 0);
  const aerariumLbl = jupFl.labels.find((l) => l.name === "Sub-Podium Aerarium Vaults")!;
  const triadLbl = jupFl.labels.find((l) => l.name === "Capitoline Triad Cult Base")!;
  assert.ok(aerariumLbl.at[1] < triadLbl.at[1] - 1.2, "Jupiter aerarium sits beneath the 3 m podium deck");

  // Triangular Forum resolved dynamically by name (never hard-coded map index).
  const tf = mapVisitByName(map, visits, skip, "Triangular Forum");
  assertCleanOpenMonument(
    tf,
    ["Ionic Propylon", "Archaic Doric Temple", "Forecourt Altar", "Doric Tholos Well-House", "East Doric Portico", "West Doric Portico"],
    1400,
    /basilica|arena|office|church/i,
  );

  // Remaining non-society sanctuaries (Aedes Iovis + street compita), excluding Temple of Isis.
  const mapSanctuaries: MapBuilding[] = map.buildings.filter(
    (b) => !b.hidden && !b.outline && b.partOf === undefined && !skip.has(b.index)
      && b.use === "church" && b.name !== "Temple of Isis",
  );
  assert.ok(mapSanctuaries.length >= 7, `expected >= 7 active map sanctuaries, got ${mapSanctuaries.length}`);
  let largeCount = 0;
  for (const mb of mapSanctuaries) {
    const sb = visits.open(mapBuildingId(mb.index))?.building;
    assert.ok(sb?.frame, `map sanctuary opens: ${mb.index}`);
    assert.notEqual(sb.name, "Church", `no Church title on map/${mb.index}`);
    assert.equal(sb.finish?.hall, undefined, `map/${mb.index} has no checkerboard floor`);
    assert.ok(sb.frame.openFloors?.includes(0), `map/${mb.index} opens without office partitions`);
    const fl = floorInWorld(sb, 0);
    assert.equal(lastClippedCount(sb.frame), 0, `map/${mb.index} has zero footprint-clipped elements`);
    assert.equal(fl.partitions.length, 0, `map/${mb.index} has zero partitions`);
    assert.equal(fl.fixtures?.length ?? 0, 0, `map/${mb.index} has zero modern kit fixtures`);
    const labels = fl.labels.map((l) => l.name);
    if (labels.includes("Sacrificial Altar") && labels.includes("Cella & Cult Base")) largeCount++;
    else assert.ok(labels.includes("Cella"), `small shrine map/${mb.index} has Cella label`);
  }
  assert.ok(largeCount >= 1, "larger map sanctuary (Aedes Iovis) receives prostyle altar and cult base");
});

test("Pompeii civic halls (33) have real Roman hall interiors with zero Basilica nave or arena fixtures", () => {
  const { scene, map, skip, visits } = pompeiiWorld();
  const civicOpenChecks: ReadonlyArray<[StreetBuilding, readonly string[], number]> = [
    [scene.buildings.get("building-of-eumachia")!, ["Porticoed Courtyard", "Chalcidicum Porch", "Apse of Concordia Augusta", "North Cryptoporticus", "South Cryptoporticus", "Eumachia Statue Niche"], 1250],
    [scene.buildings.get("curia")!, ["Ordo Decurionum Benches", "Magistrate Dais & Apse", "Forum Vestibule"], 150],
    [mapVisitByName(map, visits, skip, "Western Municipal Hall"), ["Duoviri Tribunal Apse", "Tabularium Armaria", "Forum Vestibule"], 220],
    [mapVisitByName(map, visits, skip, "Eastern Municipal Hall"), ["Aediles' Archive Apse", "Tabularium Armaria", "Forum Vestibule"], 220],
    [scene.buildings.get("viii-3-32-comitium")!, ["Voting Podium (Suggestum)", "Voting Rails (Saepta)", "Forum Pier Screen"], 380],
    [scene.buildings.get("vii-7-29-forum-holitorium")!, ["Opus Latericium Pier Bays", "Grain Bins & Dolia (Reconstructed)", "Tally Table (Reconstructed)"], 220],
    [scene.buildings.get("vii-7-28-forum-watch")!, ["Custodes Post (Reconstructed Fittings)"], 40],
  ];
  for (const [sb, labels, minFaces] of civicOpenChecks) {
    assert.ok(sb, "civic hall exists");
    assertCleanOpenMonument(sb, labels, minFaces, /basilica|arena|amphitheat|office/i);
  }
  // Curia seats stay clear of both side bench tiers (lower bench inner edge starts at +/-3.35 m from Curia ring centre).
  const curia = scene.buildings.get("curia")!;
  const curiaMb = map.buildings.find((b) => !b.hidden && !b.outline && b.name === "Curia of Pompeii")!;
  const curiaUs = (curiaMb.rings[0] ?? [curiaMb.centre]).map(([x, z]) => forumMetres(x, z)[0]);
  const curiaU = (Math.min(...curiaUs) + Math.max(...curiaUs)) / 2;
  for (const seat of floorInWorld(curia, 0).seats) {
    const [su] = forumMetres(seat.at[0], seat.at[2]);
    assert.ok(Math.abs(su - curiaU) < 3.25, `Curia seat offset ${(su - curiaU).toFixed(2)}m must clear benches (>= 3.35m)`);
  }

  // Mensa Ponderaria: upgraded 9+3 limestone table, no 5x cloned Measures Recess, and code-side niche builder ready.
  const mensa = scene.buildings.get("vii-7-31-mensa-ponderaria");
  assert.ok(mensa?.frame, "Mensa Ponderaria exists");
  assert.equal(mensa.finish?.hall, undefined, "Mensa Ponderaria has no checkerboard hall finish");
  const mensaFloor = floorInWorld(mensa, 0);
  assert.equal(mensaFloor.fixtures?.length ?? 0, 0, "Mensa Ponderaria has zero modern kit fixtures");
  assert.equal(mensaFloor.seats.some((s) => s.station === "Writing table"), false, "Mensa Ponderaria has no writing desk");
  const recessCount = mensaFloor.labels.filter((l) => l.name === "Measures Recess").length;
  assert.equal(recessCount, 1, `Mensa Ponderaria has exactly 1 Measures Recess (got ${recessCount})`);
  const mensaBuilder = landmarkBuilders["pompeii/mensa-ponderaria"];
  assert.ok(mensaBuilder, "code-side pompei/mensa-ponderaria builder registered for alignment rebake");
  const sampleRecess: MapBuilding = {
    index: 9999, use: "civic", name: "Mensa Ponderaria", base: 11.2, top: 14.4,
    roof: "flat", year: 79, box: [-145.6, -144.2, 70.5, 71.9],
    centre: [-144.9, 71.2], rings: [[[-145.6, 70.5], [-144.2, 70.5], [-144.2, 71.9], [-145.6, 71.9]]],
  };
  const mensaPlan = mensaBuilder.plan(map, sampleRecess, []);
  const mensaFp = planFootprint({
    rings: sampleRecess.rings, door: sampleRecess.rings[0]![0]!, base: 0.34, eave: mensaPlan.eave,
    kind: "office", scale: RESIDENT_SCALE, floors: mensaPlan.floors, spare: mensaPlan.spare,
    storeys: mensaPlan.storeys, rows: 1, axis: mensaPlan.axis, hall: mensaPlan.hall,
    fixtures: mensaPlan.fixtures,
    ...(mensaPlan.openFloors && { openFloors: mensaPlan.openFloors }),
    ...(mensaPlan.fill !== undefined && { fill: mensaPlan.fill }),
  });
  assert.ok((mensaFp.frame.fixtures?.[0]?.labels ?? []).some((l) => l.name.includes("9+3 Cavities")));

  // All remaining non-landmark map civic visits (excluding inns/hospitia/baths/commercial overrides in other lanes):
  // zero checkerboard, zero modern kits, zero Basilica/Arena labels.
  const otherLaneCivic = /hospit|diversor|caupon|popin|thermopol|balne|therm|lupanar|pistrin|bakery|fullon|officin|torcular|conceria/i;
  const mapCivics = map.buildings.filter(
    (b) => !b.hidden && !b.outline && b.partOf === undefined && !skip.has(b.index)
      && b.use === "civic" && !mapLandmark(map, b) && !otherLaneCivic.test(b.name ?? ""),
  );
  // 22 after the slice 4 rebake (23 on the earlier bake): 8 P-LOD parcels plus 14 open parcels (was 15), asserted below.
  assert.ok(mapCivics.length >= 22, `expected >= 22 non-landmark map civic visits, got ${mapCivics.length}`);
  let plodMultiCount = 0, reconstructedOpenCount = 0;
  for (const mb of mapCivics) {
    const sb = visits.open(mapBuildingId(mb.index))?.building;
    assert.ok(sb?.frame, `map civic opens: ${mb.index}`);
    assert.equal(sb.finish?.hall, undefined, `map/${mb.index} (${sb.name}) has no checkerboard floor`);
    assert.ok(sb.frame.openFloors?.includes(0), `map/${mb.index} (${sb.name}) uses open floor 0 (no generic filler grid)`);
    const fl = floorInWorld(sb, 0);
    assert.equal(fl.partitions.length, 0, `map/${mb.index} (${sb.name}) has zero generic filler grid partitions`);
    assert.equal(lastClippedCount(sb.frame), 0, `map/${mb.index} (${sb.name}) has zero clipped fixture elements`);
    assert.equal(fl.fixtures?.length ?? 0, 0, `map/${mb.index} (${sb.name}) has zero modern kits`);
    assert.ok(fl.faces.length >= 20, `map/${mb.index} (${sb.name}) emits Roman interior faces`);
    const names = fl.labels.map((l) => l.name);
    if (names.some((n) => /\(Space /.test(n))) plodMultiCount++;
    else if (names.some((n) => /\(Reconstructed\)/.test(n))) reconstructedOpenCount++;
    for (const lb of fl.labels) {
      assert.equal(/basilica nave|arena/i.test(lb.name), false, `map/${mb.index} has no cross-type "${lb.name}"`);
    }
  }
  assert.equal(plodMultiCount, 8, `all 8 multi-room excavated P-LOD civic parcels use P-LOD space plans (got ${plodMultiCount})`);
  assert.ok(reconstructedOpenCount >= 14, `remaining 0/1-room civic parcels carry Reconstructed open labels (got ${reconstructedOpenCount})`);
});

test("Macellum has 12-column tholos (no arena oval) and Basilica has open 28-column nave (no office partitions)", () => {
  const { scene } = pompeiiWorld();
  const mac = scene.buildings.get("macellum");
  assert.ok(mac, "Macellum exists");
  assertCleanOpenMonument(
    mac,
    ["12-Column Tholos & Fish Basin", "Imperial Cult Shrine", "Sloping Fish Counter", "11 South Food Tabernae", "North Market Stalls", "Guild Banquet Room"],
    1300,
    /arena|amphitheat|office|basilica/i,
  );

  const bas = scene.buildings.get("basilica");
  assert.ok(bas, "Basilica exists");
  assertCleanOpenMonument(
    bas,
    ["28-Column Open Nave", "Judicial Tribunal (Suggestus)", "Chalcidicum Vestibule", "North Aisle", "South Aisle", "Equestrian Statue Base"],
    1300,
    /office|arena|amphitheat/i,
  );
});

test("Comitium, Macellum and all sacred/civic doors clear neighbor footprints and connect on the walk graph", () => {
  const { scene, map } = pompeiiWorld();
  const walk = scene.streetPaths!.walk;
  const ports = scene.streetPaths!.ports;
  const keyOf = (p: readonly number[]): string => `${p[0]!.toFixed(2)},${p[2]!.toFixed(2)}`;
  const adj = new Map<string, string[]>();
  for (const e of walk.edges) {
    const a = keyOf(e.from), b = keyOf(e.to);
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  const startPort = ports.get("temple-of-jupiter")?.walk;
  assert.ok(startPort, "Forum start walk port exists");
  const seen = new Set<string>([keyOf(startPort)]);
  const queue = [keyOf(startPort)];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!seen.has(nxt)) { seen.add(nxt); queue.push(nxt); }
    }
  }

  const requiredIds = [
    "temple-of-jupiter", "temple-of-apollo", "vii-4-1-fortuna-augusta",
    "vii-9-2-temple-of-vespasian", "vii-9-3-public-lares", "viii-1-3-temple-of-venus",
    "building-of-eumachia", "curia", "viii-3-32-comitium", "vii-7-29-forum-holitorium",
    "vii-7-28-forum-watch", "vii-7-31-mensa-ponderaria", "macellum", "basilica",
  ];
  for (const id of requiredIds) {
    const sb = scene.buildings.get(id);
    assert.ok(sb?.frame, `society building exists: ${id}`);
    const port = ports.get(id)?.walk;
    assert.ok(port && seen.has(keyOf(port)), `${id} walk port is reachable from Forum on street walk graph`);
    const entEdge = walk.edges.find((e) => e.section === "walk/entrance/" + id);
    const doorEdge = walk.edges.find((e) => e.section === "walk/doorway/" + id);
    const entryPoints = [port, entEdge?.from, entEdge?.to, doorEdge?.from, doorEdge?.to].filter(
      (p): p is [number, number, number] => Boolean(p),
    );
    assert.ok(entryPoints.length >= 2, `${id} has entrance and doorway walk segments`);
    for (const pt of entryPoints) {
      for (const mb of map.buildings) {
        if (mb.hidden || mb.outline || mb.partOf !== undefined) continue;
        if (mb.name && mb.name === sb.name) continue;
        if (inFootprint([sb.x, sb.z], mb.rings)) continue;
        assert.equal(
          inFootprint([pt[0], pt[2]], mb.rings),
          false,
          `${id} entry point (${pt[0].toFixed(1)}, ${pt[2].toFixed(1)}) must not fall inside neighbor mb#${mb.index} (${mb.name ?? mb.use})`,
        );
      }
    }
    const assigned = sb.plan.floors.flat().flatMap((r) => r.people);
    const seated = floorInWorld(sb, 0).seats.length;
    assert.ok(seated >= assigned.length, `${id} seats all ${assigned.length} assigned staff (got ${seated})`);
  }
});

test("controls: Rome, Athens, Amsterdam and excluded Temple of Isis remain intact", () => {
  // Temple of Isis stays on its untouched builder.
  const { scene: pomScene } = pompeiiWorld();
  const isis = pomScene.buildings.get("temple-of-isis");
  assert.ok(isis?.frame, "Temple of Isis still builds");
  assert.ok(floorInWorld(isis, 0).labels.some((l) => l.name.includes("Isis")), "Temple of Isis keeps its existing interior");

  // Rome keeps its classical Roman civic visit program AND vigiles-subura interior identical to the slice 4 tip dec874804.
  const romeScene = cityMapScene(romeSociety(), false, false);
  const vigiles = romeScene.buildings.get("vigiles-subura");
  assert.ok(vigiles?.frame, "Rome vigiles-subura exists");
  const vigilesFl = floorInWorld(vigiles, 0);
  assert.equal(vigilesFl.faces.length, 859, `Rome vigiles-subura face count must match slice 4 tip dec874804 (got ${vigilesFl.faces.length})`);
  const vigilesCss = new Set(vigilesFl.faces.map((f) => f.paint?.css));
  assert.ok(vigilesCss.has("rgb(124,116,106)"), "Rome vigiles-subura retains grey basaltLight watch-post paving");
  assert.equal(vigilesCss.has("rgb(196,146,128)"), false, "Rome vigiles-subura must not switch to pink cocciopesto");
  const romeMap = cityMap("rome");
  const romeVisits = mapVisits(romeMap, romeScene.mapSkip ?? new Set());
  const romeCivic = romeMap.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.use === "civic");
  if (romeCivic) {
    const opened = romeVisits.open(mapBuildingId(romeCivic.index))!;
    assert.equal(opened.building.cityArchitecture, "roman");
    assert.equal(floorInWorld(opened.building, 0).fixtures?.length ?? 0, 0);
  }

  // Amsterdam and Athens keep non-Roman architecture and modern furnishing kits.
  for (const [label, soc] of [["Amsterdam", amsterdamSociety()], ["Athens", athensSociety()]] as const) {
    const s = cityMapScene(soc, false, false);
    let kitCount = 0;
    for (const b of s.buildings.values()) {
      if (!b.frame || !b.plan?.floors?.length) continue;
      assert.notEqual(b.cityArchitecture, "roman", `${label} ${b.id} remains non-Roman`);
      kitCount += floorInWorld(b, 0).fixtures?.length ?? 0;
    }
    assert.ok(kitCount > 20, `${label} keeps modern kit fixtures (${kitCount})`);
  }
});
