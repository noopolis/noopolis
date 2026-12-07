// Sampler that audits every road junction and lane-count / width change in a real city:
// (a) drawn carriageway geometry (surface gaps, unfilleted inner corners, outer mitre spikes,
//     untapered width steps, protruding butt-end overlaps) verified locally against each node's own ways,
// (b) vehicle paths through those places (heading jumps, lateral jumps, centre-line crossings on
//     two-way streets, kerb crossings outside drawn carriageway, and snapping lane changes),
//     covering both flow routes and recorded Simfile road-vehicle trails.
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { groundFloats } from "../../../shared/three/ground-shader.ts";
import { cityMap, type CityMap, type MapWay } from "../layout/city-map-data.ts";
import { WAY_ONEWAY, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { RESIDENT_SCALE } from "../layout/city-map-levels.ts";
import { DRIVABLE_WAYS } from "../layout/city-map-way-width.ts";
import { cityById } from "../layout/city-registry.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { buildSessionRoadTraffic } from "../layout/street-traffic-placement.ts";
import { sampleRoadRoute } from "../layout/street-traffic-routes.ts";
import { GroundSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { LAYERS, Layer, groundPalette, type GroundPalette } from "./city-ground-layers.ts";
import { coverLookup, drawGroundWays, drawJunctions, junctionsOf, type CoverAt, type Junction } from "./city-ground-ways.ts";

export interface RoadSpotIssue {
  readonly at: Point2;
  readonly score: number;
  readonly label: string;
  readonly reasons: readonly string[];
}

export interface CityRoadSurfaceStats {
  readonly junctionsVisited: number;
  readonly widthChangesVisited: number;
  readonly surfaceGaps: number;
  readonly unfilletedInnerCorners: number;
  readonly outerMitreSpikes: number;
  readonly untaperedWidthSteps: number;
  readonly protrudingOverlaps: number;
}

export interface CityRoadVehicleStats {
  readonly routesVisited: number;
  readonly samples: number;
  readonly headingJumps: number;
  readonly maxHeadingJumpDeg: number;
  readonly lateralJumps: number;
  readonly maxLateralJump: number;
  readonly centreLineCrossings: number;
  readonly kerbCrossings: number;
  readonly snappingLaneChanges: number;
}

export interface CityRoadAudit {
  readonly cityId: string;
  readonly driveSide: "left" | "right";
  readonly surface: CityRoadSurfaceStats;
  readonly vehicles: CityRoadVehicleStats;
  readonly worstSpots: readonly RoadSpotIssue[];
}

const CELL = 4;
const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

const inTri = (x: number, z: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number): boolean => {
  const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax);
  const d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
  const d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
  return !((d1 < -1e-6 || d2 < -1e-6 || d3 < -1e-6) && (d1 > 1e-6 || d2 > 1e-6 || d3 > 1e-6));
};

class CarriagewayGrid {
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

function collectDrivableNodes(map: CityMap): AuditNode[] {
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
const OFF_ROAD = [0.125, 0.375, 0.625] as const;

// Renders only a single node's own ways and junction into a tiny sink to eliminate parallel-road false positives.
function localNodeContains(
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

class DrivableWayGrid {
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
export function auditCityRoads(cityId: string): CityRoadAudit {
  const map = cityMap(cityId);
  const city = cityById(cityId);
  const driveSide = city.definition.traffic?.driveSide ?? "right";
  const side = driveSide === "left" ? -1 : 1;
  const { kerbRadiusU } = cityRoadNorms(cityId);

  const detail = new DetailIndex(map);
  const palette = groundPalette(cityId), deckOffRoad: GroundPalette = { ...palette, deck: { ...palette.deck, color: OFF_ROAD } };
  const coverAt = coverLookup(map.cover);
  const sink = new GroundSink(LAYERS, 1 << 18);
  const junctions = junctionsOf(map.ways, palette, cityId, coverAt);
  const junctionByKey = new Map<string, Junction>();
  for (const j of junctions) junctionByKey.set(Math.round(j.at[0] * 10) + "," + Math.round(j.at[1] * 10), j);
  drawGroundWays(sink, detail, map.ways, coverAt, palette, map);
  drawJunctions(sink, detail, junctions, palette, map);
  const { ground, layers } = sink.result();
  const roadGrid = new CarriagewayGrid(ground, layers[Layer.minor]!, layers[Layer.lane + 1]!);

  const auditNodes = collectDrivableNodes(map);
  const junctionCenters: { x: number; z: number; r: number }[] = [];
  for (const n of auditNodes) {
    if (n.arms.length >= 3) {
      let maxH = 0;
      for (const a of n.arms) if (a.half > maxH) maxH = a.half;
      junctionCenters.push({ x: n.at[0], z: n.at[1], r: maxH + kerbRadiusU * 0.8 + 1.0 });
    }
  }
  const nearMultiJunction = (x: number, z: number): boolean => {
    for (let i = 0; i < junctionCenters.length; i++) {
      const j = junctionCenters[i]!;
      const dx = x - j.x, dz = z - j.z;
      if (dx * dx + dz * dz <= j.r * j.r) return true;
    }
    return false;
  };

  let junctionsVisited = 0, widthChangesVisited = 0;
  let surfaceGaps = 0, unfilletedInnerCorners = 0, outerMitreSpikes = 0, untaperedWidthSteps = 0, protrudingOverlaps = 0;

  const spotIssues = new Map<string, { at: Point2; score: number; label: string; reasons: Set<string> }>();
  const recordSpot = (at: Point2, label: string, weight: number, reason: string, isJunction = false): void => {
    const key = Math.round(at[0] / 8) + "," + Math.round(at[1] / 8);
    let entry = spotIssues.get(key);
    if (!entry) spotIssues.set(key, (entry = { at, score: 0, label, reasons: new Set() }));
    else if (isJunction && label && label !== "street" && label !== "main") { entry.at = at; entry.label = label; }
    entry.score += weight;
    entry.reasons.add(reason);
  };

  for (const node of auditNodes) {
    const { at, arms } = node;
    const junc = junctionByKey.get(node.key);
    const label = [...new Set(arms.map((a) => a.name).filter((n) => n && n !== "street" && n !== "main"))].slice(0, 2).join(" / ") || arms[0]!.name;
    if (arms.length >= 3) junctionsVisited++;

    for (let i = 0; i < arms.length; i++) {
      const a = arms[i]!, b = arms[(i + 1) % arms.length]!;
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += 2 * Math.PI;
      const na: Point2 = [-a.heading[1], a.heading[0]];
      const nb: Point2 = [b.heading[1], -b.heading[0]];

      // 1. Inner corner kerb-to-kerb fillet check (matched to local road-scaled kerb radius).
      if (gap > 0.35 && gap < Math.PI - 0.20) {
        const det = a.heading[0] * b.heading[1] - a.heading[1] * b.heading[0];
        if (det > 0.15) {
          const pax = at[0] + na[0] * a.half, paz = at[1] + na[1] * a.half;
          const pbx = at[0] + nb[0] * b.half, pbz = at[1] + nb[1] * b.half;
          const rx = pbx - pax, rz = pbz - paz;
          const ta = (rx * b.heading[1] - rz * b.heading[0]) / det;
          const tb = (rx * a.heading[1] - rz * a.heading[0]) / det;
          const maxTan = Math.min(Math.max(0, a.segLen * 0.7 - Math.max(0, ta)), Math.max(0, b.segLen * 0.7 - Math.max(0, tb)));
          const halfGap = gap / 2;
          const localR = Math.min(kerbRadiusU, Math.max(1.15, 0.55 * (a.half + b.half)));
          const fittedR = Math.min(localR, maxTan * Math.tan(halfGap));
          const spandrel = fittedR * (1 / Math.sin(halfGap) - 1);
          if (ta >= -0.05 && tb >= -0.05 && fittedR >= 0.35 && spandrel >= 0.18) {
            const cx = pax + a.heading[0] * ta, cz = paz + a.heading[1] * ta;
            let bx = a.heading[0] + b.heading[0], bz = a.heading[1] + b.heading[1];
            const bl = Math.hypot(bx, bz) || 1;
            bx /= bl; bz /= bl;
            if (!roadGrid.contains(cx + bx * (0.42 * spandrel), cz + bz * (0.42 * spandrel))) {
              unfilletedInnerCorners++;
              recordSpot(at, label, 2 + Math.abs(a.half - b.half) * 2, "sharp-inner-corner", true);
            }
          }
        }
      }

      // 2. Outer turn surface gap & sharp mitre spike check.
      if (gap > Math.PI + 0.02) {
        let ox = na[0] + nb[0], oz = na[1] + nb[1];
        const ol = Math.hypot(ox, oz);
        if (ol > 0.02) {
          ox /= ol; oz /= ol;
          const minH = Math.min(a.half, b.half), maxH = Math.max(a.half, b.half);
          if (!roadGrid.contains(at[0] + ox * (minH * 0.78), at[1] + oz * (minH * 0.78))) {
            surfaceGaps++;
            recordSpot(at, label, 6, "surface-gap", true);
          }
          const px = at[0] + ox * (maxH * 1.44 + 0.15), pz = at[1] + oz * (maxH * 1.44 + 0.15);
          if (roadGrid.contains(px, pz) && localNodeContains(node, junc, detail, coverAt, palette, map, px, pz)) {
            outerMitreSpikes++;
            recordSpot(at, label, 5, "outer-mitre-spike", true);
          }
        }
      }

      // 3. Protruding butt-end overlap past far kerb of through-street (verified locally on node's ways). A through
      // street runs straight on a few units out too (not one that turns away just past the node), as wide as the
      // widest arm along it, and its bridge deck is not road.
      const onwardGap = ((b.onward - a.onward) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      if (arms.length >= 3 && Math.abs(gap - Math.PI) < 0.25 && Math.abs(onwardGap - Math.PI) < 0.25) {
        const thruHalf = Math.max(...arms.filter((o) => Math.abs(Math.sin(o.angle - a.angle)) < 0.25).map((o) => o.half));
        for (const sign of [1, -1]) {
          const nx = -a.heading[1] * sign, nz = a.heading[0] * sign;
          if (arms.some((o) => o !== a && o !== b && (o.heading[0] * nx + o.heading[1] * nz) > 0.15)) continue;
          const cx = at[0] + nx * (thruHalf + 0.24), cz = at[1] + nz * (thruHalf + 0.24);
          if (roadGrid.contains(cx, cz) && localNodeContains(node, junc, detail, coverAt, deckOffRoad, map, cx, cz)) {
            protrudingOverlaps++;
            recordSpot(at, label, 5, "protruding-butt-overlap", true);
          }
        }
      }
    }

    // 4. Collinear 2-way width / lane-count step check (verified locally on node's ways).
    if (arms.length === 2) {
      const [a, b] = [arms[0]!, arms[1]!];
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += 2 * Math.PI;
      const diff = Math.abs(a.half - b.half);
      if (Math.abs(gap - Math.PI) < 0.30 && (diff > 0.15 || a.lanes !== b.lanes || a.oneway !== b.oneway)) {
        widthChangesVisited++;
        if (diff > 0.18) {
          const wide = a.half > b.half ? a : b, narrow = a.half > b.half ? b : a;
          if (wide.segLen >= 2.0 && narrow.segLen >= 1.5) {
            const nx = -wide.heading[1], nz = wide.heading[0];
            const probeLat = narrow.half + diff * 0.72;
            const px = at[0] + wide.heading[0] * 0.30, pz = at[1] + wide.heading[1] * 0.30;
            const excludeDeck = wide.way.kind === "main" || wide.way.kind === "busway";
            const hitL = roadGrid.contains(px + nx * probeLat, pz + nz * probeLat) && localNodeContains(node, junc, detail, coverAt, palette, map, px + nx * probeLat, pz + nz * probeLat, excludeDeck);
            const hitR = roadGrid.contains(px - nx * probeLat, pz - nz * probeLat) && localNodeContains(node, junc, detail, coverAt, palette, map, px - nx * probeLat, pz - nz * probeLat, excludeDeck);
            if (hitL || hitR) {
              untaperedWidthSteps++;
              recordSpot(at, label, 4 + diff * 4, "untapered-width-step", true);
            }
          }
        }
      }
    }
  }

  // Part (b): Vehicle path sampling across all session road routes.
  const project = validateSociety(registryDocument(`society/${cityId}`));
  const prepared = prepareSession(project);
  const settings = prepared.input?.settings;
  const view = buildSessionRoadTraffic({
    driveSide: settings?.trafficDriveSide, signals: settings?.trafficSignals,
    places: settings?.trafficPlaces, road: settings?.trafficRoad,
  });
  const wayGrid = new DrivableWayGrid(map);
  const scale = RESIDENT_SCALE;
  const carHalfW = 0.52 * scale;
  const stepDist = 0.4;

  let samples = 0, headingJumps = 0, maxHeadingJumpDeg = 0, lateralJumps = 0, maxLateralJump = 0;
  let centreLineCrossings = 0, kerbCrossings = 0, snappingLaneChanges = 0;

  for (const route of view?.routes ?? []) {
    let prev: { x: number; z: number; h: number; lat: number | null; oneway: boolean; lanes: number } | null = null;
    for (let d = 0; d <= route.length; d += stepDist) {
      const dist = Math.min(d, route.length);
      const [x, , z, h] = sampleRoadRoute(route, dist, driveSide, scale);
      samples++;
      const ch = Math.cos(h), sh = Math.sin(h);
      const near = wayGrid.nearestAligned(x, z, h);
      let curLat: number | null = null;
      const inJunc = nearMultiJunction(x, z);

      if (near) {
        const tx = near.seg.ux * near.dirSign, tz = near.seg.uz * near.dirSign;
        const rx = -tz * side, rz = tx * side;
        curLat = (x - near.foot[0]) * rx + (z - near.foot[1]) * rz;
        if (!near.seg.oneway && !inJunc && near.seg.innerHalf >= carHalfW * 1.9 && curLat - carHalfW < -0.08) {
          centreLineCrossings++;
          recordSpot([x, z], near.seg.name, 1.2, "centre-line-crossing");
        }
      }

      const lx = x - sh * (carHalfW * 0.92), lz = z + ch * (carHalfW * 0.92);
      const rx = x + sh * (carHalfW * 0.92), rz = z - ch * (carHalfW * 0.92);
      if (!roadGrid.contains(x, z) || !roadGrid.contains(lx, lz) || !roadGrid.contains(rx, rz)) {
        kerbCrossings++;
        recordSpot([x, z], near?.seg.name ?? "road", 1.5, "kerb-crossing");
      }

      if (prev) {
        const dhDeg = (Math.abs(wrapAngle(h - prev.h)) * 180) / Math.PI;
        if (dhDeg > maxHeadingJumpDeg) maxHeadingJumpDeg = dhDeg;
        if (dhDeg > 18) { headingJumps++; recordSpot([x, z], near?.seg.name ?? "junction", 8 + dhDeg * 0.15, "heading-jump"); }
        const latStep = Math.abs(-(x - prev.x) * Math.sin(prev.h) + (z - prev.z) * Math.cos(prev.h));
        if (latStep > maxLateralJump) maxLateralJump = latStep;
        if (latStep > 0.12) { lateralJumps++; recordSpot([x, z], near?.seg.name ?? "junction", 8 + latStep * 10, "lateral-jump"); }
        if (curLat !== null && prev.lat !== null && near && !inJunc) {
          if ((near.seg.oneway !== prev.oneway || near.seg.lanes !== prev.lanes) && Math.abs(curLat - prev.lat) > 0.14) {
            snappingLaneChanges++;
            recordSpot([x, z], near.seg.name, 7, "snapping-lane-change");
          }
        }
      }
      prev = { x, z, h, lat: curLat, oneway: near?.seg.oneway ?? false, lanes: near?.seg.lanes ?? 1 };
    }
  }

  const ranked = [...spotIssues.values()].sort((a, b) => b.score - a.score);
  const worstSpots: RoadSpotIssue[] = [];
  for (const item of ranked) {
    if (worstSpots.length >= 5) break;
    if (worstSpots.some((s) => Math.hypot(s.at[0] - item.at[0], s.at[1] - item.at[1]) < 30)) continue;
    worstSpots.push({
      at: [Math.round(item.at[0] * 10) / 10, Math.round(item.at[1] * 10) / 10],
      score: Math.round(item.score * 10) / 10, label: item.label, reasons: [...item.reasons].sort(),
    });
  }

  return {
    cityId, driveSide,
    surface: { junctionsVisited, widthChangesVisited, surfaceGaps, unfilletedInnerCorners, outerMitreSpikes, untaperedWidthSteps, protrudingOverlaps },
    vehicles: {
      routesVisited: view?.routes.length ?? 0, samples, headingJumps,
      maxHeadingJumpDeg: Math.round(maxHeadingJumpDeg * 10) / 10,
      lateralJumps, maxLateralJump: Math.round(maxLateralJump * 1000) / 1000,
      centreLineCrossings, kerbCrossings, snappingLaneChanges,
    },
    worstSpots,
  };
}
