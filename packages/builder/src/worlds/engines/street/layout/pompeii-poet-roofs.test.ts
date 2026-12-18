// Regression guards for House of the Tragic Poet and Pompeii house roofs (defects 5a, 5b, 5c):
// non-overlapping peristyle column courses, non-overlapping tuff entrance steps leaving the sidewalk clear,
// and valley-seam-free courtyard roofs across all 468 Pompeii houses.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, ringArea } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { nearestOnRing } from "./city-map-plane.ts";
import { courtOpening, rectangle } from "./ancient-house-plan.ts";
import { entranceSteps } from "./ancient-house-relief.ts";
import { houseFinishes } from "./pompeii-house-finishes.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";

const map = cityMap("pompeii");

test("House of the Tragic Poet peristyle columns stack red and ivory courses with zero vertical overlap", () => {
  const building = map.buildings.find((b) => pompeiiHouse(b)?.special === "poet");
  assert.ok(building, "Tragic Poet building found");
  const poet = pompeiiHouse(building)!;
  const mesh = pompeiiHouseMesh(poet, true);
  const court = mesh.owners.get(poet.id + "/10/court");
  assert.ok(court && court.faces.length > 100, "peristyle court geometry built");
  const red = court.faces.filter((f) => f.paint.rgb[0] > 0.45 && f.paint.rgb[1] < 0.3);
  const ivoryShaft = court.faces.filter(
    (f) => f.paint.rgb[0] > 0.6 && f.paint.rgb[1] > 0.55 && f.points.length === 4 && Math.abs(f.points[0]![1]! - f.points[2]![1]!) > 0.5,
  );
  assert.ok(red.length >= 96 && ivoryShaft.length >= 96, "both red and ivory 16-sided courses present");
  for (const r of red) {
    const ry0 = Math.min(...r.points.map((p) => p[1]!)), ry1 = Math.max(...r.points.map((p) => p[1]!));
    const rx = r.points[0]![0]!, rz = r.points[0]![2]!;
    for (const iv of ivoryShaft) {
      const iy0 = Math.min(...iv.points.map((p) => p[1]!)), iy1 = Math.max(...iv.points.map((p) => p[1]!));
      if (Math.min(ry1, iy1) - Math.max(ry0, iy0) <= 1e-3) continue;
      const dist = Math.hypot(rx - iv.points[0]![0]!, rz - iv.points[0]![2]!);
      assert.ok(dist > 0.5, `overlapping red [${ry0.toFixed(2)}..${ry1.toFixed(2)}] and ivory [${iy0.toFixed(2)}..${iy1.toFixed(2)}] shaft at dist=${dist.toFixed(2)}`);
    }
  }
});

test("House of the Tragic Poet entrance steps use tuff only, stack cleanly and leave the sidewalk clear", () => {
  const building = map.buildings.find((b) => pompeiiHouse(b)?.special === "poet")!;
  const poet = pompeiiHouse(building)!;
  const m = citySolids();
  m.finishes = houseFinishes;
  entranceSteps(m, poet, (x, z) => {
    const [wx, wz] = poet.world(x, z);
    return (building.base + poet.sill - map.groundOffset(wx, wz)) * CITY_UNIT;
  });
  assert.ok(m.faces.length > 0, "entrance steps generated");
  const incertum = m.faces.filter((f) => f.paint.finish === "incertum");
  assert.equal(incertum.length, 0, "steps must not use opus incertum rubble finish");

  // Verify projection from each Via delle Terme street doorway stays <= 0.80 m (leaving > 0.8 m of sidewalk).
  for (const [from, id, x, z] of poet.doors) {
    if (from !== "street") continue;
    const owner = m.owners.get(poet.id + "/" + id + "/steps");
    assert.ok(owner, "steps generated for door " + id);
    const { at, normal: [u, v] } = nearestOnRing([x, z], poet.plot);
    let maxOut = 0, minOut = Infinity;
    for (const face of owner.faces) {
      for (const [px, , pz] of face.points) {
        const out = (px! - at[0]) * u + (pz! - at[1]) * v;
        if (out > maxOut) maxOut = out;
        if (out < minOut) minOut = out;
      }
    }
    assert.ok(minOut >= -1e-4, `door ${id} steps stay clear of wall plane (minOut=${minOut.toFixed(4)})`);
    assert.ok(maxOut <= 0.80, `door ${id} steps stay within 0.80 m of wall (maxOut=${maxOut.toFixed(3)})`);
  }
});

test("Pompeii courtyard house roofs have uniform flat decks, safe ceiling clearance and non-crossing multi-hole triangulation", () => {
  let checked = 0;
  for (const b of map.buildings) {
    const h = pompeiiHouse(b);
    if (!h) continue;
    const courts = h.rooms.flatMap((r) => {
      if (r.use !== "atrium" && r.use !== "peristyle") return [];
      const opening = h.courts?.[r.id] ?? courtOpening(r);
      return opening ? [rectangle(opening)] : [];
    });
    if (!courts.length) continue;
    checked++;
    const mesh = pompeiiHouseMesh(h, false);
    const roof = mesh.owners.get(h.id + "/roof");
    assert.ok(roof, h.id + " roof exists");
    const topTris = roof.faces.filter((f) => f.points.length === 3 && Math.abs(f.points[0]![1]! - (h.height + 0.38)) < 1e-3);
    const woodTris = roof.faces.filter((f) => f.points.length === 3 && Math.abs(f.points[0]![1]! - h.height) < 1e-3);
    assert.ok(topTris.length > 0 && woodTris.length === topTris.length, h.id + " paired roof and ceiling triangles");
    for (const f of topTris) {
      for (const p of f.points) {
        assert.ok(Math.abs(p[1]! - (h.height + 0.38)) < 1e-4, h.id + " flat roof deck avoids diagonal valley seams");
      }
    }
    const expected = Math.abs(ringArea(h.plot)) - courts.reduce((s, r) => s + Math.abs(ringArea(r)), 0);
    const actual = topTris.reduce((s, f) => s + Math.abs(ringArea(f.points.map((p) => [p[0]!, p[2]!]))), 0);
    assert.ok(Math.abs(actual - expected) < 0.5, `${h.id} roof area matches plot minus courts (${actual.toFixed(1)} vs ${expected.toFixed(1)})`);
  }
  assert.ok(checked >= 80, `checked ${checked} courtyarded Pompeii houses`);
});
