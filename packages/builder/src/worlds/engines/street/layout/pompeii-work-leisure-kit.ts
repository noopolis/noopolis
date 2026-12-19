// Shared pure-layout bridge, period finishes (without checkerboard halls), and reusable AD 79 fixtures
// for Pompeii work-and-leisure open-floor interiors (baths, palaestrae, barracks, theatres, Castellum, towers).
import {
  bodyScale, citySolids, earClip, toPlan,
  type CitySolids, type InteriorFinish, type Material, type PlaceFrame, type Point2, type Point3,
} from "../../../shared/layout/index.ts";
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { landmarkBaseY, lathe } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { StreetRoom } from "./street-scene.ts";

/** Period bath finish without modern checkerboard hall tiling. */
export const pompeiiBathsOpenFinish: InteriorFinish = {
  floors: {
    custom: "#d8d1c2",
    living: "#d8d1c2",
    bath: "#dcd4c4",
    "bath-service": "#cfc5b1",
    storage: "#b8ae9c",
    hall: "#dcd4c4",
  },
  tiles: "#e8e2d4",
  beams: "#6d5540",
};

/** Period spectacle and palaestra finish without modern checkerboard hall tiling. */
export const pompeiiLeisureOpenFinish: InteriorFinish = {
  floors: {
    custom: "#cfc5b1",
    living: "#cfb98f",
    meeting: "#dfd6c2",
    reception: "#d8ceb8",
    passage: "#cfc5b1",
    storage: "#b5a68e",
    hall: "#d4cbb8",
  },
  tiles: "#e6dfd0",
  beams: "#624632",
};

/** Period hydraulic, workshop, tower and open-lot finish without checkerboard hall tiling. */
export const pompeiiWorkOpenFinish: InteriorFinish = {
  floors: {
    custom: "#b8967c",
    workshop: "#a68a70",
    officina: "#a68a70",
    fullonica: "#c49280",
    castellum: "#c49280",
    "watch-tower": "#a4947e",
    "open-lot": "#a89a82",
    storage: "#b0967c",
    hall: "#b8a690",
  },
  tiles: "#cfc2a8",
  beams: "#563b28",
};

/** Converts society staff rooms to open-floor standing rooms so generic furniture does not cover monument plans. */
export function openStaffRooms(own: readonly (readonly StreetRoom[])[], renameOfficeTo?: string): StreetRoom[] {
  const flat = own.flat();
  if (!flat.length) return [];
  return flat.map((r) => ({
    ...r,
    type: "custom",
    name: renameOfficeTo && /^Office [0-9]+$/.test(r.name) ? renameOfficeTo : (renameOfficeTo ? r.name : ""),
  }));
}

export interface WorkBridge {
  readonly frame: PlaceFrame;
  readonly yGround: number;
  readonly toLocal: (worldXZ: readonly [number, number]) => Point2;
  readonly pt: (worldXZ: readonly [number, number], yM?: number) => Point3;
  readonly pave: (m: CitySolids, worldRing: readonly Point2[], mat: Material, liftM?: number, shade?: number) => void;
  readonly box: (m: CitySolids, cx: number, cz: number, wM: number, hM: number, dM: number, yaw: number, mat: Material, yBaseM?: number) => void;
  readonly oval: (m: CitySolids, cx: number, cz: number, rxM: number, rzM: number, mat: Material, yBaseM?: number, sides?: number) => void;
  readonly lathe: (m: CitySolids, cx: number, cz: number, profileM: readonly (readonly [number, number])[], sides: number, mat: Material) => void;
  readonly col: (m: CitySolids, cx: number, cz: number, rM: number, hM: number, order: "doric" | "ionic" | "corinthian", shaft: Material, cap?: Material, yBaseM?: number) => void;
  readonly colRow: (m: CitySolids, a: Point2, b: Point2, count: number, hM: number, rM: number, order: "doric" | "ionic" | "corinthian", shaft: Material, cap?: Material, yBaseM?: number) => void;
  readonly wallRun: (m: CitySolids, a: Point2, b: Point2, hM: number, thickM: number, mat: Material, yBaseM?: number) => void;
}

/** Transforms world-coordinate Pompeii monument geometry into PlaceFrame-local coordinates cleanly above floor slabs. */
export function createWorkBridge(frame: PlaceFrame, map: CityMap, b: MapBuilding, floorIndex = 0): WorkBridge {
  const floorBase = frame.levels[floorIndex] ?? frame.levels[0] ?? (GROUND_Y + (map.hasTerrain ? b.base : 0));
  const k = bodyScale(frame.layout);
  const yGround = floorIndex === 0
    ? Math.max(0.145 * k, landmarkBaseY(map, b) + 0.12 - floorBase)
    : 0.145 * k;
  const toLocal = (worldXZ: readonly [number, number]): Point2 => {
    const [px, , pz] = toPlan(frame, [worldXZ[0], 0, worldXZ[1]]);
    return [px - frame.x, pz - frame.z];
  };
  const pt = (worldXZ: readonly [number, number], yM = 0): Point3 => {
    const [lx, lz] = toLocal(worldXZ);
    return [lx, yGround + yM / M, lz];
  };
  return {
    frame,
    yGround,
    toLocal,
    pt,
    pave(m, worldRing, mat, liftM = 0, shade = 0.96) {
      if (worldRing.length < 3) return;
      const localRing = worldRing.map((p) => toLocal(p));
      const y = yGround + liftM / M;
      for (const tri of earClip(localRing)) {
        m.face(tri.map(([x, z]): Point3 => [x, y, z]), mat, shade);
      }
    },
    box(m, cx, cz, wM, hM, dM, yaw, mat, yBaseM = 0) {
      const [lx, lz] = toLocal([cx, cz]);
      m.box(lx, yGround + yBaseM / M, lz, wM / M, hM / M, dM / M, mat, yaw - frame.yaw);
    },
    oval(m, cx, cz, rxM, rzM, mat, yBaseM = 0, sides = 16) {
      const [lx, lz] = toLocal([cx, cz]);
      m.oval(lx, yGround + yBaseM / M, lz, rxM / M, rzM / M, mat, sides);
    },
    lathe(m, cx, cz, profileM, sides, mat) {
      const [lx, lz] = toLocal([cx, cz]);
      lathe(m, lx, lz, profileM.map(([r, h]): [number, number] => [r / M, yGround + h / M]), sides, mat);
    },
    col(m, cx, cz, rM, hM, order, shaft, cap, yBaseM = 0) {
      const [lx, lz] = toLocal([cx, cz]);
      ancientColumn(m, lx, yGround + yBaseM / M, lz, rM / M, hM / M, order, shaft, cap ?? shaft, -frame.yaw);
    },
    colRow(m, a, bPt, count, hM, rM, order, shaft, cap, yBaseM = 0) {
      ancientColumnRow(m, toLocal(a), toLocal(bPt), count, yGround + yBaseM / M, hM / M, rM / M, order, shaft, cap ?? shaft);
    },
    wallRun(m, a, bPt, hM, thickM, mat, yBaseM = 0) {
      const la = toLocal(a), lb = toLocal(bPt);
      const dx = lb[0] - la[0], dz = lb[1] - la[1], len = Math.hypot(dx, dz);
      if (len < 0.04) return;
      m.box((la[0] + lb[0]) * 0.5, yGround + yBaseM / M, (la[1] + lb[1]) * 0.5, len, hM / M, thickM / M, mat, Math.atan2(dz, dx));
    },
  };
}

/** Local metre offset helper around a world-space centre [cx, cz] rotated by `yaw` (radians). */
export function localAt(cx: number, cz: number, yaw: number, uM: number, vM: number): Point2 {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [cx + (uM * c - vM * s) / M, cz + (uM * s + vM * c) / M];
}

/** [excavated] Praefurnium furnace block, three cylindrical bronze water boilers, firebox and firewood stack. */
export function drawPraefurniumCore(
  br: WorkBridge, m: CitySolids, cx: number, cz: number, yaw: number, wM: number, dM: number, unfinished = false,
): void {
  const fW = Math.min(wM * 0.72, 4.6), fD = Math.min(dM * 0.55, 2.4);
  const [fx, fz] = localAt(cx, cz, yaw, 0, -dM * 0.16);
  br.box(m, fx, fz, fW, 1.15, fD, yaw, C.brick, 0.02);
  // Three cylindrical bronze boilers (caldarium, tepidarium, frigidarium; Mau 1899 ch. XXVII) or empty cradles if unfinished.
  const nBoilers = fW >= 3.2 ? 3 : fW >= 2.0 ? 2 : 1;
  for (let i = 0; i < nBoilers; i++) {
    const u = nBoilers === 1 ? 0 : (i - (nBoilers - 1) * 0.5) * (fW * 0.31);
    const [bx, bz] = localAt(fx, fz, yaw, u, 0);
    if (unfinished) {
      br.box(m, bx, bz, 0.85, 0.35, 0.85, yaw, C.brickDark, 1.17);
    } else {
      br.lathe(m, bx, bz, [[0.44, 1.17], [0.46, 1.48], [0.44, 1.98], [0.36, 2.12], [0, 2.16]], 12, C.bronze);
      const [ex, ez] = localAt(fx, fz, yaw, u, fD * 0.52);
      br.box(m, ex, ez, 0.42, 0.48, 0.14, yaw, "#382820", 0.04);
      br.oval(m, ex, ez, 0.16, 0.12, "#d87a44", 0.24, 8);
    }
  }
  // Stacked firewood logs or stacked bricks beside the furnace.
  const [sx, sz] = localAt(cx, cz, yaw, -wM * 0.28, dM * 0.28);
  br.box(m, sx, sz, Math.min(1.6, wM * 0.3), 0.58, Math.min(0.95, dM * 0.24), yaw, unfinished ? C.brickDark : C.timber, 0.02);
}

/** [excavated] Grid of square brick hypocaust pilae (suspensurae pillars) under heated bath floors. */
export function drawHypocaustPilaeGrid(
  br: WorkBridge, m: CitySolids, cx: number, cz: number, yaw: number, wM: number, lM: number, pilaeH = 0.62,
): void {
  const cols = Math.max(2, Math.min(9, Math.floor((wM - 0.8) / 1.15)));
  const rows = Math.max(2, Math.min(11, Math.floor((lM - 0.8) / 1.15)));
  const spanW = Math.max(0.8, wM - 1.2), spanL = Math.max(0.8, lM - 1.2);
  for (let i = 0; i < cols; i++) {
    const u = cols === 1 ? 0 : -spanW * 0.5 + (spanW * i) / (cols - 1);
    for (let j = 0; j < rows; j++) {
      const v = rows === 1 ? 0 : -spanL * 0.5 + (spanL * j) / (rows - 1);
      const [px, pz] = localAt(cx, cz, yaw, u, v);
      br.box(m, px, pz, 0.28, pilaeH, 0.28, yaw, C.brickDark, 0.02);
      br.box(m, px, pz, 0.36, 0.06, 0.36, yaw, C.terracotta, 0.02 + pilaeH);
    }
  }
}

/** [excavated] Recessed wall clothes niches (loculi) above apodyterium benches (Mau 1899 ch. XXVII-XXVIII). */
export function drawApodyteriumNiches(
  br: WorkBridge, m: CitySolids, cx: number, cz: number, yaw: number, widthM: number, lengthM: number,
): void {
  const hw = widthM * 0.5, count = Math.max(3, Math.min(8, Math.floor((lengthM - 2.2) / 1.2)));
  const span = Math.max(1.4, lengthM - 2.6);
  for (const side of [-1, 1] as const) {
    const u = side * (hw - 0.24);
    const [sx, sz] = localAt(cx, cz, yaw, u, 0);
    br.box(m, sx, sz, 0.36, 0.14, span + 0.4, yaw, C.marbleShade, 1.38);
    br.box(m, sx, sz, 0.36, 0.14, span + 0.4, yaw, C.marbleShade, 2.02);
    for (let i = 0; i <= count; i++) {
      const v = -span * 0.5 + (span * i) / count;
      const [dx, dz] = localAt(cx, cz, yaw, u, v);
      br.box(m, dx, dz, 0.34, 0.52, 0.14, yaw, C.plaster, 1.50);
    }
  }
}

/** [excavated] Rectangular open-air natatio pool with marble coping and stepped entry (or dry pit if unfinished). */
export function drawNatatioPool(
  br: WorkBridge, m: CitySolids, cx: number, cz: number, yaw: number, wM: number, lM: number, finished = true,
): void {
  if (!finished) {
    br.box(m, cx, cz, wM, 0.36, lM, yaw, C.tuffDark, 0.02);
    br.box(m, cx, cz, Math.max(1, wM - 1.2), 0.12, Math.max(1, lM - 1.2), yaw, C.sandDark, 0.28);
    return;
  }
  br.box(m, cx, cz, wM, 0.44, lM, yaw, C.marble, 0.02);
  br.box(m, cx, cz, Math.max(1, wM - 1.2), 0.12, Math.max(1, lM - 1.2), yaw, C.water, 0.38);
  for (let s = 0; s < 3; s++) {
    const [tx, tz] = localAt(cx, cz, yaw, -wM * 0.5 + 0.9 + s * 0.38, 0);
    br.box(m, tx, tz, 0.36, 0.42 - s * 0.1, Math.max(1, lM - 1.4), yaw, C.marbleShade, 0.06);
  }
}

/** [reconstructed] Timber scaffolding bay and stacked marble column drums for unfinished AD 79 construction sites. */
export function drawConstructionSupplies(
  br: WorkBridge, m: CitySolids, cx: number, cz: number, yaw: number,
): void {
  // Stacked white Luna marble column drums and travertine blocks awaiting assembly.
  for (let i = 0; i < 3; i++) {
    const [dx, dz] = localAt(cx, cz, yaw, -1.5 + i * 1.35, -0.7);
    br.lathe(m, dx, dz, [[0.38, 0.02], [0.38, 0.72], [0, 0.72]], 10, C.marble);
  }
  const [bx, bz] = localAt(cx, cz, yaw, 0.4, 1.1);
  br.box(m, bx, bz, 2.2, 0.62, 0.95, yaw, C.travertine, 0.02);
  const [sx, sz] = localAt(cx, cz, yaw, -1.8, 1.2);
  // Timber work trestle / scaffolding poles.
  for (const du of [-0.9, 0.9]) {
    const [px, pz] = localAt(sx, sz, yaw, du, 0);
    br.box(m, px, pz, 0.14, 2.4, 0.14, yaw, C.timber, 0.02);
  }
  br.box(m, sx, sz, 2.1, 0.12, 0.55, yaw, C.wood, 1.45);
}

/** Shared helper returning an empty CitySolids ready to populate inside a FloorFixtures callback. */
export function newSolids(): CitySolids {
  return citySolids();
}
