// True-scale AD 79 interiors for the Basilica of Pompeii (VIII.1.1), Building of Eumachia (VII.9.1)
// and Macellum (VII.9.7-8), aligned to their P-LOD plans, Forum exteriors and painted portico walls.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import {
  MAT, axisOf, createPlanBridge, drawBronzeBrazier, drawCultPedestal, drawMarketStall,
  drawRoundLathe, drawSacrificialAltar, drawStairRun, openStaffRooms,
  pompeiiBasilicaFinish, pompeiiForumHallFinish, pompeiiMacellumFinish,
} from "./pompeii-sacred-civic-kit.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const spareCivic = (_floor: number, slot: number): StreetRoom =>
  slot % 2 ? room("archive", "Tabularium") : room("storage", "Cella Penaria");

// Open Forum/street entries avoiding neighboring parcel footprints on the walk graph.
export const basilicaEntry = (): Point2 => forumPoint(-22, 60);
export const eumachiaEntry = (): Point2 => forumPoint(16, 25);
export const macellumEntry = (): Point2 => forumPoint(16, -57);

/** Basilica of Pompeii (VIII.1.1, P-LOD r8-i1-p1 5 spaces): open 28-column nave, clear aisles, western tribunal, eastern chalcidicum. */
export function basilicaPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-tribunal", "Magistrates' Bench")],
    spare: spareCivic,
    storeys: 1, eave: 5.2, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(10, width * 0.52), through: b.centre },
    finish: pompeiiBasilicaFinish,
    what: "Basilica of Pompeii (VIII.1.1): open 28-column nave, north/south aisles, western raised tribunal and eastern chalcidicum",
    fixtures: (frame) => basilicaFixturesV2(frame, map, b),
  };
}

function basilicaFixturesV2(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  // [excavated] Hard cocciopesto floor across main nave and aisles (space-2) inside First Style perimeter walls.
  br.paveFootprint(MAT.cocciopesto);
  const f = br.metreFrame(forumPoint(-59.1, 60.85), br.yGround, forumYaw);

  // [excavated] Space-1: five-doorway eastern chalcidicum vestibule paved in travertine slabs with Nocera tuff piers.
  f.box(29.5, 0, 0.02, 6.2, 23.0, 0.08, MAT.travertine);
  for (let i = 0; i < 6; i++) {
    const pv = -10.0 + (20.0 * i) / 5;
    f.box(32.1, pv, 0.08, 0.95, 0.95, 3.6, MAT.tuff);
    if (i > 0 && i < 5) f.col(26.6, pv, 0.08, 0.36, 3.4, "ionic", MAT.marble);
  }
  // [excavated] Space-2: 28 giant fluted brick-and-stucco columns (12 N + 12 S + 2 inner E + 2 inner W) framing the open nave.
  const uW = -21.8, uE = 23.2, aisleV = 6.35;
  for (const side of [-1, 1] as const) {
    f.colRow(uW, side * aisleV, uE, side * aisleV, 12, 0.04, 0.48, 3.8, "ionic", MAT.marble, MAT.marbleShade);
    for (const bu of [-12, 0, 12]) f.box(bu, side * 9.8, 0.04, 3.6, 0.52, 0.46, MAT.wood);
  }
  for (const endU of [uW, uE]) {
    for (const fv of [-2.15, 2.15]) f.col(endU, fv, 0.04, 0.48, 3.8, "ionic", MAT.marble, MAT.marbleShade);
  }
  // [excavated] Space-3: raised western judicial tribunal (suggestus) with marble facing, 6 Corinthian columns & curule seats.
  const tribU = -29.2;
  f.box(tribU, 0, 0.04, 5.8, 10.2, 1.75, MAT.travertine);
  f.box(tribU, 0, 1.79, 6.0, 10.4, 0.14, MAT.marble);
  f.colRow(tribU + 2.4, -4.4, tribU + 2.4, 4.4, 6, 1.93, 0.28, 2.8, "corinthian");
  for (const sv of [-1.6, 0, 1.6]) f.box(tribU - 0.6, sv, 1.93, 0.72, 0.78, 0.56, MAT.wood);
  // [excavated] Spaces 4 and 5: north and south tribunal flanking stairs / service bays.
  for (const side of [-1, 1] as const) {
    drawStairRun(f, tribU + 3.2, tribU - 1.2, side * 5.85, 1.4, 0.04, 1.85, 6, MAT.marbleShade);
  }
  // [excavated] Bronze equestrian statue pedestal on axis before the western tribunal.
  f.box(-23.2, 0, 0.04, 2.4, 1.6, 1.25, MAT.marble);
  f.box(-23.2, 0, 1.29, 1.6, 0.72, 1.35, MAT.bronze);
  drawBronzeBrazier(f, -25.4, -2.4, 0.04);
  drawBronzeBrazier(f, -25.4, 2.4, 0.04);

  f.label("Judicial Tribunal (Suggestus)", tribU, 0, 2.8);
  f.label("28-Column Open Nave", 0.5, 0, 2.2);
  f.label("North Aisle", 0.5, -8.8, 1.4);
  f.label("South Aisle", 0.5, 8.8, 1.4);
  f.label("Chalcidicum Vestibule", 29.5, 0, 1.8);
  f.label("Equestrian Statue Base", -23.2, 0, 2.5);
  return br.finish();
}

/** Building of Eumachia (VII.9.1, P-LOD r7-i9-p1 15 spaces): chalcidicum, porticoed court, eastern apses and cryptoporticus. */
export function eumachiaPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-guild", "Fullers' Guild Station")],
    spare: spareCivic,
    storeys: 1, eave: 4.2, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(9, width * 0.44), through: b.centre },
    finish: pompeiiForumHallFinish,
    what: "Building of Eumachia (VII.9.1): marble chalcidicum, porticoed courtyard, eastern apses and covered cryptoporticus",
    fixtures: (frame) => eumachiaFixtures(frame, map, b),
  };
}

function eumachiaFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.cocciopesto);
  const lf = landmarkFrame([
    forumPoint(26.6, 6.6), forumPoint(89.4, 13.1), forumPoint(85.6, 50.7), forumPoint(22.8, 44.2),
  ]);
  const lenM = lf.halfU * 1.94 * M, widM = lf.halfV * 1.94 * M;
  const wingM = Math.min(2.8, lf.halfV * 1.94 * 0.2) * M;
  const west = lf.u[0] <= 0 ? 1 : -1;
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, lf.yaw);

  // [excavated] Space-1: western marble-paved Chalcidicum porch facing the Forum with 7 Corinthian columns & facade niches (spaces 2-8).
  const chalU = west * (lenM / 2 - wingM * 0.55);
  f.box(chalU, 0, 0.02, wingM * 1.15, widM * 0.96, 0.08, MAT.marble);
  f.colRow(west * (lenM / 2 - 0.5), -widM * 0.42, west * (lenM / 2 - 0.5), widM * 0.42, 7, 0.1, 0.36, 3.4, "corinthian");
  for (const nv of [-widM * 0.34, -widM * 0.17, widM * 0.17, widM * 0.34]) {
    f.box(west * (lenM / 2 - wingM + 0.5), nv, 0.1, 1.15, 1.4, 1.05, MAT.marbleShade);
  }
  // [excavated] Space-9: central open white marble Porticoed Courtyard framed by 4-sided Corinthian colonnade inside Third Style walls.
  const courtL = lenM - wingM * 2.35, courtW = widM - wingM * 2.05;
  f.box(west * 0.8, 0, 0.03, courtL, courtW, 0.08, MAT.marble);
  const colU0 = -courtL * 0.44 + west * 0.8, colU1 = courtL * 0.44 + west * 0.8;
  for (const side of [-1, 1] as const) {
    f.colRow(colU0, side * (courtW * 0.46), colU1, side * (courtW * 0.46), 9, 0.11, 0.32, 3.2, "corinthian");
  }
  for (const endU of [colU0, colU1]) {
    f.colRow(endU, -courtW * 0.38, endU, courtW * 0.38, 6, 0.11, 0.32, 3.2, "corinthian");
  }
  f.box(west * 2.5, 0, 0.11, 2.2, 2.2, 0.36, MAT.marble);
  f.box(west * 2.5, 0, 0.47, 1.6, 1.6, 0.06, MAT.water);

  // [excavated] Space-10: deep eastern semicircular Apse of Concordia Augusta + flanking eastern exedrae/apses (spaces 11 and 15).
  const apseU = -west * (lenM / 2 - wingM - 1.6);
  f.box(apseU, 0, 0.05, 5.2, 9.4, 0.24, MAT.marble);
  for (const side of [-1, 1] as const) {
    f.col(apseU + west * 2.2, side * 3.8, 0.29, 0.34, 3.4, "corinthian");
    f.box(apseU, side * (widM * 0.26), 0.05, 4.8, 6.2, 0.14, MAT.marbleShade);
    f.box(apseU - west * 1.4, side * (widM * 0.26), 0.19, 1.1, 3.4, 0.62, MAT.marble);
  }
  drawCultPedestal(f, apseU - west * 1.1, 0, 0.29, 1.8, 3.0, 1.1, 1);

  // [excavated] Space-12: covered U-shaped Cryptoporticus + rear statue niche of Eumachia (spaces 13-14) + [reconstructed] wool tables.
  for (const side of [-1, 1] as const) {
    const cryptV = side * (widM / 2 - wingM * 0.5);
    for (const tu of [-lenM * 0.22, 0, lenM * 0.22]) {
      f.box(tu, cryptV, 0.02, 2.4, 1.05, 0.78, MAT.wood);
      f.box(tu - 0.5, cryptV, 0.8, 0.82, 0.72, 0.26, MAT.linen);
      f.box(tu + 0.5, cryptV, 0.8, 0.74, 0.68, 0.24, MAT.crimson);
    }
  }
  const nicheU = -west * (lenM / 2 - 1.5);
  f.box(nicheU, 0, 0.04, 1.8, 2.8, 0.92, MAT.marble);
  f.box(nicheU, 0, 0.96, 0.58, 0.58, 1.45, MAT.marbleShade);

  f.label("Porticoed Courtyard", west * 2.5, 0, 2.2);
  f.label("Chalcidicum Porch", chalU, 0, 2.0);
  f.label("Apse of Concordia Augusta", apseU, 0, 2.5);
  f.label("Cryptoporticus (Crypta)", 0, widM / 2 - wingM * 0.5, 1.6);
  f.label("Eumachia Statue Niche", nicheU, 0, 2.4);
  return br.finish();
}

/** Macellum (VII.9.7-8, P-LOD r7-i9-p8): 12-column tholos with fish basin, perimeter stalls, sloping fish counter & cult shrine. */
export function macellumPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-market", "Market Merchants")],
    spare: spareCivic,
    storeys: 1, eave: 3.8, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(8, width * 0.44), through: b.centre },
    finish: pompeiiMacellumFinish,
    what: "Macellum (VII.9.7-8): 12-column circular tholos with fish basin, perimeter market stalls, sloping fish counter and imperial shrine",
    fixtures: (frame) => macellumFixtures(frame, map, b),
  };
}

function macellumFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.cocciopesto);
  const lf = landmarkFrame([
    forumPoint(25, -71.7), forumPoint(74, -66.8), forumPoint(71, -36.8), forumPoint(22, -41.7),
  ]);
  const lenM = lf.halfU * 1.94 * M, widM = lf.halfV * 1.94 * M;
  const shopD = Math.min(2.4, lf.halfV * 1.94 * 0.18) * M;
  const east = lf.u[0] >= 0 ? 1 : -1;
  const southSign = lf.v[1] >= 0 ? 1 : -1;
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, lf.yaw);

  // [excavated] Central 12-column circular tholos pavilion with dodecagonal marble plinth, fish-washing basin and drain.
  const rM = Math.min(2.65, Math.min(lf.halfU, lf.halfV) * 1.94 * 0.2) * M;
  drawRoundLathe(f, 0, 0, [[rM, 0], [rM, 0.48], [0, 0.48]], 12, MAT.marble);
  drawRoundLathe(f, 0, 0, [[rM * 0.56, 0.48], [rM * 0.56, 0.72], [rM * 0.48, 0.72]], 12, MAT.marbleShade);
  drawRoundLathe(f, 0, 0, [[rM * 0.47, 0.64], [0, 0.64]], 12, MAT.water);
  f.box(rM * 0.65, 0, 0.04, rM * 0.7, 0.42, 0.08, MAT.basalt);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    f.col(Math.cos(a) * rM * 0.84, Math.sin(a) * rM * 0.84, 0.48, 0.28, 3.0, "tuscan");
  }
  // [excavated] North & south portico colonnades aligned with Fourth Style walls + perimeter market stalls / tabernae.
  for (const side of [-1, 1] as const) {
    const colV = side * (widM / 2 - shopD - 0.55);
    f.colRow(-lenM * 0.36, colV, lenM * 0.36, colV, 8, 0.04, 0.26, 2.8, "tuscan");
    const stallV = side * (widM / 2 - shopD * 0.48);
    const stallCount = side === southSign ? 7 : 5;
    for (let i = 0; i < stallCount; i++) {
      const su = -lenM * 0.35 + ((lenM * 0.7) * i) / (stallCount - 1);
      drawMarketStall(f, su, stallV, 0.04, 2.8, 0.95, side === southSign && i % 2 === 0);
    }
  }
  // [excavated] Eastern raised Imperial Cult Shrine (aedicula), SE sloping fish counter (cetarium) & NE guild banquet room.
  const eastU = east * (lenM / 2 - shopD * 0.75);
  f.box(eastU, 0, 0.04, shopD * 1.4, 8.4, 0.82, MAT.marble);
  drawStairRun(f, eastU - east * (shopD * 0.7 + 1.5), eastU - east * shopD * 0.7, 0, 5.2, 0.04, 0.86, 4, MAT.marbleShade);
  drawCultPedestal(f, eastU + east * 1.4, 0, 0.86, 1.4, 4.4, 0.92, 3);
  drawSacrificialAltar(f, eastU - east * 4.2, 0, 0.04, 0.75);

  const fishV = southSign * (widM * 0.29);
  f.box(eastU, fishV, 0.04, shopD * 1.3, 6.2, 0.06, MAT.marbleShade);
  f.box(eastU + east * 0.6, fishV, 0.1, 1.35, 5.2, 0.88, MAT.marble);
  f.box(eastU - east * 0.15, fishV, 0.1, 0.72, 5.2, 0.72, MAT.marbleShade);
  f.box(eastU - east * 0.75, fishV, 0.08, 0.48, 5.2, 0.08, MAT.water);

  const guildV = -southSign * (widM * 0.29);
  f.box(eastU, guildV, 0.04, shopD * 1.25, 5.8, 0.06, MAT.travertine);
  f.box(eastU, guildV, 0.1, 1.4, 1.4, 0.65, MAT.marble);
  for (const dv of [-2.0, 2.0]) f.box(eastU, guildV + dv, 0.1, 3.6, 0.85, 0.48, MAT.wood);

  f.label("12-Column Tholos & Fish Basin", 0, 0, 2.2);
  f.label("Imperial Cult Shrine", eastU, 0, 2.4);
  f.label("Sloping Fish Counter", eastU, fishV, 1.6);
  f.label("Perimeter Market Stalls", 0, southSign * (widM / 2 - shopD * 0.48), 1.4);
  f.label("Guild Banquet Room", eastU, guildV, 1.4);
  return br.finish();
}
