// Baked real-data backyards, courtyards, garden structures, walls/fences/hedges, backyard trees, shrubs and
// active-yard props for a city map (packages/registry/cities/<id>/yards.json, written by city-map-bake-yards.ts).
// Pure data and spatial queries: no DOM, no three.js.
import { inFootprint, pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import { CITY_UNIT, eachRingGroup, eachRun, encodeRun, treeCode, treeCodes } from "./city-map-format.ts";
import { boxOf } from "./city-map-plane.ts";
import type { MapBox, MapRings } from "./city-map-buildings.ts";
import { TREE_KINDS, type TreeKind } from "./city-tree-species.ts";

export const CITY_YARDS_VERSION = 1;

export const YARD_SURFACES = ["lawn", "bed", "deck", "brick", "stone", "gravel", "woods"] as const;
export type YardSurface = (typeof YARD_SURFACES)[number];

export const YARD_DIVIDERS = ["brick-wall", "wood-fence", "metal-fence", "hedge-evergreen", "hedge-deciduous"] as const;
export type YardDividerKind = (typeof YARD_DIVIDERS)[number];

export const YARD_SHED_ROOFS = ["flat", "pitched", "glass"] as const;
export type YardShedRoof = (typeof YARD_SHED_ROOFS)[number];

export const YARD_PROP_KINDS = ["table", "bench", "bikes", "bins", "clothesline", "planter"] as const;
export type YardPropKind = (typeof YARD_PROP_KINDS)[number];

export interface CityYardsFile {
  version: number;
  attribution: string;
  // Ground patches drawn in order: base yard polygons first (layer 0), then sub-patches (layer 1).
  patches: {
    surface: number[];
    color: number[];
    angle: number[];
    // 0 = semi-public/courtyard base, 1 = private yard base, 2 = sub-patch over base.
    role: number[];
    rings: number[];
  };
  dividers: {
    kind: number[];
    height: number[]; // decimetres
    color: number[];
    points: number[];
  };
  sheds: {
    height: number[]; // decimetres
    roof: number[];
    roofColor: number[];
    wallColor: number[];
    rings: number[]; // one outer ring per shed (eachRun)
  };
  trees: {
    points: number[];
    names: string[];
    kind: string;
    height: string; // whole metres via treeCode
    width: string;  // crown width ratio in tenths via treeCode (0 = species default)
  };
  shrubs: {
    points: number[];
    radius: number[];    // decimetres
    height: number[];    // decimetres
    evergreen: number[]; // 0 or 1
    color: number[];
  };
  props: {
    kind: number[];
    yaw: number[]; // degrees 0..359
    points: number[];
  };
}

export type YardRgb = readonly [number, number, number];

export interface YardPatch {
  readonly surface: YardSurface;
  readonly color: YardRgb;
  readonly angle: number;
  readonly role: 0 | 1 | 2;
  readonly rings: MapRings;
  readonly box: MapBox;
}

export interface YardDivider {
  readonly kind: YardDividerKind;
  readonly height: number; // scene units
  readonly color: YardRgb;
  readonly points: readonly Point2[];
  readonly box: MapBox;
}

export interface YardShed {
  readonly height: number; // scene units
  readonly roof: YardShedRoof;
  readonly roofColor: YardRgb;
  readonly wallColor: YardRgb;
  readonly ring: readonly Point2[];
  readonly centre: Point2;
  readonly box: MapBox;
}

export interface YardTree {
  readonly at: Point2;
  readonly kind: Exclude<TreeKind, "unknown">;
  readonly heightM: number;
  readonly widthRatio: number; // 0 = use species default
}

export interface YardShrub {
  readonly at: Point2;
  readonly radius: number; // scene units
  readonly height: number; // scene units
  readonly evergreen: boolean;
  readonly color: YardRgb;
}

export interface YardProp {
  readonly kind: YardPropKind;
  readonly at: Point2;
  readonly yaw: number; // radians
}

export interface CityYards {
  readonly attribution: string;
  readonly patches: readonly YardPatch[];
  readonly dividers: readonly YardDivider[];
  readonly sheds: readonly YardShed[];
  readonly trees: readonly YardTree[];
  readonly shrubs: readonly YardShrub[];
  readonly props: readonly YardProp[];
  readonly shedsNear: (x: number, z: number, reach?: number) => readonly YardShed[];
  readonly inPrivateYard: (x: number, z: number) => boolean;
}

export function packRgb(r: number, g: number, b: number): number {
  const c = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  return (c(r) << 16) | (c(g) << 8) | c(b);
}

export function unpackRgb(packed: number): YardRgb {
  return [((packed >> 16) & 255) / 255, ((packed >> 8) & 255) / 255, (packed & 255) / 255];
}

const CELL = 24;
const cellKey = (i: number, j: number): number => (i + 4096) * 8192 + j + 4096;

function buildBoxGrid<T extends { readonly box: MapBox }>(items: readonly T[]): (x: number, z: number, reach?: number) => T[] {
  const grid = new Map<number, T[]>();
  for (const item of items) {
    const [l, r, n, f] = item.box;
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++) {
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
        const key = cellKey(i, j);
        const list = grid.get(key);
        if (list) list.push(item);
        else grid.set(key, [item]);
      }
    }
  }
  return (x: number, z: number, reach = 0): T[] => {
    const l = x - reach, r = x + reach, n = z - reach, f = z + reach;
    const seen = new Set<T>();
    const out: T[] = [];
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++) {
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
        for (const item of grid.get(cellKey(i, j)) ?? []) {
          const b = item.box;
          if (seen.has(item) || b[0] > r || b[1] < l || b[2] > f || b[3] < n) continue;
          seen.add(item);
          out.push(item);
        }
      }
    }
    return out;
  };
}

export function decodeYards(file: CityYardsFile): CityYards {
  const dm = (v: number): number => v / 10 / CITY_UNIT;
  const patches: YardPatch[] = [];
  let pi = 0;
  for (const rings of eachRingGroup(file.patches.rings)) {
    const outer = rings[0] ?? [];
    if (outer.length >= 3) {
      const roleVal = file.patches.role[pi] ?? 0;
      const role: 0 | 1 | 2 = roleVal === 1 ? 1 : roleVal === 2 ? 2 : 0;
      patches.push({
        surface: YARD_SURFACES[file.patches.surface[pi] ?? 0] ?? "lawn",
        color: unpackRgb(file.patches.color[pi] ?? 0x5c7344),
        angle: ((file.patches.angle[pi] ?? 0) * Math.PI) / 180,
        role,
        rings,
        box: boxOf(outer),
      });
    }
    pi++;
  }

  const dividers: YardDivider[] = [];
  let di = 0;
  for (const points of eachRun(file.dividers.points)) {
    if (points.length >= 2) {
      dividers.push({
        kind: YARD_DIVIDERS[file.dividers.kind[di] ?? 0] ?? "brick-wall",
        height: dm(file.dividers.height[di] ?? 18),
        color: unpackRgb(file.dividers.color[di] ?? 0x6f4a3c),
        points,
        box: boxOf(points),
      });
    }
    di++;
  }

  const sheds: YardShed[] = [];
  let si = 0;
  for (const ring of eachRun(file.sheds.rings)) {
    if (ring.length >= 3) {
      let cx = 0, cz = 0;
      for (const p of ring) { cx += p[0]; cz += p[1]; }
      sheds.push({
        height: dm(file.sheds.height[si] ?? 26),
        roof: YARD_SHED_ROOFS[file.sheds.roof[si] ?? 0] ?? "flat",
        roofColor: unpackRgb(file.sheds.roofColor[si] ?? 0x525250),
        wallColor: unpackRgb(file.sheds.wallColor[si] ?? 0x5e473c),
        ring,
        centre: [cx / ring.length, cz / ring.length],
        box: boxOf(ring),
      });
    }
    si++;
  }

  const treePts = [...eachRun(file.trees.points)][0] ?? [];
  const treeKindIdx = treeCodes(file.trees.kind);
  const treeHeightM = treeCodes(file.trees.height);
  const treeWidthTenths = treeCodes(file.trees.width);
  const knownNames = file.trees.names.map((name): Exclude<TreeKind, "unknown"> => {
    const found = TREE_KINDS.find((k) => k === name);
    return found && found !== "unknown" ? found : "maple";
  });
  const trees: YardTree[] = treePts.map((at, i) => ({
    at,
    kind: knownNames[treeKindIdx[i] ?? 0] ?? "maple",
    heightM: Math.max(2, treeHeightM[i] ?? 8),
    widthRatio: (treeWidthTenths[i] ?? 0) / 10,
  }));

  const shrubPts = [...eachRun(file.shrubs.points)][0] ?? [];
  const shrubs: YardShrub[] = shrubPts.map((at, i) => ({
    at,
    radius: dm(file.shrubs.radius[i] ?? 10),
    height: dm(file.shrubs.height[i] ?? 15),
    evergreen: (file.shrubs.evergreen[i] ?? 1) === 1,
    color: unpackRgb(file.shrubs.color[i] ?? 0x2c4224),
  }));

  const propPts = [...eachRun(file.props.points)][0] ?? [];
  const props: YardProp[] = propPts.map((at, i) => ({
    kind: YARD_PROP_KINDS[file.props.kind[i] ?? 0] ?? "table",
    at,
    yaw: ((file.props.yaw[i] ?? 0) * Math.PI) / 180,
  }));

  const shedsNear = buildBoxGrid(sheds);
  const privateBases = patches.filter((p) => p.role === 1);
  const privateNear = buildBoxGrid(privateBases);
  const inPrivateYard = (x: number, z: number): boolean => {
    for (const p of privateNear(x, z)) {
      if (inFootprint([x, z], p.rings)) return true;
    }
    return false;
  };

  return { attribution: file.attribution, patches, dividers, sheds, trees, shrubs, props, shedsNear, inPrivateYard };
}

export interface RawYardInput {
  attribution: string;
  patches: readonly { surface: YardSurface; color: number; angleDeg: number; role: 0 | 1 | 2; rings: readonly (readonly Point2[])[] }[];
  dividers: readonly { kind: YardDividerKind; heightDm: number; color: number; points: readonly Point2[] }[];
  sheds: readonly { heightDm: number; roof: YardShedRoof; roofColor: number; wallColor: number; ring: readonly Point2[] }[];
  trees: readonly { at: Point2; kind: Exclude<TreeKind, "unknown">; heightM: number; widthTenths: number }[];
  shrubs: readonly { at: Point2; radiusDm: number; heightDm: number; evergreen: boolean; color: number }[];
  props: readonly { kind: YardPropKind; at: Point2; yawDeg: number }[];
}

export function encodeYards(input: RawYardInput): CityYardsFile {
  const patchRings: number[] = [];
  const patchSurface: number[] = [], patchColor: number[] = [], patchAngle: number[] = [], patchRole: number[] = [];
  for (const p of input.patches) {
    if (!p.rings.length || (p.rings[0]?.length ?? 0) < 3) continue;
    patchSurface.push(YARD_SURFACES.indexOf(p.surface));
    patchColor.push(p.color);
    patchAngle.push(((Math.round(p.angleDeg) % 180) + 180) % 180);
    patchRole.push(p.role);
    patchRings.push(p.rings.length);
    for (const ring of p.rings) encodeRun(ring, patchRings);
  }

  const divPoints: number[] = [];
  const divKind: number[] = [], divHeight: number[] = [], divColor: number[] = [];
  for (const d of input.dividers) {
    if (d.points.length < 2) continue;
    divKind.push(YARD_DIVIDERS.indexOf(d.kind));
    divHeight.push(Math.max(4, Math.min(40, Math.round(d.heightDm))));
    divColor.push(d.color);
    encodeRun(d.points, divPoints);
  }

  const shedRings: number[] = [];
  const shedHeight: number[] = [], shedRoof: number[] = [], shedRoofColor: number[] = [], shedWallColor: number[] = [];
  for (const s of input.sheds) {
    if (s.ring.length < 3) continue;
    shedHeight.push(Math.max(15, Math.min(90, Math.round(s.heightDm))));
    shedRoof.push(YARD_SHED_ROOFS.indexOf(s.roof));
    shedRoofColor.push(s.roofColor);
    shedWallColor.push(s.wallColor);
    encodeRun(s.ring, shedRings);
  }

  const treeNames = [...new Set(input.trees.map((t) => t.kind))];
  const treePoints: number[] = [];
  if (input.trees.length) encodeRun(input.trees.map((t) => t.at), treePoints);

  const shrubPoints: number[] = [];
  if (input.shrubs.length) encodeRun(input.shrubs.map((s) => s.at), shrubPoints);

  const propPoints: number[] = [];
  if (input.props.length) encodeRun(input.props.map((p) => p.at), propPoints);

  return {
    version: CITY_YARDS_VERSION,
    attribution: input.attribution,
    patches: { surface: patchSurface, color: patchColor, angle: patchAngle, role: patchRole, rings: patchRings },
    dividers: { kind: divKind, height: divHeight, color: divColor, points: divPoints },
    sheds: { height: shedHeight, roof: shedRoof, roofColor: shedRoofColor, wallColor: shedWallColor, rings: shedRings },
    trees: {
      points: treePoints,
      names: treeNames,
      kind: treeCode(input.trees.map((t) => treeNames.indexOf(t.kind))),
      height: treeCode(input.trees.map((t) => Math.max(2, Math.min(40, Math.round(t.heightM))))),
      width: treeCode(input.trees.map((t) => Math.max(0, Math.min(20, Math.round(t.widthTenths))))),
    },
    shrubs: {
      points: shrubPoints,
      radius: input.shrubs.map((s) => Math.max(3, Math.min(40, Math.round(s.radiusDm)))),
      height: input.shrubs.map((s) => Math.max(5, Math.min(35, Math.round(s.heightDm)))),
      evergreen: input.shrubs.map((s) => (s.evergreen ? 1 : 0)),
      color: input.shrubs.map((s) => s.color),
    },
    props: {
      kind: input.props.map((p) => YARD_PROP_KINDS.indexOf(p.kind)),
      yaw: input.props.map((p) => ((Math.round(p.yawDeg) % 360) + 360) % 360),
      points: propPoints,
    },
  };
}

/** True when (x, z) lies inside any yard shed footprint at height y. */
export function shedBlocksPoint(yards: CityYards | undefined, x: number, y: number, z: number, groundY: number): boolean {
  if (!yards) return false;
  for (const s of yards.shedsNear(x, z)) {
    if (y > groundY + s.height + 0.25 || y < groundY - 0.25) continue;
    if (pointInRing([x, z], s.ring)) return true;
  }
  return false;
}
