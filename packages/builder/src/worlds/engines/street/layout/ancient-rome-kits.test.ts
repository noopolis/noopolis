// Unit tests for generic ancient classical kits: statues, vaulted basilica/auditoria, multi-storey insulae, workshops.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { citySolids, type PlaceFrame } from "../../../shared/layout/index.ts";
import {
  ancientQuadriga, egyptianObelisk, egyptianSphinx, enthronedStatue, equestrianStatue, recliningRiverGod, standingStatue,
} from "./ancient-statue-kit.ts";
import { ancientAuditoriumComplex, ancientVaultedBasilica, basilicaHallFixtures } from "./ancient-basilica-kit.ts";
import { drawAncientInsula, insulaInteriorFixtures } from "./ancient-insula-kit.ts";
import {
  drawChariotStables, drawFullonicaWorkshop, drawHorreaWarehouse, drawMarbleYard, workshopInteriorFixtures,
} from "./ancient-workshop-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { ROME_MARBLE_LOOK } from "./skin-rome-landmarks.ts";

const mockMap = {
  city: "test", hasTerrain: false, groundOffset: () => 0, maxGroundOffset: 0,
} as unknown as CityMap;

function mockBuilding(w: number, d: number, top: number, courtyard = false): MapBuilding {
  const outer: [number, number][] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  const rings = courtyard
    ? [outer, [[-w / 4, -d / 4], [-w / 4, d / 4], [w / 4, d / 4], [w / 4, -d / 4]] as [number, number][]]
    : [outer];
  return {
    index: 0, rings, centre: [0, 0], box: [-w / 2, w / 2, -d / 2, d / 2],
    use: "civic", roof: "flat", base: 0, top, year: 320,
  };
}

const mockFrame: PlaceFrame = {
  x: 0, z: 0, yaw: 0,
  rings: [[[-5, -4], [5, -4], [5, 4], [-5, 4]]],
  levels: [0, 2, 3.5, 5, 6.5],
  layout: { scale: 1 / 2.4, room: [4, 4], rows: 2, hall: [-3, 3], hallRun: [-4.5, 4.5], stairX: -3.5 },
};

describe("generic ancient sculpture, basilica, insula and workshop kits", () => {
  it("builds every classical statue archetype with positive height and bounded vertices", () => {
    const m = citySolids();
    assert.ok(standingStatue(m, { at: [0, 0], y: 0, yaw: 0, heightM: 3.5, pose: "armed", attribute: "spear-shield", headgear: "helmet", body: "#f0eae0", drapery: "#d9a73e", accent: "#d9a73e", pedestalH: 1.2 }) > 1.8);
    assert.ok(enthronedStatue(m, { at: [3, 0], y: 0, yaw: 0, heightM: 4.0, body: "#f0eae0", throne: "#d6cab2", accent: "#d9a73e", headgear: "modius", pedestalH: 1.0 }) > 1.5);
    assert.ok(recliningRiverGod(m, [6, 0], 0, 0, 3.1, "#f0eae0", "#5a8e8c", "#d9a73e") > 0.7);
    assert.ok(equestrianStatue(m, [9, 0], 0, 0, 1.0, "#5a624f", "#f0eae0") > 1.4);
    assert.ok(egyptianSphinx(m, [12, 0], 0, 0, 2.2, "#4a5248", "#d6cab2") > 0.6);
    assert.ok(egyptianObelisk(m, [15, 0], 0, 0, 21.8, "#a97b6d", "#dfd4be", "#d9a73e", true) > 10);
    assert.ok(ancientQuadriga(m, [18, 0], 0, 0, 1.0, "#d9a73e") > 1.0);
    assert.ok(m.vertexCount > 400 && m.vertexCount < 15_000, `statue kit vertex count ${m.vertexCount}`);
  });

  it("builds vaulted basilicas, stepped auditoria and law-court interior fixtures", () => {
    const m1 = citySolids();
    const top1 = ancientVaultedBasilica(m1, mockMap, mockBuilding(18, 8, 10), ROME_MARBLE_LOOK, {
      apseStatue: { body: "#f0eae0", accent: "#d9a73e", attribute: "trident" },
    });
    assert.ok(top1 > 8 && m1.vertexCount > 200);
    const m2 = citySolids();
    const top2 = ancientAuditoriumComplex(m2, mockMap, mockBuilding(20, 12, 8), ROME_MARBLE_LOOK, 3);
    assert.ok(top2 > 5 && m2.vertexCount > 200);
    const law = basilicaHallFixtures(mockFrame, ROME_MARBLE_LOOK, { statue: true });
    assert.ok(law[0]!.faces.length > 60 && law[0]!.labels!.length >= 2);
  });

  it("builds multi-storey insulae with street tabernae, maeniana and multi-floor cutaway fixtures", () => {
    const m = citySolids();
    const top = drawAncientInsula(m, mockMap, mockBuilding(9, 7, 8), ROME_MARBLE_LOOK, { storeys: 5, portico: true, flatRoof: true });
    assert.ok(top > 7 && m.vertexCount > 400);
    const floors = insulaInteriorFixtures(mockFrame, ROME_MARBLE_LOOK, 4);
    assert.equal(floors.length, 4);
    assert.ok(floors.every((fl) => fl.faces.length > 10));
    assert.ok(floors[0]!.labels!.some((l) => l.name.includes("Taberna")));
    assert.ok(floors[1]!.labels!.some((l) => l.name.includes("Piano Nobile")));
  });

  it("builds fullonica, marble yard, horrea, chariot stables and workshop cutaway fixtures", () => {
    for (const [name, fn] of [
      ["fullonica", () => { const m = citySolids(); return [drawFullonicaWorkshop(m, mockMap, mockBuilding(10, 8, 5), ROME_MARBLE_LOOK), m.vertexCount] as const; }],
      ["marble-yard", () => { const m = citySolids(); return [drawMarbleYard(m, mockMap, mockBuilding(28, 18, 4), ROME_MARBLE_LOOK), m.vertexCount] as const; }],
      ["horrea", () => { const m = citySolids(); return [drawHorreaWarehouse(m, mockMap, mockBuilding(18, 14, 7), ROME_MARBLE_LOOK, true), m.vertexCount] as const; }],
      ["stables", () => { const m = citySolids(); return [drawChariotStables(m, mockMap, mockBuilding(24, 20, 5), ROME_MARBLE_LOOK), m.vertexCount] as const; }],
    ] as const) {
      const [top, verts] = fn();
      assert.ok(top > 2 && verts > 150, `${name}: top=${top}, verts=${verts}`);
    }
    for (const kind of ["fullonica", "marble-yard", "horrea", "craft", "stables"] as const) {
      const fx = workshopInteriorFixtures(mockFrame, ROME_MARBLE_LOOK, kind);
      assert.ok(fx[0]!.faces.length > 12, `fixtures for ${kind}`);
    }
  });
});
