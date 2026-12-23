// Temple of Isis (VIII.7.28, urn:p-lod:id:r8-i7-p28) exterior & cutaway interior landmark builder.
// Shares exact P-LOD excavated geometry, doorway-split walls, surface finishes, and sanctuary fittings across both modes.
import {
  citySolids, toPlan, type CitySolids, type FloorFixtures, type InteriorFinish, type Material, type PlaceFrame, type Point2, type Point3,
} from "../../../shared/layout/index.ts";
import { landmarkBaseY, retainingPlinth } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import {
  ISIS_MAT, ancientColumn, drawIsisFloorsAndThresholds, drawIsisWalls, drawPorticoColonnade, drawStreetEntrance,
  emitPolyFace, lathe, type IsisCtx,
} from "./pompeii-landmark-isis-parts.ts";
import { ISIS_ROOMS, ISIS_YAW, isisOuterRing, isisPoint } from "./pompeii-landmark-isis-plan.ts";
import { drawIsisStatues, type IsisStatueLabel } from "./pompeii-landmark-isis-statues.ts";
import { drawSanctuaryRoomFittings, drawSanctuaryRoofs } from "./pompeii-landmark-isis-rooms.ts";
import { drawCourtyardAltars, drawPurgatorium, drawRaisedTemple } from "./pompeii-landmark-isis-temple.ts";

import { templeNotes } from "./pompeii-temple-records.ts";
import { noteHeightM } from "./pompeii-theatre-notes.ts";
import { ISIS_TEMPLE } from "./pompeii-venue-schedule.ts";
export { ISIS_ORIGIN, ISIS_ROOMS, ISIS_THRESHOLDS, ISIS_YAW, isisBounds, isisEntry, isisOuterRing, isisPoint, isisReachableRooms, isisToUv } from "./pompeii-landmark-isis-plan.ts";

/** Highest point of the Temple of Isis (pediment apex ~7.76 m above sanctuary base). */
export const ISIS_TOP = 3.8;

/** Floor finish without chequerboard hall tiles or wood plank seams so our bespoke cocciopesto & mosaic floors shine. */
export const pompeiiIsisFinish: InteriorFinish = {
  floors: {
    custom: "#b98067",
    chapel: "#dfd6c2",
    meeting: "#dfd6c2",
    storage: "#b98067",
    bedroom: "#b98067",
    kitchen: "#b98067",
    hall: "#c5967d",
  },
  tiles: "#e6dfd0",
  beams: "#6e4b34",
};

function makeContext(m: CitySolids, cutaway: boolean, toPt2: (uM: number, vM: number) => Point2, baseY: number, yaw: number): IsisCtx {
  return {
    m,
    cutaway,
    yaw,
    pt2: toPt2,
    pt: (uM: number, yM: number, vM: number): Point3 => {
      const [x, z] = toPt2(uM, vM);
      return [x, baseY + yM / M, z];
    },
    box: (uM: number, yM: number, vM: number, lenM: number, hM: number, widM: number, mat: Material, extraYaw = 0): void => {
      const [x, z] = toPt2(uM, vM);
      m.box(x, baseY + yM / M, z, lenM / M, hM / M, widM / M, mat, yaw + extraYaw);
    },
    poly: (ringUv: readonly Point2[], yM: number, mat: Material, light = 0.96): void => {
      emitPolyFace(m, ringUv.map(([u, v]) => toPt2(u, v)), baseY + yM / M, mat, light);
    },
    col: (uM: number, yM: number, vM: number, rM: number, hM: number, order, shaft, cap): void => {
      const [x, z] = toPt2(uM, vM);
      ancientColumn(m, x, baseY + yM / M, z, rM / M, hM / M, order, shaft, cap ?? shaft, yaw);
    },
    lathe: (uM: number, vM: number, profileM: readonly (readonly [number, number])[], sides: number, mat: Material): void => {
      const [x, z] = toPt2(uM, vM);
      lathe(m, x, z, profileM.map(([r, y]): [number, number] => [r / M, baseY + y / M]), sides, mat);
    },
    lamp: (uM: number, yM: number, vM: number): void => {
      const [x, z] = toPt2(uM, vM);
      m.box(x, baseY + yM / M, z, 0.10 / M, 0.12 / M, 0.10 / M, ISIS_MAT.flame, yaw);
    },
  };
}

function drawSanctuary(ctx: IsisCtx): IsisStatueLabel[] {
  drawIsisFloorsAndThresholds(ctx);
  drawIsisWalls(ctx);
  drawStreetEntrance(ctx);
  drawPorticoColonnade(ctx);
  drawRaisedTemple(ctx);
  drawPurgatorium(ctx);
  drawCourtyardAltars(ctx);
  drawSanctuaryRoomFittings(ctx);
  drawSanctuaryRoofs(ctx);
  return drawIsisStatues(ctx);
}

/** Draws the full AD 79 exterior & open courtyard of the Temple of Isis (VIII.7.28) on Pompeii's DEM terrain. */
export function drawTempleOfIsis(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = isisOuterRing();
  const base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, ISIS_MAT.tuff);
  // Subtle tuff foundation plinth seating the sanctuary level above the street slope.
  const floorY = base + 0.08;
  const ctx = makeContext(m, false, isisPoint, floorY, ISIS_YAW);
  drawSanctuary(ctx);
  return floorY + 7.9 / M;
}

/** Builds the roof-off cutaway interior of the Temple of Isis with all 15 excavated rooms, open doors and room labels. */
export function isisCutawayFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids();
  const labels: FloorFixtures["labels"] = [];
  const toLocal = (uM: number, vM: number): Point2 => {
    const [wx, wz] = isisPoint(uM, vM);
    const [px, , pz] = toPlan(frame, [wx, 0, wz]);
    return [px - frame.x, pz - frame.z];
  };
  // Floor sits at y = 0.14 scene units above floor.base (cleanly above default SLAB 0.065 and exterior cutaway sill 0.078).
  const ctx = makeContext(m, true, toLocal, 0.14, ISIS_YAW - frame.yaw);
  const statueLabels = drawSanctuary(ctx);
  for (const s of statueLabels) {
    const [lx, lz] = toLocal(s.uM, s.vM);
    labels.push({ name: s.name, at: [lx, 0.14 + s.yM / M, lz] });
  }
  for (const room of ISIS_ROOMS) {
    const [lx, lz] = toLocal(room.labelAt[0], room.labelAt[1]);
    const ly = 0.14 + ((room.floorYM ?? 0) + 1.45) / M;
    labels.push({ name: room.name, at: [lx, ly, lz] });
  }
  const [nx, nz] = toLocal(6, 0);
  templeNotes(ISIS_TEMPLE).forEach((name, i) => labels.push({ name, at: [nx, 0.14 + noteHeightM(i) / M, nz] }));
  return [{ faces: m.faces, labels }];
}
