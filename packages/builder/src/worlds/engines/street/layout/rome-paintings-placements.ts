// Places AD 320 Campus Martius Latin monumental inscriptions and interior opus sectile / mosaic / wall plaster
// quads onto the Rome CityMap using the shared ancient paintings kit.
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import {
  makeFloorSurface, makeWallSurface, paintFloorSurface, paintInscriptionOnWall, paintWallSurface,
} from "./ancient-paintings-kit.ts";
import { isSafeInscription, type InscriptionRecord, type PaintingQuad } from "./ancient-paintings-types.ts";
import { landmarkBaseY, landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { PlacedCityPaintings, PlacedInscription } from "./pompeii-paintings-placements.ts";
import {
  ROME_FLOOR_BINDINGS, ROME_INSCRIPTIONS, ROME_PAINTINGS_DATA, ROME_WALL_BINDINGS,
} from "./rome-paintings-data.ts";

const fullCache = new WeakMap<CityMap, PlacedCityPaintings>();
const streetCache = new WeakMap<CityMap, readonly PaintingQuad[]>();
const roomCache = new WeakMap<CityMap, readonly PaintingQuad[]>();

function outerNormal(a: Point2, b: Point2, rings: readonly (readonly Point2[])[]): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
  let nx = dz / len, nz = -dx / len;
  const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
  if (inFootprint([mx + nx * 0.12, mz + nz * 0.12], rings)) { nx = -nx; nz = -nz; }
  return [nx, nz];
}

function directionBias(wallFace: string, normal: Point2): number {
  const s = wallFace.toLowerCase();
  let score = 0;
  if (s.includes("south")) score += normal[1] * 1.4;
  if (s.includes("north")) score += -normal[1] * 1.4;
  if (s.includes("east")) score += normal[0] * 1.2;
  if (s.includes("west")) score += -normal[0] * 1.2;
  return score;
}

function pickWallEdge(b: MapBuilding, rec: InscriptionRecord): { a: Point2; b: Point2; normal: Point2; len: number } | null {
  const ring = b.rings[0];
  if (!ring || ring.length < 3) return null;
  let best: { a: Point2; b: Point2; normal: Point2; len: number; score: number } | null = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, p = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (len < 1.2) continue;
    const normal = outerNormal(a, p, b.rings);
    const score = directionBias(rec.wallFace, normal) + Math.min(len, 24) * 0.02;
    if (!best || score > best.score) best = { a, b: p, normal, len, score };
  }
  return best;
}

function namedBuildings(map: CityMap): Map<string, MapBuilding> {
  const out = new Map<string, MapBuilding>();
  for (const b of map.buildings) {
    if (!b.hidden && !b.outline && b.name) out.set(b.name.toLowerCase(), b);
  }
  return out;
}

/** Resolves Campus Martius street-tier Latin inscriptions and room-tier opus sectile / mosaic / wall panels. */
export function resolveRomePaintings(map: CityMap): PlacedCityPaintings {
  const cached = fullCache.get(map);
  if (cached) return cached;
  const byName = namedBuildings(map);
  const quads: PaintingQuad[] = [];
  const inscriptions: PlacedInscription[] = [];
  const excluded = ROME_PAINTINGS_DATA.excludedAddresses;

  for (let i = 0; i < ROME_INSCRIPTIONS.length; i++) {
    const rec = ROME_INSCRIPTIONS[i]!;
    if (!isSafeInscription(rec, excluded)) continue;
    const b = rec.buildingHint ? byName.get(rec.buildingHint.toLowerCase()) : undefined;
    if (!b) continue;
    const edge = pickWallEdge(b, rec);
    if (!edge) continue;
    const y0 = landmarkBaseY(map, b);
    const midX = (edge.a[0] + edge.b[0]) * 0.5, midZ = (edge.a[1] + edge.b[1]) * 0.5;
    const heightM = rec.id === "CIL_VI_896_PANTHEON" ? 13.8 : 1.2;
    const quad = paintInscriptionOnWall(
      edge.a, edge.b, edge.normal, y0 + heightM / CITY_UNIT, rec, i, b.index, "street", false, excluded, 0.5, 0.04,
    );
    if (!quad) continue;
    quads.push(quad);
    inscriptions.push({
      record: rec, slotIndex: i, buildingIndex: b.index, buildingName: b.name ?? rec.address,
      worldPos: [midX, midZ], quad,
    });
  }

  // Room-tier interior opus sectile / mosaic floor & wall panels for key Campus Martius buildings.
  for (const fb of ROME_FLOOR_BINDINGS) {
    const b = byName.get(fb.address.toLowerCase());
    if (!b || !b.rings[0]) continue;
    const f = landmarkFrame(b.rings[0]);
    const y0 = landmarkBaseY(map, b);
    const surf = makeFloorSurface(fb.surfaceId, f.cx, f.cz, y0 + 0.14, f.halfU * 1.1, f.halfV * 1.1, f.u, f.v, true, 0.94);
    if (surf) quads.push(...paintFloorSurface(surf, fb, b.index, "room", excluded));
  }
  for (const wb of ROME_WALL_BINDINGS) {
    const b = byName.get(wb.address.toLowerCase());
    if (!b || !b.rings[0]) continue;
    const f = landmarkFrame(b.rings[0]);
    const y0 = landmarkBaseY(map, b);
    const a = f.at(-f.halfU * 0.45, -f.halfV * 0.45);
    const p = f.at(f.halfU * 0.45, -f.halfV * 0.45);
    const surf = makeWallSurface(wb.surfaceId, a, p, f.v, y0 + 0.14, y0 + Math.min(3.4 / CITY_UNIT, (b.top - b.base) * 0.45), true, 0.92);
    if (surf) quads.push(...paintWallSurface(surf, wb, b.index, "room", excluded));
  }

  const placed: PlacedCityPaintings = { quads, inscriptions, tragicPoetBuildingIndex: null };
  fullCache.set(map, placed);
  streetCache.set(map, quads.filter((q) => q.tier === "street"));
  roomCache.set(map, quads.filter((q) => q.tier === "room"));
  return placed;
}

export function resolveRomePaintingTier(map: CityMap, tier: "street" | "room"): readonly PaintingQuad[] {
  const cache = tier === "street" ? streetCache : roomCache;
  const hit = cache.get(map);
  if (hit) return hit;
  resolveRomePaintings(map);
  return cache.get(map) ?? [];
}
