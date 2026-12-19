// True-scale AD 79 interiors for Pompeii Forum civic halls: Curia (VIII.2.8), Western & Eastern Municipal Halls
// (VIII.2.6, VIII.2.10), Comitium (VIII.3.32), Forum Holitorium (VII.7.29) and Mensa Ponderaria (VII.7.31).
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { forumMetres, forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import {
  MAT, axisOf, createPlanBridge, drawBronzeBrazier, drawMensaMeasureTable,
  drawPostAndRail, drawScrollArmarium, openStaffRooms, pompeiiForumHallFinish, pompeiiMacellumFinish,
} from "./pompeii-sacred-civic-kit.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const spareCivic = (_floor: number, slot: number): StreetRoom =>
  slot % 2 ? room("archive", "Tabularium") : room("storage", "Cella Penaria");

export const comitiumEntry = (): Point2 => forumPoint(32, 50);
export const curiaEntry = (_map: CityMap, b: MapBuilding): Point2 => {
  const [u] = forumMetres(...b.centre);
  return forumPoint(u, 74);
};
export const holitoriumEntry = (): Point2 => forumPoint(-23, -42);

/** Curia (VIII.2.8), Western Municipal Hall (Duoviri, VIII.2.6) and Eastern Municipal Hall (Aediles, VIII.2.10). */
export function curiaAndMunicipalPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  const isCuria = b.name === "Curia of Pompeii", isWest = b.name === "Western Municipal Hall";
  const label = isCuria ? "Decuriones Seating" : isWest ? "Duoviri Clerks" : "Aediles' Clerks";
  return {
    floors: [openStaffRooms(own, "open-council", label)],
    spare: spareCivic,
    storeys: 1, eave: 4.2, fill: false, openFloors: [0], axis,
    hall: { width: isCuria ? 1.2 : Math.min(6, width * 0.44), through: b.centre },
    finish: pompeiiForumHallFinish,
    what: isCuria
      ? "Curia of Pompeii (VIII.2.8): decurion council chamber with stepped benches and southern magistrate apse"
      : isWest
        ? "Western Municipal Hall (VIII.2.6): Hall of the Duoviri with magistrate tribunal apse and tabularium"
        : "Eastern Municipal Hall (VIII.2.10): Hall of the Aediles with public archive armaria and apsidal dais",
    fixtures: (frame) => municipalHallFixtures(frame, map, b),
  };
}

function municipalHallFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  // [excavated] White and grey marble slab paving (zero Basilica 28-column nave).
  br.paveFootprint(MAT.marble);
  const ring = b.rings[0] ?? [b.centre];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of ring) {
    const [u, v] = forumMetres(x, z);
    if (u < u0) u0 = u; if (u > u1) u1 = u;
    if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  const f = br.metreFrame(forumPoint((u0 + u1) / 2, (v0 + v1) / 2), br.yGround, forumYaw);
  const isCuria = b.name === "Curia of Pompeii", isWest = b.name === "Western Municipal Hall";

  // [excavated] Southern apsidal magistrate dais / statue podium (v > 0 points south along Forum frame).
  f.box(0, 6.2, 0.04, 5.6, 2.8, 0.72, MAT.marbleShade);
  f.box(0, 7.1, 0.76, 3.2, 1.3, 0.65, MAT.marble);
  for (const side of [-1, 1] as const) f.col(side * 2.6, 5.1, 0.04, 0.26, 3.0, "corinthian");
  if (isCuria) {
    // [reconstructed] Curia council chamber: twin curule chairs on dais + 2-tier longitudinal decurion benches (subsellia).
    for (const sx of [-0.9, 0.9]) f.box(sx, 6.0, 0.76, 0.72, 0.72, 0.56, MAT.wood);
    for (const side of [-1, 1] as const) {
      // Push two-tier decurion subsellia cleanly against the side walls (4.75 m / 3.80 m) leaving seats clear at 2.85 m.
      f.box(side * 4.75, -0.4, 0.04, 0.95, 10.4, 0.82, MAT.marbleShade);
      f.box(side * 3.8, -0.4, 0.04, 0.9, 10.4, 0.44, MAT.wood);
      f.box(side * 4.75, -0.4, 0.86, 0.78, 10.2, 0.14, MAT.wood);
    }
    drawBronzeBrazier(f, 0, 2.2, 0.04);
    f.label("Ordo Decurionum Benches", 0, -0.4, 1.5);
    f.label("Magistrate Dais & Apse", 0, 6.2, 2.0);
  } else {
    // [excavated] Hall of Duoviri (west) & Hall of Aediles (east): apsidal podium, scroll armaria & inspection tables.
    f.box(0, 6.0, 0.76, 0.82, 0.76, 0.58, MAT.wood);
    for (const side of [-1, 1] as const) {
      for (const av of [-3.6, -1.2, 1.2]) drawScrollArmarium(f, side * 3.5, av, 0.04, 0.55, 1.65);
      f.box(side * 1.85, -1.8, 0.04, 1.15, 2.4, 0.76, MAT.wood);
      f.box(side * 1.85, -1.8, 0.8, 0.42, 0.58, 0.08, MAT.linen);
    }
    drawBronzeBrazier(f, 0, 1.8, 0.04);
    if (!isWest) f.box(0, -4.6, 0.04, 1.2, 0.82, 0.68, MAT.bronze);
    f.label(isWest ? "Duoviri Tribunal Apse" : "Aediles' Archive Apse", 0, 6.2, 2.0);
    f.label("Tabularium Armaria", 0, -1.8, 1.6);
  }
  f.label("Forum Vestibule", 0, -6.2, 1.3);
  return br.finish();
}

/** Comitium (VIII.3.32, P-LOD r8-i3-p32 spaces 1-3): open voting court, south suggestum podium, pier screens & saepta. */
export function comitiumPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-assembly", "Polling Magistrates")],
    spare: spareCivic,
    storeys: 1, eave: 4.0, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(8, width * 0.44), through: b.centre },
    finish: pompeiiForumHallFinish,
    what: "Comitium (VIII.3.32): open-air colonial voting court with raised southern suggestum podium and Forum pier screen",
    fixtures: (frame) => comitiumFixtures(frame, map, b),
  };
}

function comitiumFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.travertine);
  // Fit Comitium directly to its map.json footprint so all 6 north piers and the entire south suggestum sit unclipped.
  const ring = b.rings[0] ?? [b.centre];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of ring) {
    const [u, v] = forumMetres(x, z);
    if (u < u0) u0 = u; if (u > u1) u1 = u;
    if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  const f = br.metreFrame(forumPoint((u0 + u1) / 2, (v0 + v1) / 2), br.yGround, forumYaw);
  const uSpan = f.spanU(0, 0.5) ?? [-(u1 - u0) / 2 + 0.5, (u1 - u0) / 2 - 0.5];
  const westU = uSpan[0] + 0.45, eastU = uSpan[1] - 0.55;

  // [excavated] West Forum pier colonnade (7 piers along west edge).
  const wSpan = f.spanV(westU, 0.85) ?? [-8.5, 8.5];
  f.colRow(westU, wSpan[0], westU, wSpan[1], 7, 0.04, 0.34, 3.2, "corinthian");

  // [excavated] All 6 north Via dell'Abbondanza entrance piers following the real sloping northern footprint edge.
  for (let i = 0; i < 6; i++) {
    const pu = westU + 1.8 + ((eastU - westU - 2.6) * i) / 5;
    const nSpan = f.spanV(pu, 0.65);
    const pv = nSpan ? nSpan[0] : -8.2;
    f.box(pu, pv, 0.04, 0.78, 0.78, 3.0, MAT.tuff);
  }
  // [excavated] Raised southern voting podium (suggestum, spaces 2 & 3) fitted cleanly inside the southern recess.
  const sCenterU = (westU + eastU) / 2 - 2.4;
  const sSpanV = f.spanV(sCenterU, 0.55) ?? [-9.0, 9.2];
  const podV = sSpanV[1] - 1.85;
  const podSpanU = f.spanU(podV, 0.65) ?? [westU + 1.2, eastU - 5.2];
  const podLen = Math.min(13.2, podSpanU[1] - podSpanU[0] - 0.6);
  const podU = (podSpanU[0] + podSpanU[1]) / 2;
  f.box(podU, podV, 0.04, podLen, 3.2, 1.1, MAT.marble);
  for (let s = 0; s < 3; s++) {
    f.box(podU, podV - 2.8 + s * 0.55, 0.04, podLen - 0.3, 0.55, (s + 1) * 0.32, MAT.travertine);
  }
  for (const dm of [-3.2, 0, 3.2]) f.box(podU + dm, podV + 0.15, 1.14, 0.72, 0.72, 0.54, MAT.wood);

  // [excavated] Eastern wall statue niches inside real east footprint boundary.
  for (const nv of [-4.0, 0, 4.0]) {
    const eSpan = f.spanU(nv, 0.85);
    const nu = eSpan ? eSpan[1] - 0.55 : eastU - 0.5;
    f.box(nu, nv, 0.04, 1.05, 1.6, 1.05, MAT.marbleShade);
  }
  // [reconstructed] Open post-and-rail timber voting lanes (saepta, Roman Saepta Julia analogy; never solid walls).
  for (const su of [podU - 4.0, podU, podU + 4.0]) {
    const rv = f.spanV(su, 2.8) ?? [-6.5, 4.5];
    drawPostAndRail(f, su, Math.max(rv[0], -5.2), su, Math.min(podV - 4.2, 2.4), 0.04, 0.94, 5, MAT.timber);
  }
  drawBronzeBrazier(f, podU, podV - 3.6, 0.04);
  f.label("Voting Podium (Suggestum)", podU, podV, 2.2);
  f.label("Voting Rails (Saepta)", podU, -1.4, 1.5);
  f.label("Forum Pier Screen", westU + 0.8, 0, 2.0);
  return br.finish();
}

/** Forum Holitorium (VII.7.29, P-LOD r7-i7-p29 space 1): brick-piered grain & produce market hall. */
export function holitoriumPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-horreum", "Grain Keepers")],
    spare: spareCivic,
    storeys: 1, eave: 4.5, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(4.2, width * 0.44), through: b.centre },
    finish: pompeiiMacellumFinish,
    what: "Forum Holitorium (VII.7.29): brick-piered grain and produce hall with sunken dolia and timber storage bins",
    fixtures: (frame) => holitoriumFixtures(frame, map, b),
  };
}

function holitoriumFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  // [excavated] Unfinished in AD 79 with bare compacted earth/tuff floor inside opus latericium brick shell (Mau ch. XI).
  br.paveFootprint(MAT.tuff);
  const f = br.metreFrame(forumPoint(-30.8, -42.7), br.yGround, forumYaw);

  // [excavated] Massive red brick (opus latericium) Forum frontage piers & partial transverse cross-wall (matches holitorium()).
  for (const v of [-59.5, -56.8, -52.1, -48.6, -44, -42.3, -38, -35, -30.8, -26]) {
    f.box(4.2, v + 42.7, 0.04, 0.72, 0.72, 3.2, MAT.brick);
  }
  for (const sign of [-1, 1] as const) f.box(sign * 3.7, -0.5, 0.04, 1.5, 0.5, 2.8, MAT.brick);
  // [reconstructed] Timber grain bins, terracotta dolia and produce tally table (Roman public horrea analogy; hall unfinished in AD 79).
  for (let i = 0; i < 6; i++) {
    const gv = -13.5 + i * 2.2;
    f.box(-2.4, gv, 0.04, 1.6, 1.5, 0.78, MAT.wood);
    f.box(-2.4, gv, 0.82, 1.3, 1.2, 0.14, MAT.ochre);
    f.oval(0.6, gv, 0.48, 0.46, 0.46, MAT.terracotta, 10);
  }
  for (let i = 0; i < 5; i++) {
    const pv = 2.5 + i * 2.6;
    f.box(-2.4, pv, 0.04, 1.7, 1.6, 0.72, MAT.timber);
    f.oval(0.8, pv, 0.55, 0.22, 0.22, MAT.terracotta, 8);
    f.oval(1.4, pv + 0.45, 0.55, 0.22, 0.22, MAT.terracotta, 8);
  }
  f.box(0.5, -0.5, 0.04, 1.2, 2.2, 0.78, MAT.wood);
  f.box(0.5, -0.5, 0.82, 0.35, 0.35, 0.42, MAT.bronze);

  f.label("Opus Latericium Pier Bays", 3.6, -6.0, 2.2);
  f.label("Grain Bins & Dolia (Reconstructed)", -1.4, -8.0, 1.5);
  f.label("Tally Table (Reconstructed)", 0.5, -0.5, 1.5);
  return br.finish();
}

/** Forum Custodes Post (VII.7.28, P-LOD r7-i7-p28 space 1): single excavated chamber, zero filler partitions. */
export function forumWatchPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-watch", "Custodes Post")],
    spare: spareCivic,
    storeys: 1, eave: 3.4, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(2.6, width * 0.45), through: b.centre },
    finish: pompeiiMacellumFinish,
    what: "Forum Custodes Post (VII.7.28): single excavated watch chamber with cocciopesto floor and reconstructed patrol gear",
    fixtures: (frame) => {
      const br = createPlanBridge(frame, map, b);
      br.paveFootprint(MAT.cocciopesto);
      const f = br.metreFrame(b.centre, br.yGround, forumYaw);
      const uSpan = f.spanU(0, 0.6) ?? [-3.0, 3.0], vSpan = f.spanV(0, 0.6) ?? [-2.2, 2.2];
      const uMid = (uSpan[0] + uSpan[1]) / 2, vMid = (vSpan[0] + vSpan[1]) / 2;
      // [reconstructed] Wooden guard bench, oil-lamp/bucket rack, bronze water situlae and charcoal brazier (type-spec.md sec. 12).
      f.box(uMid, vSpan[0] + 0.65, 0.04, Math.min(2.4, uSpan[1] - uSpan[0] - 1.2), 0.52, 0.46, MAT.wood);
      f.box(uSpan[1] - 0.65, vMid, 0.04, 0.52, Math.min(1.8, vSpan[1] - vSpan[0] - 1.0), 1.25, MAT.timber);
      for (const dv of [-0.45, 0.45]) f.oval(uSpan[1] - 1.25, vMid + dv, 0.24, 0.16, 0.16, MAT.bronze, 8);
      drawBronzeBrazier(f, uSpan[0] + 0.85, vMid, 0.04);
      f.label("Custodes Post (Reconstructed Fittings)", uMid, vMid, 1.5);
      return br.finish();
    },
  };
}

/** Code-side Mensa Ponderaria (VII.7.31, r7-i7-p31) niche interior ready once alignment bakes the r7-i7-p31 parcel. */
export function mensaPonderariaPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-measures", "Measures Inspector")],
    spare: spareCivic,
    storeys: 1, eave: 3.0, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(2.2, width * 0.5), through: b.centre },
    finish: pompeiiForumHallFinish,
    what: "Mensa Ponderaria (VII.7.31): recessed Forum niche with Sarno limestone standard-measure tables (CIL X 793)",
    fixtures: (frame) => {
      const br = createPlanBridge(frame, map, b);
      br.paveFootprint(MAT.travertine);
      const f = br.metreFrame(b.centre, br.yGround, forumYaw + Math.PI / 2);
      drawMensaMeasureTable(f, 0, 0, 0.04);
      f.label("Mensa Ponderaria (9+3 Cavities)", 0, 0, 1.9);
      return br.finish();
    },
  };
}
