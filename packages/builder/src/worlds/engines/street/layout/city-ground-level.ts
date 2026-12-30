// Single source of truth for drawn ground surface levels on terrain maps, shared by ground tile rendering
// (city-ground*.ts, city-detail-streets.ts, city-backdrop-terrain.ts) and all outdoor people placement
// (street-walkers, street-crowd-lanes, street-square-life, street-ground-poses, ancient-shop-life,
// colosseum-crowd, pompeii-street-level). Pure layout module (no three.js, no DOM).
import type { Point2 } from "../../../shared/layout/index.ts";
import { ancientFinishes } from "./ancient-finishes.ts";
import type { CityMap, MapCover } from "./city-map-data.ts";
import { COVER_KINDS, WAY_BRIDGE, WAY_TUNNEL, type WayKind } from "./city-map-format.ts";
import { BRIDGE_Y, GROUND_Y, WALK_Y, WAY_Y, coverY } from "./city-map-levels.ts";
import { bridgeOffset, subdivideLine } from "./city-map-terrain.ts";
import { SIDEWALK_WIDTH, deckWidth, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";
import { findCityById } from "./city-registry.ts";
import { drawnPoints, isCarriageway } from "./city-way-drawn.ts";

/** Ground layer indices matching Layer in city-ground-layers.ts. */
export const GROUND_LAYER = {
  land: 0, water: 1, cover: 2, quay: 3, path: 4, sidewalk: 5, pit: 6, kerb: 7, minor: 8, main: 9,
} as const;

/** Small monotonic vertical lift per ground layer on 3D terrain so depth testing resolves overlaps cleanly without z-fighting. */
export const terrainLayerLift = (layer: number): number =>
  layer === GROUND_LAYER.pit ? 0.070 : layer === GROUND_LAYER.kerb ? 0.072 : 0.02 + layer * 0.009;

/** Per-kind carriageway vertical ordering matching wayProfile in city-detail-streets.ts. */
export const WAY_SURFACE_LIFT: Readonly<Record<WayKind, number>> = {
  main: 0, busway: 1, street: 2, service: 3, pedestrian: 4, cycleway: 5, footway: 6, steps: 7,
};
export const WAY_SURFACE = 0.006;
export const WAY_SURFACE_STEP = 0.0003;
export const SIDEWALK_Y = WALK_Y - 0.001;
export const KERB_WIDTH = 0.07;
export const RAISED_SIDEWALK_LIFT = 0.085;
export const RAISED_KERB_EXTRA = 0.004;
export const RAISED_KERB_SCALE = 1.85;

const COVER_CELL = 16;
const WAY_CELL = 8;
const PATH_KINDS: ReadonlySet<WayKind> = new Set(["footway", "steps", "cycleway"]);

interface IndexedCover {
  readonly cover: MapCover;
  readonly rank: number;
  readonly l: number;
  readonly r: number;
  readonly n: number;
  readonly f: number;
  readonly isSquare: boolean;
  readonly baseY: number;
}

interface IndexedSeg {
  readonly ax: number;
  readonly az: number;
  readonly dx: number;
  readonly dz: number;
  readonly invLen2: number;
  readonly len: number;
  readonly capStart: boolean;
  readonly capEnd: boolean;
  readonly half2: number;
  readonly kerbReach2: number;
  readonly walkReach2: number;
  readonly deckHalf2: number;
  readonly hasLeftKerb: boolean;
  readonly hasRightKerb: boolean;
  readonly carriageway: boolean;
  readonly path: boolean;
  readonly bridge: boolean;
  readonly squareSkip: boolean;
  readonly roadBaseY: number;
  readonly gateKerbReach2: number;
  readonly gateKerbY: number;
  readonly startPt?: Point2;
  readonly endPt?: Point2;
  readonly tStart: number;
  readonly tSpan: number;
}

interface GroundIndex {
  readonly raisedSidewalks: boolean;
  readonly hasStreetStep: boolean;
  readonly walkYLevel: number;
  readonly kerbYLevel: number;
  readonly covers: Map<number, IndexedCover[]>;
  readonly segs: Map<number, IndexedSeg[]>;
  readonly bridges: Map<number, IndexedSeg[]>;
}

const cellKey = (gx: number, gz: number): number => (gx + 32768) * 65536 + gz + 32768;
const nodeKey = (x: number, z: number): number => (Math.round(x * 10) + 131072) * 262144 + Math.round(z * 10) + 131072;
const groundCache = new WeakMap<CityMap, GroundIndex>();
export type GroundTriangleSampler = (x: number, z: number) => number | undefined;
const triangleSamplers = new WeakMap<CityMap, GroundTriangleSampler>();
const triangleVersions = new WeakMap<CityMap, number>();

/** Registers or clears the exact drawn-ground triangle sampler for a terrain city. */
export function registerGroundTriangles(map: CityMap, sampler: GroundTriangleSampler | undefined): void {
  if (sampler) triangleSamplers.set(map, sampler);
  else triangleSamplers.delete(map);
  bumpGroundTrianglesVersion(map);
}

/** Advances the cached ground-triangle version when new terrain tiles finish building. */
export function bumpGroundTrianglesVersion(map: CityMap): void {
  triangleVersions.set(map, (triangleVersions.get(map) ?? 0) + 1);
}

/** Monotonic version counter for cached drawn-ground triangles on `map`. */
export const groundTrianglesVersion = (map: CityMap): number => triangleVersions.get(map) ?? 0;

function inRingXY(x: number, z: number, ring: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

function inRingsXY(x: number, z: number, rings: readonly (readonly Point2[])[]): boolean {
  const outer = rings[0];
  if (!outer || !inRingXY(x, z, outer)) return false;
  for (let i = 1; i < rings.length; i++) if (inRingXY(x, z, rings[i]!)) return false;
  return true;
}

function buildGroundIndex(map: CityMap): GroundIndex {
  const def = findCityById(map.city)?.definition;
  const finishes = ancientFinishes(map.city);
  const raisedSidewalks = def?.palette?.ground?.roadSurface === "basalt";
  const gateKerbs = !!finishes?.pavedGateLanes;
  const lavaFoot = finishes?.lavaFootStreets;
  const hasStreetStep = !!def?.terrain?.streetStep;
  const kerbW = raisedSidewalks ? KERB_WIDTH * RAISED_KERB_SCALE : KERB_WIDTH;
  const walkYLevel = (raisedSidewalks ? SIDEWALK_Y + RAISED_SIDEWALK_LIFT : SIDEWALK_Y) + terrainLayerLift(GROUND_LAYER.sidewalk);
  const kerbYLevel = (raisedSidewalks ? SIDEWALK_Y + RAISED_SIDEWALK_LIFT + RAISED_KERB_EXTRA : SIDEWALK_Y) + terrainLayerLift(GROUND_LAYER.kerb);

  const covers = new Map<number, IndexedCover[]>();
  const coverLift = terrainLayerLift(GROUND_LAYER.cover);
  for (const cover of map.cover) {
    const [l, r, n, f] = cover.box;
    const rank = COVER_KINDS.indexOf(cover.kind);
    const entry: IndexedCover = {
      cover, rank, l, r, n, f, isSquare: cover.kind === "square", baseY: coverY(cover.kind) + coverLift,
    };
    for (let gx = Math.floor(l / COVER_CELL); gx <= Math.floor(r / COVER_CELL); gx++) {
      for (let gz = Math.floor(n / COVER_CELL); gz <= Math.floor(f / COVER_CELL); gz++) {
        const k = cellKey(gx, gz);
        const list = covers.get(k);
        if (list) list.push(entry);
        else covers.set(k, [entry]);
      }
    }
  }
  for (const list of covers.values()) {
    if (list.length > 1) list.sort((a, b) => b.rank - a.rank);
  }

  // Count shared junction node degrees so dead-end caps trim at 0.15 u while shared junctions keep outer-corner arcs.
  const degree = new Map<number, number>();
  const addDeg = (p: Point2): void => { const k = nodeKey(p[0], p[1]); degree.set(k, (degree.get(k) ?? 0) + 1); };
  for (const way of map.ways) {
    if ((way.flags & WAY_TUNNEL) || way.points.length < 2) continue;
    if (!isCarriageway(way) && !PATH_KINDS.has(way.kind)) continue;
    for (const p of way.points) addDeg(p);
  }

  const segs = new Map<number, IndexedSeg[]>();
  const bridges = new Map<number, IndexedSeg[]>();
  for (const way of map.ways) {
    if ((way.flags & WAY_TUNNEL) || way.points.length < 2) continue;
    const carriageway = isCarriageway(way);
    const path = PATH_KINDS.has(way.kind);
    if (!carriageway && !path) continue;
    const bridge = !!(way.flags & WAY_BRIDGE);
    const rawPoints = carriageway ? drawnPoints(map.ways, way) : way.points;
    if (rawPoints.length < 2) continue;
    const points = bridge ? subdivideLine(rawPoints, 6) : rawPoints;
    const half = wayHalfWidth(way);
    const deckHalf = bridge ? deckWidth(way) / 2 : half;
    const footStreet = !bridge && way.kind === "pedestrian" && !!way.name && !!lavaFoot?.includes(way.name);
    const kerbs = footStreet ? ([true, true] as const) : waySidewalkKerbs(way);
    const layer = way.kind === "main" || way.kind === "busway" ? GROUND_LAYER.main : GROUND_LAYER.minor;
    const base = bridge ? BRIDGE_Y : WAY_Y;
    const roadBaseY = carriageway
      ? base + WAY_SURFACE + WAY_SURFACE_STEP * WAY_SURFACE_LIFT[way.kind] + terrainLayerLift(layer)
      : (bridge ? base + WAY_SURFACE + WAY_SURFACE_STEP * WAY_SURFACE_LIFT[way.kind] : SIDEWALK_Y - 0.0005) + terrainLayerLift(GROUND_LAYER.path);
    const gateKerb = !kerbs[0] && !kerbs[1] && way.kind === "service" && gateKerbs;
    const gateKerbReach = gateKerb ? half + KERB_WIDTH * RAISED_KERB_SCALE : 0;
    const gateKerbY = WAY_Y + WAY_SURFACE + WAY_SURFACE_STEP * WAY_SURFACE_LIFT[way.kind] + terrainLayerLift(GROUND_LAYER.kerb);
    const walkReach = half + SIDEWALK_WIDTH;
    const kerbReach = half + kerbW;
    const reach = Math.max(half, deckHalf, kerbs[0] || kerbs[1] ? walkReach : gateKerbReach) + 0.15;
    const squareSkip = !bridge && (way.kind === "pedestrian" || way.kind === "footway");

    const startPt = bridge ? points[0]! : undefined;
    const endPt = bridge ? points[points.length - 1]! : undefined;
    const nSeg = Math.max(1, points.length - 1);
    const lastSeg = points.length - 2;
    for (let i = 0; i <= lastSeg; i++) {
      const a = points[i]!, b = points[i + 1]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz;
      if (len2 < 1e-10) continue;
      const len = Math.sqrt(len2);
      const seg: IndexedSeg = {
        ax: a[0], az: a[1], dx, dz, invLen2: 1 / len2, len,
        capStart: i === 0 && (degree.get(nodeKey(a[0], a[1])) ?? 0) <= 1,
        capEnd: i === lastSeg && (degree.get(nodeKey(b[0], b[1])) ?? 0) <= 1,
        half2: half * half, kerbReach2: kerbReach * kerbReach, walkReach2: walkReach * walkReach, deckHalf2: deckHalf * deckHalf,
        hasLeftKerb: kerbs[0], hasRightKerb: kerbs[1], carriageway, path, bridge, squareSkip, roadBaseY,
        gateKerbReach2: gateKerbReach * gateKerbReach, gateKerbY,
        ...(startPt && { startPt }), ...(endPt && { endPt }),
        tStart: i / nSeg, tSpan: 1 / nSeg,
      };
      const x0 = Math.floor((Math.min(a[0], b[0]) - reach) / WAY_CELL);
      const x1 = Math.floor((Math.max(a[0], b[0]) + reach) / WAY_CELL);
      const z0 = Math.floor((Math.min(a[1], b[1]) - reach) / WAY_CELL);
      const z1 = Math.floor((Math.max(a[1], b[1]) + reach) / WAY_CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = cellKey(gx, gz);
          const list = segs.get(k);
          if (list) list.push(seg);
          else segs.set(k, [seg]);
          if (bridge) {
            const bl = bridges.get(k);
            if (bl) bl.push(seg);
            else bridges.set(k, [seg]);
          }
        }
      }
    }
  }

  return { raisedSidewalks, hasStreetStep, walkYLevel, kerbYLevel, covers, segs, bridges };
}

function groundIndexOf(map: CityMap): GroundIndex {
  let index = groundCache.get(map);
  if (!index) groundCache.set(map, (index = buildGroundIndex(map)));
  return index;
}

/** Whether `(x, z)` lies on a mapped bridge deck (so water underneath does not block walkers). */
export function onBridgeDeck(map: CityMap, x: number, z: number): boolean {
  const list = groundIndexOf(map).bridges.get(cellKey(Math.floor(x / WAY_CELL), Math.floor(z / WAY_CELL)));
  if (!list) return false;
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    const rx = x - s.ax, rz = z - s.az;
    let t = (rx * s.dx + rz * s.dz) * s.invLen2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = rx - s.dx * t, pz = rz - s.dz * t;
    if (px * px + pz * pz <= s.deckHalf2) return true;
  }
  return false;
}

/**
 * Exact drawn ground surface elevation at `(x, z)` in world units.
 * Queries the shared drawn-ground tile triangles when registered (matching WebGL ground tiles identically),
 * falling back to `groundSurfaceYFast` in workers or before tiles build.
 */
export function groundSurfaceY(map: CityMap, x: number, z: number): number {
  if (!map.hasTerrain) return WALK_Y;
  const sampled = triangleSamplers.get(map)?.(x, z);
  if (sampled !== undefined) return sampled;
  return groundSurfaceYFast(map, x, z);
}

/** Analytical terrain ground surface elevation matching drawn ground layers without building tile meshes. */
export function groundSurfaceYFast(map: CityMap, x: number, z: number): number {
  if (!map.hasTerrain) return WALK_Y;
  const index = groundIndexOf(map);
  const baseH = map.groundOffset(x, z);

  let baseY = GROUND_Y + baseH;
  let isSquare = false;
  const covList = index.covers.get(cellKey(Math.floor(x / COVER_CELL), Math.floor(z / COVER_CELL)));
  if (covList) {
    for (let i = 0; i < covList.length; i++) {
      const c = covList[i]!;
      if (x < c.l || x > c.r || z < c.n || z > c.f) continue;
      if (!inRingsXY(x, z, c.cover.rings)) continue;
      baseY = c.baseY + baseH;
      isSquare = c.isSquare;
      break;
    }
  }

  const list = index.segs.get(cellKey(Math.floor(x / WAY_CELL), Math.floor(z / WAY_CELL)));
  if (!list) return baseY;

  const raised = index.raisedSidewalks;
  const walkYLevel = index.walkYLevel;
  const kerbYLevel = index.kerbYLevel;

  let onCarriageway = false;
  let roadY = -Infinity;
  let walkY = -Infinity;

  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    if (isSquare && s.squareSkip) continue;
    const rx = x - s.ax, rz = z - s.az;
    const rawT = (rx * s.dx + rz * s.dz) * s.invLen2;
    if (s.capStart && rawT < 0 && -rawT * s.len > 0.15) continue;
    if (s.capEnd && rawT > 1 && (rawT - 1) * s.len > 0.15) continue;
    const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
    const px = rx - s.dx * t, pz = rz - s.dz * t;
    const d2 = px * px + pz * pz;

    if (s.bridge) {
      if (d2 > s.deckHalf2) continue;
      // Match city-ground-ways emitRibbon linear interpolation between vertex heights at segment endpoints.
      const ha = bridgeOffset(s.startPt!, s.endPt!, s.tStart, map.groundOffset, 0.55);
      const hb = bridgeOffset(s.startPt!, s.endPt!, s.tStart + s.tSpan, map.groundOffset, 0.55);
      const h0 = index.hasStreetStep ? Math.max(ha, map.groundOffset(s.ax, s.az)) : ha;
      const h1 = index.hasStreetStep ? Math.max(hb, map.groundOffset(s.ax + s.dx, s.az + s.dz)) : hb;
      const h = h0 + (h1 - h0) * t;
      const deckY = BRIDGE_Y + 0.002 + terrainLayerLift(GROUND_LAYER.minor) + h;
      if (s.carriageway && d2 <= s.half2) {
        onCarriageway = true;
        const ry = s.roadBaseY + h;
        if (ry > roadY) roadY = ry;
        if (deckY > roadY) roadY = deckY;
      } else {
        if (deckY > roadY) roadY = deckY;
        if (s.path && d2 <= s.half2) {
          const ry = s.roadBaseY + h;
          if (ry > roadY) roadY = ry;
        }
      }
      continue;
    }

    if (s.carriageway) {
      if (d2 <= s.half2) {
        onCarriageway = true;
        const ry = s.roadBaseY + baseH;
        if (ry > roadY) roadY = ry;
      } else if (d2 <= s.walkReach2) {
        const hasKerb = rx * (-s.dz) + rz * s.dx >= 0 ? s.hasLeftKerb : s.hasRightKerb;
        if (hasKerb) {
          const wy = (d2 <= s.kerbReach2 ? kerbYLevel : walkYLevel) + baseH;
          if (wy > walkY) walkY = wy;
        } else if (d2 <= s.gateKerbReach2) {
          const wy = s.gateKerbY + baseH;
          if (wy > walkY) walkY = wy;
        }
      }
    } else if (s.path && d2 <= s.half2) {
      const ry = s.roadBaseY + baseH;
      if (ry > roadY) roadY = ry;
    }
  }

  // On basalt cities with raised sidewalks, cutWalksInSteps / raisedSidewalkRuns remove sidewalk and kerb over every carriageway.
  if (onCarriageway && raised) return roadY > baseY ? roadY : baseY;
  const top = roadY > walkY ? roadY : walkY;
  return top > baseY ? top : baseY;
}
