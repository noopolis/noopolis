// End-to-end cutaway guards for Pompeii domus: House of the Faun plan wiring, zero wall residual between
// exterior and cutaway, House of the Ceii map-visit cutaway, and zero modern props in domus cutaway fittings.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { streetLocator } from "../../../shared/layout/index.ts";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { housePoint, pompeiiHouseMesh } from "../layout/pompeii-house-kit.ts";
import { CUTAWAY_WALL_CAP } from "../layout/pompeii-house-cutaway.ts";
import { pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { drawnScene } from "./street-drawing.ts";

const BANNED_MODERN = /\b(sofa|tv|television|fridge|refrigerator|toilet|bathtub|shower|desk|till|kiosk|pew|living room|bathroom|bedroom|kitchen)\b/i;
const benchmarks = process.env.NOOPOLIS_BENCHMARKS === "1";

function nearestXZ(p: readonly number[], pts: readonly (readonly number[])[]): number {
  let best = Infinity;
  for (const q of pts) {
    const d = Math.hypot((p[0] ?? 0) - (q[0] ?? 0), (p[2] ?? 0) - (q[2] ?? 0));
    if (d < best) best = d;
  }
  return best;
}

function exteriorWallBasePts(plan: ReturnType<typeof pompeiiHouse> & object, base: number): [number, number, number][] {
  const ext = pompeiiHouseMesh(plan, false);
  const out: [number, number, number][] = [];
  for (const [k, o] of ext.owners) {
    if (!k.includes("/wall/")) continue;
    for (const f of o.faces) {
      for (const p of f.points) {
        if (Math.abs((p[1] ?? 0) - 0.05) < 0.06) out.push(housePoint(plan, base, p));
      }
    }
  }
  return out;
}

test("cutaways for Tragic Poet, House of the Faun, and House of the Ceii match their real walls with zero modern props", () => {
  const map = cityMap("pompeii");
  const scene = drawnScene(cityMapScene(pompeiiSociety(), false, false));
  const cut = cutawayBuilder(scene.mesh);

  // 1. Society-placed Tragic Poet & House of the Faun both carry replacesFloor domus cutaways.
  for (const [placeId, plotId] of [["vi-8-5-tragic-poet", "r6-i8-p5"], ["house-of-the-faun", "r6-i12-p2"]] as const) {
    const place = scene.buildings.get(placeId);
    assert.ok(place?.frame, `${placeId} has PlaceFrame`);
    assert.equal(place.frame.fixtures?.[0]?.replacesFloor, true, `${placeId} uses real domus cutaway`);
    const section = cut(place, 0, 1, 0);
    assert.ok(section, `${placeId} cutaway builds`);
    assert.equal((section.inside.fixtures ?? []).length, 0, `${placeId} cutaway contains zero modern kit fixtures`);
    assert.equal(section.contours.filter((c) => !c.exterior).length, 0, `${placeId} cutaway has zero generic partition grids`);
    for (const label of section.inside.labels) {
      assert.equal(BANNED_MODERN.test(label.name), false, `${placeId} label "${label.name}" is Roman, not modern`);
    }

    // Compare cutaway walls directly against both the canonical exterior shell (detail=false) and full interior (detail=true).
    const mapB = map.buildings.find((b) => pompeiiHouse(b)?.id === plotId)!;
    const plan = pompeiiHouse(mapB)!;
    const extPts = exteriorWallBasePts(plan, mapB.base);
    assert.ok(extPts.length > 0, `${placeId} exterior wall points found`);
    const liveMesh = pompeiiHouseMesh(plan, true);
    const liveFloorPts = [...liveMesh.owners.entries()]
      .filter(([k]) => k.includes("/wall/"))
      .flatMap(([, o]) => o.faces.slice(0, 2).map((f) => housePoint(plan, mapB.base, f.points[0]!)));
    const cutPts = section.mesh.faces.flatMap((f) => f.points);
    let maxExtResidualM = 0;
    for (const ep of extPts) {
      const residual = nearestXZ(ep, cutPts) * CITY_UNIT;
      if (residual > maxExtResidualM) maxExtResidualM = residual;
    }
    let maxLiveResidualM = 0;
    for (const rp of liveFloorPts.slice(0, 60)) {
      const residual = nearestXZ(rp, cutPts) * CITY_UNIT;
      if (residual > maxLiveResidualM) maxLiveResidualM = residual;
    }
    assert.ok(maxExtResidualM <= 0.01, `${placeId} exterior-vs-cutaway wall residual ${maxExtResidualM.toFixed(4)} m <= 0.01 m`);
    assert.ok(maxLiveResidualM <= 0.01, `${placeId} live-vs-cutaway wall residual ${maxLiveResidualM.toFixed(4)} m <= 0.01 m`);
    const cappedMesh = pompeiiHouseMesh(plan, true, undefined, { wallCap: CUTAWAY_WALL_CAP });
    const maxCapY = Math.max(...cappedMesh.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
    assert.ok(maxCapY <= CUTAWAY_WALL_CAP + 0.05, `${placeId} cutaway wallCap capped at ${CUTAWAY_WALL_CAP} m`);
    assert.equal(cappedMesh.owners.get(`${plotId}/roof-trim`)?.faces.length ?? 0, 0, `${placeId} cutaway omits rafters`);
    assert.ok((liveMesh.owners.get(`${plotId}/roof-trim`)?.faces.length ?? 0) > 0, `${placeId} live interior keeps rafters`);
  }

  // Verify House of the Faun landmark plan is wired with its curated Roman labels.
  const faunLabels = scene.buildings.get("house-of-the-faun")!.frame!.fixtures![0]!.labels.map((l) => l.name);
  for (const want of ["Fauces (HAVE Threshold)", "Tuscan Atrium & Bronze Faun", "Tetrastyle Atrium", "Alexander Mosaic Exedra", "Great Doric Peristylium"]) {
    assert.ok(faunLabels.includes(want), `House of the Faun cutaway includes label "${want}"`);
  }

  // 2. Map-visit House of the Ceii (I.6.15, r1-i6-p15) opens with real domus cutaway and zero modern props.
  const ceiiMapB = map.buildings.find((b) => pompeiiHouse(b)?.id === "r1-i6-p15")!;
  const ceiiVisit = scene.visits?.open(`map/${ceiiMapB.index}`);
  assert.ok(ceiiVisit, "House of the Ceii map visit opens");
  assert.equal(ceiiVisit.building.frame?.fixtures?.[0]?.replacesFloor, true, "House of the Ceii uses real domus cutaway");
  const visitCut = cutawayBuilder({ owners: { get: (id) => ceiiVisit.shell.owners.get(id) } })(ceiiVisit.building, 0, 1, 0);
  assert.ok(visitCut, "House of the Ceii cutaway builds");
  assert.equal((visitCut.inside.fixtures ?? []).length, 0, "House of the Ceii cutaway has zero modern GLB fixtures");
  for (const label of visitCut.inside.labels) {
    assert.equal(BANNED_MODERN.test(label.name), false, `Ceii label "${label.name}" is Roman, not modern`);
  }
  const ceiiPlan = pompeiiHouse(ceiiMapB)!;
  const ceiiExtPts = exteriorWallBasePts(ceiiPlan, ceiiMapB.base);
  const ceiiLive = pompeiiHouseMesh(ceiiPlan, true);
  const ceiiLivePts = [...ceiiLive.owners.entries()]
    .filter(([k]) => k.includes("/wall/"))
    .flatMap(([, o]) => o.faces.slice(0, 2).map((f) => housePoint(ceiiPlan, ceiiMapB.base, f.points[0]!)));
  const ceiiCutPts = visitCut.mesh.faces.flatMap((f) => f.points);
  let ceiiExtResidualM = 0;
  for (const ep of ceiiExtPts) {
    const d = nearestXZ(ep, ceiiCutPts) * CITY_UNIT;
    if (d > ceiiExtResidualM) ceiiExtResidualM = d;
  }
  let ceiiLiveResidualM = 0;
  for (const rp of ceiiLivePts) {
    const d = nearestXZ(rp, ceiiCutPts) * CITY_UNIT;
    if (d > ceiiLiveResidualM) ceiiLiveResidualM = d;
  }
  assert.ok(ceiiExtResidualM <= 0.01, `House of the Ceii exterior-vs-cutaway residual ${ceiiExtResidualM.toFixed(4)} m <= 0.01 m`);
  assert.ok(ceiiLiveResidualM <= 0.01, `House of the Ceii live-vs-cutaway residual ${ceiiLiveResidualM.toFixed(4)} m <= 0.01 m`);
});

test("Pompeii startup keeps domus cutaway geometry lazy with no room explosion or prepare long task", () => {
  const project = pompeiiSociety();
  const city = cityMapScene(project);
  const seen = new Set<string>();
  for (const place of city.places.values()) {
    const b = place.building;
    if (seen.has(b.id) || !b.frame) continue;
    seen.add(b.id);
    const custom = b.frame.fixtures?.[0];
    if (!custom?.replacesFloor) continue;
    assert.equal(b.plan.floors.length, 1, `${b.id} domus cutaway stays single-storey`);
    assert.ok((b.plan.floors[0]?.length ?? 0) <= 25, `${b.id} avoids room explosion (${b.plan.floors[0]?.length ?? 0})`);
    assert.equal(custom.faces.length, 0, `${b.id} defers cutaway faces until cutaway opens`);
    assert.ok(typeof custom.cutawayFaces === "function", `${b.id} exposes lazy cutawayFaces builder`);
  }
  const loc = streetLocator(city, project, (id) => ({ site: city.places.get(id) }), false);
  const steps = loc.prepare();
  let stepCount = 0;
  let maxStepMs = 0;
  for (;;) {
    const t0 = benchmarks ? performance.now() : 0;
    const res = steps.next();
    if (benchmarks) {
      const dt = performance.now() - t0;
      if (dt > maxStepMs) maxStepMs = dt;
    }
    stepCount++;
    if (res.done) break;
  }
  assert.ok(stepCount > 0, "streetLocator.prepare() completes incrementally");
  if (benchmarks) {
    assert.ok(maxStepMs < 35, `streetLocator.prepare() max step ${maxStepMs.toFixed(1)} ms < 35 ms`);
  }
});
