// True-scale AD 79 interiors for Pompeii Forum temples and sanctuaries:
// Jupiter (Capitolium), Apollo, Fortuna Augusta, Vespasian (Genius Augusti) and Public Lares.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import { landmarkBaseY, landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import {
  MAT, axisOf, createPlanBridge, drawBronzeBrazier, drawBronzeLampstand, drawCurvedApse,
  drawSacrificialAltar, drawStairRun, openStaffRooms, pompeiiSacredFinish,
} from "./pompeii-sacred-civic-kit.ts";
import { drawDoorwayDaylightSpill } from "./pompeii-sacred-lighting.ts";
import { drawCultPedestal } from "./pompeii-sacred-pedestal.ts";
import { framePen } from "./pompeii-sacred-pens.ts";
import { drawPlacements } from "./pompeii-sacred-placement.ts";
import { CAPITOLIUM_TRIAD, apolloCourtPlacements, capitoliumEquestrians, fortunaNichePlacement } from "./pompeii-sacred-sites.ts";
import { drawStatue, facingToYaw, frameSink } from "./pompeii-statues.ts";
import { templeNotes } from "./pompeii-temple-records.ts";
import { noteHeightM } from "./pompeii-theatre-notes.ts";
import { APOLLO, CAPITOLIUM } from "./pompeii-venue-schedule.ts";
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
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, lf.yaw);
  const podiumTopLocal = br.yOfWorld(landmarkBaseY(map, b) + 1.28);
  const podM = Math.max(2.6, (podiumTopLocal - br.yGround) * M);

  // [excavated] High 3 m Capitolium podium (top flush beneath Second Style cella walls and pronaos opus sectile).
  // Main solid podium body stops short of rear aerarium bays so the 3 vaulted treasury chambers sit UNDER the podium.
  const mainLen = lenM * 0.68, mainCenter = -south * lenM * 0.02;
  f.box(mainCenter, 0, 0, mainLen, widM * 0.92, podM - 0.14, MAT.travertine);
  // [excavated] Sub-podium vaulted treasury chambers (aerarium / favissae: spaces f, g, h) recessed UNDERNEATH the rear podium deck.
  const vaultDepth = lenM * 0.13, vaultU = -south * lenM * 0.425;
  const deckCenter = -south * lenM * 0.085, deckLen = lenM * 0.81;
  const cellaW = widM * 0.76;
  for (const pierV of [-0.44, -0.15, 0.15, 0.44]) {
    f.box(vaultU, pierV * widM, 0, vaultDepth, 0.75, podM - 0.14, MAT.tuff);
  }
  for (const frac of [-0.295, 0, 0.295]) {
    // [reconstructed] Bronze treasury strongboxes (arcae) housed inside the sub-podium aerarium vaults (Pompeian arcae analogy).
    f.box(vaultU, frac * widM, 0.04, 1.35, 0.95, 0.82, MAT.tuffDark);
    f.box(vaultU, frac * widM, 0.86, 0.95, 0.72, 0.64, MAT.bronze);
  }
  // Continuous marble-trimmed podium deck slab roofing both the main podium and sub-podium aerarium vaults.
  f.box(deckCenter, 0, podM - 0.16, deckLen, widM * 0.94, 0.16, MAT.marble);

  // [excavated] Southern intermediate altar landing, twin lower flanking stairs and unified full-width upper stair (Mau ch. VIII).
  const midH = podM * 0.54;
  const altarU = south * lenM * 0.39, stairFootU = south * lenM * 0.48, upperTopU = south * lenM * 0.30;
  f.box(altarU, 0, 0, lenM * 0.12, widM * 0.42, midH, MAT.travertine);
  drawSacrificialAltar(f, altarU, 0, midH, 1.0);
  for (const side of [-1, 1] as const) {
    drawStairRun(f, stairFootU, altarU - south * lenM * 0.02, side * widM * 0.33, widM * 0.24, 0, midH, 5, MAT.marbleShade);
  }
  f.box((altarU + upperTopU) / 2, 0, 0, Math.abs(altarU - upperTopU), widM * 0.86, midH, MAT.travertine);
  drawStairRun(f, altarU - south * lenM * 0.02, upperTopU, 0, widM * 0.86, midH, podM, 5, MAT.marble);

  // [excavated] Hexastyle Corinthian front pronaos (r7-i8-p1-space-a: 6 across front + 3 deep flanks).
  const frontU = south * lenM * 0.26, backFlankU = south * lenM * 0.07;
  f.colRow(frontU, -widM * 0.39, frontU, widM * 0.39, 6, podM, 0.44, 3.6, "corinthian");
  for (const side of [-1, 1] as const) {
    f.colRow(backFlankU, side * widM * 0.39, frontU, side * widM * 0.39, 3, podM, 0.44, 3.6, "corinthian");
  }
  // [excavated] Cella (r7-i8-p1-space-b) opus sectile floor (shaded deeper indoors with sunlit doorway spill), enclosed walls & Triad base.
  const cellaU = lenM * 0.49, cellaC = -south * lenM * 0.19;
  const frontWallU = cellaC + south * cellaU * 0.48, doorW = widM * 0.32, pierW = Math.max(1.0, (cellaW - doorW) / 2);
  f.box(cellaC, 0, podM - 0.02, cellaU - 0.35, cellaW - 0.45, 0.08, MAT.sectile);
  const jSink = frameSink(f);
  drawDoorwayDaylightSpill(jSink, frontWallU - south * 0.25, frontWallU - south * 3.8, doorW * 0.46, podM + 0.072, MAT.marble, 0.88, 0.62);
  for (const side of [-1, 1] as const) {
    f.box(cellaC, side * cellaW * 0.48, podM, cellaU, 0.45, 1.45, MAT.pompeianRed);
    f.box(frontWallU, side * (doorW / 2 + pierW / 2), podM, 0.45, pierW, 1.45, MAT.pompeianRed);
    f.box(frontWallU, side * (doorW / 2 + 0.20), podM, 0.56, 0.36, 1.6, MAT.marble);
    f.box(frontWallU - south * 0.78, side * (doorW / 2 - 0.14), podM + 0.04, 1.35, 0.12, 1.35, MAT.timber);
    f.colRow(cellaC + south * cellaU * 0.32, side * cellaW * 0.31, cellaC - south * cellaU * 0.24, side * cellaW * 0.31, 4, podM, 0.32, 3.2, "ionic");
  }
  f.box(frontWallU, 0, podM, 0.68, doorW + 0.24, 0.12, MAT.marbleShade);
  // [excavated] Solid rear cella wall enclosing the north back of the cella behind the Capitoline Triad pedestal.
  const rearWallU = cellaC - south * (cellaU * 0.49);
  f.box(rearWallU, 0, podM, 0.52, cellaW, 1.45, MAT.pompeianRed);
  f.box(rearWallU, 0, podM + 1.45, 0.48, cellaW, 1.95, MAT.plaster);
  // [excavated] Triple-bay Capitoline Triad cult-statue podium (Juno, Jupiter, Minerva: spaces c, d, e).
  const triadU = cellaC - south * cellaU * 0.31;
  const triadTop = podM + 0.06 + 0.38 + 1.35;
  drawCultPedestal(f, triadU, 0, podM + 0.06, 2.2, cellaW * 0.64, 1.35, CAPITOLIUM_TRIAD, south > 0 ? "+u" : "-u", [1]);
  drawStatue(jSink, "capitolium-triad-jupiter", {
    x: triadU, y: triadTop, z: 0, yaw: facingToYaw(south > 0 ? "+u" : "-u"),
  });
  drawBronzeBrazier(f, triadU + south * 2.6, 0, podM + 0.06);
  for (const side of [-1, 1] as const) {
    drawBronzeLampstand(f, triadU + south * 1.55, side * cellaW * 0.23, podM + 0.06, 1.48);
    // Tall sanctuary bronze candelabra on the front corners of the Triad base illuminating Jupiter's torso and face at night.
    drawBronzeLampstand(f, triadU + south * 0.88, side * 1.48, triadTop, 1.62);
  }
  drawPlacements(framePen(f), capitoliumEquestrians(lenM, widM, south, podM), (t, u, v, z) => f.label(t, u, v, z));

  f.label("Capitoline Triad Cult Base", triadU, 0, podM + 2.8);
  f.label("Hexastyle Pronaos", south * lenM * 0.17, 0, podM + 1.4);
  f.label("Forum Sacrificial Altar", altarU, 0, midH + 1.4);
  templeNotes(CAPITOLIUM).forEach((t, i) => f.label(t, altarU, 0, midH + noteHeightM(i)));
  f.label("Sub-Podium Aerarium Vaults", vaultU, 0, podM * 0.55);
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

  // [excavated] Cutaway perimeter temenos walls backing the Fourth Style portico frescoes (aligned with drawTempleOfApollo).
  const rect = inscribedRect(lf, b.rings[0] ?? [], 0.12);
  const pf = br.metreFrame(lf.at(rect.cu, rect.cv), br.yGround, lf.yaw);
  const pLenM = rect.len * M, pWidM = rect.wid * M, pWallT = 0.36 * M;
  for (const side of [-1, 1] as const) {
    pf.box(0, side * (pWidM / 2 - 0.2 * M), 0, pLenM, pWallT, 1.55, MAT.plaster);
  }
  pf.box(-south * (pLenM / 2 - 0.2 * M), 0, 0, pWallT, pWidM, 1.55, MAT.plaster);
  // [excavated] Perimeter peribolos colonnade (matching drawTempleOfApollo inside Fourth Style fresco walls).
  for (const side of [-1, 1] as const) {
    const colV = side * (widM / 2 - portD + 0.5);
    f.colRow(-lenM * 0.42, colV, lenM * 0.42, colV, 9, 0, 0.32, 3.1, "ionic");
    f.box(-south * lenM * 0.22, side * (widM / 2 - 1.1), 0, 4.2, 0.55, 0.48, MAT.travertine);
  }
  // [record-keyed] Six statues on the colonnade step, in pairs across the court (Mau 1899). Column numbers are inferred.
  drawPlacements(framePen(f), apolloCourtPlacements({ lenM, colAbsV: widM / 2 - portD + 0.5, south, east: lf.v[0] >= 0 ? 1 : -1 }), (t, u, v, z) => f.label(t, u, v, z));
  for (const end of [-1, 1] as const) {
    const colU = end * (lenM / 2 - portD + 0.5);
    f.colRow(colU, -widM * 0.36, colU, widM * 0.36, 6, 0, 0.32, 3.1, "ionic");
  }
  // [excavated] Central peripteral Temple of Apollo on high podium: hexastyle (6-column) Ionic front & rear, opus sectile cella.
  const tLen = Math.min(lenM * 0.42, 22.0), tWid = Math.min(widM * 0.44, 15.2);
  const tCenterU = -south * lenM * 0.08, podH = 2.4, stairRun = 3.4;
  f.box(tCenterU, 0, 0, tLen, tWid, podH - 0.12, MAT.travertine);
  f.box(tCenterU, 0, podH - 0.12, tLen + 0.3, tWid + 0.3, 0.12, MAT.marble);
  const stairFootU = tCenterU + south * (tLen * 0.5 + stairRun);
  drawStairRun(f, stairFootU, tCenterU + south * (tLen * 0.5), 0, tWid * 0.72, 0, podH, 8, MAT.marbleShade);
  for (const side of [-1, 1] as const) {
    f.colRow(tCenterU - tLen * 0.44, side * tWid * 0.44, tCenterU + tLen * 0.44, side * tWid * 0.44, 8, podH, 0.33, 3.3, "corinthian");
  }
  for (const end of [-1, 1] as const) {
    // Hexastyle (6 columns across front and rear) leaving a clear axial opening onto the cella doorway (Mau ch. X).
    f.colRow(tCenterU + end * tLen * 0.44, -tWid * 0.44, tCenterU + end * tLen * 0.44, tWid * 0.44, 6, podH, 0.33, 3.3, "corinthian");
  }
  const cellaC = tCenterU - south * tLen * 0.09, cellaL = tLen * 0.52, cellaW = tWid * 0.58;
  // [excavated] Polychrome opus sectile lozenge floor strictly inside the cella (temenos court around it is travertine).
  f.box(cellaC, 0, podH, cellaL, cellaW, 0.08, MAT.sectile);
  for (const side of [-1, 1] as const) f.box(cellaC, side * cellaW * 0.48, podH, cellaL, 0.38, 1.85, MAT.ochre);
  f.box(cellaC - south * cellaL * 0.48, 0, podH, 0.38, cellaW, 1.85, MAT.ochre);
  // [excavated] Cella front wall piers framing a wide central doorway and marble threshold.
  const frontWallU = cellaC + south * cellaL * 0.48;
  const doorW = 2.8, pierW = Math.max(1.0, (cellaW - doorW) / 2);
  for (const side of [-1, 1] as const) {
    f.box(frontWallU, side * (doorW / 2 + pierW / 2), podH, 0.42, pierW, 1.85, MAT.ochre);
    f.box(frontWallU, side * (doorW / 2 + 0.18), podH, 0.5, 0.34, 2.0, MAT.marble);
  }
  f.box(frontWallU, 0, podH, 0.65, doorW + 0.2, 0.12, MAT.marbleShade);
  drawCultPedestal(f, cellaC - south * cellaL * 0.24, 0, podH + 0.08, 1.6, 2.2, 1.15, ["apollo-cella-image"], south > 0 ? "+u" : "-u");
  // [excavated] Inscribed Luna marble sacrificial altar (CIL X 800) clear south of the stair foot + marble sundial column.
  const altarU = stairFootU + south * 4.2;
  drawSacrificialAltar(f, altarU, 0, 0, 1.15);
  const sundialU = stairFootU + south * 1.6;
  f.col(sundialU, -widM * 0.18, 0, 0.28, 3.2, "ionic");
  f.box(sundialU, -widM * 0.18, 3.2, 0.65, 0.65, 0.38, MAT.marble);
  f.label("Cella & Cult Base of Apollo", cellaC, 0, podH + 2.4);
  f.label("Luna Marble Altar", altarU, 0, 1.8);
  templeNotes(APOLLO).forEach((t, i) => f.label(t, altarU, 0, noteHeightM(i)));
  f.label("Marble Sundial Column", sundialU, -widM * 0.18, 3.8);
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
  // Derive frame directly from the map.json footprint so both northern and southern lower stair flights fit with zero clipping.
  const lf = landmarkFrame(b.rings[0] ?? []);
  const east = lf.u[0] >= 0 ? 1 : -1;
  const yaw = east > 0 ? lf.yaw : lf.yaw + Math.PI;
  const f = br.metreFrame([lf.cx, lf.cz], br.yGround, yaw);
  const uSpan = f.spanU(0, 0.5) ?? [-11.4, 11.4];
  const u0 = uSpan[0], u1 = uSpan[1], length = Math.min(22.4, u1 - u0);
  const vFront = f.spanV(u0 + 2.0, 0.35) ?? [-4.0, 4.0];
  const vMid = f.spanV((u0 + u1) / 2, 0.35) ?? [-4.1, 4.1];
  const vCenter = (vFront[0] + vFront[1]) / 2;
  const width = Math.min(8.1, vFront[1] - vFront[0], vMid[1] - vMid[0]);
  const stair = 6.6, pod = 2.45, porch = 5.2;

  // [excavated] Split frontal stairs flanking intermediate altar landing (both northern & southern flights inside footprint).
  const splitU = stair * 0.5, splitH = pod * 0.48;
  f.box(u0 + splitU / 2, vCenter, 0, splitU, width * 0.34, splitH, MAT.travertine);
  drawSacrificialAltar(f, u0 + splitU / 2, vCenter, splitH, 0.86);
  for (const side of [-1, 1] as const) {
    const flightV = vCenter + side * width * 0.31;
    drawStairRun(f, u0, u0 + splitU, flightV, width * 0.27, 0, splitH, 5, MAT.marble);
    // Low marble stair parapet cheek framing each flight cleanly.
    f.box(u0 + splitU / 2, vCenter + side * (width * 0.46), 0, splitU, 0.26, splitH + 0.32, MAT.travertine);
  }
  f.box(u0 + (splitU + stair) / 2, vCenter, 0, stair - splitU, width * 0.92, splitH, MAT.travertine);
  drawStairRun(f, u0 + splitU, u0 + stair, vCenter, width * 0.92, splitH, pod, 5, MAT.marble);

  // [excavated] High marble-clad podium & tetrastyle Corinthian pronaos (space C: 4 front + 2 return pairs).
  const podLen = length - stair;
  f.box(u0 + stair + podLen / 2, vCenter, 0, podLen, width, pod - 0.14, MAT.limestone);
  f.box(u0 + stair + podLen / 2, vCenter, pod - 0.14, podLen + 0.16, width + 0.14, 0.14, MAT.marble);
  f.colRow(u0 + stair + 0.65, vCenter - width / 2 + 0.65, u0 + stair + 0.65, vCenter + width / 2 - 0.65, 4, pod, 0.34, 3.4, "corinthian");
  for (const side of [-1, 1] as const) {
    f.colRow(u0 + stair + 0.65, vCenter + side * (width / 2 - 0.65), u0 + stair + porch - 0.45, vCenter + side * (width / 2 - 0.65), 3, pod, 0.34, 3.4, "corinthian");
  }
  // [excavated] Marble-paved cella (space D) with front doorway piers, flanking statue niches and curved rear apse (space E).
  const cella0 = u0 + stair + porch, apseR = width * 0.34;
  const apseC = u0 + length - apseR - 0.45;
  const cellaL = Math.max(4.5, apseC - cella0), cellaW = width - 1.1;
  f.box(cella0 + cellaL / 2, vCenter, pod, cellaL, cellaW, 0.08, MAT.marble);
  const doorW = 2.3, pierW = Math.max(0.8, (cellaW - doorW) / 2);
  for (const side of [-1, 1] as const) {
    f.box(cella0, vCenter + side * (doorW / 2 + pierW / 2), pod, 0.42, pierW, 1.55, MAT.marbleShade);
    f.box(cella0 + cellaL / 2, vCenter + side * cellaW * 0.47, pod, cellaL, 0.42, 1.45, MAT.marbleShade);
    [cella0 + cellaL * 0.32, cella0 + cellaL * 0.72].forEach((nu, row) => {
      f.box(nu, vCenter + side * (cellaW * 0.35), pod + 0.08, 1.05, 0.68, 0.92, MAT.marble);
      drawPlacements(framePen(f), [fortunaNichePlacement(row === 0 ? 0 : 1, side, nu, vCenter + side * (cellaW * 0.35), pod + 1.0)], (t, u, v, z) => f.label(t, u, v, z));
    });
  }
  // [excavated] Curved semicircular rear apse (space E) framed by twin Corinthian columns.
  drawCurvedApse(f, apseC, vCenter, pod, apseR, 1.75, -Math.PI / 2, Math.PI / 2, 8, 0.42, MAT.pompeianRed, MAT.marble, 0.14);
  for (const side of [-1, 1] as const) f.col(apseC - 0.15, vCenter + side * (apseR - 0.25), pod + 0.08, 0.26, 3.1, "corinthian");
  drawCultPedestal(f, apseC + apseR * 0.36, vCenter, pod + 0.14, 1.3, 2.0, 1.05, ["fortuna-shrine-image"], "-u");
  drawBronzeBrazier(f, cella0 + 1.8, vCenter, pod + 0.08);
  f.label("Apsidal Cult Base of Fortuna", apseC + apseR * 0.3, vCenter, pod + 2.6);
  f.label("Tetrastyle Pronaos", u0 + stair + porch * 0.5, vCenter, pod + 1.4);
  f.label("Split Stair & Altar", u0 + splitU * 0.5, vCenter, splitH + 1.6);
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
  const vDoorW = 1.9, vPierW = Math.max(0.7, (tWid - 1.1 - vDoorW) / 2);
  for (const side of [-1, 1] as const) {
    shrine.box(5.4, side * (tWid / 2 - 0.7), pod, 5.2, 0.38, 1.1, MAT.plaster);
    shrine.box(2.8, side * (vDoorW / 2 + vPierW / 2), pod, 0.38, vPierW, 1.1, MAT.plaster);
    shrine.box(2.8, side * (vDoorW / 2 + 0.14), pod, 0.46, 0.26, 1.22, MAT.marble);
  }
  shrine.box(2.8, 0, pod, 0.56, vDoorW + 0.2, 0.1, MAT.marbleShade);
  shrine.box(8.0, 0, pod, 0.38, tWid - 1.0, 1.1, MAT.plaster);
  drawCultPedestal(shrine, 6.8, 0, pod + 0.08, 1.35, 2.0, 1.05, ["genius-augusti-image"], "-u");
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
  drawCurvedApse(f, 22.0, 0, 0, 3.1, 1.55, -Math.PI / 2, Math.PI / 2, 8, 0.42, MAT.ochre, MAT.marble, 0.42);
  drawCultPedestal(f, 22.6, 0, 0.42, 1.8, 3.6, 1.05, ["lares-public-images", "lares-public-images", "lares-public-images"], "-u");
  drawBronzeBrazier(f, 19.6, 0, 0);
  f.label("Apse of the Public Lares", 22.8, 0, 2.6);
  f.label("Central Sanctuary Altar", 11.4, 0, 1.7);
  f.label("North Exedra", 12.2, -10.0, 1.4);
  f.label("South Exedra", 12.2, 10.0, 1.4);
  return br.finish();
}
