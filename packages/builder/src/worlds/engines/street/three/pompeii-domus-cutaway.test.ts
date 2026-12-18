// End-to-end cutaway guards for Pompeii domus: House of the Faun plan wiring, zero wall residual between
// exterior and cutaway, House of the Ceii map-visit cutaway, and zero modern props in domus cutaway fittings.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { cutawayBuilder } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { housePoint, pompeiiHouseMesh } from "../layout/pompeii-house-kit.ts";
import { CUTAWAY_WALL_CAP } from "../layout/pompeii-house-cutaway.ts";
import { pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { drawnScene } from "./street-drawing.ts";

const BANNED_MODERN = /\b(sofa|tv|television|fridge|refrigerator|toilet|bathtub|shower|desk|till|kiosk|pew|living room|bathroom|bedroom|kitchen)\b/i;

function nearestDist(p: readonly number[], pts: readonly (readonly number[])[]): number {
  let best = Infinity;
  for (const q of pts) {
    const d = Math.hypot((p[0] ?? 0) - (q[0] ?? 0), (p[1] ?? 0) - (q[1] ?? 0), (p[2] ?? 0) - (q[2] ?? 0));
    if (d < best) best = d;
  }
  return best;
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

    // Measure wall residual between cutaway interior faces and canonical pompeiiHouseMesh world coordinates.
    const mapB = map.buildings.find((b) => pompeiiHouse(b)?.id === plotId)!;
    const plan = pompeiiHouse(mapB)!;
    const refMesh = pompeiiHouseMesh(plan, true, undefined, { wallCap: CUTAWAY_WALL_CAP });
    const refFloorPts = [...refMesh.owners.entries()]
      .filter(([k]) => k.includes("/wall/"))
      .flatMap(([, o]) => o.faces.slice(0, 2).map((f) => housePoint(plan, mapB.base, f.points[0]!)));
    const cutPts = section.mesh.faces.flatMap((f) => f.points);
    let maxResidualM = 0;
    for (const rp of refFloorPts.slice(0, 60)) {
      const residual = nearestDist(rp, cutPts) * CITY_UNIT;
      if (residual > maxResidualM) maxResidualM = residual;
    }
    assert.ok(maxResidualM <= 0.01, `${placeId} cutaway wall residual ${maxResidualM.toFixed(4)} m <= 0.01 m`);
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
  const ceiiRef = pompeiiHouseMesh(ceiiPlan, true, undefined, { wallCap: CUTAWAY_WALL_CAP });
  const ceiiRefPts = [...ceiiRef.owners.entries()]
    .filter(([k]) => k.includes("/wall/"))
    .flatMap(([, o]) => o.faces.slice(0, 2).map((f) => housePoint(ceiiPlan, ceiiMapB.base, f.points[0]!)));
  const ceiiCutPts = visitCut.mesh.faces.flatMap((f) => f.points);
  let ceiiResidualM = 0;
  for (const rp of ceiiRefPts) {
    const d = nearestDist(rp, ceiiCutPts) * CITY_UNIT;
    if (d > ceiiResidualM) ceiiResidualM = d;
  }
  assert.ok(ceiiResidualM <= 0.01, `House of the Ceii cutaway wall residual ${ceiiResidualM.toFixed(4)} m <= 0.01 m`);
});
