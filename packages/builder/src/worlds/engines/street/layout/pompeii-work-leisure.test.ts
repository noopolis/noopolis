// Regression guards for Pompeii wave 3 (work, leisure, utilities & ruins):
// 1. Every bath, workshop, fullonica, palaestra/barracks, theatre, and Castellum Aquae has an AD 79 interior
//    of its real type with zero generic partitions, zero checkerboards, zero modern kits, and walkable doors.
// 2. Every city-wall tower (Torre II-XII) is multi-storey with stairs and floors, and every open lot is open
//    ground with zero room partitions or modern/office fixtures.
// 3. Control: Rome, Athens, and Amsterdam interiors remain untouched by Pompeii-gated changes.
import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamSociety, athensSociety, pompeiiSociety, romeSociety } from "../../../../simulation/cities/index.ts";
import { floorInWorld, inFootprint } from "../../../shared/layout/index.ts";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { drawnScene } from "../three/street-drawing.ts";
import type { StreetBuilding } from "./street-scene.ts";

const FULLONICA_IDS = new Set([
  "r1-i6-p7", "r6-i8-p21", "r7-i2-p11", "r7-i2-p41", "r1-i3-p15",
  "r1-i4-p26", "r1-i4-p7", "r6-i15-p3", "r6-i16-p3",
]);
const TRADE_WORKSHOP_IDS = new Set([
  "r1-i5-p2", "r9-i3-p16", "r8-i4-p1", "r5-i1-p4", "r5-i1-p5", "r9-i7-p1", "r9-i7-p2", "r9-i7-p7",
  "r7-i14-p15", "r6-i3-p10", "r1-i6-p3", "r1-i6-p6", "r7-i4-p62", "r6-i7-p20", "r7-i14-p5",
  "r1-i20-p5", "r9-i2-p11", "r9-i2-p12", "r1-i8-p13", "r7-i4-p24", "r8-i7-p24",
  "r1-i7-p16", "r6-i1-p14", "r7-i9-p44", "r1-i2-p24",
]);
const HOUSE_BATH_IDS = new Set([
  "r7-i16-pa", "r8-i2-p21", "r8-i5-p36", "r2-i4-p3", "r1-i10-p4", "r1-i6-p2", "r5-i2-pi", "r6-i11-p10",
]);

const BANNED_MODERN = /\b(sofa|tv|television|fridge|refrigerator|toilet|bathtub|shower|desk|till|kiosk|pew|office [0-9]|living room|bathroom|bedroom|kitchen)\b/i;

function checkCutawayClean(
  b: StreetBuilding,
  cut: ReturnType<typeof cutawayBuilder>,
  tag: string,
): { faces: number; labels: string[]; partitions: number } {
  assert.ok(b.frame, `${tag} has PlaceFrame`);
  assert.notEqual(b.finish?.floors?.hall, "checker", `${tag} has no checkerboard hall`);
  const sec = cut(b, 0, 1, 0);
  assert.ok(sec, `${tag} cutaway builds`);
  const partitions = sec.contours.filter((c) => !c.exterior).length;
  assert.equal(partitions, 0, `${tag} has zero generic partitions (got ${partitions})`);
  assert.equal((sec.inside.fixtures ?? []).length, 0, `${tag} has zero modern kit fixtures`);
  const labels = sec.inside.labels.map((l) => l.name);
  for (const label of labels) {
    assert.equal(BANNED_MODERN.test(label), false, `${tag} label "${label}" is period-clean`);
  }
  const world = floorInWorld(b, 0);
  assert.equal((world?.fixtures ?? []).length, 0, `${tag} floorInWorld emits zero modern kit fixtures`);
  return { faces: sec.mesh.faces.length, labels, partitions };
}

test("Pompeii baths, palaestrae, barracks, theatres, and Castellum Aquae have period AD 79 interiors", () => {
  const map = cityMap("pompeii");
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  const cut = cutawayBuilder(scene.mesh);

  const requiredLabels: Readonly<Record<string, readonly string[]>> = {
    "stabian-baths": ["Natatio", "Palaestra", "Apodyterium", "Frigidarium", "Tepidarium", "Caldarium", "Praefurnium & Hypocaust"],
    "forum-baths": ["Apodyterium", "Frigidarium", "Tepidarium", "Caldarium", "Colonnaded Garden Court", "Praefurnium & Hypocaust"],
    "palaestra-grande": ["Central Natatio", "Plane-Tree Alleys (Platanus)", "Ionic Portico"],
    quadriporticus: ["Gladiator Training Court", "Gladiator Cellae", "Upper Timber Gallery", "Barracks Culina & Mess"],
    "large-theatre": ["Orchestra", "Ima & Media Cavea", "Pulpitum Stage", "Scaenae Frons", "Tribunalia"],
    odeon: ["Roofed Cavea (Theatrum Tectum)", "Opus Sectile Orchestra", "Tribunalia & Telamones", "Pulpitum & Scaenae Frons"],
    "castellum-aquae": ["Aqua Augusta Inlet (Reconstructed)", "Circular Basin (Reconstructed)", "Three Outflow Channels (Vitruvius VIII.6)"],
    "fullonica-stephanus": ["Lacus & Saltus (Fulling Vats)", "Atrium Washing Basin", "Drying Space (Pergula)", "Cloth Press (Pressorium)"],
  };

  for (const [id, expected] of Object.entries(requiredLabels)) {
    const b = scene.buildings.get(id);
    assert.ok(b, `placed monument ${id} exists`);
    const info = checkCutawayClean(b, cut, id);
    assert.ok(info.faces > 100, `${id} emits rich interior geometry (${info.faces} faces)`);
    for (const label of expected) {
      assert.ok(info.labels.includes(label), `${id} includes label "${label}" (got: ${info.labels.join(", ")})`);
    }
  }

  // Quadriporticus street entrance must not land inside Triangular Forum or any other building.
  const quad = scene.buildings.get("quadriporticus")!;
  const quadEnt: [number, number] = [quad.entrance[0], quad.entrance[2]];
  const blocker = map.buildingsNear(quadEnt[0], quadEnt[1]).find(
    (o) => !o.hidden && !o.outline && o.name !== quad.name && inFootprint(quadEnt, o.rings),
  );
  assert.equal(blocker, undefined, `Quadriporticus entrance clear of neighbours (blocked by ${blocker?.name})`);

  // Unfinished Central Baths, Palaestra Baths, and Samnite Palaestra (map visits).
  for (const [pattern, expected] of [
    [/central baths|terme centrali/i, ["Palaestra (Unfinished in AD 79)", "Dry Natatio Pit (Unfinished)", "Tepidarium (Exposed Hypocaust)", "Caldarium (Exposed Hypocaust)"]],
    [/balneae et palaestra/i, ["Palaestra", "Apodyterium", "Frigidarium", "Caldarium", "Praefurnium & Hypocaust"]],
    [/vibius vinicus/i, ["Samnite Athletic Court", "Doric Portico", "Honorific Podium"]],
  ] as const) {
    const mb = map.buildings.find((x) => !x.hidden && !x.outline && pattern.test(x.name ?? ""));
    assert.ok(mb, `found building matching ${pattern}`);
    const vis = scene.visits?.open(mapBuildingId(mb.index));
    assert.ok(vis, `opened visit for ${mb.name}`);
    const vCut = cutawayBuilder({ owners: { get: (id) => vis.shell.owners.get(id) } });
    const info = checkCutawayClean(vis.building, vCut, mb.name ?? `map/${mb.index}`);
    for (const label of expected) {
      assert.ok(info.labels.includes(label), `${mb.name} includes "${label}" (got: ${info.labels.join(", ")})`);
    }
  }
});

test("All 9 fullonicae, recorded-trade workshops, house-plot baths, and unmapped officinae carry period fittings", () => {
  const map = cityMap("pompeii");
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));

  let fullonicaCount = 0, tradeCount = 0, bathCount = 0;
  for (const b of map.buildings) {
    if (b.hidden || b.outline || b.partOf !== undefined) continue;
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    if (FULLONICA_IDS.has(plan.id)) {
      const m = pompeiiHouseMesh(plan, true);
      for (const part of ["fullonica-lacus", "fullonica-saltus", "fullonica-press", "fullonica-drying"]) {
        assert.ok((m.owners.get(`${plan.id}/work/${part}`)?.faces.length ?? 0) > 0, `${plan.id} emits ${part}`);
      }
      fullonicaCount++;
    } else if (TRADE_WORKSHOP_IDS.has(plan.id)) {
      const m = pompeiiHouseMesh(plan, true);
      const workFaces = [...m.owners.entries()].filter(([k]) => k.includes("/work/")).reduce((s, [, o]) => s + o.faces.length, 0);
      assert.ok(workFaces > 0, `recorded workshop ${plan.id} emits trade fittings`);
      tradeCount++;
    } else if (HOUSE_BATH_IDS.has(plan.id)) {
      const m = pompeiiHouseMesh(plan, true);
      const workFaces = [...m.owners.entries()].filter(([k]) => k.includes("/work/")).reduce((s, [, o]) => s + o.faces.length, 0);
      assert.ok(workFaces > 0, `house-plot bath ${plan.id} emits balneum fittings`);
      bathCount++;
    }
  }
  assert.equal(fullonicaCount, 9, "all 9 excavated fullonicae carry saltus, lacus, press, and drying fittings");
  assert.equal(tradeCount, 25, "all 25 recorded-trade workshops carry trade-specific fittings (r9-i1-p3 and r6-i13-p6 belong to the food lane)");
  assert.equal(bathCount, 8, "Suburban, Sarno, Republican, and 5 private domus baths carry bath fittings");

  // Shop-dwelling Oil Press (r7-i4-p24) keeps domestic rooms intact alongside its press hall.
  const oilB = map.buildings.find((b) => pompeiiHouse(b)?.id === "r7-i4-p24")!;
  const oilVis = scene.visits?.open(mapBuildingId(oilB.index));
  assert.ok(oilVis, "Oil Press visit opens");
  const oilCut = cutawayBuilder({ owners: { get: (id) => oilVis.shell.owners.get(id) } });
  const oilInfo = checkCutawayClean(oilVis.building, oilCut, "r7-i4-p24");
  assert.ok(oilInfo.labels.includes("Olive Press (Torcularium)"), "Oil Press displays trade label");
  assert.ok(oilInfo.labels.includes("Atrium"), "Oil Press keeps domestic Atrium intact");

  // Suburban Baths (r7-i16-pa) opens as reconstructed bath suite with zero erotic art or modern labels.
  const subB = map.buildings.find((b) => pompeiiHouse(b)?.id === "r7-i16-pa")!;
  const subVis = scene.visits?.open(mapBuildingId(subB.index));
  assert.ok(subVis, "Suburban Baths visit opens");
  const subCut = cutawayBuilder({ owners: { get: (id) => subVis.shell.owners.get(id) } });
  const subInfo = checkCutawayClean(subVis.building, subCut, "r7-i16-pa");
  assert.ok(subInfo.labels.some((l) => /Caldarium/.test(l)), "Suburban Baths includes Caldarium");
  assert.ok(subInfo.labels.some((l) => /Natatio/.test(l)), "Suburban Baths includes Heated Natatio");
});

test("Every Pompeii city-wall tower is multi-storey with stairs and every open lot has zero partitions or furniture", () => {
  const map = cityMap("pompeii");
  const visits = mapVisits(map, new Set());
  const towers = map.buildings.filter((b) => !b.hidden && !b.outline && b.partOf === undefined && b.use === "ruin" && /^torre\b|tower/i.test(b.name ?? ""));
  const openLots = map.buildings.filter((b) => !b.hidden && !b.outline && b.partOf === undefined && b.use === "ruin" && !/^torre\b|tower/i.test(b.name ?? ""));

  assert.equal(towers.length, 11, "all 11 Pompeii city-wall towers found");
  for (const t of towers) {
    const vis = visits.open(mapBuildingId(t.index));
    assert.ok(vis, `tower ${t.name} opens`);
    assert.equal(vis.building.plan.floors.length, 2, `${t.name} has 2 storeys`);
    const vCut = cutawayBuilder({ owners: { get: (id) => vis.shell.owners.get(id) } });
    const g0 = checkCutawayClean(vis.building, vCut, `${t.name}#0`);
    assert.ok(g0.labels.includes("Vaulted Guard Chamber & Inside Stair"), `${t.name} floor 0 has vaulted guard chamber & inside stair`);
    const sec1 = vCut(vis.building, 1, 1, 0);
    assert.ok(sec1, `${t.name} floor 1 cutaway builds`);
    assert.equal(sec1.contours.filter((c) => !c.exterior).length, 0, `${t.name} floor 1 has zero partitions`);
    assert.ok(sec1.inside.labels.some((l) => l.name === "Upper Vaulted Storey & Battlemented Terrace"), `${t.name} floor 1 has battlemented terrace`);
  }

  assert.ok(openLots.length >= 220, `expected >= 220 open lots, got ${openLots.length}`);
  for (const lot of openLots) {
    const vis = visits.open(mapBuildingId(lot.index));
    assert.ok(vis, `open lot map/${lot.index} opens`);
    assert.equal(vis.building.plan.floors.length, 1, `open lot map/${lot.index} stays single-level`);
    const vCut = cutawayBuilder({ owners: { get: (id) => vis.shell.owners.get(id) } });
    const info = checkCutawayClean(vis.building, vCut, `open-lot/${lot.index}`);
    assert.deepEqual(info.labels, ["Open Ground"], `open lot map/${lot.index} is open ground only`);
  }
});

test("Control: Rome, Athens, and Amsterdam interiors remain untouched by Pompeii work-leisure changes", () => {
  const ams = cityMapScene(amsterdamSociety(), false, false);
  const ath = cityMapScene(athensSociety(), false, false);
  const rom = cityMapScene(romeSociety(), false, false);

  const countGroundKits = (s: ReturnType<typeof cityMapScene>): number => {
    let n = 0;
    for (const b of s.buildings.values()) n += floorInWorld(b, 0)?.fixtures?.length ?? 0;
    return n;
  };

  assert.equal(countGroundKits(ams), 1458, "Amsterdam society ground-floor kit fixture count unchanged");
  assert.equal(countGroundKits(ath), 2419, "Athens society ground-floor kit fixture count unchanged");
  assert.equal(countGroundKits(rom), 0, "Rome keeps zero modern kit fixtures");
  for (const [name, scene] of [["Amsterdam", ams], ["Athens", ath]] as const) {
    for (const b of scene.buildings.values()) {
      assert.notEqual(b.frame?.fixtures?.[0]?.replacesFloor, true, `${name} ${b.id} has no Pompeii replacesFloor override`);
    }
  }

  const romMap = cityMap("rome");
  const romVisits = mapVisits(romMap, new Set());
  const romWorks = romMap.buildings.find((b) => !b.hidden && !b.outline && b.partOf === undefined && b.use === "works");
  if (romWorks) {
    const rv = romVisits.open(mapBuildingId(romWorks.index));
    assert.ok(rv, "Rome works visit opens");
    assert.equal(rv.building.cityArchitecture, "roman", "Rome keeps Roman architecture");
    assert.equal(rv.building.frame?.fixtures, undefined, "Rome works stays unaffected by Pompeii-only fixtures");
  }
});
