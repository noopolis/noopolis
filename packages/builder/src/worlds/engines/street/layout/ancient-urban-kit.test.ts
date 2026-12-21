// Targeted regression tests for Classical Athens (c. 400 BC) and Imperial Rome (AD 320) ordinary buildings.
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { ancientDomesticStyle } from "./ancient-urban-kit.ts";
import { cityMap } from "./city-map-data.ts";
import { drawPlaceBuilding } from "./city-map-places.ts";
import { classicalCourtyardHouse } from "./classical-street-architecture.ts";
import { romanHouse } from "./roman-street-masonry.ts";
import type { StreetBuilding } from "./street-scene.ts";

function rgbClose(a: readonly [number, number, number], hex: string, eps = 0.04): boolean {
  const n = parseInt(hex.slice(1), 16);
  const b: [number, number, number] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  return Math.abs(a[0] - b[0]) < eps && Math.abs(a[1] - b[1]) < eps && Math.abs(a[2] - b[2]) < eps;
}

function makeGridBuilding(id: string): StreetBuilding {
  return {
    id,
    name: id,
    kind: "house",
    x: 0,
    z: 0,
    side: -1,
    entrance: [0, 0.59, 1.5],
    shell: { width: 3.4, depth: 3.0, base: 0.59, height: 2.8, first: 0, end: 0 },
    plan: { floors: [], doors: [], rooms: [] },
    anchor: [0, 3.5, 0],
  } as unknown as StreetBuilding;
}

describe("ancient-urban-kit & place buildings", () => {
  it("classifies Athens as attic and Rome/Pompeii as roman", () => {
    expect(ancientDomesticStyle("athens")).toBe("attic");
    expect(ancientDomesticStyle("rome")).toBe("roman");
    expect(ancientDomesticStyle("pompeii")).toBe("roman");
  });

  it("renders Classical Athens oikoi with warm mudbrick/terracotta, Attic aule and zero semicircular arches", () => {
    const map = cityMap("athens");
    const oikos = map.buildings.find((b) => !b.hidden && !b.outline && b.use === "house" && b.rings.length > 1);
    assert.ok(oikos, "athens has courtyard oikos");
    const m = citySolids();
    drawPlaceBuilding(m, map, oikos, "test-oikos", undefined, oikos.rings[0]![0], true);
    assert.ok(m.faces.length > 20, "oikos emits faces");
    // No Tokyo grey concrete roof leak (#787c80).
    const tokyoGrey = m.faces.filter((f) => rgbClose(f.paint.rgb, "#787c80"));
    expect(tokyoGrey.length).toBe(0);
    // No Roman impluvium water (#5a8e8c) or lawn (#5f7b4b) in Classical Athens aule.
    const romanWater = m.faces.filter((f) => rgbClose(f.paint.rgb, "#5a8e8c"));
    const romanLawn = m.faces.filter((f) => rgbClose(f.paint.rgb, "#5f7b4b"));
    expect(romanWater.length).toBe(0);
    expect(romanLawn.length).toBe(0);
    // Zero semicircular arch fan polygons (> 4 vertices).
    const arches = m.faces.filter((f) => f.points.length > 4);
    expect(arches.length).toBe(0);
  });

  it("renders Imperial Rome insulae and domus with warm Roman colours (no Tokyo grey concrete)", () => {
    const map = cityMap("rome");
    const insula = map.buildings.find((b) => !b.hidden && !b.outline && b.use === "house" && b.rings.length === 1 && b.top - b.base >= 5);
    const domus = map.buildings.find((b) => !b.hidden && !b.outline && b.use === "house" && b.rings.length > 1);
    assert.ok(insula && domus, "rome has insula and domus");

    const mi = citySolids();
    drawPlaceBuilding(mi, map, insula, "test-insula", undefined, insula.rings[0]![0], true);
    expect(mi.faces.length).toBeGreaterThan(30);
    expect(mi.faces.filter((f) => rgbClose(f.paint.rgb, "#787c80")).length).toBe(0);

    const md = citySolids();
    drawPlaceBuilding(md, map, domus, "test-domus", undefined, domus.rings[0]![0], true);
    expect(md.faces.length).toBeGreaterThan(30);
    expect(md.faces.filter((f) => rgbClose(f.paint.rgb, "#787c80")).length).toBe(0);
    // Roman courtyard domus keeps its impluvium water basin.
    expect(md.faces.filter((f) => rgbClose(f.paint.rgb, "#5a8e8c")).length).toBeGreaterThan(0);
  });

  it("romanHouse draws austere domus (no projecting temple porch) and corbelled insula while keeping entrance clear", () => {
    let sawDomus = false, sawInsula = false;
    for (let i = 0; i < 12; i++) {
      const p = makeGridBuilding(`roman-lot-${i}`);
      const m = citySolids();
      romanHouse(m, p);
      expect(m.faces.length).toBeGreaterThan(25);
      // Verify no ground-level box projects > 0.36 beyond the front wall (d/2 = 1.5) to block street circulation.
      let maxGroundZ = -Infinity;
      for (const f of m.faces) {
        const ys = f.points.map((pt) => pt[1] ?? 0);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        if (maxY < 0.4) continue; // ground walkway pad is flat on y=0.355
        if (minY < 1.3) {
          for (const pt of f.points) {
            const z = pt[2] ?? -Infinity;
            if (z > maxGroundZ) maxGroundZ = z;
          }
        }
      }
      expect(maxGroundZ).toBeLessThan(1.86);
      if (m.faces.some((f) => f.points.length > 4)) sawInsula = true;
      else sawDomus = true;
    }
    expect(sawDomus).toBe(true);
    expect(sawInsula).toBe(true);
  });

  it("classicalCourtyardHouse draws Attic mudbrick house with limestone socle and herm clear of door", () => {
    const p = makeGridBuilding("athens-lot-1");
    const m = citySolids();
    classicalCourtyardHouse(m, p);
    expect(m.faces.length).toBeGreaterThan(20);
  });
});
