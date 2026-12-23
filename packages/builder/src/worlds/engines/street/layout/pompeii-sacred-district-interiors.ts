// True-scale AD 79 interiors for district sacred precincts: Temple of Venus (VIII.1.3),
// Triangular Forum (VIII.7.30) and larger non-society map sanctuaries (e.g. Aedes Iovis VIII.7.25).
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { ancientColumn } from "./ancient-orders.ts";
import type { LandmarkPlan } from "./city-landmark-types.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import {
  MAT, axisOf, createPlanBridge, drawBronzeBrazier, drawRoundLathe,
  drawSacrificialAltar, drawStairRun, openStaffRooms, pompeiiSacredFinish,
} from "./pompeii-sacred-civic-kit.ts";
import { drawCultPedestal } from "./pompeii-sacred-pedestal.ts";
import { inscribedRect } from "./pompeii-work-leisure-kit.ts";
import type { Point2 } from "./street-path-types.ts";
import { templeNotes } from "./pompeii-temple-records.ts";
import { noteHeightM } from "./pompeii-theatre-notes.ts";
import { VENUS } from "./pompeii-venue-schedule.ts";
import type { StreetRoom } from "./street-scene.ts";

const spareSanctuary = (_floor: number, slot: number): StreetRoom =>
  slot % 2 ? room("sacrarium", "Portico Shrine") : room("storage", "Aerarium");

/** Temple of Venus (VIII.1.3, P-LOD r8-i1-p3): terraced sanctuary above Porta Marina with 3-sided Corinthian peribolos. */
export function venusPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-sanctuary", "Priests' Station")],
    spare: spareSanctuary,
    storeys: 1, eave: 4.6, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(10, width * 0.45), through: b.centre },
    finish: pompeiiSacredFinish,
    what: "Temple of Venus (VIII.1.3): terraced sea sanctuary with Corinthian peribolos, hexastyle podium temple and altar",
    fixtures: (frame) => venusFixtures(frame, map, b),
  };
}

function venusFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.travertine);
  const outer = b.rings[0] ?? [], lf = landmarkFrame(outer);
  const { cu, cv, len, wid } = inscribedRect(lf, outer, 0.35);
  const lenM = len * M, widM = wid * M, portD = 2.1 * M;
  const south = lf.u[1] >= 0 ? 1 : -1;
  const f = br.metreFrame(lf.at(cu, cv), br.yGround, lf.yaw);

  // [excavated] Three-sided Corinthian peribolos (east, west, north) and open south sea-terrace balustrade.
  for (const side of [-1, 1] as const) {
    const vCol = side * (widM / 2 - portD + 0.55);
    f.colRow(-lenM * 0.44, vCol, lenM * 0.44, vCol, 12, 0, 0.34, 3.2, "corinthian");
    f.box(0, side * (widM / 2 - 1.1), 0, lenM * 0.45, 0.55, 0.46, MAT.marble);
  }
  const nColU = -south * (lenM / 2 - portD + 0.55);
  f.colRow(nColU, -widM * 0.4, nColU, widM * 0.4, 10, 0, 0.34, 3.2, "corinthian");
  f.box(south * (lenM / 2 - 0.5), 0, 0, 0.75, widM * 0.92, 0.95, MAT.travertine);

  // [excavated] Central south-facing hexastyle Corinthian marble podium temple (aligned with drawTempleOfVenus).
  const templeYaw = lf.yaw + (south > 0 ? Math.PI : 0);
  const tf = br.metreFrame(lf.at(cu + south * (len * 0.22), cv), br.yGround, templeYaw);
  const stair = 5.4, length = 26.5, width = 14.4, pod = 2.5, porch = 6.2;
  tf.box(stair + (length - stair) / 2, 0, 0, length - stair, width, pod - 0.14, MAT.travertine);
  tf.box(stair + (length - stair) / 2, 0, pod - 0.14, length - stair + 0.25, width + 0.25, 0.14, MAT.marble);
  drawStairRun(tf, 0, stair, 0, width * 0.86, 0, pod, 9, MAT.marble);
  tf.colRow(stair + 0.7, -width / 2 + 0.7, stair + 0.7, width / 2 - 0.7, 6, pod, 0.42, 3.6, "corinthian");
  for (const side of [-1, 1] as const) {
    tf.colRow(stair + 0.7, side * (width / 2 - 0.7), stair + porch - 0.5, side * (width / 2 - 0.7), 3, pod, 0.42, 3.6, "corinthian");
  }
  const cella0 = stair + porch, cellaL = length - cella0 - 0.6, cellaW = width - 1.8;
  tf.box(cella0 + cellaL / 2, 0, pod, cellaL, cellaW, 0.08, MAT.marble);
  const doorW = 3.2, pierW = Math.max(1.2, (cellaW - doorW) / 2);
  for (const side of [-1, 1] as const) {
    tf.box(cella0 + cellaL / 2, side * cellaW * 0.48, pod, cellaL, 0.45, 1.2, MAT.marbleShade);
    tf.box(cella0, side * (doorW / 2 + pierW / 2), pod, 0.45, pierW, 1.2, MAT.marbleShade);
    tf.box(cella0, side * (doorW / 2 + 0.18), pod, 0.54, 0.34, 1.35, MAT.marble);
  }
  tf.box(cella0, 0, pod, 0.64, doorW + 0.2, 0.12, MAT.marbleShade);
  tf.box(length - 0.5, 0, pod, 0.45, cellaW, 1.2, MAT.marbleShade);
  drawCultPedestal(tf, length - 2.6, 0, pod + 0.08, 1.9, 2.8, 1.25, ["venus-pompeiana-image"], "-u");
  drawBronzeBrazier(tf, cella0 + 2.2, 0, pod + 0.08);
  drawSacrificialAltar(tf, -4.6, 0, 0, 1.2);
  tf.label("Cella of Venus Pompeiana", cella0 + cellaL * 0.55, 0, pod + 2.5);
  tf.label("Forecourt Altar", -4.6, 0, 1.8);
  templeNotes(VENUS).forEach((t, i) => tf.label(t, -4.6, 0, noteHeightM(i)));
  f.label("Corinthian Peribolos", -south * lenM * 0.38, widM * 0.36, 2.2);
  f.label("Sea Overlook Terrace", south * lenM * 0.42, 0, 1.4);
  return br.finish();
}

/** Triangular Forum (VIII.7.30, P-LOD r8-i7-p30 22 spaces): open Doric portico, Ionic propylon, archaic Doric temple & tholos. */
export function triangularForumPlan(map: CityMap, b: MapBuilding, own: readonly (readonly StreetRoom[])[]): LandmarkPlan {
  const { axis, width } = axisOf(b);
  return {
    floors: [openStaffRooms(own, "open-sanctuary", "Sanctuary Custodian")],
    spare: spareSanctuary,
    storeys: 1, eave: 3.8, fill: false, openFloors: [0], axis,
    hall: { width: Math.min(10, width * 0.42), through: b.centre },
    finish: pompeiiSacredFinish,
    what: "Triangular Forum (VIII.7.30): open Doric colonnaded sanctuary, Ionic propylon, archaic Doric temple and circular tholos",
    fixtures: (frame) => triangularForumFixtures(frame, map, b),
  };
}

function triangularForumFixtures(frame: PlaceFrame, map: CityMap, b: MapBuilding): FloorFixtures[] {
  const br = createPlanBridge(frame, map, b);
  br.paveFootprint(MAT.travertine);
  const y = br.yGround;

  // [excavated] Long east and west Doric portico colonnades (r8-i7-p30 space 2), west run reaching the southern cliff corner.
  const porticoRun = (aW: Point2, bW: Point2, insetW: Point2, cols: number): void => {
    const a = br.toLocal(aW), c = br.toLocal(bW);
    const iEnd = br.toLocal([aW[0] + insetW[0], aW[1] + insetW[1]]);
    const ix = iEnd[0] - a[0], iz = iEnd[1] - a[1];
    const iLen = Math.hypot(ix, iz) || 1, ux = ix / iLen, uz = iz / iLen;
    const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz), yaw = Math.atan2(dz, dx);
    if (len < 1) return;
    const depth = 1.65;
    // Continuous contrasting grey-tuff stylobate kerb along the portico colonnade line so shafts read clearly in daylight.
    const kerbX = (a[0] + c[0]) / 2 + ux * (depth - 0.2), kerbZ = (a[1] + c[1]) / 2 + uz * (depth - 0.2);
    br.m.box(kerbX, y, kerbZ, len * 0.96, 0.08, 0.34, MAT.tuff, yaw);
    for (let i = 0; i < cols; i++) {
      const t = 0.02 + (0.96 * i) / Math.max(1, cols - 1);
      const px = a[0] + dx * t + ux * (depth - 0.2), pz = a[1] + dz * t + uz * (depth - 0.2);
      if (br.insideLocal([px, pz])) {
        ancientColumn(br.m, px, y + 0.08, pz, 0.15, 1.62, "doric", MAT.tuff, MAT.marbleShade, yaw);
      }
      if (i % 4 === 1) {
        const bx = a[0] + dx * t + ux * 0.42, bz = a[1] + dz * t + uz * 0.42;
        if (br.insideLocal([bx, bz])) br.m.box(bx, y, bz, 1.2, 0.22, 0.28, MAT.travertine, yaw);
      }
    }
  };
  porticoRun([-30.6, 91.2], [-0.8, 132.4], [-0.8, 0.6], 20);
  porticoRun([-35.6, 96.0], [-35.2, 126.8], [1, 0], 15);

  // [excavated] North 6-column Ionic Propylon (space 1, facing Via dei Teatri).
  const propYaw = Math.atan2(90.6 - 94.0, -30.8 - (-36.6));
  const prop = br.metreFrame([-33.3, 92.6], y, propYaw);
  prop.box(0, 0, 0, 15.2, 4.2, 0.32, MAT.travertine);
  prop.colRow(-6.2, -1.4, 6.2, -1.4, 6, 0.32, 0.36, 3.4, "ionic");
  prop.label("Ionic Propylon", 0, 0, 2.2);

  // [excavated] Archaic Doric Temple of Athena / Hercules (space 3): stepped stylobate, peripteral Doric columns, enclosed cella & altar.
  const templeYaw = Math.atan2(-1, -0.78);
  const tf = br.metreFrame([-17.4, 123.5], y, templeYaw);
  const stair = 3.2, tLen = 22.8, tWid = 13.8, pod = 1.45, porch = 4.4;
  tf.box(stair + (tLen - stair) / 2, 0, 0, tLen - stair, tWid, pod, MAT.limestone);
  drawStairRun(tf, 0, stair, 0, tWid * 0.84, 0, pod, 5, MAT.travertine);
  tf.colRow(stair + 0.7, -tWid / 2 + 0.7, stair + 0.7, tWid / 2 - 0.7, 6, pod, 0.42, 3.2, "doric", MAT.limestone);
  tf.colRow(tLen - 0.7, -tWid / 2 + 0.7, tLen - 0.7, tWid / 2 - 0.7, 6, pod, 0.42, 3.2, "doric", MAT.limestone);
  for (const side of [-1, 1] as const) {
    tf.colRow(stair + 0.7, side * (tWid / 2 - 0.7), tLen - 0.7, side * (tWid / 2 - 0.7), 9, pod, 0.42, 3.2, "doric", MAT.limestone);
  }
  // [excavated] Enclosed tuff/stucco Doric temple cella walls, front doorway piers and pronaos columns in antis.
  const cellaC = stair + porch + 6.4, cellaL = 12.2, cellaW = tWid * 0.56;
  tf.box(cellaC, 0, pod, cellaL, cellaW, 0.08, MAT.travertine);
  for (const side of [-1, 1] as const) {
    tf.box(cellaC, side * cellaW * 0.48, pod, cellaL, 0.45, 2.05, MAT.tuff);
    tf.col(cellaC - cellaL * 0.48 - 1.4, side * cellaW * 0.24, pod, 0.34, 3.0, "doric", MAT.limestone);
  }
  tf.box(cellaC + cellaL * 0.48, 0, pod, 0.45, cellaW, 2.05, MAT.tuff);
  const doorW = 2.6, pierW = Math.max(0.8, (cellaW - doorW) / 2);
  for (const side of [-1, 1] as const) {
    tf.box(cellaC - cellaL * 0.48, side * (doorW / 2 + pierW / 2), pod, 0.45, pierW, 2.05, MAT.tuff);
  }
  tf.box(cellaC - cellaL * 0.48, 0, pod, 0.65, doorW + 0.2, 0.12, MAT.travertine);
  drawCultPedestal(tf, cellaC + cellaL * 0.24, 0, pod + 0.08, 1.8, 2.6, 1.15, ["generic-sanctuary-image"], "-u");
  drawSacrificialAltar(tf, -3.8, 0, 0, 1.15);
  tf.box(-4.2, -5.2, 0, 4.2, 3.2, 0.72, MAT.tuff);
  tf.label("Archaic Doric Temple", cellaC, 0, pod + 2.4);
  tf.label("Forecourt Altar", -3.8, 0, 1.7);

  // [excavated] Circular 8-column Doric Tholos / Puteal well-house (space 9) & semicircular marble schola (spaces 7-8).
  const tholos = br.metreFrame([-9.6, 129.8], y, 0);
  drawRoundLathe(tholos, 0, 0, [[3.45, 0], [3.45, 0.55], [0, 0.55]], 12, MAT.travertine);
  drawRoundLathe(tholos, 0, 0, [[0.65, 0.55], [0.65, 1.45], [0.5, 1.45]], 10, MAT.marble);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    tholos.col(Math.cos(a) * 2.8, Math.sin(a) * 2.8, 0.55, 0.24, 2.7, "doric", MAT.limestone);
  }
  tholos.label("Doric Tholos Well-House", 0, 0, 2.4);

  const schola = br.metreFrame([-14.2, 129.4], y, 0);
  for (let i = 0; i < 5; i++) {
    const a = -0.7 + i * 0.35;
    schola.box(Math.cos(a) * 2.6, Math.sin(a) * 2.6, 0, 0.85, 1.45, 0.72, MAT.marble, a);
  }
  schola.label("Marble Schola Bench", 0, 0, 1.3);

  const eastLabel = br.toLocal([-16.0, 111.5]);
  if (br.insideLocal(eastLabel)) br.labels.push({ name: "East Doric Portico", at: [eastLabel[0], y + 1.4, eastLabel[1]] });
  const westLabel = br.toLocal([-33.8, 110.5]);
  if (br.insideLocal(westLabel)) br.labels.push({ name: "West Doric Portico", at: [westLabel[0], y + 1.4, westLabel[1]] });
  return br.finish();
}

/** Prostyle sanctuary cutaway for larger non-society map temples (e.g. Aedes Iovis / Jupiter Meilichios VIII.7.25). */
export function sanctuaryVisitFixtures(frame: PlaceFrame, ids: readonly string[] = ["generic-sanctuary-image"]): FloorFixtures[] {
  const outer = frame.rings[0] ?? [];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [u, v] of outer) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  if (!Number.isFinite(u0)) return [];
  const br = createPlanBridge(frame);
  br.paveFootprint(MAT.travertine);
  const du = (u1 - u0) * M, dv = (v1 - v0) * M, mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  const cx = frame.x + Math.cos(frame.yaw) * mu - Math.sin(frame.yaw) * mv;
  const cz = frame.z + Math.sin(frame.yaw) * mu + Math.cos(frame.yaw) * mv;
  const f = br.metreFrame([cx, cz], br.yGround, frame.yaw);
  const altarU = -du * 0.2, podU = du * 0.22;
  const podL = Math.max(2.6, du * 0.36), podH = 1.25;
  const aSpan = f.spanV(altarU, 0.55) ?? [-dv * 0.4, dv * 0.4];
  const pSpan0 = f.spanV(podU - podL * 0.45, 0.45) ?? [-dv * 0.4, dv * 0.4];
  const pSpan1 = f.spanV(podU + podL * 0.45, 0.45) ?? [-dv * 0.4, dv * 0.4];
  const pv0 = Math.max(pSpan0[0], pSpan1[0]), pv1 = Math.min(pSpan0[1], pSpan1[1]);
  const altarV = (aSpan[0] + aSpan[1]) / 2;
  const podV = pv1 > pv0 + 2.0 ? (pv0 + pv1) / 2 : altarV;
  const podW = Math.max(2.2, Math.min(dv * 0.56, Math.max(2.2, pv1 - pv0 - 0.3)));
  drawSacrificialAltar(f, altarU, altarV, 0, Math.min(1.0, (aSpan[1] - aSpan[0]) / 7));
  f.box(podU, podV, 0, podL, podW, podH, MAT.travertine);
  f.box(podU, podV, podH, podL, podW, 0.08, MAT.marble);
  drawStairRun(f, podU - podL / 2 - 1.6, podU - podL / 2, podV, podW * 0.72, 0, podH, 5, MAT.marbleShade);
  f.colRow(podU - podL * 0.4, podV - podW * 0.38, podU - podL * 0.4, podV + podW * 0.38, 4, podH + 0.08, 0.24, 2.6, "corinthian");
  // [excavated] Enclosed cella walls (side, rear and front doorway piers) housing the cult base on the rear podium.
  const cellaL = podL * 0.62, cellaW = podW * 0.84, cellaC = podU + podL * 0.16;
  const frontU = cellaC - cellaL * 0.48, doorW = Math.min(2.0, cellaW * 0.42), pierW = Math.max(0.45, (cellaW - doorW) / 2);
  for (const side of [-1, 1] as const) {
    f.box(cellaC, podV + side * cellaW * 0.47, podH + 0.08, cellaL, 0.32, 1.25, MAT.plaster);
    f.box(frontU, podV + side * (doorW / 2 + pierW / 2), podH + 0.08, 0.32, pierW, 1.25, MAT.plaster);
  }
  f.box(cellaC + cellaL * 0.48, podV, podH + 0.08, 0.34, cellaW, 1.25, MAT.plaster);
  f.box(frontU, podV, podH + 0.08, 0.46, doorW + 0.16, 0.08, MAT.marbleShade);
  drawCultPedestal(f, podU + podL * 0.22, podV, podH + 0.08, Math.min(1.3, podL * 0.26), Math.min(2.0, podW * 0.48), 0.95, ids, "-u");
  f.label("Sacrificial Altar", altarU, altarV, 1.5);
  f.label("Cella & Cult Base", podU + podL * 0.12, podV, podH + 2.0);
  return br.finish();
}
