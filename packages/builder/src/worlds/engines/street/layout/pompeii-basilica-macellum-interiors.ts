// True-scale AD 79 interiors for the Basilica of Pompeii (VIII.1.1), Building of Eumachia (VII.9.1)
// and Macellum (VII.9.7-8), aligned to their P-LOD plans, Forum exteriors and painted portico walls.
import { drawStatueModel, frameSink, statueModels } from "./pompeii-statues.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { forumPoint } from "./pompeii-forum-frame.ts";
import {
  MAT, axisOf, createPlanBridge, drawBronzeBrazier, drawCurvedApse,
  drawMarketStall, drawRoundLathe, drawSacrificialAltar, drawStairRun, openStaffRooms,
  pompeiiBasilicaFinish, pompeiiForumHallFinish, pompeiiMacellumFinish,
} from "./pompeii-sacred-civic-kit.ts";
import { drawCultPedestal } from "./pompeii-sacred-pedestal.ts";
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
  // [excavated] Hard cocciopesto floor across main nave and aisles (space-2).
  br.paveFootprint(MAT.cocciopesto);
  // Derive interior frame directly from the map.json Basilica footprint so aisles and colonnades sit centered inside b.rings[0].
  const lf = landmarkFrame(b.rings[0] ?? []);
  const east = lf.u[0] >= 0 ? 1 : -1;
  const yaw = east > 0 ? lf.yaw : lf.yaw + Math.PI;
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, yaw);
  const uSpan = f.spanU(0, 0.5) ?? [-33.0, 33.0];
  const vSpan = f.spanV(0, 0.5) ?? [-12.5, 12.5];
  const uMin = uSpan[0], uMax = uSpan[1], vMid = (vSpan[0] + vSpan[1]) / 2;
  const halfW = (vSpan[1] - vSpan[0]) / 2;

  // [excavated] Space-1: five-doorway eastern chalcidicum vestibule paved in travertine slabs with Nocera tuff piers.
  const chalU = uMax - 3.6;
  const chalSpan = f.spanV(chalU, 0.6) ?? [vMid - 11.2, vMid + 11.2];
  const chalW = Math.min(23.0, chalSpan[1] - chalSpan[0]);
  const chalVC = (chalSpan[0] + chalSpan[1]) / 2;
  f.box(chalU, chalVC, 0.02, 5.8, chalW, 0.08, MAT.travertine);
  const pierSpan = Math.min(20.0, chalW - 1.6);
  for (let i = 0; i < 6; i++) {
    const pv = chalVC - pierSpan / 2 + (pierSpan * i) / 5;
    f.box(uMax - 0.9, pv, 0.08, 0.92, 0.92, 3.6, MAT.tuff);
    if (i > 0 && i < 5) f.col(uMax - 6.2, pv, 0.08, 0.36, 3.4, "ionic", MAT.marble);
  }
  // [excavated] Space-2: 28 giant fluted brick-and-stucco columns (12 N + 12 S + 2 inner E + 2 inner W) framing the open nave.
  const uW = uMin + 11.2, uE = uMax - 9.4;
  const aisleV = Math.min(6.35, halfW * 0.52);
  const benchV = Math.min(9.8, halfW - 1.45);
  for (const side of [-1, 1] as const) {
    f.colRow(uW, vMid + side * aisleV, uE, vMid + side * aisleV, 12, 0.04, 0.48, 3.8, "ionic", MAT.marble, MAT.marbleShade);
    for (const bu of [-12, 0, 12]) f.box(bu, vMid + side * benchV, 0.04, 3.6, 0.52, 0.46, MAT.wood);
  }
  for (const endU of [uW, uE]) {
    for (const fv of [-2.15, 2.15]) f.col(endU, vMid + fv, 0.04, 0.48, 3.8, "ionic", MAT.marble, MAT.marbleShade);
  }
  // [excavated] Space-3: raised western judicial tribunal (suggestus) with marble facing, 6 Corinthian columns & curule seats.
  const tribU = uMin + 3.6;
  const tribSpan = f.spanV(tribU, 0.6) ?? [vMid - 10.5, vMid + 10.5];
  const tribVC = (tribSpan[0] + tribSpan[1]) / 2;
  f.box(tribU, tribVC, 0.04, 5.6, 10.2, 1.75, MAT.travertine);
  f.box(tribU, tribVC, 1.79, 5.8, 10.4, 0.14, MAT.marble);
  f.colRow(tribU + 2.3, tribVC - 4.4, tribU + 2.3, tribVC + 4.4, 6, 1.93, 0.28, 2.8, "corinthian");
  for (const sv of [-1.6, 0, 1.6]) f.box(tribU - 0.6, tribVC + sv, 1.93, 0.72, 0.78, 0.56, MAT.wood);
  // [excavated] Spaces 4 and 5: north and south tribunal flanking stairs / service bays.
  for (const side of [-1, 1] as const) {
    drawStairRun(f, tribU + 3.2, tribU - 1.2, tribVC + side * 5.85, 1.4, 0.04, 1.85, 6, MAT.marbleShade);
  }
  // [excavated] Bronze equestrian statue pedestal on axis before the western tribunal.
  const eqU = tribU + 6.0;
  f.box(eqU, vMid, 0.04, 2.4, 1.6, 1.25, MAT.marble);
  drawStatueModel(frameSink(f), { ...statueModels["basilica-equestrian"]!, plinthM: 0 }, { x: eqU, y: 1.29, z: vMid, yaw: Math.PI });
  drawBronzeBrazier(f, tribU + 3.8, vMid - 2.4, 0.04);
  drawBronzeBrazier(f, tribU + 3.8, vMid + 2.4, 0.04);

  f.label("Judicial Tribunal (Suggestus)", tribU, tribVC, 2.8);
  f.label("28-Column Open Nave", (uW + uE) / 2, vMid, 2.2);
  f.label("North Aisle", (uW + uE) / 2, vMid - benchV + 0.8, 1.4);
  f.label("South Aisle", (uW + uE) / 2, vMid + benchV - 0.8, 1.4);
  f.label("Chalcidicum Vestibule", chalU, chalVC, 1.8);
  f.label("Equestrian Statue Base", eqU, vMid, 2.5);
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
  // Derive frame directly from the map.json Eumachia footprint so both north and south cryptoporticus corridors sit unclipped.
  const lf = landmarkFrame(b.rings[0] ?? []);
  const east = lf.u[0] >= 0 ? 1 : -1;
  const yaw = east > 0 ? lf.yaw : lf.yaw + Math.PI;
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, yaw);
  const uSpan = f.spanU(0, 0.6) ?? [-31.0, 34.0];
  const vSpan = f.spanV(0, 0.6) ?? [-18.8, 18.8];
  const uMin = uSpan[0], uMax = uSpan[1], vMid = (vSpan[0] + vSpan[1]) / 2;
  const widM = vSpan[1] - vSpan[0], wingM = Math.min(6.4, widM * 0.175);

  // [excavated] Space-1: western marble-paved Chalcidicum porch facing the Forum with 7 Doric columns (the lower order, Mau ch. XV) & facade niches (spaces 2-8).
  const chalU = uMin + wingM * 0.55;
  const chalV = f.spanV(chalU, 0.8) ?? [vSpan[0] + 0.4, vSpan[1] - 0.4];
  const chalW = chalV[1] - chalV[0], chalVC = (chalV[0] + chalV[1]) / 2;
  f.box(chalU, chalVC, 0.02, wingM * 1.05, chalW, 0.08, MAT.marble);
  f.colRow(uMin + 0.7, chalVC - chalW * 0.42, uMin + 0.7, chalVC + chalW * 0.42, 7, 0.1, 0.36, 3.4, "doric");
  for (const nv of [-chalW * 0.34, -chalW * 0.17, chalW * 0.17, chalW * 0.34]) {
    f.box(uMin + wingM - 0.4, chalVC + nv, 0.1, 1.1, 1.4, 1.05, MAT.marbleShade);
  }
  // [excavated] Space-9: central open white marble Porticoed Courtyard framed by 4-sided Corinthian colonnade inside Third Style walls.
  const courtU0 = uMin + wingM + 1.0, courtU1 = uMax - wingM - 7.8;
  const courtL = courtU1 - courtU0, courtC = (courtU0 + courtU1) / 2;
  const courtW = widM - wingM * 2.15;
  f.box(courtC, vMid, 0.03, courtL, courtW, 0.08, MAT.marble);
  for (const side of [-1, 1] as const) {
    f.colRow(courtU0 + 1.6, vMid + side * (courtW * 0.46), courtU1 - 1.6, vMid + side * (courtW * 0.46), 9, 0.11, 0.32, 3.2, "corinthian");
  }
  for (const endU of [courtU0 + 1.6, courtU1 - 1.6]) {
    f.colRow(endU, vMid - courtW * 0.38, endU, vMid + courtW * 0.38, 6, 0.11, 0.32, 3.2, "corinthian");
  }
  f.box(courtC - 1.6, vMid, 0.11, 2.2, 2.2, 0.36, MAT.marble);
  f.box(courtC - 1.6, vMid, 0.47, 1.6, 1.6, 0.06, MAT.water);

  // [excavated] Space-10: curved eastern semicircular Apse of Concordia Augusta + curved flanking exedrae (spaces 11, 15).
  const apseU = courtU1 + 0.8, apseR = 4.5;
  drawCurvedApse(f, apseU, vMid, 0.04, apseR, 2.35, -Math.PI / 2, Math.PI / 2, 8, 0.48, MAT.marbleShade, MAT.marble, 0.24);
  for (const side of [-1, 1] as const) {
    f.col(apseU - 0.2, vMid + side * (apseR - 0.3), 0.28, 0.34, 3.4, "corinthian");
    const exV = vMid + side * (courtW * 0.38);
    drawCurvedApse(f, apseU, exV, 0.04, 2.6, 1.85, -Math.PI / 2, Math.PI / 2, 6, 0.38, MAT.marbleShade, MAT.marble, 0.14);
    f.box(apseU + 1.1, exV, 0.18, 0.9, 2.8, 0.56, MAT.marble);
  }
  drawCultPedestal(f, apseU + apseR * 0.44, vMid, 0.28, 1.65, 2.8, 1.1, ["basilica-tribunal-statue"], "-u");

  // [excavated] East cryptoporticus dividing wall separating the apse/exedrae from the rear covered crypta & Eumachia niche.
  const divU = apseU + apseR + 0.85;
  f.box(divU, vMid, 0.04, 0.48, courtW * 0.82, 2.2, MAT.plaster);

  // [excavated] Space-12: covered U-shaped Cryptoporticus (north, south & east arms) + [reconstructed] cloth inspection tables.
  for (const tu of [courtC - courtL * 0.32, courtC, courtC + courtL * 0.32]) {
    const sv = f.spanV(tu, 1.35) ?? [vSpan[0] + 1.2, vSpan[1] - 1.2];
    const northV = Math.max(sv[0] + 0.9, vMid - widM / 2 + wingM * 0.46);
    const southV = Math.min(sv[1] - 0.9, vMid + widM / 2 - wingM * 0.46);
    for (const cryptV of [northV, southV]) {
      f.box(tu, cryptV, 0.02, 2.4, 1.05, 0.78, MAT.wood);
      f.box(tu - 0.5, cryptV, 0.8, 0.82, 0.72, 0.26, MAT.linen);
      f.box(tu + 0.5, cryptV, 0.8, 0.74, 0.68, 0.24, MAT.crimson);
    }
  }
  // [excavated] Rear Eumachia statue niche (spaces 13-14) in the eastern cryptoporticus arm (CIL X 810-811).
  const nicheU = uMax - 1.9;
  f.box(nicheU, vMid, 0.04, 1.7, 2.8, 0.92, MAT.marble);
  drawStatueModel(frameSink(f), { ...statueModels["eumachia-honorific"]!, plinthM: .35 }, { x: nicheU, y: 0.96, z: vMid, yaw: Math.PI });
  for (const side of [-1, 1] as const) {
    f.box(divU + (nicheU - divU) * 0.52, vMid + side * (courtW * 0.34), 0.02, 1.1, 2.2, 0.78, MAT.wood);
  }

  f.label("Porticoed Courtyard", courtC, vMid, 2.2);
  f.label("Chalcidicum Porch", chalU, chalVC, 2.0);
  f.label("Apse of Concordia Augusta", apseU + 1.8, vMid, 2.5);
  f.label("North Cryptoporticus", courtC, vMid - widM / 2 + wingM * 0.46, 1.6);
  f.label("South Cryptoporticus", courtC, vMid + widM / 2 - wingM * 0.46, 1.6);
  f.label("Eumachia Statue Niche", nicheU, vMid, 2.4);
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
  // Derive frame directly from the map.json Macellum footprint so all north stalls and 11 south tabernae fit cleanly inside.
  const lf = landmarkFrame(b.rings[0] ?? []);
  const east = lf.u[0] >= 0 ? 1 : -1;
  const yaw = east > 0 ? lf.yaw : lf.yaw + Math.PI;
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, yaw);
  const uSpan = f.spanU(0, 0.6) ?? [-23.0, 26.0];
  const vSpan = f.spanV(0, 0.6) ?? [-12.0, 18.8];
  const uMin = uSpan[0], uMax = uSpan[1], vNorth = vSpan[0], vSouth = vSpan[1];
  const courtV = vNorth + (vSouth - vNorth) * 0.44;
  const shopD = 4.6;

  // [excavated] Central 12-column circular tholos pavilion with dodecagonal marble plinth, fish basin and drain ON TOP of plinth.
  const rM = 5.4;
  drawRoundLathe(f, 0, courtV, [[rM, 0], [rM, 0.48], [0, 0.48]], 12, MAT.marble);
  drawRoundLathe(f, 0, courtV, [[rM * 0.56, 0.48], [rM * 0.56, 0.72], [rM * 0.48, 0.72]], 12, MAT.marbleShade);
  drawRoundLathe(f, 0, courtV, [[rM * 0.47, 0.64], [0, 0.64]], 12, MAT.water);
  // [excavated] Basalt fish-drain channel sitting cleanly ON the plinth top (z = 0.48) and stepping down to the court gutter.
  f.box(rM * 0.78, courtV, 0.48, rM * 0.44, 0.46, 0.06, MAT.basalt);
  f.box(rM + 1.5, courtV, 0.04, 2.8, 0.44, 0.06, MAT.basalt);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    f.col(Math.cos(a) * rM * 0.84, courtV + Math.sin(a) * rM * 0.84, 0.48, 0.28, 3.0, "tuscan");
  }
  // [excavated] North & south portico colonnades aligned inside the excavated courtyard.
  const colU0 = uMin + 4.8, colU1 = uMax - 9.4;
  const northColV = vNorth + 3.8, southColV = vSouth - shopD - 2.2;
  f.colRow(colU0, northColV, colU1, northColV, 8, 0.04, 0.26, 2.8, "tuscan");
  f.colRow(colU0, southColV, colU1, southColV, 8, 0.04, 0.26, 2.8, "tuscan");

  // [excavated] North portico market stalls (all 5 fitted inside the real north footprint edge with zero clipping).
  for (let i = 0; i < 5; i++) {
    const su = colU0 + ((colU1 - colU0) * i) / 4;
    const sv = f.spanV(su, 0.9) ?? [vNorth + 0.9, vSouth - 0.9];
    const nStallV = Math.max(sv[0] + 0.9, northColV - 1.85);
    drawMarketStall(f, su, nStallV, 0.04, 2.6, 0.92, false);
  }
  // [excavated] South range: 11 partitioned internal food shops (tabernae, Mau ch. XII) with masonry party walls and counters.
  const shopCount = 11, sU0 = uMin + 2.4, sU1 = uMax - 8.2, bayW = (sU1 - sU0) / shopCount;
  const southShopV = vSouth - shopD * 0.52;
  for (let i = 0; i <= shopCount; i++) {
    const wu = sU0 + bayW * i;
    f.box(wu, southShopV, 0.04, 0.34, shopD - 0.35, 1.55, MAT.brick);
  }
  for (let i = 0; i < shopCount; i++) {
    const su = sU0 + bayW * (i + 0.5);
    drawMarketStall(f, su, southShopV - shopD * 0.22, 0.04, bayW - 0.72, 0.88, i % 2 === 0);
  }

  // [excavated] Eastern raised Imperial Cult Shrine (aedicula), SE sloping fish counter (cetarium) & NE guild banquet room.
  const eastU = uMax - 4.0;
  f.box(eastU, courtV, 0.04, 6.4, 8.2, 0.82, MAT.marble);
  drawStairRun(f, eastU - 4.7, eastU - 3.2, courtV, 5.2, 0.04, 0.86, 4, MAT.marbleShade);
  drawCultPedestal(f, eastU + 1.4, courtV, 0.86, 1.4, 4.4, 0.92, ["macellum-shrine-statues", "macellum-shrine-statues", "macellum-shrine-statues"], "-u");
  drawSacrificialAltar(f, eastU - 6.2, courtV, 0.04, 0.75);

  const fishV = Math.min(vSouth - 3.4, courtV + 8.6);
  f.box(eastU, fishV, 0.04, 6.0, 5.8, 0.06, MAT.marbleShade);
  f.box(eastU + 0.6, fishV, 0.1, 1.35, 4.8, 0.88, MAT.marble);
  f.box(eastU - 0.15, fishV, 0.1, 0.72, 4.8, 0.72, MAT.marbleShade);
  f.box(eastU - 0.75, fishV, 0.08, 0.48, 4.8, 0.08, MAT.water);

  const guildV = Math.max(vNorth + 3.2, courtV - 8.2);
  f.box(eastU, guildV, 0.04, 5.6, 5.4, 0.06, MAT.travertine);
  f.box(eastU, guildV, 0.1, 1.4, 1.4, 0.65, MAT.marble);
  for (const dv of [-1.8, 1.8]) f.box(eastU, guildV + dv, 0.1, 3.4, 0.82, 0.48, MAT.wood);

  f.label("12-Column Tholos & Fish Basin", 0, courtV, 2.2);
  f.label("Imperial Cult Shrine", eastU, courtV, 2.4);
  f.label("Sloping Fish Counter", eastU, fishV, 1.6);
  f.label("11 South Food Tabernae", (sU0 + sU1) / 2, southShopV, 1.6);
  f.label("North Market Stalls", (colU0 + colU1) / 2, northColV - 1.8, 1.4);
  f.label("Guild Banquet Room", eastU, guildV, 1.4);
  return br.finish();
}
