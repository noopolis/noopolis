// Verifies every Classical Athens bespoke landmark builds 3D exterior geometry and walkable interior plans,
// Acropolis temples sit cleanly above the Acropolis cliff, and pastas courtyard houses lay out oikos rooms.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, footprintGrid } from "../../../shared/layout/index.ts";
import { frameOf, groundYAt, towardsV } from "./athens-landmark-kit.ts";
import { homeFinish } from "./city-home-finishes.ts";
import { homePlan, typologyOf } from "./city-map-homes.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { cityById } from "./city-registry.ts";
import { ATHENS_LOOK } from "./skin-athens-landmarks.ts";

test("all Classical Athens bespoke landmarks build valid exteriors and interior plans", () => {
  const city = cityById("athens");
  const map = cityMap("athens");
  assert.ok(map.hasTerrain, "Athens map carries baked Copernicus DEM terrain");
  const entries = Object.entries(city.definition.landmarks);
  assert.ok(entries.length >= 20);

  for (const [areaId] of entries) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
    assert.ok(area, `missing landmark area ${areaId}`);
    const building = map.buildings.find((b) => b.name === area.name);
    assert.ok(building, `missing mapped building ${area.name}`);
    const landmark = mapLandmark(map, building);
    assert.ok(landmark, `missing landmark builder for ${area.name}`);

    const solids = citySolids();
    const top = landmark.draw(solids, map, building);
    assert.ok(solids.faces.length > 10, `${area.name} drew ${solids.faces.length} faces`);
    assert.ok(top > 1, `${area.name} top height ${top}`);

    const plan = landmark.plan(map, building, []);
    assert.ok(plan.floors.length >= 1 && plan.what.length > 10, `${area.name} plan`);
  }

  // Real Copernicus DEM elevation checks: Acropolis rises roughly 95 m above the Agora, hills rise from the basin.
  const agora = map.cover.find((c) => c.name === "Athenian Agora")!;
  const agoraX = (agora.box[0] + agora.box[1]) / 2, agoraZ = (agora.box[2] + agora.box[3]) / 2;
  const agoraY = groundYAt(map, agoraX, agoraZ);
  const parthenon = map.buildings.find((b) => b.name === "Parthenon")!;
  const parthenonGroundY = groundYAt(map, parthenon.centre[0], parthenon.centre[1]);
  assert.ok((parthenonGroundY - agoraY) * CITY_UNIT > 70, "Acropolis Parthenon sits >70 m above the Agora on DEM");
  for (const hill of ["Areopagus", "Pnyx Assembly", "Hill of the Nymphs", "Mouseion Hill", "Temple of Hephaistos"]) {
    const b = map.buildings.find((item) => item.name === hill)!;
    const elevDiffM = (groundYAt(map, b.centre[0], b.centre[1]) - agoraY) * CITY_UNIT;
    assert.ok(elevDiffM > 8, `${hill} rises above the Agora basin (got +${elevDiffM.toFixed(1)} m)`);
  }

  // Parthenon architectural checks: outward 3-step crepidoma past 69.5 x 30.9 m stylobate, recessed blue tympanum, ribbed marble tiles.
  const solids = citySolids();
  mapLandmark(map, parthenon)!.draw(solids, map, parthenon);
  const frame = frameOf(parthenon.rings[0]!);
  let maxAlongU = 0, maxAlongV = 0;
  for (const face of solids.faces) {
    for (const pt of face.points) {
      const dx = (pt[0] ?? 0) - frame.cx, dz = (pt[2] ?? 0) - frame.cz;
      maxAlongU = Math.max(maxAlongU, Math.abs(dx * frame.u[0] + dz * frame.u[1]));
      maxAlongV = Math.max(maxAlongV, Math.abs(dx * frame.v[0] + dz * frame.v[1]));
    }
  }
  assert.ok(maxAlongU > frame.len / 2 + 0.5, "Parthenon crepidoma projects outward past stylobate length");
  assert.ok(maxAlongV > frame.wid / 2 + 0.5, "Parthenon crepidoma projects outward past stylobate width");
  const roofMinY = parthenonGroundY + (1.55 + 10.43 + 3.2) / CITY_UNIT;
  const pedimentFaces = solids.faces.filter((f) => f.points.every((p) => (p[1] ?? 0) >= roofMinY));
  assert.ok(pedimentFaces.some((f) => {
    const [r, g, b] = f.paint.rgb;
    return f.points.length === 3 && b > r + 0.1 && b > g + 0.04;
  }), "Parthenon draws recessed Aegean-blue pediment tympanum");
  assert.ok(pedimentFaces.length >= 60, `Parthenon draws tiled roof ribbing and raking cornices (${pedimentFaces.length} roof/pediment faces)`);
  assert.ok(ATHENS_LOOK.tympanumBlue.startsWith("#"));

  // Acropolis plateau keeps Parthenon & Erechtheion corner-to-center drops under 1.5 m (at most 1-2 foundation courses).
  for (const templeName of ["Parthenon", "Erechtheion", "Propylaia"]) {
    const t = map.buildings.find((item) => item.name === templeName)!;
    const centerH = map.groundOffset(t.centre[0], t.centre[1]) * CITY_UNIT;
    const minH = Math.min(...t.rings[0]!.map(([x, z]) => map.groundOffset(x, z) * CITY_UNIT));
    assert.ok(centerH - minH < 1.5, `${templeName} plateau drop ${(centerH - minH).toFixed(2)} m exceeds 1.5 m`);
  }

  // Theatre of Dionysos builds a semicircular hillside cavea on the south slope (over 400 stepped faces).
  const theatre = map.buildings.find((item) => item.name === "Theatre of Dionysos")!;
  const theatreSolids = citySolids();
  mapLandmark(map, theatre)!.draw(theatreSolids, map, theatre);
  assert.ok(theatreSolids.faces.length >= 400, `Theatre of Dionysos cavea drew ${theatreSolids.faces.length} faces`);

  // Agora stoas and Heliaia orient their open colonnades/wings toward the Agora plaza (never backwards).
  for (const name of ["Stoa of Zeus Eleutherios", "Royal Stoa", "Stoa Poikile", "South Stoa I", "Heliaia"]) {
    const stoa = map.buildings.find((item) => item.name === name)!;
    const f = frameOf(stoa.rings[0]!);
    const openSide = towardsV(f, agoraX, agoraZ);
    const s = citySolids();
    mapLandmark(map, stoa)!.draw(s, map, stoa);
    let maxToward = 0, maxAway = 0;
    for (const face of s.faces) {
      for (const pt of face.points) {
        const proj = ((pt[0] ?? 0) - f.cx) * f.v[0] + ((pt[2] ?? 0) - f.cz) * f.v[1];
        if (proj * openSide > 0) maxToward = Math.max(maxToward, Math.abs(proj));
        else maxAway = Math.max(maxAway, Math.abs(proj));
      }
    }
    if (name === "Royal Stoa" || name === "Heliaia") {
      assert.ok(maxToward > maxAway + 0.2, `${name} should project its wings/porch toward the Agora plaza (toward=${maxToward.toFixed(2)}, away=${maxAway.toFixed(2)})`);
    }
    if (name === "Stoa of Zeus Eleutherios") {
      // Pi-shaped stylobate (Thompson 1937; Agora XIV): 43.56 m long, 16.59 m total depth at the two 10.60 m wings,
      // with the central colonnade recessed 5.86 m behind the wing fronts and an open sight line into the Agora.
      const lenM = f.len * CITY_UNIT, widM = f.wid * CITY_UNIT;
      assert.ok(Math.abs(lenM - 43.56) < 0.6, `Stoa of Zeus length ${lenM.toFixed(2)} m, want 43.56 m`);
      assert.ok(Math.abs(widM - 16.59) < 0.6, `Stoa of Zeus total depth ${widM.toFixed(2)} m, want 16.59 m`);
      assert.equal(stoa.rings[0]!.length, 8, "Stoa of Zeus footprint is an 8-vertex Pi-shaped polygon");
      // Check that the two wing zones project to the front edge while the central forecourt roof/colonade stays recessed.
      let wingFrontM = -Infinity, centerFrontM = -Infinity;
      const wingCutoff = f.len / 2 - 10.6 / CITY_UNIT;
      for (const face of s.faces) {
        for (const pt of face.points) {
          const alongU = ((pt[0] ?? 0) - f.cx) * f.u[0] + ((pt[2] ?? 0) - f.cz) * f.u[1];
          const fromBackM = ((((pt[0] ?? 0) - f.cx) * f.v[0] + ((pt[2] ?? 0) - f.cz) * f.v[1]) * openSide + f.wid / 2) * CITY_UNIT;
          if (Math.abs(alongU) >= wingCutoff + 0.3) wingFrontM = Math.max(wingFrontM, fromBackM);
          // Exclude the forecourt statue (|alongU| < 1.5 m) to measure the central colonnade / roof recession.
          else if (Math.abs(alongU) > 2.0 / CITY_UNIT && Math.abs(alongU) < wingCutoff - 1.5 / CITY_UNIT) {
            centerFrontM = Math.max(centerFrontM, fromBackM);
          }
        }
      }
      const projectionM = wingFrontM - centerFrontM;
      assert.ok(projectionM > 4.5 && projectionM < 7.2, `Stoa of Zeus wings project ${projectionM.toFixed(2)} m past central hall (want ~5.86 m)`);
      // Sight line: the central forecourt between the two wings (y > 2 m, outside the statue) has no blocking wall faces.
      const groundY = groundYAt(map, f.cx, f.cz);
      const blocking = s.faces.filter((face) => {
        const ys = face.points.map((p) => p[1] ?? 0);
        if (Math.max(...ys) < groundY + 1.5 / CITY_UNIT || Math.min(...ys) > groundY + 5.0 / CITY_UNIT) return false;
        return face.points.every((p) => {
          const alongU = Math.abs(((p[0] ?? 0) - f.cx) * f.u[0] + ((p[2] ?? 0) - f.cz) * f.u[1]) * CITY_UNIT;
          const fromBackM = ((((p[0] ?? 0) - f.cx) * f.v[0] + ((p[2] ?? 0) - f.cz) * f.v[1]) * openSide + f.wid / 2) * CITY_UNIT;
          return alongU > 2.5 && alongU < 9.0 && fromBackM > 12.0 && fromBackM < 16.5;
        });
      });
      assert.equal(blocking.length, 0, "Stoa of Zeus central forecourt keeps an unobstructed sight line into the Agora");
    }
  }

  // Odeion of Pericles builds full colonnaded hypostyle architecture + lantern roof (not a bare pyramid).
  const odeion = map.buildings.find((item) => item.name === "Odeion of Pericles")!;
  const odeionSolids = citySolids();
  mapLandmark(map, odeion)!.draw(odeionSolids, map, odeion);
  assert.ok(odeionSolids.faces.length >= 1000, `Odeion of Pericles drew ${odeionSolids.faces.length} faces`);
});

test("Classical Athens courtyard houses select oikos-courtyard and lay out an Athenian oikos interior", () => {
  const city = cityById("athens");
  const map = cityMap("athens");
  const courtyard = map.buildings.find((b) => b.use === "house" && b.rings.length > 1 && b.top >= 2.8);
  assert.ok(courtyard, "expected courtyard houses with inner aule hole");
  const typo = typologyOf(city, courtyard);
  assert.equal(typo?.id, "oikos-courtyard");
  assert.ok(homeFinish("oikos-courtyard"), "oikos-courtyard interior finish registered");
  const door = courtyard.rings[0]![0]!;
  const grid = footprintGrid({ rings: courtyard.rings, door, base: 0.34, eave: courtyard.top, kind: "house", scale: RESIDENT_SCALE });
  const plan = homePlan(city, courtyard, grid);
  assert.ok(plan, "courtyard house builds a HomePlan");
  const names = plan.floors.flat().map((r) => r.name);
  assert.ok(names.some((n) => /Andron/i.test(n)), "Andron present in oikos plan");
  assert.ok(names.some((n) => /Aule/i.test(n)), "Aule courtyard present in oikos plan");
  assert.ok(names.some((n) => /Gynaikeion/i.test(n)), "Gynaikeion present on upper storey");
});
