// True-scale AD 79 interiors for Pompeii Forum temples and sanctuaries:
// Jupiter (Capitolium), Apollo, Fortuna Augusta, Vespasian (Genius Augusti) and Public Lares.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import { landmarkBaseY, landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import {
  MAT, axisOf, createPlanBridge, drawBronzeBrazier, drawCultPedestal,
  drawSacrificialAltar, drawStairRun, openStaffRooms, pompeiiSacredFinish,
} from "./pompeii-sacred-civic-kit.ts";
import type { StreetRoom } from "./street-scene.ts";

const spareSanctuary = (_floor: number, slot: number): StreetRoom =>
  slot % 2 ? room("sacrarium", "Portico Shrine") : room("storage", "Aerarium");

/** Temple of Jupiter / Capitolium (VII.8.1, P-LOD r7-i8-p1 spaces a-h): podium flush with Second Style frescoes. */
export function jupiterPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-sanctuary", "Priests' Station")],
    spare: spareSanctuary,
    storeys: 1, eave: 5.5, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(7, width * 0.48), through: b.centre },
    finish: pompeiiSacredFinish,
    what: "Temple of Jupiter (Capitolium, VII.8.1): raised podium, hexastyle pronaos, Capitoline Triad cella and aerarium vaults",
    fixtures: (frame) => jupiterFixtures(frame, map, b),
  };
}

function jupiterFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.travertine);
  const outer = b.rings[0] ?? [], lf = landmarkFrame(outer);
  const lenM = lf.halfU * 1.96 * M, widM = lf.halfV * 1.96 * M;
  const south = lf.u[1] >= 0 ? 1 : -1;
  const baseY = br.yOfWorld(landmarkBaseY(map, b));
  const f = br.metreFrame([lf.cx, lf.cz], baseY, lf.yaw);
  const podM = 1.28 * M;

  // [excavated] High 3 m Capitolium podium (top flush beneath Second Style cella walls and pronaos opus sectile).
  f.box(-south * lenM * 0.08, 0, 0.08, lenM * 0.82, widM * 0.94, podM - 0.14, MAT.travertine);
  f.box(-south * lenM * 0.08, 0, podM - 0.18, lenM * 0.85, widM * 0.97, 0.12, MAT.marble);
  // [excavated] Southern altar terrace and twin flanking stairs descending onto the Forum plaza.
  f.box(south * lenM * 0.36, 0, 0.08, lenM * 0.16, widM * 0.44, podM * 0.6, MAT.travertine);
  drawSacrificialAltar(f, south * lenM * 0.36, 0, podM * 0.68, 1.05);
  for (const side of [-1, 1] as const) {
    drawStairRun(f, south * lenM * 0.49, south * lenM * 0.33, side * widM * 0.33, widM * 0.24, 0.08, podM, 7, MAT.marbleShade);
  }
  // [excavated] Hexastyle Corinthian front pronaos (r7-i8-p1-space-a: 6 across front + 3 deep flanks).
  const frontU = south * lenM * 0.28, backFlankU = south * lenM * 0.08;
  f.colRow(frontU, -widM * 0.4, frontU, widM * 0.4, 6, podM, 0.44, 3.6, "corinthian");
  for (const side of [-1, 1] as const) {
    f.colRow(backFlankU, side * widM * 0.4, frontU, side * widM * 0.4, 3, podM, 0.44, 3.6, "corinthian");
  }
  // [excavated] Cella (r7-i8-p1-space-b) opus sectile floor, low cutaway dado, interior colonnade and Triad base (c-e).
  const cellaU = lenM * 0.5, cellaC = -south * lenM * 0.19, cellaW = widM * 0.76;
  f.box(cellaC, 0, podM - 0.06, cellaU - 0.4, cellaW - 0.5, 0.08, MAT.sectile);
  for (const side of [-1, 1] as const) {
    f.box(cellaC, side * cellaW * 0.48, podM, cellaU, 0.45, 1.15, MAT.pompeianRed);
    f.colRow(cellaC + south * cellaU * 0.32, side * cellaW * 0.32, cellaC - south * cellaU * 0.24, side * cellaW * 0.32, 4, podM, 0.32, 3.2, "ionic");
  }
  // [excavated] Triple-bay Capitoline Triad cult-statue podium (Juno, Jupiter, Minerva: spaces c, d, e).
  const triadU = cellaC - south * cellaU * 0.34;
  drawCultPedestal(f, triadU, 0, podM, 2.3, cellaW * 0.66, 1.35, 3);
  drawBronzeBrazier(f, triadU + south * 2.5, 0, podM);
  // [excavated] Rear vaulted sub-podium treasury bays (aerarium / favissae: spaces f, g, h).
  const vaultU = -south * lenM * 0.45;
  for (const frac of [-0.28, 0, 0.28]) {
    f.box(vaultU, frac * cellaW, podM, 1.4, cellaW * 0.22, 0.82, MAT.tuff);
    f.box(vaultU, frac * cellaW, podM + 0.82, 0.85, 0.65, 0.58, MAT.bronze);
  }
  f.label("Capitoline Triad Cult Base", triadU, 0, podM + 2.6);
  f.label("Hexastyle Pronaos", south * lenM * 0.18, 0, podM + 1.4);
  f.label("Forum Sacrificial Altar", south * lenM * 0.36, 0, podM + 1.2);
  f.label("Aerarium Vaults", vaultU, 0, podM + 1.5);
  return br.finish();
}

/** Temple of Apollo (VII.7.32, P-LOD r7-i7-p32): 48-column peribolos court, peripteral podium temple, altar and sundial. */
export function apolloPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-sanctuary", "Priests' Station")],
    spare: spareSanctuary,
    storeys: 1, eave: 4.5, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(8, width * 0.45), through: b.centre },
    finish: pompeiiSacredFinish,
    what: "Sanctuary of Apollo (VII.7.32): colonnaded peribolos court, peripteral Ionic podium temple, marble altar and sundial",
    fixtures: (frame) => apolloFixtures(frame, map, b),
  };
}

function apolloFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.travertine);
  const lf = landmarkFrame(b.rings[0] ?? []);
  const lenM = lf.halfU * 1.94 * M, widM = lf.halfV * 1.94 * M;
  const south = lf.u[1] >= 0 ? 1 : -1;
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, lf.yaw);
  const portD = Math.min(2.2, lf.halfV * 1.94 * 0.16) * M;

  // [excavated] Perimeter peribolos colonnade (matching drawTempleOfApollo inside Fourth Style fresco walls).
  for (const side of [-1, 1] as const) {
    const colV = side * (widM / 2 - portD + 0.5);
    f.colRow(-lenM * 0.42, colV, lenM * 0.42, colV, 9, 0, 0.32, 3.1, "corinthian");
    f.box(south * lenM * 0.14, side * (widM / 2 - portD - 0.8), 0, 1.1, 1.1, 1.15, MAT.marble);
    f.box(south * lenM * 0.14, side * (widM / 2 - portD - 0.8), 1.15, 0.45, 0.45, 1.35, MAT.bronze);
    f.box(-south * lenM * 0.22, side * (widM / 2 - 1.1), 0, 4.2, 0.55, 0.48, MAT.travertine);
  }
  for (const end of [-1, 1] as const) {
    const colU = end * (lenM / 2 - portD + 0.5);
    f.colRow(colU, -widM * 0.36, colU, widM * 0.36, 6, 0, 0.32, 3.1, "corinthian");
  }
  // [excavated] Central peripteral Temple of Apollo on high podium with south stairs, Ionic peristyle and opus sectile cella.
  const tLen = Math.min(lenM * 0.44, 23.0), tWid = Math.min(widM * 0.44, 15.3);
  const tCenterU = -south * lenM * 0.05, podH = 2.4;
  f.box(tCenterU, 0, 0, tLen, tWid, podH - 0.12, MAT.travertine);
  f.box(tCenterU, 0, podH - 0.12, tLen + 0.3, tWid + 0.3, 0.12, MAT.marble);
  drawStairRun(f, tCenterU + south * (tLen * 0.5 + 3.4), tCenterU + south * (tLen * 0.5), 0, tWid * 0.72, 0, podH, 8, MAT.marbleShade);
  for (const side of [-1, 1] as const) {
    f.colRow(tCenterU - tLen * 0.44, side * tWid * 0.44, tCenterU + tLen * 0.44, side * tWid * 0.44, 6, podH, 0.34, 3.3, "ionic");
  }
  for (const end of [-1, 1] as const) {
    f.colRow(tCenterU + end * tLen * 0.44, -tWid * 0.44, tCenterU + end * tLen * 0.44, tWid * 0.44, 5, podH, 0.34, 3.3, "ionic");
  }
  const cellaC = -south * lenM * 0.09, cellaL = tLen * 0.52, cellaW = tWid * 0.6;
  f.box(cellaC, 0, podH, cellaL, cellaW, 0.08, MAT.sectile);
  for (const side of [-1, 1] as const) f.box(cellaC, side * cellaW * 0.48, podH, cellaL, 0.38, 1.1, MAT.ochre);
  f.box(cellaC - south * cellaL * 0.48, 0, podH, 0.38, cellaW, 1.1, MAT.ochre);
  drawCultPedestal(f, cellaC - south * cellaL * 0.25, 0, podH + 0.08, 1.6, 2.2, 1.15, 1);
  // [excavated] Inscribed Luna marble sacrificial altar and marble sundial column (solarium) before the south steps.
  const altarU = south * lenM * 0.24;
  drawSacrificialAltar(f, altarU, 0, 0, 1.15);
  f.col(altarU - south * 2.2, -widM * 0.14, 0, 0.28, 3.2, "ionic");
  f.box(altarU - south * 2.2, -widM * 0.14, 3.2, 0.65, 0.65, 0.38, MAT.marble);
  f.label("Cella & Cult Base of Apollo", cellaC, 0, podH + 2.4);
  f.label("Luna Marble Altar", altarU, 0, 1.8);
  f.label("Marble Sundial Column", altarU - south * 2.2, -widM * 0.14, 3.8);
  f.label("Peribolos Portico", 0, widM / 2 - portD * 0.5, 2.2);
  return br.finish();
}

/** Temple of Fortuna Augusta (VII.4.1, P-LOD r7-i4-p1 spaces C, D, E): split stair with altar, tetrastyle porch, apsidal cella. */
export function fortunaPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-sanctuary", "Ministri Station")],
    spare: spareSanctuary,
    storeys: 1, eave: 4.8, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(5, width * 0.4), through: b.centre },
    finish: pompeiiSacredFinish,
    what: "Temple of Fortuna Augusta (VII.4.1): marble podium, split frontal stair with altar, tetrastyle pronaos and apsidal cella",
    fixtures: (frame) => fortunaFixtures(frame, map, b),
  };
}

function fortunaFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.travertine);
  const f = br.metreFrame(forumPoint(12.05, -141.46), br.yGround, forumYaw - 0.151);
  const stair = 6.8, length = 22.8, width = 8.72, pod = 2.45, porch = 5.4;

  // [excavated] Split frontal stairs flanking intermediate altar landing (travertine altar centered at u = 1.7 m).
  const splitU = stair * 0.48, splitH = pod * 0.48;
  f.box(splitU / 2, 0, 0, splitU, width * 0.34, splitH, MAT.travertine);
  drawSacrificialAltar(f, splitU / 2, 0, splitH, 0.92);
  for (const side of [-1, 1] as const) {
    drawStairRun(f, 0, splitU, side * width * 0.32, width * 0.28, 0, splitH, 5, MAT.marble);
  }
  f.box((splitU + stair) / 2, 0, 0, stair - splitU, width * 0.9, splitH, MAT.travertine);
  drawStairRun(f, splitU, stair, 0, width * 0.9, splitH, pod, 5, MAT.marble);

  // [excavated] High marble-clad podium & tetrastyle Corinthian pronaos (space C: 4 front + 2 return pairs).
  f.box(stair + (length - stair) / 2, 0, 0, length - stair, width, pod - 0.14, MAT.limestone);
  f.box(stair + (length - stair) / 2, 0, pod - 0.14, length - stair + 0.2, width + 0.2, 0.14, MAT.marble);
  f.colRow(stair + 0.6, -width / 2 + 0.65, stair + 0.6, width / 2 - 0.65, 4, pod, 0.36, 3.4, "corinthian");
  for (const side of [-1, 1] as const) {
    f.colRow(stair + 0.6, side * (width / 2 - 0.65), stair + porch - 0.5, side * (width / 2 - 0.65), 3, pod, 0.36, 3.4, "corinthian");
  }
  // [excavated] Marble-paved cella (space D) with flanking imperial statue niches and rear apse (space E).
  const cella0 = stair + porch, cellaL = length - cella0 - 2.4, cellaW = width - 1.2;
  f.box(cella0 + cellaL / 2, 0, pod, cellaL + 2.0, cellaW, 0.08, MAT.marble);
  for (const side of [-1, 1] as const) {
    f.box(cella0 + cellaL / 2, side * cellaW * 0.47, pod, cellaL, 0.42, 1.15, MAT.marbleShade);
    for (const nu of [cella0 + 2.2, cella0 + 5.2]) {
      f.box(nu, side * (cellaW * 0.36), pod + 0.08, 1.15, 0.72, 0.95, MAT.marble);
      f.box(nu, side * (cellaW * 0.36), pod + 1.03, 0.38, 0.38, 1.15, MAT.bronze);
    }
  }
  f.box(length - 0.55, 0, pod, 0.48, cellaW * 0.72, 1.35, MAT.pompeianRed);
  for (const side of [-1, 1] as const) f.col(length - 2.3, side * 1.85, pod + 0.08, 0.28, 3.1, "corinthian");
  drawCultPedestal(f, length - 1.45, 0, pod + 0.08, 1.45, 2.2, 1.15, 1);
  drawBronzeBrazier(f, cella0 + 1.8, 0, pod + 0.08);
  f.label("Apsidal Cult Base of Fortuna", length - 1.5, 0, pod + 2.5);
  f.label("Tetrastyle Pronaos", stair + porch * 0.5, 0, pod + 1.4);
  f.label("Split Stair & Altar", splitU * 0.5, 0, splitH + 1.6);
  return br.finish();
}

/** Temple of Vespasian / Genius Augusti (VII.9.2, P-LOD r7-i9-p2 spaces b, f, 1, h, 3-5). */
export function vespasianPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-sanctuary", "Priests' Station")],
    spare: spareSanctuary,
    storeys: 1, eave: 4.5, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(6, width * 0.42), through: b.centre },
    finish: pompeiiSacredFinish,
    what: "Temple of Vespasian / Genius Augusti (VII.9.2): marble precinct court, bull-sacrifice altar, raised podium cella and service rooms",
    fixtures: (frame) => vespasianFixtures(frame, map, b),
  };
}

function vespasianFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.marble);
  const f = br.metreFrame(forumPoint(20.4, -3.8), br.yGround, forumYaw);

  // [excavated] West Forum colonnade & entrance vestibule (r7-i9-p2-space-b).
  f.colRow(0.3, -6.8, 0.3, 6.8, 6, 0, 0.34, 3.2, "corinthian");
  f.colRow(3.8, -5.2, 3.8, 5.2, 4, 0, 0.28, 3.0, "corinthian");
  // [excavated] Central carved white Luna marble bull-sacrifice altar in courtyard (space-f, matches forumCourt).
  drawSacrificialAltar(f, 9.0, 0, 0, 1.15);
  drawBronzeBrazier(f, 7.2, -1.8, 0);
  // [excavated] East raised tetrastyle podium temple (spaces 1 and h, matches forumCourt shrine at forumPoint(34, -3.4)).
  const shrine = br.metreFrame(forumPoint(34.0, -3.4), br.yGround, forumYaw);
  const pod = 1.5, tLen = 8.4, tWid = 6.4;
  shrine.box(tLen / 2, 0, 0, tLen, tWid, pod - 0.12, MAT.brick);
  shrine.box(tLen / 2, 0, pod - 0.12, tLen + 0.25, tWid + 0.25, 0.12, MAT.marble);
  for (const side of [-1, 1] as const) {
    drawStairRun(shrine, tLen + 0.2, tLen - 2.0, side * (tWid * 0.5 + 0.8), 1.3, 0, pod, 6, MAT.marble);
  }
  shrine.colRow(0.7, -tWid / 2 + 0.6, 0.7, tWid / 2 - 0.6, 4, pod, 0.3, 3.1, "corinthian");
  shrine.box(5.4, 0, pod, 5.2, tWid - 1.1, 0.08, MAT.marble);
  for (const side of [-1, 1] as const) shrine.box(5.4, side * (tWid / 2 - 0.7), pod, 5.2, 0.38, 1.1, MAT.plaster);
  shrine.box(8.0, 0, pod, 0.38, tWid - 1.0, 1.1, MAT.plaster);
  drawCultPedestal(shrine, 6.8, 0, pod + 0.08, 1.35, 2.0, 1.05, 1);
  // [excavated] Three rear priests' service rooms behind the temple (r7-i9-p2 spaces 3, 4, 5).
  f.box(24.6, 0, 0, 4.4, 14.2, 0.06, MAT.cocciopesto);
  for (const dv of [-2.4, 2.4]) f.box(24.6, dv, 0, 4.2, 0.32, 0.95, MAT.brick);
  for (const rv of [-4.6, 0, 4.6]) {
    f.box(25.4, rv, 0.06, 1.2, 0.75, 0.62, MAT.wood);
    f.oval(24.0, rv + 0.8, 0.55, 0.2, 0.2, MAT.terracotta, 8);
  }
  f.label("Bull-Sacrifice Marble Altar", 9.0, 0, 1.7);
  shrine.label("Temple of Genius Augusti", 5.6, 0, pod + 2.3);
  f.label("Priests' Service Rooms", 24.6, 0, 1.4);
  return br.finish();
}

/** Sanctuary of the Public Lares (VII.9.3, P-LOD r7-i9-p3 spaces c, d, h): opus sectile court, exedrae and eastern apse. */
export function publicLaresPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-sanctuary", "Priests' Station")],
    spare: spareSanctuary,
    storeys: 1, eave: 4.8, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(7, width * 0.45), through: b.centre },
    finish: pompeiiSacredFinish,
    what: "Sanctuary of the Public Lares (VII.9.3): opus sectile marble court, central altar, flanking exedrae and eastern cult apse",
    fixtures: (frame) => publicLaresFixtures(frame, map, b),
  };
}

function publicLaresFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.sectile);
  const f = br.metreFrame(forumPoint(17.6, -26.4), br.yGround, forumYaw);

  // [excavated] West Forum colonnaded entrance (r7-i9-p3-space-h) and central sacrificial altar (space-c).
  f.colRow(0.3, -8.8, 0.3, 8.8, 6, 0, 0.38, 3.4, "corinthian");
  drawSacrificialAltar(f, 11.4, 0, 0, 1.15);
  // [excavated] North and south rectangular side exedrae with polychrome marble dado, stone benches and statue plinths.
  for (const side of [-1, 1] as const) {
    f.box(12.2, side * 11.2, 0, 7.6, 0.42, 1.2, MAT.colouredMarble);
    f.box(12.2, side * 10.2, 0, 6.2, 0.65, 0.48, MAT.marble);
    for (const du of [9.0, 15.4]) {
      f.col(du, side * 8.6, 0, 0.3, 3.2, "corinthian");
      f.box(du, side * 10.2, 0, 0.9, 0.9, 1.0, MAT.marbleShade);
    }
  }
  // [excavated] Deep eastern semicircular cult apse (space-d, matches forumCourt) with twin framing Corinthian columns.
  for (const side of [-1, 1] as const) f.col(19.6, side * 2.72, 0, 0.38, 3.5, "corinthian");
  f.box(22.8, 0, 0, 3.8, 5.4, 0.42, MAT.marble);
  drawCultPedestal(f, 23.0, 0, 0.42, 1.8, 3.6, 1.05, 3);
  drawBronzeBrazier(f, 19.6, 0, 0);
  f.label("Apse of the Public Lares", 22.8, 0, 2.6);
  f.label("Central Sanctuary Altar", 11.4, 0, 1.7);
  f.label("North Exedra", 12.2, -10.0, 1.4);
  f.label("South Exedra", 12.2, 10.0, 1.4);
  return br.finish();
}
