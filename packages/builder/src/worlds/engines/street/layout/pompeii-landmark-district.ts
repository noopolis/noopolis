// Five additional district monumental landmarks of Pompeii AD 79 built on the shared ancient kits
// (ancient-temple, ancient-baths, ancient-orders, ancient-frame) and seated on DEM terrain.
import { citySolids, orientedBox, toPlan, type CitySolids, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { bathRoom, type BathRoom } from "./ancient-baths.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { ancientAltar, ancientTemple } from "./ancient-temple.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, ridgeRoof, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { arenaFixtures, templeFixtures, thermaeFixtures } from "./pompeii-landmark-interiors.ts";
import { POMPEII_LM as C, POMPEII_LOOK as look, pompeiiBathsFinish, pompeiiCivicFinish } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

const pedRoof = (m: CitySolids, f: LandmarkFrame, u: number, eave: number, v: number, l: number, rise: number, w: number, gable: string): number =>
  ancientPedimentRoof(m, subRect(f, u - l / 2, u + l / 2, v - w / 2, v + w / 2), eave, rise, {
    roof: C.terracotta, rib: C.terracottaDark, gable, tympanum: C.travertine,
  });

function basePlinth(m: CitySolids, map: CityMap, b: MapBuilding, pad = 0.12): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + pad, C.tuff, C.travertine);
  return base + pad;
}

/** Temple of Venus (VIII.1.3, P-LOD r8-i1-p3): terraced sanctuary above Porta Marina; superstructure restored for AD 79. */
export function drawTempleOfVenus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b, 0.14);
  const len = f.halfU * 1.72, wid = f.halfV * 1.66, portH = 2.45, portD = 2.1;
  // South faces the Bay of Naples (+z in scene coords).
  const southSign = f.u[1] >= 0 ? 1 : -1;
  // North, east and west Corinthian porticoes around the open sanctuary court; south edge stays an open sea terrace.
  for (const side of [-1, 1] as const) {
    const vWall = side * (wid / 2 - 0.18), vRoof = side * (wid / 2 - portD / 2), vCol = side * (wid / 2 - portD + 0.22);
    boxAt(m, f, 0, y, vWall, len, 0.55, 0.36, C.pompeianRed);
    boxAt(m, f, 0, y + 0.55, vWall, len, portH - 0.55, 0.36, C.plaster);
    boxAt(m, f, 0, y + portH, vRoof, len, 0.22, portD, C.terracotta);
    ancientColumnRow(m, f.at(-len * 0.44, vCol), f.at(len * 0.44, vCol), 12, y, portH, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  const northU = -southSign * (len / 2 - 0.18);
  boxAt(m, f, northU, y, 0, 0.36, 0.55, wid, C.pompeianRed);
  boxAt(m, f, northU, y + 0.55, 0, 0.36, portH - 0.55, wid, C.plaster);
  boxAt(m, f, -southSign * (len / 2 - portD / 2), y + portH, 0, portD, 0.22, wid, C.terracotta);
  ancientColumnRow(m, f.at(-southSign * (len / 2 - portD + 0.22), -wid * 0.4), f.at(-southSign * (len / 2 - portD + 0.22), wid * 0.4),
    10, y, portH, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  // Low travertine balustrade along the south cliff overlooking the sea.
  boxAt(m, f, southSign * (len / 2 - 0.2), y, 0, 0.35, 0.42, wid * 0.94, C.travertine);
  // Central south-facing hexastyle Corinthian podium temple (ancientTemple runs +u from foot of stair to back of cella).
  const templeYaw = f.yaw + (southSign > 0 ? Math.PI : 0);
  const foot = f.at(southSign * (len * 0.22), 0);
  const tf = ancientFrame(m, foot, y, templeYaw);
  const top = ancientTemple(tf, {
    stair: 5.4, length: 26.5, width: 14.4, podium: 2.5, porch: 6.2, height: 7.2, order: "corinthian", columns: 6,
  }, look);
  ancientAltar(tf, -4.6, 0, 0, look);
  return top;
}

/** Central Baths (IX.4.5, P-LOD r9-i4-p5): Flavian palaestra, natatio and vaulted east bath suite (reconstructed roofs). */
export function drawCentralBaths(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b);
  const len = f.halfU * 1.9, wid = f.halfV * 1.88;
  // +eastSign points toward the NE/E vaulted bath wing (spaces 8-13, 20); -eastSign is the SW palaestra (space 2).
  const eastSign = f.u[0] >= 0 ? 1 : -1;
  const palU = -eastSign * len * 0.2, palLen = len * 0.54, palW = wid * 0.72;
  boxAt(m, f, palU, y, 0, palLen, 0.04, palW, C.arenaSand);
  // Rectangular natatio swimming pool in the western palaestra court.
  boxAt(m, f, palU - eastSign * palLen * 0.06, y + 0.04, 0, palLen * 0.34, 0.14, palW * 0.38, C.marble);
  boxAt(m, f, palU - eastSign * palLen * 0.06, y + 0.16, 0, palLen * 0.29, 0.04, palW * 0.32, C.water);
  // Street-front taberna ranges on SW (Via Stabiana) and NW/SE flanks framing the palaestra portico.
  const tabD = Math.min(2.6, wid * 0.13), tabH = 2.25;
  boxAt(m, f, -eastSign * (len / 2 - tabD / 2), y, 0, tabD, tabH, wid * 0.94, C.brick);
  boxAt(m, f, -eastSign * (len / 2 - tabD / 2), y + tabH, 0, tabD + 0.12, 0.22, wid * 0.96, C.terracotta);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, palU, y, side * (wid / 2 - tabD / 2), palLen + tabD, tabH, tabD, C.ochre);
    boxAt(m, f, palU, y + tabH, side * (wid / 2 - tabD / 2), palLen + tabD + 0.1, 0.22, tabD + 0.14, C.terracotta);
    ancientColumnRow(m, f.at(palU - palLen * 0.42, side * (wid / 2 - tabD - 0.35)),
      f.at(palU + palLen * 0.42, side * (wid / 2 - tabD - 0.35)), 9, y, tabH * 0.92, 0.14, "doric", C.travertine, C.marble, f.yaw);
  }
  // East axial vaulted bath halls (spaces 8, 9, 10, 11 laconicum, 12/13 caldarium) and east service court (space 20).
  const bathU = eastSign * len * 0.22, bathLen = len * 0.34, suiteH = 3.55;
  boxAt(m, f, bathU, y, 0, bathLen, 0.65, wid * 0.86, C.brick);
  boxAt(m, f, bathU, y + 0.65, 0, bathLen, suiteH - 0.65, wid * 0.86, C.plaster);
  const top = pedRoof(m, f, bathU, y + suiteH, 0, bathLen + 0.12, 0.95, wid * 0.88, C.plaster);
  // Domed circular laconicum (space 11) rising beside the tepidarium/caldarium.
  const [lx, lz] = f.at(bathU + eastSign * bathLen * 0.34, -wid * 0.06);
  const lr = Math.min(1.6, wid * 0.09);
  lathe(m, lx, lz, [[lr, y], [lr, y + 2.8], [lr * 0.9, y + 3.2], [lr * 0.52, y + 3.65], [0, y + 3.95]], 14, C.terracottaDark);
  // East perimeter wall enclosing service court (space 20).
  boxAt(m, f, eastSign * (len / 2 - 0.22), y, 0, 0.42, 2.2, wid * 0.9, C.brick);
  return Math.max(top, y + 4.1);
}

/** Balneae et palaestra (VIII.2.23, P-LOD r8-i2-p23): southern cliff-terrace baths with colonnaded court and vaulted halls. */
export function drawPalaestraBaths(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b);
  const len = f.halfU * 1.88, wid = f.halfV * 1.86, portH = 2.15, bathH = 2.85;
  // North half (lower z) is the palaestra court (spaces f, fprime); south half (higher z) holds the cliff bath rooms (m, n, o).
  const southSign = f.u[1] >= 0 ? 1 : -1;
  const courtU = -southSign * len * 0.22, courtLen = len * 0.46, portD = Math.min(1.5, wid * 0.16);
  boxAt(m, f, courtU, y, 0, courtLen, 0.04, wid * 0.84, C.arenaSand);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, courtU, y, side * (wid / 2 - 0.18), courtLen, portH, 0.36, C.plaster);
    boxAt(m, f, courtU, y + portH, side * (wid / 2 - portD / 2), courtLen, 0.2, portD, C.terracotta);
    ancientColumnRow(m, f.at(courtU - courtLen * 0.4, side * (wid / 2 - portD + 0.2)),
      f.at(courtU + courtLen * 0.4, side * (wid / 2 - portD + 0.2)), 5, y, portH * 0.92, 0.13, "doric", C.limestone, C.marbleShade, f.yaw);
  }
  boxAt(m, f, -southSign * (len / 2 - 0.18), y, 0, 0.36, portH, wid, C.plaster);
  boxAt(m, f, -southSign * (len / 2 - portD / 2), y + portH, 0, portD, 0.2, wid, C.terracotta);
  // Southern vaulted bath suite (spaces m, n, o, p).
  const suiteU = southSign * len * 0.24, suiteLen = len * 0.48;
  boxAt(m, f, suiteU, y, 0, suiteLen, 0.55, wid * 0.92, C.pompeianRed);
  boxAt(m, f, suiteU, y + 0.55, 0, suiteLen, bathH - 0.55, wid * 0.92, C.ochre);
  const top = pedRoof(m, f, suiteU, y + bathH, 0, suiteLen + 0.1, 0.72, wid * 0.94, C.plaster);
  const [dx, dz] = f.at(suiteU, -wid * 0.18);
  lathe(m, dx, dz, [[1.1, y + bathH], [0.95, y + bathH + 0.35], [0.55, y + bathH + 0.72], [0, y + bathH + 0.95]], 12, C.terracottaDark);
  return Math.max(top, y + bathH + 1.0);
}

/** Samnite Palaestra / Area et porticus of Vibius Vinicus (VIII.7.29, P-LOD r8-i7-p29): 3-sided Doric colonnade & west rooms. */
export function drawSamnitePalaestra(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b);
  const len = f.halfU * 1.9, wid = f.halfV * 1.88, portH = 2.05, portD = Math.min(1.45, wid * 0.2);
  // West rooms (spaces 2-5) occupy the western ~4.5 m end (-westSign -> -x).
  const westSign = f.u[0] <= 0 ? 1 : -1;
  const roomLen = Math.min(2.2, len * 0.22);
  const yardU = -westSign * (roomLen * 0.48), yardLen = len - roomLen;
  boxAt(m, f, yardU, y, 0, yardLen * 0.88, 0.04, wid * 0.78, C.arenaSand);
  // Three-sided Doric portico around the athletic court (north, east, south).
  for (const side of [-1, 1] as const) {
    boxAt(m, f, yardU, y, side * (wid / 2 - 0.16), yardLen, portH, 0.32, C.plaster);
    boxAt(m, f, yardU, y + portH, side * (wid / 2 - portD / 2), yardLen, 0.18, portD, C.terracotta);
    ancientColumnRow(m, f.at(yardU - yardLen * 0.42, side * (wid / 2 - portD + 0.18)),
      f.at(yardU + yardLen * 0.42, side * (wid / 2 - portD + 0.18)), 8, y, portH * 0.92, 0.12, "doric", C.limestone, C.marbleShade, f.yaw);
  }
  const eastU = -westSign * (len / 2 - 0.16);
  boxAt(m, f, eastU, y, 0, 0.32, portH, wid, C.plaster);
  boxAt(m, f, -westSign * (len / 2 - portD / 2), y + portH, 0, portD, 0.18, wid, C.terracotta);
  ancientColumnRow(m, f.at(-westSign * (len / 2 - portD + 0.18), -wid * 0.34),
    f.at(-westSign * (len / 2 - portD + 0.18), wid * 0.34), 5, y, portH * 0.92, 0.12, "doric", C.limestone, C.marbleShade, f.yaw);
  // West dressing rooms and exedra (spaces 2-5).
  const westU = westSign * (len / 2 - roomLen / 2);
  boxAt(m, f, westU, y, 0, roomLen, 0.5, wid * 0.94, C.pompeianRed);
  boxAt(m, f, westU, y + 0.5, 0, roomLen, portH + 0.1, wid * 0.94, C.plaster);
  const top = pedRoof(m, f, westU, y + portH + 0.6, 0, roomLen + 0.12, 0.52, wid * 0.96, C.plaster);
  // Stepped honorific podium on the south side of the yard.
  const southV = (f.v[1] >= 0 ? 1 : -1) * (wid * 0.24);
  boxAt(m, f, yardU, y + 0.04, southV, 1.35, 0.35, 0.85, C.travertine);
  boxAt(m, f, yardU, y + 0.39, southV, 0.85, 0.35, 0.55, C.marble);
  return top;
}

function drawPorticoRun(m: CitySolids, a: Point2, b: Point2, insetDir: Point2, y: number, depth: number, h: number, cols: number): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1) return;
  const yaw = Math.atan2(dz, dx), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  m.box(mx, y, mz, len, h, 0.28, C.tuff, yaw);
  m.box(mx + insetDir[0] * (depth / 2), y + h, mz + insetDir[1] * (depth / 2), len, 0.2, depth, C.terracotta, yaw);
  const c0: Point2 = [a[0] + dx * 0.05 + insetDir[0] * (depth - 0.18), a[1] + dz * 0.05 + insetDir[1] * (depth - 0.18)];
  const c1: Point2 = [b[0] - dx * 0.05 + insetDir[0] * (depth - 0.18), b[1] - dz * 0.05 + insetDir[1] * (depth - 0.18)];
  ancientColumnRow(m, c0, c1, cols, y, h * 0.94, 0.13, "doric", C.limestone, C.marbleShade, yaw);
}

/** Triangular Forum / Acropoli pompeiana (VIII.7.30, P-LOD r8-i7-p30): Ionic propylon, Doric porticoes, Doric temple & tholos. */
export function drawTriangularForum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const y = basePlinth(m, map, b, 0.12);
  // Real P-LOD r8-i7-p30 triangle vertices in scene units (verified inside outer ring):
  // North propylon apex (space 1) around (-33.14, 92.98); east flank to (-1.2, 132.2); west flank to (-35.2, 125.0).
  const portH = 2.05, portD = 1.65;
  // East Doric portico wing (inward normal points SW: (-0.8, 0.6)).
  drawPorticoRun(m, [-30.6, 91.2], [-1.0, 132.0], [-0.8, 0.6], y, portD, portH, 20);
  // West Doric portico wing (inward normal points E: (1, 0)).
  drawPorticoRun(m, [-35.6, 96.4], [-35.1, 125.2], [1, 0], y, portD, portH, 12);
  // Southern cliff overlook parapet (open to the Sarno plain and Bay of Naples).
  for (const [p0, p1] of [[[-34.6, 127.0], [-20.0, 132.8]], [[-20.0, 132.8], [-3.2, 136.8]]] as const) {
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz);
    m.box((p0[0] + p1[0]) / 2, y, (p0[1] + p1[1]) / 2, len, 0.44, 0.34, C.tuff, Math.atan2(dz, dx));
  }
  // North Ionic Propylon (space 1, six-column entrance portal facing NNW toward Via dei Teatri).
  const propYaw = Math.atan2(90.6 - 94.0, -30.8 - (-36.6));
  const prop = ancientFrame(m, [-33.3, 92.6], y, propYaw);
  prop.box(0, 0, 0, 15.5, 4.4, 0.35, C.travertine);
  ancientColumnRow(m, prop.at(-6.2, -1.6), prop.at(6.2, -1.6), 6, y + 0.35 / M, 4.9 / M, 0.16, "ionic", C.marble, C.marbleShade, propYaw);
  prop.box(0, 0, 5.25, 15.8, 4.6, 0.65, C.marble);
  ridgeRoof(m, [prop.at(-7.9, -2.3), prop.at(7.9, -2.3), prop.at(7.9, 2.3), prop.at(-7.9, 2.3)], y + 5.9 / M, 0.58, C.terracotta, C.marble, C.terracottaDark);
  // Archaic Doric Temple of Athena / Hercules in the heart of the sanctuary (space 3), facing SE toward the tholos.
  const templeYaw = Math.atan2(-1, -0.78); // +u goes NW from stair foot to rear cella; front faces SE
  const tf = ancientFrame(m, [-17.4, 123.5], y, templeYaw);
  const top = ancientTemple(tf, {
    stair: 3.2, length: 22.8, width: 13.8, podium: 1.45, porch: 4.4, height: 5.2, order: "doric", columns: 6,
  }, look);
  ancientAltar(tf, -3.8, 0, 0, look);
  // Circular Doric tholos / puteal well-house (space 9) at (-9.6, 129.8).
  const [tx, tz] = [-9.6, 129.8], tr = 1.45, th = 1.85;
  lathe(m, tx, tz, [[tr, y], [tr, y + 0.25], [0, y + 0.25]], 12, C.travertine);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    m.box(tx + Math.cos(a) * tr * 0.82, y + 0.25, tz + Math.sin(a) * tr * 0.82, 0.18, th, 0.18, C.limestone, a);
  }
  lathe(m, tx, tz, [[tr * 1.06, y + 0.25 + th], [tr * 0.55, y + 0.68 + th], [0, y + 1.08 + th]], 12, C.terracotta);
  // Semicircular marble schola bench (spaces 7/8) at (-14.2, 129.4).
  for (let i = 0; i < 5; i++) {
    const a = -0.7 + i * 0.35;
    m.box(-14.2 + Math.cos(a) * 1.1, y, 129.4 + Math.sin(a) * 1.1, 0.36, 0.42, 0.62, C.marble, a);
  }
  return Math.max(top, y + 3.8);
}

function bathFixturesFor(b: MapBuilding, scale: number): (frame: PlaceFrame) => FloorFixtures[] {
  const f = landmarkFrame(b.rings[0] ?? []);
  const rooms: BathRoom[] = [
    { kind: "apodyterium", centre: f.at(f.halfU * 0.25, -f.halfV * 0.35), width: 5.5 * scale, length: 9.0 * scale, yaw: f.yaw },
    { kind: "frigidarium", centre: f.at(f.halfU * 0.25, 0), width: 4.8 * scale, length: 4.8 * scale, yaw: f.yaw },
    { kind: "tepidarium", centre: f.at(f.halfU * 0.25, f.halfV * 0.28), width: 4.8 * scale, length: 8.2 * scale, yaw: f.yaw },
    { kind: "caldarium", centre: f.at(f.halfU * 0.42, f.halfV * 0.15), width: 5.2 * scale, length: 11.0 * scale, yaw: f.yaw },
  ];
  return (frame) => {
    const m = citySolids(), labels: FloorFixtures["labels"] = [];
    for (const r of rooms) {
      const [px, , pz] = toPlan(frame, [r.centre[0], 0, r.centre[1]]);
      const centre: Point2 = [px - frame.x, pz - frame.z];
      bathRoom(m, { ...r, centre, yaw: r.yaw - frame.yaw }, 0.08, look);
      labels.push({ name: r.kind[0]!.toUpperCase() + r.kind.slice(1), at: [centre[0], 1.22, centre[1]] });
    }
    return [{ faces: m.faces, labels }];
  };
}

export const pompeiiDistrictLandmarks: Readonly<Record<string, MapLandmark>> = {
  "pompeii/temple-of-venus": {
    draw: drawTempleOfVenus, top: 6.2, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("nave", "Cella of Venus Pompeiana"), room("reception", "Sanctuary Terrace"), ...own.flat()]],
        spare: cycle([["chapel", "West Portico"], ["chapel", "East Portico"], ["storage", "Sacristy"]]),
        storeys: 1, eave: 4.6, axis, hall: { width: Math.min(10, width * 0.45), through: b.centre },
        finish: pompeiiCivicFinish, what: "Temple of Venus (VIII.1.3): terraced sanctuary above Porta Marina",
        fixtures: (frame) => templeFixtures(frame, "Venus"),
      };
    },
  },
  "pompeii/central-baths": {
    draw: drawCentralBaths, top: 5.4, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("living", "Palaestra"), room("bath", "Frigidarium"), room("bath", "Tepidarium"), room("bath", "Caldarium"), ...own.flat()]],
        spare: cycle([["bath", "Laconicum"], ["shop-floor", "Via Stabiana Taberna"], ["storage", "Praefurnium"]]),
        storeys: 1, eave: 4.2, axis, hall: { width: Math.min(10, width * 0.4), through: b.centre },
        finish: pompeiiBathsFinish, what: "Central Baths (IX.4.5): Flavian public thermae with palaestra, natatio and vaulted bath wing",
        fixtures: bathFixturesFor(b, 1.0),
      };
    },
  },
  "pompeii/palaestra-baths": {
    draw: drawPalaestraBaths, top: 4.6, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("living", "Exercise Court"), room("bath", "Tepidarium"), room("bath", "Caldarium"), ...own.flat()]],
        spare: cycle([["reception", "Apodyterium"], ["bath", "Frigidarium"], ["storage", "Hypocaust Service"]]),
        storeys: 1, eave: 3.6, axis, hall: { width: Math.min(7, width * 0.42), through: b.centre },
        finish: pompeiiBathsFinish, what: "Balneae et palaestra (VIII.2.23): terraced southern-ridge baths and palaestra",
        fixtures: thermaeFixtures,
      };
    },
  },
  "pompeii/samnite-palaestra": {
    draw: drawSamnitePalaestra, top: 3.8, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("living", "Samnite Palaestra Yard"), room("meeting", "West Exedra"), ...own.flat()]],
        spare: cycle([["passage", "North Doric Portico"], ["passage", "South Doric Portico"], ["storage", "Oiling Room"]]),
        storeys: 1, eave: 3.0, axis, hall: { width: Math.min(8, width * 0.5), through: b.centre },
        finish: pompeiiCivicFinish, what: "Area et porticus of Vibius Vinicus (VIII.7.29): Samnite Palaestra with Doric colonnade",
        fixtures: (frame) => arenaFixtures(frame, "Samnite Palaestra"),
      };
    },
  },
  "pompeii/triangular-forum": {
    draw: drawTriangularForum, top: 5.2, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("nave", "Doric Temple of Athena"), room("reception", "Ionic Propylon"), ...own.flat()]],
        spare: cycle([["passage", "East Doric Portico"], ["passage", "West Doric Portico"], ["chapel", "Tholos Well-House"]]),
        storeys: 1, eave: 3.8, axis, hall: { width: Math.min(12, width * 0.42), through: b.centre },
        finish: pompeiiCivicFinish, what: "Triangular Forum / Acropoli pompeiana (VIII.7.30): colonnaded sanctuary around the Doric Temple",
        fixtures: (frame) => templeFixtures(frame, "Athena"),
      };
    },
  },
};
