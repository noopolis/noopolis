// Geometry the road audit samples with: carriageway and drivable-way grids, the drivable nodes and their arms,
// and a one-node render that checks a probe against only that node's own ways.
import type { Point2 } from "../../../shared/layout/index.ts";
import { groundFloats } from "../../../shared/three/index.ts";
import type { CityMap, MapWay } from "../layout/city-map-data.ts";
import { WAY_ONEWAY, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { DRIVABLE_WAYS } from "../layout/city-map-way-width.ts";
import { GroundSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { LAYERS, Layer, type GroundPalette } from "./city-ground-layers.ts";
import { drawGroundWays, drawJunctions, type CoverAt, type Junction } from "./city-ground-ways.ts";

const CELL = 4;
const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

const inTri = (x: number, z: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number): boolean => {
  const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
  const d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
  return !((d1 < -1e-6 || d2 < -1e-6 || d3 < -1e-6) && (d1 > 1e-6 || d2 > 1e-6 || d3 > 1e-6));
};

export class CarriagewayGrid {
  private readonly tris: Float32Array;
  private readonly cells = new Map<number, number[]>();

  constructor(ground: Float32Array, startVertex: number, endVertex: number) {
    const triCount = Math.floor((endVertex - startVertex) / 3);
    this.tris = new Float32Array(triCount * 6);
    for (let t = 0; t < triCount; t++) {
      const v0 = (startVertex + t * 3) * groundFloats;
      const ax = ground[v0]!, az = ground[v0 + 2]!;
      const bx = ground[v0 + groundFloats]!, bz = ground[v0 + groundFloats + 2]!;
      const cx = ground[v0 + groundFloats * 2]!, cz = ground[v0 + groundFloats * 2 + 2]!;
      const o = t * 6;
      this.tris[o] = ax; this.tris[o + 1] = az; this.tris[o + 2] = bx; this.tris[o + 3] = bz;
      this.tris[o + 4] = cx; this.tris[o + 5] = cz;
      for (let gx = Math.floor(Math.min(ax, bx, cx) / CELL), x1 = Math.floor(Math.max(ax, bx, cx) / CELL); gx <= x1; gx++) {
        for (let gz = Math.floor(Math.min(az, bz, cz) / CELL), z1 = Math.floor(Math.max(az, bz, cz) / CELL); gz <= z1; gz++) {
          const k = cellKey(gx, gz);
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, (list = []));
          list.push(t);
        }
      }
    }
  }

  contains(x: number, z: number): boolean {
    const list = this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return false;
    const tr = this.tris;
    for (let i = 0; i < list.length; i++) {
      const o = list[i]! * 6;
      if (inTri(x, z, tr[o]!, tr[o + 1]!, tr[o + 2]!, tr[o + 3]!, tr[o + 4]!, tr[o + 5]!)) return true;
    }
    return false;
  }
}

interface AuditArm {
  readonly heading: Point2;
  readonly angle: number;
  readonly half: number;
  readonly lanes: number;
  readonly oneway: boolean;
  readonly segLen: number;
  readonly name: string;
  readonly way: MapWay;
  /** The way's direction a few units out (where the probe past a through street's kerb stands). */
  readonly onward: number;
}

// How far out an arm's onward direction is read: past the widest kerb a probe stands beyond.
const ONWARD = 3;

// The direction from a way's point `i` to where it has run ONWARD units along, stepping by `step`.
function onwardAngle(pts: readonly Point2[], i: number, step: 1 | -1): number {
  const at = pts[i]!;
  let left = ONWARD, p = at;
  for (let k = i + step; k >= 0 && k < pts.length; k += step) {
    const q = pts[k]!, d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d >= left) { p = [p[0] + ((q[0] - p[0]) * left) / d, p[1] + ((q[1] - p[1]) * left) / d]; break; }
    left -= d;
    p = q;
  }
  return Math.atan2(p[1] - at[1], p[0] - at[0]);
}

interface AuditNode {
  readonly key: string;
  readonly at: Point2;
  readonly ways: Set<MapWay>;
  readonly arms: AuditArm[];
}

export function collectDrivableNodes(map: CityMap): AuditNode[] {
  const nodes = new Map<string, AuditNode>();
  for (const way of map.ways) {
    if ((way.flags & WAY_TUNNEL) || !DRIVABLE_WAYS.has(way.kind) || way.points.length < 2) continue;
    const profile = wayProfile(way);
    const pts = way.points;
    for (let i = 0; i < pts.length; i++) {
      const at = pts[i]!;
      const key = Math.round(at[0] * 10) + "," + Math.round(at[1] * 10);
      let node = nodes.get(key);
      if (!node) nodes.set(key, (node = { key, at, ways: new Set(), arms: [] }));
      node.ways.add(way);
      for (const step of [1, -1] as const) {
        const to = pts[i + step];
        if (!to) continue;
        const dx = to[0] - at[0], dz = to[1] - at[1], segLen = Math.hypot(dx, dz);
        if (segLen < 1e-4) continue;
        node.arms.push({
          heading: [dx / segLen, dz / segLen], angle: Math.atan2(dz, dx),
          half: profile.half, lanes: profile.lanes, oneway: profile.oneway,
          segLen, name: way.name ?? way.kind, way, onward: onwardAngle(pts, i, step),
        });
      }
    }
  }
  const out: AuditNode[] = [];
  for (const node of nodes.values()) {
    if (node.ways.size < 2 || node.arms.length < 2) continue;
    node.arms.sort((a, b) => a.angle - b.angle);
    out.push(node);
  }
  return out;
}

// (Exact in the sink's 32-bit floats, and no palette's colour.)
export const OFF_ROAD = [0.125, 0.375, 0.625] as const;

// Renders only a single node's own ways and junction into a tiny sink to eliminate parallel-road false positives.
export function localNodeContains(
  node: AuditNode,
  junction: Junction | undefined,
  detail: DetailIndex,
  coverAt: CoverAt,
  palette: GroundPalette,
  map: CityMap,
  x: number,
  z: number,
  excludeBridgeDeck = false,
): boolean {
  const sink = new GroundSink(LAYERS, 256);
  const ways = [...node.ways];
  drawGroundWays(sink, detail, ways, coverAt, palette, map);
  // A street traffic does not drive (a pedestrian street) keeps its own ground in the junction: marked, so it is not
  // taken for road.
  if (junction) drawJunctions(sink, detail, [{ at: junction.at, arms: junction.arms.map((arm) =>
    arm.profile.drivable ? arm : { ...arm, look: { ...arm.look, color: OFF_ROAD } }) }], palette, map);
  const { ground, layers } = sink.result();
  const s0 = excludeBridgeDeck ? layers[Layer.main]! : layers[Layer.minor]!;
  const s1 = layers[Layer.lane + 1]!;
  for (let v = s0; v + 2 < s1; v += 3) {
    const o0 = v * groundFloats, o1 = (v + 1) * groundFloats, o2 = (v + 2) * groundFloats;
    if (ground[o0 + 3] === OFF_ROAD[0] && ground[o0 + 4] === OFF_ROAD[1] && ground[o0 + 5] === OFF_ROAD[2]) continue;
    if (inTri(x, z, ground[o0]!, ground[o0 + 2]!, ground[o1]!, ground[o1 + 2]!, ground[o2]!, ground[o2 + 2]!)) return true;
  }
  return false;
}

interface RoadSegInfo {
  readonly a: Point2; readonly b: Point2; readonly ux: number; readonly uz: number; readonly len: number;
  readonly half: number; readonly innerHalf: number; readonly lanes: number; readonly oneway: boolean; readonly name: string;
}

export class DrivableWayGrid {
  private readonly cells = new Map<number, RoadSegInfo[]>();

  constructor(map: CityMap) {
    for (const way of map.ways) {
      if ((way.flags & WAY_TUNNEL) || !DRIVABLE_WAYS.has(way.kind) || way.points.length < 2) continue;
      const p = wayProfile(way);
      const innerHalf = Math.max(0.45, p.half - p.cycle);
      const oneway = !!(way.flags & WAY_ONEWAY);
      for (let i = 0; i + 1 < way.points.length; i++) {
        const a = way.points[i]!, b = way.points[i + 1]!;
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 1e-4) continue;
        const info: RoadSegInfo = { a, b, ux: dx / len, uz: dz / len, len, half: p.half, innerHalf, lanes: p.lanes, oneway, name: way.name ?? way.kind };
        const pad = p.half + 2;
        for (let cx = Math.floor((Math.min(a[0], b[0]) - pad) / 8), x1 = Math.floor((Math.max(a[0], b[0]) + pad) / 8); cx <= x1; cx++) {
          for (let cz = Math.floor((Math.min(a[1], b[1]) - pad) / 8), z1 = Math.floor((Math.max(a[1], b[1]) + pad) / 8); cz <= z1; cz++) {
            const k = cellKey(cx, cz);
            let list = this.cells.get(k);
            if (!list) this.cells.set(k, (list = []));
            list.push(info);
          }
        }
      }
    }
  }

  nearestAligned(x: number, z: number, heading: number): { seg: RoadSegInfo; foot: Point2; dirSign: number } | null {
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    const hx = Math.cos(heading), hz = Math.sin(heading);
    let best: { seg: RoadSegInfo; foot: Point2; dirSign: number; dist: number } | null = null;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.cells.get(cellKey(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const seg = list[i]!;
          const align = seg.ux * hx + seg.uz * hz;
          if (Math.abs(align) < 0.72) continue;
          const t = Math.max(0, Math.min(1, ((x - seg.a[0]) * seg.ux + (z - seg.a[1]) * seg.uz) / seg.len));
          const fx = seg.a[0] + seg.ux * seg.len * t, fz = seg.a[1] + seg.uz * seg.len * t;
          const dist = Math.hypot(x - fx, z - fz);
          if (dist > seg.half + 1.5) continue;
          if (!best || dist < best.dist) best = { seg, foot: [fx, fz], dirSign: align >= 0 ? 1 : -1, dist };
        }
      }
    }
    return best;
  }
}

/** Runs the full junction + lane-merge surface and vehicle-path sampler on one real city. */
