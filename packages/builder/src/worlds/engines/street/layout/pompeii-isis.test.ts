// Guards for Temple of Isis (VIII.7.28) AD 79 rebuild & Pompeii sacred/public interior authenticity:
// 1. Per-building-type modern prop & modern room-name deny-list across all Pompeii sacred and public buildings.
// 2. Graph + 3D physical wall-clearance reachability from street entrance B through every excavated Isis threshold.
// 3. Zero neighbour overlap (Large Theatre, Samnite Palaestra, house r8-i7-p26, Via del Tempio d'Iside) & verified finishes/paintings.
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import {
  citySolids, floorInWorld, footprintFloor, inFootprint, isFramed, type MeshFace, type Point2,
} from "../../../shared/layout/index.ts";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { resolveCityPaintings } from "./ancient-paintings-registry.ts";
import { PaintingAtlasLayer } from "./ancient-paintings-types.ts";
import { landmarkBaseY } from "./city-landmark-kit.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import {
  ISIS_ROOMS, ISIS_THRESHOLDS, drawTempleOfIsis, isisReachableRooms, isisToUv,
} from "./pompeii-landmark-isis.ts";

// Eastern neighbour of Temple of Isis (P-LOD parcel r8-i7-p26, VIII.7.26); looked up by P-LOD id or footprint point, never a bake index.
const ISIS_EAST_PLOT_ID = "r8-i7-p26";
const ISIS_EAST_PROBE: Point2 = [0.7, 85.8];

function findIsisEastHouse(buildings: readonly MapBuilding[]): MapBuilding | undefined {
  const byPlot = buildings.find((b) => !b.hidden && !b.outline && pompeiiHouse(b)?.id === ISIS_EAST_PLOT_ID);
  const hit = byPlot ?? buildings.find((b) => !b.hidden && !b.outline && b.use === "house" && inFootprint(ISIS_EAST_PROBE, b.rings));
  if (!hit || hit.use !== "house") return undefined;
  const [u, v] = isisToUv(hit.centre);
  return u > 10 && u < 32 && Math.abs(v - 18.8) < 10 ? hit : undefined;
}

// Per-building-type deny-list of modern kit fixtures never permitted inside ancient Pompeii sacred or public buildings.
const COMMON_MODERN_PROPS = [
  "desk", "office-chair", "monitor", "wire-screen", "kiosk", "berlin-bin", "till", "stock-shelves",
  "fridge", "cooker-60", "sink-60", "base-60", "espresso", "grinder", "pastry-case", "treadmill",
  "toilet", "shower", "bathtub", "basin", "bidet", "calefon", "kachelofen",
  "sofa-seat", "sofa-arm", "couch", "armchair", "coffee-table", "cafe-table",
  "dining-table", "dining-chair", "wardrobe", "nightstand", "bed", "table-lamp", "floor-lamp", "bookcase",
] as const;

const MODERN_PROP_DENY_LIST: Readonly<Record<string, ReadonlySet<string>>> = {
  temple: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  church: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  "city-hall": new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  civic: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  bath: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  theatre: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  market: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  shop: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  cafe: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  workshop: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
  default: new Set(["pew", "organ", "door", ...COMMON_MODERN_PROPS]),
};

const BANNED_ROOM_NAME_RE = /^(?:office\s+\d+|offices|nave|central nave|burgerzaal|meeting room|break room|staff room|station offices|living room|kitchen|bathroom|bedroom)$/i;

// Modern dark-green exterior door slab (#2a3a30) emitted by city-map-places.ts drawDoor.
const MODERN_GREEN_DOOR_RGB: readonly [number, number, number] = [0x2a / 255, 0x3a / 255, 0x30 / 255];

function isModernGreenDoor(rgb: readonly number[]): boolean {
  return Math.abs((rgb[0] ?? 0) - MODERN_GREEN_DOOR_RGB[0]) < 0.015
    && Math.abs((rgb[1] ?? 0) - MODERN_GREEN_DOOR_RGB[1]) < 0.015
    && Math.abs((rgb[2] ?? 0) - MODERN_GREEN_DOOR_RGB[2]) < 0.015;
}

/** Tests whether a vertical wall face blocks a horizontal walkthrough corridor across a threshold in (u, v, yM). */
function faceBlocksThreshold(
  face: MeshFace,
  baseY: number,
  axis: "u" | "v",
  atM: number,
  loM: number,
  hiM: number,
  yProbeMinM: number,
  yProbeMaxM: number,
): boolean {
  if (face.points.length < 3) return false;
  const ys = face.points.map((p) => ((p[1] ?? 0) - baseY) * M);
  const fYMin = Math.min(...ys), fYMax = Math.max(...ys);
  // Ignore horizontal floor/ceiling/lintel faces or faces wholly outside pedestrian chest height [yProbeMinM, yProbeMaxM].
  if (fYMax - fYMin < 0.18) return false;
  if (fYMax <= yProbeMinM || fYMin >= yProbeMaxM) return false;

  const uvs = face.points.map((p) => isisToUv([p[0] ?? 0, p[2] ?? 0]));
  const normals = uvs.map((p) => (axis === "u" ? p[0] : p[1]));
  const tangents = uvs.map((p) => (axis === "u" ? p[1] : p[0]));
  const nMin = Math.min(...normals), nMax = Math.max(...normals);
  const tMin = Math.min(...tangents), tMax = Math.max(...tangents);

  // Face must sit across the threshold wall band (within +/- 0.28 m of `atM`) and intrude inside clear margin [lo+0.12, hi-0.12].
  if (nMax < atM - 0.28 || nMin > atM + 0.28) return false;
  if (tMax <= loM + 0.12 || tMin >= hiM - 0.12) return false;
  return true;
}

describe("Temple of Isis (VIII.7.28) and Pompeii sacred/public authenticity guards", () => {
  const map = cityMap("pompeii");
  const society = pompeiiSociety();
  const scene = cityMapScene(society, false, false);

  it("forbids modern props, green modern doors, and modern room names in all Pompeii sacred and public buildings", () => {
    // 1. Zero modern green #2a3a30 door slabs on any Pompeii exterior facade.
    const greenDoors = scene.mesh.faces.filter((f) => isModernGreenDoor(f.paint.rgb));
    expect(greenDoors, "Modern green exterior door slabs found on Pompeii buildings").toHaveLength(0);

    // 2. Inspect every sacred and public building's cutaway floor fixtures, room names and labels.
    let checked = 0;
    for (const building of scene.buildings.values()) {
      if (building.kind === "house" || building.kind === "park") continue;
      if (!isFramed(building)) continue;
      checked++;
      const deny = MODERN_PROP_DENY_LIST[building.use ?? ""] ?? MODERN_PROP_DENY_LIST["default"]!;
      const floorCount = Math.max(1, building.plan.floors.length);
      for (let fi = 0; fi < floorCount; fi++) {
        const floor = footprintFloor(building, fi);
        for (const fix of floor.fixtures) {
          expect(deny.has(fix.name), `Banned modern prop "${fix.name}" in ${building.id} (${building.use})`).toBe(false);
        }
        for (const room of building.plan.floors[fi] ?? []) {
          expect(BANNED_ROOM_NAME_RE.test(room.name.trim()), `Banned modern room name "${room.name}" in ${building.id}`).toBe(false);
        }
        for (const lbl of floor.labels) {
          expect(BANNED_ROOM_NAME_RE.test(lbl.name.trim()), `Banned modern cutaway label "${lbl.name}" in ${building.id}`).toBe(false);
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(15);
  });

  it("guarantees graph and 3D geometric doorway reachability from street entrance B into all 15 excavated Isis rooms", () => {
    // 1. Graph reachability from "street" reaches every excavated room in P-LOD r8-i7-p28.
    const reached = isisReachableRooms();
    for (const room of ISIS_ROOMS) {
      expect(reached.has(room.id), `Room ${room.id} (${room.name}) not reachable from street`).toBe(true);
    }
    expect(reached.size).toBe(ISIS_ROOMS.length);

    // 2. Geometric wall-clearance check through EVERY excavated threshold in exterior mesh.
    const isisMapBuilding = map.buildings.find((b) => b.name === "Temple of Isis");
    assert.ok(isisMapBuilding, "Temple of Isis exists in Pompeii map");
    const extSolids = citySolids();
    extSolids.tag("temple-of-isis");
    drawTempleOfIsis(extSolids, map, isisMapBuilding);
    const extBaseY = landmarkBaseY(map, isisMapBuilding) + 0.08;

    for (const t of ISIS_THRESHOLDS) {
      if (t.kind === "stair" || t.kind === "colonnade") continue;
      const blockers = extSolids.faces.filter((f) =>
        faceBlocksThreshold(f, extBaseY, t.axis, t.at, t.lo, t.hi, t.baseYM + 0.50, t.baseYM + Math.min(1.65, t.clearHeightM - 0.25)));
      expect(blockers, `Exterior wall blocks excavated threshold ${t.id} (${t.from} <-> ${t.to})`).toHaveLength(0);
    }

    // 3. Geometric wall-clearance check through EVERY excavated threshold in cutaway mesh (world coordinates).
    const isisPlace = [...scene.buildings.values()].find((b) => b.name === "Temple of Isis");
    assert.ok(isisPlace && isFramed(isisPlace), "Temple of Isis framed in Pompeii scene");
    const cutFloor = floorInWorld(isisPlace, 0);
    const cutBaseY = cutFloor.base + 0.14;

    for (const t of ISIS_THRESHOLDS) {
      if (t.kind === "stair" || t.kind === "colonnade") continue;
      const blockers = cutFloor.faces.filter((f) =>
        faceBlocksThreshold(f, cutBaseY, t.axis, t.at, t.lo, t.hi, t.baseYM + 0.35, t.baseYM + 0.95));
      expect(blockers, `Cutaway wall blocks excavated threshold ${t.id} (${t.from} <-> ${t.to})`).toHaveLength(0);
    }

    // Cutaway exposes labels for all 15 excavated rooms (Temple, Purgatorium, Ekklesiasterion, Sacrarium, Priests' Wing).
    const cutLabels = new Set(cutFloor.labels.map((l) => l.name));
    for (const room of ISIS_ROOMS) {
      expect(cutLabels.has(room.name), `Missing cutaway room label "${room.name}"`).toBe(true);
    }
  });

  it("resolves eastern neighbour r8-i7-p26 by P-LOD id and position rather than a stale building index", () => {
    const eastHouse = findIsisEastHouse(map.buildings);
    assert.ok(eastHouse, `Missing eastern neighbour ${ISIS_EAST_PLOT_ID} beside Temple of Isis`);
    expect(pompeiiHouse(eastHouse)?.id).toBe(ISIS_EAST_PLOT_ID);
    expect(inFootprint(ISIS_EAST_PROBE, eastHouse.rings)).toBe(true);
    expect(eastHouse.name).toBeUndefined();
    const [u, v] = isisToUv(eastHouse.centre);
    expect(u).toBeGreaterThan(15);
    expect(u).toBeLessThan(28);
    expect(v).toBeGreaterThan(12);
    expect(v).toBeLessThan(26);

    // Reordering buildings or putting a different building at the old index must never fool the lookup.
    const reordered = [...map.buildings].reverse();
    expect(findIsisEastHouse(reordered)?.centre).toEqual(eastHouse.centre);
    const withoutEast = map.buildings.filter((b) => b !== eastHouse);
    expect(findIsisEastHouse(withoutEast)).toBeUndefined();
  });

  it("keeps Temple of Isis geometry clear of Large Theatre, Samnite Palaestra, house r8-i7-p26 and Via del Tempio d'Iside", () => {
    const isis = map.buildings.find((b) => b.name === "Temple of Isis")!;
    const theatre = map.buildings.find((b) => b.name === "Large Theatre")!;
    const palaestra = map.buildings.find((b) => b.name === "Area et porticus of Vibius Vinicus")!;
    const eastHouse = findIsisEastHouse(map.buildings);
    assert.ok(eastHouse, `Expected eastern neighbour ${ISIS_EAST_PLOT_ID}`);
    const solids = citySolids();
    solids.tag("temple-of-isis");
    drawTempleOfIsis(solids, map, isis);

    for (const face of solids.faces) {
      for (const [x, , z] of face.points) {
        const pt: Point2 = [x ?? 0, z ?? 0];
        const [, v] = isisToUv(pt);
        expect(v, `Face vertex protrudes into Via del Tempio d'Iside (v=${v.toFixed(2)})`).toBeGreaterThan(-10.85);
        expect(inFootprint(pt, theatre.rings), "Temple of Isis overlaps Large Theatre").toBe(false);
        expect(inFootprint(pt, palaestra.rings), "Temple of Isis overlaps Samnite Palaestra").toBe(false);
        expect(inFootprint(pt, eastHouse.rings), `Temple of Isis overlaps eastern neighbour ${ISIS_EAST_PLOT_ID}`).toBe(false);
      }
    }
  });

  it("applies distinct ancient surface finishes and verified MANN frescoes & CIL X 846 to Temple of Isis", () => {
    const isis = map.buildings.find((b) => b.name === "Temple of Isis")!;
    const solids = citySolids();
    solids.tag("temple-of-isis");
    drawTempleOfIsis(solids, map, isis);

    const finishes = new Set(solids.faces.map((f) => f.paint.finish).filter((id) => id !== undefined));
    // Must carry multiple distinct surface finishes (tuff, brick, plaster, marble, cocciopesto, tesserae, terracotta, timber, bronze, limestone).
    expect(finishes.size).toBeGreaterThanOrEqual(9);

    const placed = resolveCityPaintings(map)!;
    const isisQuads = placed.quads.filter((q) => q.address === "VIII.7.28");
    const layers = new Set(isisQuads.map((q) => q.layer));
    expect(layers.has(PaintingAtlasLayer.artworkIsisPorticoPriest)).toBe(true);
    expect(layers.has(PaintingAtlasLayer.artworkIsisIoCanopus)).toBe(true);
    expect(layers.has(PaintingAtlasLayer.artworkIsisNavigium)).toBe(true);
    expect(layers.has(PaintingAtlasLayer.artworkIsisOsiris)).toBe(true);
    expect(placed.inscriptions.some((i) => i.record.id === "CIL X 846" && i.buildingName === "Temple of Isis")).toBe(true);
  });
});
