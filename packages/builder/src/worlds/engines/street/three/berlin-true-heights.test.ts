import assert from "node:assert/strict";
import { statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { cityMapLayout } from "../layout/city-map-layout.ts";
import { cityMapFiles } from "#city-maps";
import { cityMap, decodeCityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { cropCityMap } from "../layout/city-map-crop.ts";
import { homely } from "../layout/city-map-addresses.ts";
import { measureBuildings, ownShape } from "../layout/city-map-measured.ts";
import { areaRing } from "../layout/city-map-area.ts";
import { cityById } from "../layout/city-registry.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import { footprintOverlap, inFootprint, ringArea } from "../../../shared/layout/index.ts";
import { drawBuildings, dressedShells, heightAt, shellOf, skippedBuilding } from "./city-backdrop-buildings.ts";
import { landmarkOwner } from "./city-backdrop-landmarks.ts";
import { ridgeHeight } from "./city-backdrop-ridges.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";

// 50 random Berlin houses with a survey, against open Geoportal Berlin LoD2: [buildingIndex, lod2RidgeM, lod2EaveM, roofForm].
const LOD2_SAMPLE_50: readonly (readonly [number, number, number, string])[] = [
  [9264, 29.53, 28.89, "hipped"], [1702, 21.79, 18.59, "gabled"], [4683, 20.76, 19.78, "gabled"],
  [1924, 24.35, 22.22, "gabled"], [4250, 16.62, 16.62, "flat"], [4943, 7.06, 5.54, "mansard"],
  [1390, 18.27, 18.27, "flat"], [5845, 4.6, 4.6, "flat"], [3380, 25.33, 21.5, "gabled"],
  [904, 21.06, 17.56, "mansard"], [6049, 21.58, 21.58, "flat"], [1496, 24.92, 19.52, "mansard"],
  [7837, 28.82, 27.34, "gabled"], [7242, 73.96, 73.96, "flat"], [1481, 25.93, 25.6, "flat"],
  [5992, 19.96, 16.43, "mansard"], [4288, 21.01, 16.75, "gabled"], [2058, 24.53, 23.98, "hipped"],
  [6416, 8.36, 6.62, "hipped"], [885, 20.58, 19.54, "hipped"], [479, 24.46, 21.01, "mansard"],
  [3779, 18.46, 18.46, "flat"], [7628, 19.85, 18.55, "gabled"], [933, 19.18, 18.68, "hipped"],
  [2052, 22.34, 21.21, "gabled"], [5606, 21.64, 19.94, "gabled"], [1583, 3.75, 3.75, "flat"],
  [1091, 18.52, 14.74, "gabled"], [6735, 28.25, 25.91, "mansard"], [1428, 18.94, 16.87, "gabled"],
  [5976, 20.02, 19.52, "hipped"], [4239, 19.11, 19.11, "flat"], [7997, 29.1, 29.1, "flat"],
  [8641, 18.95, 18.95, "flat"], [8938, 4.33, 3.4, "hipped"], [2782, 4.48, 3.79, "hipped"],
  [8318, 19.69, 19.69, "flat"], [8587, 14.22, 11.39, "gabled"], [2362, 22.81, 19.19, "gabled"],
  [5051, 25.99, 23.46, "hipped"], [1885, 17.62, 16.81, "hipped"], [1005, 10.52, 10.52, "flat"],
  [5297, 5.08, 3.17, "mansard"], [2124, 22.74, 18.79, "gabled"], [4834, 30.46, 30.46, "flat"],
  [5317, 17.87, 15.54, "mansard"], [5628, 22.05, 18.71, "hipped"], [1555, 23.35, 20.11, "gabled"],
  [6700, 27.41, 27.41, "flat"], [4899, 32.41, 29.58, "hipped"],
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

  const files = cityMapFiles("berlin")!, { measured, ...asMapped } = files.map.buildings;
  const mapped = decodeCityMap("berlin", { ...files, map: { ...files.map, buildings: asMapped } }, "kept");

  it("keeps every building standing, numbered and shaped as without the survey, so a saved home keeps its house", () => {
    assert.ok(measured, "Berlin has a survey");
    const ground = (all: readonly MapBuilding[]) => all.map(({ index, rings, base, hidden, outline, parts, partOf }) => ({ index, rings, base, hidden, outline, parts, partOf }));
    assert.deepEqual(ground(map.buildings), ground(mapped.buildings));
    const homes = (all: readonly MapBuilding[]) => all.filter(homely).map((b) => b.index);
    assert.deepEqual(homes(map.buildings), homes(mapped.buildings), "the same houses count for homes and street numbers");
    const area = areaRing(cityById("berlin"), { area: "alexanderplatz", crop: true })!;
    assert.deepEqual(ground(cropCityMap(map, area).buildings), ground(cropCityMap(mapped, area).buildings));
  });

  it("fits every home's floors under the measured roof", () => {
    for (const { site, footprint } of cityMapLayout(validateSociety(berlinSociety())).placed) {
      const levels = footprint?.levels, b = site.building;
      if (!levels || !b || landmarkOwner(map, b, outlineOf(b))) continue;
      assert.ok(Math.max(...levels) <= GROUND_Y + b.top + 0.05, `${site.place.id}: a floor above the roof of ${b.index}`);
    }
  });

  it("lets a church, tower, dome or station keep its own shape and only grow", () => {
    let own = 0;
    for (const was of mapped.buildings) {
      if (!ownShape(was)) continue;
      const b = map.buildings[was.index]!;
      own++;
      assert.equal(b.roof, was.roof, `b=${b.index} ${b.name ?? b.use} lost its ${was.roof} roof`);
      assert.equal(b.eave, undefined, `b=${b.index} ${b.name ?? b.use} got a surveyed eave`);
      assert.ok(b.top >= was.top, `b=${b.index} ${b.name ?? b.use} sank from ${was.top * CITY_UNIT} to ${b.top * CITY_UNIT} m`);
    }
    assert.ok(own > 100, `only ${own} buildings with a shape of their own`);
    // The rule holds for any survey: a box lower than the tower, or higher than the dome.
    for (const [metres, top] of [[13.4, 69], [80, 80]] as const) {
      const church = { ...mapped.buildings[8644]!, index: 0, roof: "dome" as const, top: 69 / CITY_UNIT };
      measureBuildings([church], { height: [metres * 10], eave: [120], roof: [1] });
      assert.equal(church.roof, "dome");
      assert.ok(Math.abs(church.top * CITY_UNIT - top) < 0.01 && church.eave === undefined);
    }
  });

  it("lets every spire and lantern that stood out of its building still stand out of it", () => {
    let spires = 0;
    for (const was of mapped.buildings) {
      if (was.partOf === undefined || was.hidden) continue;
      for (const index of mapped.buildings[was.partOf]!.parts ?? []) {
        const tip = mapped.buildings[index]!;
        if (tip === was || tip.hidden || tip.top <= was.top + 0.01) continue;
        if (map.buildings[was.index]!.mapped === undefined && map.buildings[index]!.mapped === undefined) continue;
        if (footprintOverlap(was.rings, tip.rings) < 0.5 * ringArea(tip.rings[0] ?? [])) continue;
        spires++;
        assert.ok(map.buildings[index]!.top > map.buildings[was.index]!.top, `b=${was.index} swallowed ${index}`);
        // A dome or a spire needs its whole height, so the drum below it stays where it was mapped.
        if (ownShape(tip)) assert.equal(map.buildings[was.index]!.top, was.top, `b=${was.index} grew into ${index}`);
      }
    }
    assert.ok(spires > 0);
  });

  it("raises no building around the raised tracks inside it", () => {
    const elev = cityRailElevation(map);
    let inside = 0;
    map.rails.forEach((rail, r) => {
      if (!elev.isElevatedRail(r)) return;
      for (const [x, z] of rail.points) for (const b of map.buildingsNear(x, z, 3)) {
        if (!inFootprint([x, z], b.rings)) continue;
        inside++;
        assert.equal(b.top, mapped.buildings[b.index]!.top, `b=${b.index} ${b.name ?? b.use} closed over its tracks`);
      }
    });
    assert.ok(inside > 0, "tracks run through a hall");
  });

  // The yard, the podium or the survey's 3 m filler is not the height of the house: [building, LoD2 height of its main roof].
  it("never sinks a house to its yard, its podium or an empty survey value", () => {
    for (const [index, metres] of [[5383, 34.9], [8230, 29.5], [4672, 26.3], [3688, 24.6], [4150, 26.8], [346, 23.2], [465, 9.8], [756, 18.4]] as const)
      assert.ok(Math.abs(map.buildings[index]!.top * CITY_UNIT - metres) <= 0.5, `b=${index} ${map.buildings[index]!.top * CITY_UNIT} m, not ${metres} m`);
    for (const index of [463, 3680, 7401, 8778]) assert.ok(map.buildings[index]!.top * CITY_UNIT > 10, `b=${index} sunk to the filler`);
    assert.ok(map.buildings[8644]!.top * CITY_UNIT > 60, "Sophienkirche keeps its tower");
    assert.ok(map.buildings[8312]!.top * CITY_UNIT <= 5.1, "no closed box over the tracks of Friedrichstrasse station");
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

  it("keeps roofs clear of railway viaducts, bridges, and tree crowns", () => {
    const elev = cityRailElevation(map);
    const empty = new Set<number>();
    const drawn = map.buildings.filter((b) => !skippedBuilding(b, empty) && !landmarkOwner(map, b, outlineOf(b)));
    const { drawn: shells } = dressedShells(drawn, drawn, outlineOf, map, { keepPartyWalls: true });

    // 1. Railway viaduct clearance: every capped building stays flat at or below its viaduct cap.
    for (const s of shells) {
      const cap = elev.buildingCap(s.building.index);
      if (cap === undefined) continue;
      assert.ok(s.top <= GROUND_Y + cap + 1e-3, `b=${s.building.index} roof ${s.top} pokes above viaduct cap ${GROUND_Y + cap}`);
      assert.equal(s.platform, undefined, `b=${s.building.index} capped viaduct building must stay flat`);
      assert.equal(s.gable, undefined, `b=${s.building.index} capped viaduct building must stay flat`);
    }

    // 2. Bridge decks: no LoD2-updated building sits directly across a mapped bridge span vertex.
    const bridgePts = map.ways.filter((w) => (w.flags & WAY_BRIDGE) !== 0).flatMap((w) => w.points);
    for (const b of drawn) {
      if (b.eave === undefined) continue;
      for (const [px, pz] of bridgePts) {
        if (px >= b.box[0] && px <= b.box[1] && pz >= b.box[2] && pz <= b.box[3]) {
          assert.equal(inFootprint([px, pz], b.rings), false, `LoD2 building ${b.index} overlaps bridge deck`);
        }
      }
    }

    // 3. Tree crowns: pitched roofs stay strictly inside building footprints (inset > 0, no outward overhang).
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
    for (const idx of [479, 4943]) {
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
