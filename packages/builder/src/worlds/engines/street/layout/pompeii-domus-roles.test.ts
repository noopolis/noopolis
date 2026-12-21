// Round-2 regression guards: role accuracy on 32 independently labelled excavated houses + 15 check houses,
// reconstructed peristyle distribution vs excavated Pompeii rates, Ara Massima parcel guard, pre-bake & far-mesh cost.
import assert from "node:assert/strict";
import { test } from "vitest";
import rawPlots from "@noopolis/registry/cities/pompeii/house-plots.json" with { type: "json" };
import { ringArea } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import type { HousePlotRow } from "./city-map-settled.ts";
import { CUTAWAY_WALL_CAP } from "./pompeii-house-cutaway.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse, POMPEII_SPECIAL_USES, type PompeiiHouse } from "./pompeii-house-plan.ts";

interface RoleGroundTruth {
  id: string;
  atrium: readonly string[];
  tablinum: readonly string[];
  peristyle: readonly string[];
}

// 32 excavated Pompeii domus labelled from published PPM/PiP plans (disjoint from pilots and the 15 check houses).
const LABELLED_32: readonly RoleGroundTruth[] = [
  // Large (>= 700 m2, 11)
  { id: "r6-i9-p2", atrium: ["2"], tablinum: ["8"], peristyle: ["16"] },
  { id: "r6-i9-p6", atrium: ["37"], tablinum: ["42"], peristyle: ["45", "53"] },
  { id: "r6-i11-p10", atrium: ["3", "27"], tablinum: ["35"], peristyle: ["36"] },
  { id: "r5-i2-pi", atrium: ["d"], tablinum: ["o"], peristyle: ["r"] },
  { id: "r5-i1-p7", atrium: ["4"], tablinum: ["13", "18"], peristyle: ["b"] },
  { id: "r6-i7-p23", atrium: ["2"], tablinum: ["7"], peristyle: ["24"] },
  { id: "r1-i7-p1", atrium: ["3"], tablinum: ["6"], peristyle: ["9"] },
  { id: "r8-i4-p15", atrium: ["b"], tablinum: ["c"], peristyle: ["n"] },
  { id: "r7-i4-p59", atrium: ["e"], tablinum: ["l"], peristyle: ["o"] },
  { id: "r6-i14-p20", atrium: ["b"], tablinum: ["i"], peristyle: ["o"] },
  { id: "r6-i10-p11", atrium: ["2"], tablinum: ["15"], peristyle: ["20", "27"] },
  // Medium (300-699 m2, 12)
  { id: "r6-i8-p22", atrium: ["2"], tablinum: ["12"], peristyle: [] },
  { id: "r1-i8-p17", atrium: ["3"], tablinum: ["9"], peristyle: ["17"] },
  { id: "r6-i7-p18", atrium: ["2"], tablinum: ["7"], peristyle: ["13", "14"] },
  { id: "r1-i10-p11", atrium: ["1"], tablinum: [], peristyle: ["9"] },
  { id: "r7-i4-p48", atrium: ["2"], tablinum: ["10", "11"], peristyle: ["12", "13"] },
  { id: "r7-i14-p5", atrium: ["3"], tablinum: [], peristyle: ["13", "14"] },
  { id: "r1-i9-p5", atrium: ["2"], tablinum: ["5"], peristyle: [] },
  { id: "r1-i8-p5", atrium: ["2"], tablinum: ["4"], peristyle: [] },
  { id: "r1-i7-p7", atrium: ["c"], tablinum: [], peristyle: [] },
  { id: "r6-i15-p5", atrium: ["b"], tablinum: ["i"], peristyle: ["s", "u"] },
  { id: "r6-i14-p40", atrium: ["b"], tablinum: ["f"], peristyle: [] },
  { id: "r6-i13-p19", atrium: ["b"], tablinum: ["p"], peristyle: [] },
  // Small (< 300 m2, 9)
  { id: "r6-i15-p8", atrium: ["d"], tablinum: ["e"], peristyle: [] },
  { id: "r7-i2-p45", atrium: ["i"], tablinum: ["e"], peristyle: [] },
  { id: "r6-i2-p14", atrium: ["2"], tablinum: ["9", "10"], peristyle: [] },
  { id: "r6-i7-p3", atrium: ["2"], tablinum: ["11"], peristyle: [] },
  { id: "r5-i2-ph", atrium: ["d"], tablinum: ["f"], peristyle: [] },
  { id: "r1-i13-p1", atrium: ["5"], tablinum: ["6", "7"], peristyle: [] },
  { id: "r6-i15-p6", atrium: ["b"], tablinum: ["f"], peristyle: [] },
  { id: "r6-i5-p16", atrium: ["2"], tablinum: ["9"], peristyle: [] },
  { id: "r7-i2-p48", atrium: ["d"], tablinum: ["g"], peristyle: [] },
];

// Independent 15-house verification sample (reported separately).
const CHECK_15: readonly RoleGroundTruth[] = [
  { id: "r1-i10-p4", atrium: ["b"], tablinum: ["8"], peristyle: ["c"] },
  { id: "r6-i15-p1", atrium: ["c"], tablinum: [], peristyle: ["l"] },
  { id: "r6-i2-p4", atrium: ["10"], tablinum: ["19"], peristyle: ["24", "32"] },
  { id: "r6-i16-p7", atrium: ["b"], tablinum: ["e"], peristyle: ["f"] },
  { id: "r9-i3-p5", atrium: ["2"], tablinum: ["15"], peristyle: [] },
  { id: "r5-i1-p18", atrium: ["b"], tablinum: ["g"], peristyle: ["i"] },
  { id: "r6-i8-p23", atrium: ["2"], tablinum: ["8"], peristyle: ["10"] },
  { id: "r6-i1-p10", atrium: ["5"], tablinum: ["7"], peristyle: [] },
  { id: "r1-i9-p13", atrium: ["b"], tablinum: ["j"], peristyle: ["n"] },
  { id: "r1-i10-p7", atrium: ["3"], tablinum: ["7"], peristyle: [] },
  { id: "r1-i10-p8", atrium: ["1"], tablinum: [], peristyle: [] },
  { id: "r1-i6-p13", atrium: ["b"], tablinum: ["6"], peristyle: [] },
  { id: "r8-i5-p24", atrium: ["b"], tablinum: ["f"], peristyle: [] },
  { id: "r7-i12-p28", atrium: ["f"], tablinum: [], peristyle: [] },
  { id: "r7-i4-p56", atrium: ["7"], tablinum: ["11"], peristyle: [] },
];

const map = cityMap("pompeii");
const byId = new Map<string, PompeiiHouse>();
const allHouses: PompeiiHouse[] = [];
for (const b of map.buildings) {
  const h = pompeiiHouse(b);
  if (h) {
    byId.set(h.id, h);
    allHouses.push(h);
  }
}

function scoreSet(set: readonly RoleGroundTruth[]): { atr: number; tab: number; per: number; n: number } {
  let atr = 0, tab = 0, per = 0;
  for (const row of set) {
    const h = byId.get(row.id);
    assert.ok(h, `missing house ${row.id}`);
    const gotAtr = h.rooms.filter((r) => r.use === "atrium").map((r) => r.id);
    const gotTab = h.rooms.filter((r) => r.use === "tablinum").map((r) => r.id);
    const gotPer = h.rooms.filter((r) => r.use === "peristyle").map((r) => r.id);
    const match = (got: readonly string[], exp: readonly string[]): boolean =>
      exp.length === 0 ? got.length === 0 : got.some((id) => exp.includes(id));
    if (match(gotAtr, row.atrium)) atr++;
    if (match(gotTab, row.tablinum)) tab++;
    if (match(gotPer, row.peristyle)) per++;
  }
  return { atr, tab, per, n: set.length };
}

test("role inference achieves >= 85% accuracy per role on 32 labelled houses and 15 check houses", () => {
  const s32 = scoreSet(LABELLED_32);
  assert.ok(s32.atr / s32.n >= 0.85, `32-house atrium accuracy ${(100 * s32.atr / s32.n).toFixed(1)}% < 85%`);
  assert.ok(s32.tab / s32.n >= 0.85, `32-house tablinum accuracy ${(100 * s32.tab / s32.n).toFixed(1)}% < 85%`);
  assert.ok(s32.per / s32.n >= 0.85, `32-house peristyle accuracy ${(100 * s32.per / s32.n).toFixed(1)}% < 85%`);

  const s15 = scoreSet(CHECK_15);
  assert.ok(s15.atr / s15.n >= 0.85, `15-check atrium accuracy ${(100 * s15.atr / s15.n).toFixed(1)}% < 85%`);
  assert.ok(s15.tab / s15.n >= 0.85, `15-check tablinum accuracy ${(100 * s15.tab / s15.n).toFixed(1)}% < 85%`);
  assert.ok(s15.per / s15.n >= 0.85, `15-check peristyle accuracy ${(100 * s15.per / s15.n).toFixed(1)}% < 85%`);

  // House of the Vettii has atrium c, peristyle l, and must never invent a tablinum.
  const vettii = byId.get("r6-i15-p1")!;
  assert.deepEqual(vettii.rooms.filter((r) => r.use === "atrium").map((r) => r.id), ["c"]);
  assert.deepEqual(vettii.rooms.filter((r) => r.use === "tablinum").map((r) => r.id), []);
  assert.deepEqual(vettii.rooms.filter((r) => r.use === "peristyle").map((r) => r.id), ["l"]);

  // Mistagged shop/works atrium houses are decided from plan evidence, not map use tags.
  for (const [id, atr] of [["r6-i2-p4", "10"], ["r6-i1-p10", "5"], ["r1-i10-p8", "1"]] as const) {
    const h = byId.get(id)!;
    assert.ok(h.planKind === "atrium" || h.planKind === "atrium-peristyle", `${id} inferred as domus`);
    assert.ok(h.rooms.some((r) => r.id === atr && r.use === "atrium"), `${id} keeps real atrium ${atr}`);
  }
});

test("reconstructed domus peristyle share matches excavated rates and Ara Massima does not match an oversized parcel", () => {
  const reconDomus = allHouses.filter((h) => h.reconstructed && (h.planKind === "atrium" || h.planKind === "atrium-peristyle"));
  assert.ok(reconDomus.length >= 100, `expected >= 100 reconstructed domus, got ${reconDomus.length}`);
  const reconPer = reconDomus.filter((h) => h.planKind === "atrium-peristyle");
  const overallShare = reconPer.length / reconDomus.length;
  assert.ok(overallShare <= 0.4, `reconstructed peristyle share ${(overallShare * 100).toFixed(1)}% exceeds 40%`);

  const medium = reconDomus.filter((h) => {
    const a = Math.abs(ringArea(h.plot));
    return a >= 350 && a < 500;
  });
  assert.ok(medium.length >= 80, `expected >= 80 medium reconstructed domus, got ${medium.length}`);
  const mediumShare = medium.filter((h) => h.planKind === "atrium-peristyle").length / medium.length;
  assert.ok(mediumShare >= 0.1 && mediumShare <= 0.35, `350-500 m2 peristyle share ${(mediumShare * 100).toFixed(1)}% outside 10-35%`);

  const small = reconDomus.filter((h) => Math.abs(ringArea(h.plot)) < 220);
  assert.equal(small.filter((h) => h.planKind === "atrium-peristyle").length, 0, "< 220 m2 reconstructed lots get no peristyle");

  // Casa dell'Ara Massima (r6-i16-p15, ~187 m2) must never attach to the oversized 1,584 m2 VI.17.15 parcel.
  const ara = byId.get("r6-i16-p15");
  if (ara) {
    assert.ok(Math.abs(ringArea(ara.plot)) < 350, `r6-i16-p15 matched oversized ${Math.abs(ringArea(ara.plot)).toFixed(1)} m2 parcel`);
  }
});

test("far house shell omits interior roof rafters, stays within face budget, and surveyed plots are pre-baked", () => {
  let farFaces = 0;
  let farDepthFaces = 0;
  let farRoofTrimFaces = 0;
  for (const h of allHouses) {
    const mesh = pompeiiHouseMesh(h, false);
    for (const [key, owner] of mesh.owners) {
      farFaces += owner.faces.length;
      if (key.includes("/depth/")) farDepthFaces += owner.faces.length;
      if (key.endsWith("/roof-trim")) farRoofTrimFaces += owner.faces.length;
    }
  }
  const farShellFaces = farFaces - farDepthFaces;
  assert.equal(farRoofTrimFaces, 0, "far exterior house shell must emit zero /roof-trim rafter faces");
  assert.ok(farShellFaces <= 105000, `citywide far house shell ${farShellFaces} faces exceeds 105,000 budget`);
  assert.ok(farDepthFaces > 0 && farDepthFaces <= 17000, `citywide far doorway depth ${farDepthFaces} faces out of (0, 17,000] budget`);
  assert.ok(farFaces <= 120000, `citywide far house mesh ${farFaces} faces exceeds 120,000 total budget`);

  // Near detail keeps rafters on sloped atria, while cutaway omits them.
  const poet = byId.get("r6-i8-p5")!;
  const nearPoet = pompeiiHouseMesh(poet, true);
  assert.ok((nearPoet.owners.get("r6-i8-p5/roof-trim")?.faces.length ?? 0) > 20, "near detail emits atrium rafters and hip trim");
  const cutPoet = pompeiiHouseMesh(poet, true, undefined, { wallCap: CUTAWAY_WALL_CAP });
  assert.equal(cutPoet.owners.get("r6-i8-p5/roof-trim")?.faces.length ?? 0, 0, "cutaway omits overhead rafters");

  // Surveyed non-curated plots carry pre-baked roles, doors, and planKind to avoid load-time inference.
  const rows = Object.values(rawPlots as unknown as Record<string, HousePlotRow>);
  const surveyedRows = rows.filter((r) => Object.keys(r.spaces ?? {}).length > 0 && !POMPEII_SPECIAL_USES[r.id]);
  const preBaked = surveyedRows.filter((r) => typeof r.u === "string" && Array.isArray(r.d) && typeof r.k === "string");
  assert.ok(surveyedRows.length >= 990, `expected >= 990 surveyed plots, got ${surveyedRows.length}`);
  assert.equal(preBaked.length, surveyedRows.length, `all ${surveyedRows.length} surveyed plots must carry pre-baked u/d/k`);
});
