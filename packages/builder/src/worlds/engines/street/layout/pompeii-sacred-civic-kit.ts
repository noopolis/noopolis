// Shared true-scale AD 79 interior primitives and world-to-plan frame helpers for Pompeii sacred and civic cutaways.
// Pure layout geometry (zero three.js, zero interior-kit fixtures). Excavated stonework is marked [excavated];
// perished timber fittings and upper restorations are marked [reconstructed].
import {
  ancientPaint, bodyScale, citySolids, earClip, inFootprint, orientedBox, toPlan,
  type CitySolids, type FloorFixtures, type InteriorFinish, type Material, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { ancientColumn, type AncientOrder } from "./ancient-orders.ts";
import { landmarkBaseY, lathe } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

/** Period AD 79 material finishes for Pompeii sacred and civic cutaways (zero modern checkerboard halls). */
export const MAT = {
  marble: ancientPaint("whiteMarble", C.marble),
  marbleShade: ancientPaint("whiteMarble", C.marbleShade),
  colouredMarble: ancientPaint("colouredMarble", C.ochre),
  sectile: ancientPaint("sectile", C.marble),
  travertine: ancientPaint("limestone", C.travertine),
  limestone: ancientPaint("sarno", C.limestone),
  tuff: ancientPaint("greyTuff", C.tuff),
  tuffDark: ancientPaint("greyTuff", C.tuffDark),
  brick: ancientPaint("latericium", C.brick),
  brickDark: ancientPaint("latericium", C.brickDark),
  plaster: ancientPaint("plaster", C.plaster),
  stucco: ancientPaint("marbledStucco", C.plaster),
  pompeianRed: ancientPaint("plaster", C.pompeianRed),
  ochre: ancientPaint("plaster", C.ochre),
  cocciopesto: ancientPaint("cocciopesto", "#c0937d"),
  cocciopestoDark: ancientPaint("cocciopesto", "#a67c68"),
  terracotta: ancientPaint("terracotta", C.terracotta),
  timber: ancientPaint("timber", C.timber),
  wood: ancientPaint("timber", C.wood),
  bronze: ancientPaint("bronze", C.bronze),
  gold: ancientPaint("bronze", C.gold),
  basalt: ancientPaint("basalt", C.basalt),
  water: C.water,
  shade: C.shade,
  linen: "#dcd4c4",
  crimson: "#8e3b30",
} as const;

export const pompeiiSacredFinish: InteriorFinish = {
  floors: { living: "#e2dac8", bedroom: "#d8ceb8", attic: "#cfc5b1", kitchen: "#c6b89e", wc: "#d4cbb8", bath: "#dcd4c4", hall: "#e2dac8" },
  planks: "#c8bea8",
  tiles: "#e6dfd0",
  beams: "#6e4b34",
};

export const pompeiiBasilicaFinish: InteriorFinish = {
  floors: { living: "#c0937d", bedroom: "#b88c76", attic: "#b08570", kitchen: "#a87e6a", wc: "#b88c76", bath: "#c0937d", hall: "#c0937d" },
  planks: "#a87e6a",
  tiles: "#d4cbb8",
  beams: "#6e4b34",
};

export const pompeiiMacellumFinish: InteriorFinish = {
  floors: { living: "#b88d76", bedroom: "#b08670", attic: "#a87e68", kitchen: "#a47a66", wc: "#b48a74", bath: "#c49680", hall: "#b88d76" },
  planks: "#8f6342",
  tiles: "#d4cbb8",
  beams: "#6e4b34",
};

export const pompeiiForumHallFinish: InteriorFinish = {
  floors: { living: "#ddd5c4", bedroom: "#d4cbb8", attic: "#cbc1ad", kitchen: "#c2b6a0", wc: "#d0c7b5", bath: "#dcd4c4", hall: "#ddd5c4" },
  planks: "#b5aa94",
  tiles: "#e6dfd0",
  beams: "#6e4b34",
};

export function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

/** Keeps society residents seated on open-floor monuments without stamping competing walled rooms. */
export function openStaffRooms(own: readonly (readonly StreetRoom[])[], station: string, fallbackName: string): StreetRoom[] {
  const flat = own.flat();
  const people = flat.flatMap((r) => r.people);
  if (!people.length) return [];
  return [{ type: station, name: fallbackName, people }];
}

export interface MetreFrame {
  m: CitySolids;
  labels: FloorFixtures["labels"];
  base: number;
  yaw: number;
  at(uM: number, vM: number): Point2;
  inside(uM: number, vM: number): boolean;
  box(uM: number, vM: number, zM: number, lenM: number, widM: number, hM: number, mat: Material, yawOff?: number): void;
  oval(uM: number, vM: number, zM: number, rxM: number, rzM: number, mat: Material, sides?: number): void;
  col(uM: number, vM: number, zM: number, rM: number, hM: number, order: AncientOrder, shaft?: Material, cap?: Material): void;
  colRow(u0: number, v0: number, u1: number, v1: number, count: number, zM: number, rM: number, hM: number, order: AncientOrder, shaft?: Material, cap?: Material): void;
  label(name: string, uM: number, vM: number, zM: number): void;
}

export interface PlanBridge {
  m: CitySolids;
  labels: FloorFixtures["labels"];
  floorBase: number;
  yGround: number;
  toLocal(worldPt: Point2): Point2;
  insideLocal(localPt: Point2): boolean;
  insideWorld(worldPt: Point2): boolean;
  yOfWorld(worldY: number): number;
  paveFootprint(mat: Material, yLocal?: number): void;
  metreFrame(originWorld: Point2, yLocal: number, yawWorld: number): MetreFrame;
  finish(): FloorFixtures[];
}

/** Bridges world-space P-LOD / Forum coordinates directly into PlaceFrame local coordinates for cutaway fixtures. */
export function createPlanBridge(frame: PlaceFrame, map?: CityMap, b?: MapBuilding): PlanBridge {
  const m = citySolids();
  const labels: FloorFixtures["labels"] = [];
  const k = bodyScale(frame.layout);
  const floorBase = (frame.levels[0] ?? 0.34) + 0.014;
  const lmBase = map && b ? landmarkBaseY(map, b) : floorBase - 0.05;
  const yGround = Math.max(0.145 * k, lmBase + 0.12 - floorBase);

  const toLocal = (worldPt: Point2): Point2 => {
    const [px, , pz] = toPlan(frame, [worldPt[0], 0, worldPt[1]]);
    return [px - frame.x, pz - frame.z];
  };
  const insideLocal = (pt: Point2): boolean => inFootprint(pt, frame.rings);
  const insideWorld = (pt: Point2): boolean => insideLocal(toLocal(pt));
  const yOfWorld = (worldY: number): number => worldY - floorBase;

  function paveFootprint(mat: Material, yLocal = yGround - 0.004): void {
    const outer = frame.rings[0] ?? [];
    if (outer.length < 3) return;
    for (const [a, c, d] of earClip(outer)) {
      m.face([[a[0], yLocal, a[1]], [c[0], yLocal, c[1]], [d[0], yLocal, d[1]]], mat);
    }
  }

  function metreFrame(originWorld: Point2, yLocal: number, yawWorld: number): MetreFrame {
    const origin = toLocal(originWorld);
    const yaw = yawWorld - frame.yaw;
    const cos = Math.cos(yaw) / M, sin = Math.sin(yaw) / M;
    const at = (uM: number, vM: number): Point2 => [origin[0] + cos * uM - sin * vM, origin[1] + sin * uM + cos * vM];
    const inside = (uM: number, vM: number): boolean => insideLocal(at(uM, vM));

    function box(uM: number, vM: number, zM: number, lenM: number, widM: number, hM: number, mat: Material, yawOff = 0): void {
      const [x, z] = at(uM, vM);
      if (!insideLocal([x, z])) return;
      m.box(x, yLocal + zM / M, z, lenM / M, hM / M, widM / M, mat, yaw + yawOff);
    }
    function oval(uM: number, vM: number, zM: number, rxM: number, rzM: number, mat: Material, sides = 10): void {
      const [x, z] = at(uM, vM);
      if (!insideLocal([x, z])) return;
      m.oval(x, yLocal + zM / M, z, rxM / M, rzM / M, mat, sides);
    }
    function col(uM: number, vM: number, zM: number, rM: number, hM: number, order: AncientOrder, shaft: Material = MAT.marble, cap: Material = MAT.marbleShade): void {
      const [x, z] = at(uM, vM);
      if (!insideLocal([x, z])) return;
      ancientColumn(m, x, yLocal + zM / M, z, rM / M, hM / M, order, shaft, cap, yaw);
    }
    function colRow(
      u0: number, v0: number, u1: number, v1: number, count: number,
      zM: number, rM: number, hM: number, order: AncientOrder, shaft: Material = MAT.marble, cap: Material = MAT.marbleShade,
    ): void {
      const n = Math.max(2, count);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        col(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, zM, rM, hM, order, shaft, cap);
      }
    }
    function label(name: string, uM: number, vM: number, zM: number): void {
      const [x, z] = at(uM, vM);
      if (!insideLocal([x, z])) return;
      labels.push({ name, at: [x, yLocal + zM / M, z] });
    }
    return { m, labels, base: yLocal, yaw, at, inside, box, oval, col, colRow, label };
  }

  return {
    m, labels, floorBase, yGround, toLocal, insideLocal, insideWorld, yOfWorld, paveFootprint, metreFrame,
    finish: () => [{ faces: m.faces, labels }],
  };
}

/** [excavated] Stepped stone or marble sacrificial altar with moulded cornice, volute bolsters and bronze fire bowl. */
export function drawSacrificialAltar(f: MetreFrame, uM: number, vM: number, zM: number, scale = 1): void {
  const s = scale;
  f.box(uM, vM, zM, 1.5 * s, 2.0 * s, 0.22 * s, MAT.travertine);
  f.box(uM, vM, zM + 0.22 * s, 1.15 * s, 1.65 * s, 0.92 * s, MAT.marble);
  f.box(uM, vM, zM + 1.14 * s, 1.32 * s, 1.84 * s, 0.16 * s, MAT.marbleShade);
  for (const sign of [-1, 1] as const) {
    f.box(uM, vM + sign * 0.78 * s, zM + 1.3 * s, 1.24 * s, 0.22 * s, 0.16 * s, MAT.marble);
  }
  f.oval(uM, vM, zM + 1.33 * s, 0.26 * s, 0.26 * s, MAT.bronze, 8);
}

/** [excavated] Cella cult-statue pedestal (single deity or triple-bay Capitoline Triad) with bronze/gilt cult figures. */
export function drawCultPedestal(f: MetreFrame, uM: number, vM: number, zM: number, depthM: number, widthM: number, heightM: number, bays = 1): void {
  f.box(uM, vM, zM, depthM + 0.35, widthM + 0.4, 0.22, MAT.marbleShade);
  f.box(uM, vM, zM + 0.22, depthM, widthM, heightM, MAT.marble);
  f.box(uM, vM, zM + 0.22 + heightM, depthM + 0.18, widthM + 0.18, 0.16, MAT.marbleShade);
  const topZ = zM + 0.38 + heightM;
  for (let i = 0; i < bays; i++) {
    const frac = bays === 1 ? 0 : (i / (bays - 1) - 0.5) * 0.68;
    const sv = vM + frac * widthM;
    const figH = bays === 3 && i === 1 ? 1.85 : 1.55;
    f.box(uM, sv, topZ, 0.62, 0.68, 0.24, MAT.colouredMarble);
    f.box(uM, sv, topZ + 0.24, 0.48, 0.52, figH, MAT.gold);
  }
}

/** [excavated] Stepped masonry stairs ascending along +u from u0 (bottom) to u1 (top). */
export function drawStairRun(f: MetreFrame, u0: number, u1: number, vCenter: number, widM: number, z0: number, z1: number, steps: number, mat: Material = MAT.travertine): void {
  const n = Math.max(2, steps);
  const run = u1 - u0, dz = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const um = u0 + run * ((t0 + t1) / 2);
    const segLen = Math.abs(run) / n + 0.04;
    const h = dz * (i + 1);
    f.box(um, vCenter, z0, segLen, widM, h, mat);
  }
}

/** [reconstructed] Wooden scroll cabinet (armarium) with papyrus rolls, used in Tabularium and municipal halls. */
export function drawScrollArmarium(f: MetreFrame, uM: number, vM: number, zM: number, lenM = 1.6, depthM = 0.52): void {
  f.box(uM, vM, zM, lenM, depthM, 1.55, MAT.timber);
  for (const h of [0.38, 0.78, 1.18]) {
    f.box(uM, vM, zM + h, lenM - 0.18, depthM + 0.04, 0.16, MAT.linen);
  }
}

/** [reconstructed] Market stall or [excavated] marble mensa counter with terracotta amphorae. */
export function drawMarketStall(f: MetreFrame, uM: number, vM: number, zM: number, lenM: number, depthM: number, marbleTop = false): void {
  f.box(uM, vM, zM, lenM, depthM, 0.78, marbleTop ? MAT.limestone : MAT.wood);
  f.box(uM, vM, zM + 0.78, lenM + 0.08, depthM + 0.08, 0.1, marbleTop ? MAT.marble : MAT.timber);
  const jars = Math.max(1, Math.min(3, Math.floor(lenM / 0.85)));
  for (let i = 0; i < jars; i++) {
    const ju = uM + (jars === 1 ? 0 : (i / (jars - 1) - 0.5) * (lenM * 0.62));
    f.oval(ju, vM + depthM * 0.72, zM + 0.55, 0.16, 0.16, MAT.terracotta, 8);
  }
}

/** [excavated] Recessed Sarno limestone Mensa Ponderaria with 9 lower and 3 upper calibrated cavities (CIL X 793). */
export function drawMensaMeasureTable(f: MetreFrame, uM: number, vM: number, zM: number): void {
  for (const side of [-1, 1] as const) {
    f.box(uM + side * 1.32, vM + 0.22, zM, 0.24, 1.28, 2.15, MAT.tuff);
    f.box(uM + side * 0.92, vM - 0.28, zM, 0.22, 0.48, 0.82, MAT.limestone);
    f.box(uM + side * 0.92, vM + 0.14, zM + 0.8, 0.2, 0.3, 0.65, MAT.marble);
  }
  f.box(uM, vM + 0.22, zM + 2.08, 2.86, 1.28, 0.26, MAT.travertine);
  for (const [n, dv, h] of [[9, -0.28, 0.82], [3, 0.14, 1.45]] as const) {
    f.box(uM, vM + dv, zM + h, 2.48, 0.56, 0.19, MAT.limestone);
    for (let i = 0; i < n; i++) {
      const cu = uM + ((i - (n - 1) / 2) * 2.2) / n;
      const r = n === 3 ? 0.18 : 0.115 - 0.006 * i;
      f.oval(cu, vM + dv, zM + h + 0.2, r, r, MAT.shade, 8);
    }
  }
}

/** [excavated] Circular turned basin or tholos plinth rendered inside a MetreFrame. */
export function drawRoundLathe(
  f: MetreFrame, uM: number, vM: number, profileM: readonly (readonly [number, number])[], sides: number, mat: Material,
): void {
  if (!f.inside(uM, vM)) return;
  const [x, z] = f.at(uM, vM);
  lathe(f.m, x, z, profileM.map(([r, h]): [number, number] => [r / M, f.base + h / M]), sides, mat);
}

/** [reconstructed] Portable bronze tripod brazier (foculus / thymiaterion). */
export function drawBronzeBrazier(f: MetreFrame, uM: number, vM: number, zM: number): void {
  f.box(uM, vM, zM, 0.34, 0.34, 0.68, MAT.bronze);
  f.oval(uM, vM, zM + 0.72, 0.28, 0.28, MAT.bronze, 8);
  f.oval(uM, vM, zM + 0.75, 0.18, 0.18, "#d46a34", 8);
}
