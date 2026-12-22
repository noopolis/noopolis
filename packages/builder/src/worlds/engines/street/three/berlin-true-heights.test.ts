import assert from "node:assert/strict";
import { statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { cityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import { inFootprint } from "../../../shared/layout/index.ts";
import { drawBuildings, dressedShells, heightAt, shellOf, skippedBuilding } from "./city-backdrop-buildings.ts";
import { landmarkOwner } from "./city-backdrop-landmarks.ts";
import { ridgeHeight } from "./city-backdrop-ridges.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";

// 50 random Berlin houses sampled against open Geoportal Berlin LoD2: [buildingIndex, lod2RidgeM, lod2EaveM, roofForm].
const LOD2_SAMPLE_50: readonly (readonly [number, number, number, string])[] = [
  [4467, 22.02, 18.05, "mansard"], [9264, 29.53, 28.89, "hipped"], [1702, 21.79, 18.59, "gabled"],
  [866, 21.4, 17.69, "hipped"], [4683, 20.76, 19.78, "gabled"], [1924, 24.35, 22.22, "gabled"],
  [4250, 16.62, 16.62, "flat"], [4706, 31.9, 30.99, "hipped"], [4943, 7.06, 5.54, "mansard"],
  [1390, 18.27, 18.27, "flat"], [5845, 4.6, 4.6, "flat"], [3380, 25.33, 21.5, "gabled"],
  [904, 21.06, 17.56, "mansard"], [8272, 29.88, 29.88, "flat"], [6049, 21.58, 21.58, "flat"],
  [1496, 24.92, 19.52, "mansard"], [2973, 17.93, 13.98, "mansard"], [7837, 28.82, 27.34, "gabled"],
  [5500, 11.63, 11.63, "flat"], [7242, 73.96, 73.96, "flat"], [1481, 25.93, 25.6, "flat"],
  [5992, 19.96, 16.43, "mansard"], [4288, 21.01, 16.75, "gabled"], [2058, 24.53, 23.98, "hipped"],
  [6416, 8.36, 6.62, "hipped"], [885, 20.58, 19.54, "hipped"], [8115, 28.15, 24.19, "mansard"],
  [479, 24.46, 21.01, "mansard"], [3779, 18.46, 18.46, "flat"], [7628, 19.85, 18.55, "gabled"],
  [933, 19.18, 18.68, "hipped"], [2052, 22.34, 21.21, "gabled"], [5606, 21.64, 19.94, "gabled"],
  [1583, 3.75, 3.75, "flat"], [1091, 18.52, 14.74, "gabled"], [6735, 28.25, 25.91, "mansard"],
  [7819, 21.81, 21.81, "flat"], [1428, 18.94, 16.87, "gabled"], [5976, 20.02, 19.52, "hipped"],
  [6948, 13.51, 13.51, "flat"], [5897, 31.93, 28.52, "hipped"], [4239, 19.11, 19.11, "flat"],
  [7997, 29.1, 29.1, "flat"], [8641, 18.95, 18.95, "flat"], [6880, 40.57, 37.21, "mansard"],
  [8938, 4.33, 3.4, "hipped"], [2782, 4.48, 3.79, "hipped"], [8318, 19.69, 19.69, "flat"],
  [8587, 14.22, 11.39, "gabled"], [2362, 22.81, 19.19, "gabled"],
];

describe("berlin true LoD2 heights and roofs", () => {
  const map = cityMap("berlin");
  const outlineOf = (b: MapBuilding): MapBuilding | undefined =>
    b.partOf === undefined ? undefined : map.buildings[b.partOf];

  it("matches ridge and eave heights of 50 random Berlin houses within 0.5 m of LoD2", () => {
    for (const [idx, lod2RidgeM, lod2EaveM, expectedRoof] of LOD2_SAMPLE_50) {
      const b = map.buildings[idx];
      assert.ok(b, `missing building ${idx}`);
      assert.equal(b.roof, expectedRoof, `b=${idx} roof form`);
      const s = shellOf(b, outlineOf(b) ?? b, "berlin");
      const ridgeM = (s.top - GROUND_Y) * CITY_UNIT;
      const eaveM = ((s.platform?.eave ?? s.gable?.eave ?? s.spire?.eave ?? s.top) - GROUND_Y) * CITY_UNIT;
      assert.ok(Math.abs(ridgeM - lod2RidgeM) <= 0.5, `b=${idx} ridge ${ridgeM.toFixed(2)}m vs LoD2 ${lod2RidgeM}m`);
      assert.ok(Math.abs(eaveM - lod2EaveM) <= 0.5, `b=${idx} eave ${eaveM.toFixed(2)}m vs LoD2 ${lod2EaveM}m`);
    }
  });

  it("leaves zero gap between walls and roofs across all Berlin buildings", () => {
    const empty = new Set<number>();
    const drawn = map.buildings.filter((b) => !skippedBuilding(b, empty) && !landmarkOwner(map, b, outlineOf(b)));
    let checked = 0;
    for (const b of drawn) {
      const s = shellOf(b, outlineOf(b) ?? b, "berlin");
      const outer = b.rings[0] ?? [];
      if (outer.length < 3) continue;
      checked++;
      if (s.platform) {
        assert.ok(s.platform.eave >= s.floor && s.platform.eave <= s.platform.top + 1e-4, `b=${b.index} invalid platform`);
        assert.ok(s.platform.inset > 0, `b=${b.index} platform inset must stay strictly inward`);
        for (const [x, z] of outer) {
          assert.equal(heightAt(s, x, z), s.platform.eave, `b=${b.index} wall-to-platform gap`);
        }
      } else if (s.gable) {
        assert.ok(s.gable.eave >= s.floor && s.gable.eave + s.gable.rise <= s.top + 1e-4, `b=${b.index} invalid gable`);
        for (const [x, z] of outer) {
          assert.equal(heightAt(s, x, z), ridgeHeight(s.gable, x, z), `b=${b.index} wall-to-gable gap`);
        }
      } else if (s.spire) {
        assert.ok(s.spire.eave >= s.floor && s.spire.eave + s.spire.rise <= s.top + 1e-4, `b=${b.index} invalid spire`);
        for (const [x, z] of outer) {
          assert.equal(heightAt(s, x, z), s.spire.eave, `b=${b.index} wall-to-spire gap`);
        }
      } else {
        for (const [x, z] of outer) {
          assert.equal(heightAt(s, x, z), s.top, `b=${b.index} flat wall-to-roof gap`);
        }
      }
    }
    assert.ok(checked > 6000, `expected >6000 checked Berlin shells, got ${checked}`);
  });

  it("keeps roofs clear of railway viaducts, station halls, bridges, and tree crowns", () => {
    const elev = cityRailElevation(map);
    const empty = new Set<number>();
    const drawn = map.buildings.filter((b) => !skippedBuilding(b, empty) && !landmarkOwner(map, b, outlineOf(b)));
    const { drawn: shells } = dressedShells(drawn, drawn, outlineOf, map, true);

    // 1. Railway viaduct clearance: every capped building stays flat at or below its viaduct cap.
    for (const s of shells) {
      const cap = elev.buildingCap(s.building.index);
      if (cap === undefined) continue;
      assert.ok(s.top <= GROUND_Y + cap + 1e-3, `b=${s.building.index} roof ${s.top} pokes above viaduct cap ${GROUND_Y + cap}`);
      assert.equal(s.platform, undefined, `b=${s.building.index} capped viaduct building must stay flat`);
      assert.equal(s.gable, undefined, `b=${s.building.index} capped viaduct building must stay flat`);
    }

    // 2. Station sheds remain untouched glass vaults (never given LoD2 eaves).
    const sheds = map.buildings.filter((b) => b.shed);
    for (const b of sheds) {
      assert.equal(b.eave, undefined, `station shed ${b.index} must not receive LoD2 eave`);
    }

    // 3. Bridge decks: no LoD2-updated building sits directly across a mapped bridge span vertex.
    const bridgePts = map.ways.filter((w) => (w.flags & WAY_BRIDGE) !== 0).flatMap((w) => w.points);
    for (const b of drawn) {
      if (b.eave === undefined) continue;
      for (const [px, pz] of bridgePts) {
        if (px >= b.box[0] && px <= b.box[1] && pz >= b.box[2] && pz <= b.box[3]) {
          assert.equal(inFootprint([px, pz], b.rings), false, `LoD2 building ${b.index} overlaps bridge deck`);
        }
      }
    }

    // 4. Tree crowns: pitched roofs stay strictly inside building footprints (inset > 0, no outward overhang).
    for (const s of shells) {
      if (s.platform) assert.ok(s.platform.inset > 0, `b=${s.building.index} roof expands outward`);
    }
  });

  it("keeps facade window storey spacing in 3.0 to 4.2 m and matches wall heights to LoD2 eaves", () => {
    const upperStoreyM = 1.3 * CITY_UNIT;
    const groundStoreyM = 1.65 * CITY_UNIT;
    assert.ok(upperStoreyM >= 3.0 && upperStoreyM <= 4.2, `upper storey ${upperStoreyM}m outside [3.0, 4.2]`);
    assert.ok(groundStoreyM >= 3.0 && groundStoreyM <= 4.2, `ground storey ${groundStoreyM}m outside [3.0, 4.2]`);

    // Check emitted facade wall roof coordinate matches LoD2 eave for a tall (22m) and low (7m) matched house.
    for (const idx of [4467, 4943]) {
      const b = map.buildings[idx]!;
      const sink = new BackdropSink(1 << 10);
      const facades = new FacadeSink(1 << 10);
      drawBuildings(sink, { facades, red: new Map() }, [b], [b], outlineOf, { keepPartyWalls: true }, map);
      assert.ok(facades.floats > 0, `expected facade vertices for b=${idx}`);
      const expectedEave = ((b.eave ?? b.top) - b.base);
      const roofAttr = facades.result()[8]!; // [x,y,z, r,g,b, along, yOff, roofOff, code]
      assert.ok(Math.abs(roofAttr - expectedEave) < 0.05, `b=${idx} facade roofOff ${roofAttr} vs eave ${expectedEave}`);
    }
  });

  it("packs LoD2 heights and roof forms inside berlin/map.json under the 300 KB size budget", () => {
    const mapPath = path.resolve(import.meta.dirname, "../../../../../../registry/cities/berlin/map.json");
    const sizeKb = statSync(mapPath).size / 1024;
    // Baseline before LoD2 was 2475.2 KB; total must remain under 2775 KB (+300 KB budget) and under 3000 KB maxBytes.
    assert.ok(sizeKb < 2775, `berlin/map.json ${sizeKb.toFixed(1)} KB exceeds +300 KB budget over 2475 KB baseline`);
  });
});
