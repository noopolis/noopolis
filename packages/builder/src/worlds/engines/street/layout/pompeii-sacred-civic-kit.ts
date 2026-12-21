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
  spanV(uM: number, marginM?: number): readonly [number, number] | null;
  spanU(vM: number, marginM?: number): readonly [number, number] | null;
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
  clippedCount(): number;
  toLocal(worldPt: Point2): Point2;
  insideLocal(localPt: Point2): boolean;
  insideWorld(worldPt: Point2): boolean;
  yOfWorld(worldY: number): number;
  paveFootprint(mat: Material, yLocal?: number): void;
  metreFrame(originWorld: Point2, yLocal: number, yawWorld: number): MetreFrame;
  finish(): FloorFixtures[];
}

const CLIP_REGISTRY_KEY = Symbol.for("noopolis.pompeii.clipRegistry");
const clipRegistry: WeakMap<PlaceFrame, number> = (() => {
  const host = globalThis as Record<symbol, unknown>;
  if (host[CLIP_REGISTRY_KEY] instanceof WeakMap) return host[CLIP_REGISTRY_KEY] as WeakMap<PlaceFrame, number>;
  const map = new WeakMap<PlaceFrame, number>();
  host[CLIP_REGISTRY_KEY] = map;
  return map;
})();

/** Returns how many fixture primitives were clipped by footprint bounds on the last fixture build for `frame`. */
export const lastClippedCount = (frame: PlaceFrame): number => clipRegistry.get(frame) ?? 0;

function ringScan(poly: readonly Point2[], axis: 0 | 1, coord: number): readonly [number, number] | null {
  const hits: number[] = [], other = axis === 0 ? 1 : 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    const a0 = a[axis]!, b0 = b[axis]!;
    if ((a0 <= coord && b0 > coord) || (b0 <= coord && a0 > coord)) {
      const t = (coord - a0) / (b0 - a0);
      hits.push(a[other]! + t * (b[other]! - a[other]!));
    }
  }
  if (hits.length < 2) return null;
  hits.sort((x, y) => x - y);
  return [hits[0]!, hits[hits.length - 1]!];
}

/** Bridges world-space P-LOD / Forum coordinates directly into PlaceFrame local coordinates for cutaway fixtures. */
export function createPlanBridge(frame: PlaceFrame, map?: CityMap, b?: MapBuilding): PlanBridge {
  const m = citySolids();
  const labels: FloorFixtures["labels"] = [];
  let clipped = 0;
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
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const cos = c / M, sin = s / M;
    const at = (uM: number, vM: number): Point2 => [origin[0] + cos * uM - sin * vM, origin[1] + sin * uM + cos * vM];
    const inside = (uM: number, vM: number): boolean => insideLocal(at(uM, vM));
    const ringM: Point2[] = (frame.rings[0] ?? []).map(([lx, lz]) => {
      const dx = (lx - origin[0]) * M, dz = (lz - origin[1]) * M;
      return [dx * c + dz * s, -dx * s + dz * c];
    });
    const spanV = (uM: number, marginM = 0.25): readonly [number, number] | null => {
      const s0 = ringScan(ringM, 0, uM);
      return s0 && s0[1] - s0[0] > marginM * 2 ? [s0[0] + marginM, s0[1] - marginM] : null;
    };
    const spanU = (vM: number, marginM = 0.25): readonly [number, number] | null => {
      const s0 = ringScan(ringM, 1, vM);
      return s0 && s0[1] - s0[0] > marginM * 2 ? [s0[0] + marginM, s0[1] - marginM] : null;
    };

    function box(uM: number, vM: number, zM: number, lenM: number, widM: number, hM: number, mat: Material, yawOff = 0): void {
      const [x, z] = at(uM, vM);
      if (!insideLocal([x, z])) { clipped++; return; }
      m.box(x, yLocal + zM / M, z, lenM / M, hM / M, widM / M, mat, yaw + yawOff);
    }
    function oval(uM: number, vM: number, zM: number, rxM: number, rzM: number, mat: Material, sides = 10): void {
      const [x, z] = at(uM, vM);
      if (!insideLocal([x, z])) { clipped++; return; }
      m.oval(x, yLocal + zM / M, z, rxM / M, rzM / M, mat, sides);
    }
    function col(uM: number, vM: number, zM: number, rM: number, hM: number, order: AncientOrder, shaft: Material = MAT.marble, cap: Material = MAT.marbleShade): void {
      const [x, z] = at(uM, vM);
      if (!insideLocal([x, z])) { clipped++; return; }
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
      if (!insideLocal([x, z])) { clipped++; return; }
      labels.push({ name, at: [x, yLocal + zM / M, z] });
    }
    return { m, labels, base: yLocal, yaw, at, inside, spanV, spanU, box, oval, col, colRow, label };
  }

  return {
    m, labels, floorBase, yGround, clippedCount: () => clipped,
    toLocal, insideLocal, insideWorld, yOfWorld, paveFootprint, metreFrame,
    finish: () => { clipRegistry.set(frame, clipped); return [{ faces: m.faces, labels }]; },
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

/** [excavated] Cella cult-statue pedestal (single deity or triple-bay Capitoline Triad) with [reconstructed] cult figures. */
export function drawCultPedestal(
  f: MetreFrame, uM: number, vM: number, zM: number, depthM: number, widthM: number, heightM: number, bays = 1,
  skipBays?: readonly number[],
): void {
  f.box(uM, vM, zM, depthM + 0.35, widthM + 0.4, 0.22, MAT.marbleShade);
  f.box(uM, vM, zM + 0.22, depthM, widthM, heightM, MAT.marble);
  f.box(uM, vM, zM + 0.22 + heightM, depthM + 0.18, widthM + 0.18, 0.16, MAT.marbleShade);
  const topZ = zM + 0.38 + heightM;
  for (let i = 0; i < bays; i++) {
    if (skipBays?.includes(i)) continue;
    const frac = bays === 1 ? 0 : (i / (bays - 1) - 0.5) * 0.68;
    const sv = vM + frac * widthM;
    const s = bays === 3 && i === 1 ? 1.15 : 0.96;
    // Articulated classical cult statue silhouette (plinth, draped lower figure/throne, torso, shoulders, head, sceptre).
    f.box(uM, sv, topZ, 0.62 * s, 0.68 * s, 0.22, MAT.colouredMarble);
    const base = topZ + 0.22;
    f.box(uM, sv, base, 0.52 * s, 0.56 * s, 0.72 * s, MAT.marble);
    f.box(uM, sv, base + 0.72 * s, 0.34 * s, 0.42 * s, 0.48 * s, MAT.gold);
    f.box(uM, sv, base + 1.18 * s, 0.28 * s, 0.58 * s, 0.16 * s, MAT.gold);
    f.box(uM, sv, base + 1.34 * s, 0.22 * s, 0.22 * s, 0.26 * s, MAT.marbleShade);
    f.box(uM + 0.12 * s, sv + 0.34 * s, base + 0.15 * s, 0.06, 0.06, 1.48 * s, MAT.bronze);
  }
}

/** [excavated] Semicircular curved masonry apse wall (and optional curved floor dais) centered at (uC, vC). */
export function drawCurvedApse(
  f: MetreFrame, uC: number, vC: number, zM: number, rM: number, hM: number,
  startRad: number, endRad: number, segs: number, thickM: number, mat: Material, daisMat?: Material, daisH = 0.22,
): void {
  const n = Math.max(4, segs);
  const step = (endRad - startRad) / n;
  const chord = 2 * rM * Math.sin(Math.abs(step) / 2) + thickM * 0.45;
  const yTop = f.base + (zM + daisH) / M;
  const cPt = f.at(uC, vC);
  for (let i = 0; i < n; i++) {
    const a0 = startRad + step * i, a1 = startRad + step * (i + 1), am = (a0 + a1) / 2;
    f.box(uC + Math.cos(am) * rM, vC + Math.sin(am) * rM, zM, thickM, chord, hM, mat, am);
    if (daisMat) {
      const p0 = f.at(uC + Math.cos(a0) * rM, vC + Math.sin(a0) * rM);
      const p1 = f.at(uC + Math.cos(a1) * rM, vC + Math.sin(a1) * rM);
      f.m.face([[cPt[0], yTop, cPt[1]], [p0[0], yTop, p0[1]], [p1[0], yTop, p1[1]]], daisMat);
    }
  }
}

/** [reconstructed] Open post-and-rail timber fence (Comitium saepta polling lanes, never solid opaque walls). */
export function drawPostAndRail(
  f: MetreFrame, u0: number, v0: number, u1: number, v1: number, zM: number, hM: number, posts: number, mat: Material = MAT.timber,
): void {
  const n = Math.max(2, posts), du = u1 - u0, dv = v1 - v0, len = Math.hypot(du, dv), ang = Math.atan2(dv, du);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    f.box(u0 + du * t, v0 + dv * t, zM, 0.12, 0.12, hM, mat, ang);
  }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  f.box(um, vm, zM + hM * 0.44, len, 0.08, 0.09, mat, ang);
  f.box(um, vm, zM + hM * 0.88, len, 0.08, 0.09, mat, ang);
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
