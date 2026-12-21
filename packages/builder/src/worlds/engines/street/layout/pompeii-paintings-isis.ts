// Temple of Isis (VIII.7.28, r8-i7-p28) Fourth Style portico frescoes, Ekklesiasterion & Sacrarium MANN panels,
// and CIL X 846 dedicatory lintel wall segment, anchored directly in the sanctuary's exact P-LOD metre frame.
import type { Point2 } from "../../../shared/layout/index.ts";
import { makeWallSurface, paintWallSurface } from "./ancient-paintings-kit.ts";
import {
  PaintingAtlasLayer, type PaintingAtlasLayerId, type PaintingQuad, type PompeianStyle,
} from "./ancient-paintings-types.ts";
import { landmarkBaseY } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ISIS_YAW, isisPoint } from "./pompeii-landmark-isis-plan.ts";
import { POMPEII_EXCLUDED_ADDRESSES } from "./pompeii-paintings-inscriptions.ts";

const COS_Y = Math.cos(ISIS_YAW);
const SIN_Y = Math.sin(ISIS_YAW);

function uvNormal(nu: number, nv: number): Point2 {
  const nx = nu * COS_Y - nv * SIN_Y;
  const nz = nu * SIN_Y + nv * COS_Y;
  const len = Math.hypot(nx, nz) || 1;
  return [nx / len, nz / len];
}

function addIsisWall(
  quads: PaintingQuad[],
  baseY: number,
  u0: number, v0: number, u1: number, v1: number,
  nu: number, nv: number,
  y0M: number, y1M: number,
  surfaceId: string,
  style: PompeianStyle,
  buildingIndex: number,
  tier: "street" | "room",
  insetArtwork?: PaintingAtlasLayerId,
): void {
  const surf = makeWallSurface(surfaceId, isisPoint(u0, v0), isisPoint(u1, v1), uvNormal(nu, nv), baseY + y0M / M, baseY + y1M / M, false, 0.92);
  if (!surf) return;
  quads.push(...paintWallSurface(surf, {
    surfaceId,
    address: "VIII.7.28",
    style,
    ...(insetArtwork !== undefined && { insetArtwork }),
    status: "excavated",
    source: "Mau 1899 / MANN Pompeii Temple of Isis frescoes (Public Domain)",
    notes: surfaceId,
  }, buildingIndex, tier, POMPEII_EXCLUDED_ADDRESSES));
}

/** Exact marble lintel tablet face above Via del Tempio d'Iside entrance B for CIL X 846. */
export function isisInscriptionWallSegment(map: CityMap, b: MapBuilding): {
  a: Point2; b: Point2; normal: Point2; yBase: number; len: number; edgeIndex: number; indoor: boolean;
} {
  const floorY = landmarkBaseY(map, b) + 0.08;
  const a = isisPoint(8.92, -10.30);
  const p = isisPoint(10.58, -10.30);
  // paintInscriptionOnWall places signs at yBase + 0.56; align strictly inside the recessed 3.44..4.12 m marble tablet.
  return {
    a,
    b: p,
    normal: uvNormal(0, -1),
    yBase: floorY + 3.46 / M - 0.56,
    len: Math.hypot(p[0] - a[0], p[1] - a[1]),
    edgeIndex: 0,
    indoor: false,
  };
}

/** Street-tier Fourth Style portico frescoes visible inside the open colonnade and courtyard. */
export function placeIsisStreetPaintings(map: CityMap, isis: MapBuilding | undefined, quads: PaintingQuad[]): void {
  if (!isis) return;
  const baseY = landmarkBaseY(map, isis) + 0.08;
  // North portico inner wall (kept <= 1.52 m so it stays strictly below cutaway perimeter wall from NW cutaway too)
  addIsisWall(quads, baseY, -11.4, -9.85, -4.8, -9.85, 0, 1, 0.14, 1.52,
    "r8-i7-p28/space-1/wall/north-w", "fourth-red-yellow", isis.index, "street", PaintingAtlasLayer.artworkIsisPorticoPriest);
  addIsisWall(quads, baseY, -4.4, -9.85, 2.2, -9.85, 0, 1, 0.14, 1.52,
    "r8-i7-p28/space-1/wall/north-c", "fourth-red-yellow", isis.index, "street", PaintingAtlasLayer.artworkIsisPorticoPriest);
  addIsisWall(quads, baseY, 2.6, -9.85, 8.1, -9.85, 0, 1, 0.14, 1.52,
    "r8-i7-p28/space-1/wall/north-e", "fourth-red-yellow", isis.index, "street");
  // East portico inner wall (kept <= 1.52 m strictly below cutaway perimeter height from any orbit angle)
  addIsisWall(quads, baseY, 11.75, -9.4, 11.75, -1.2, -1, 0, 0.12, 1.52,
    "r8-i7-p28/space-1/wall/east-n", "fourth-red-yellow", isis.index, "street", PaintingAtlasLayer.artworkIsisPorticoPriest);
  addIsisWall(quads, baseY, 11.75, 1.2, 11.75, 9.1, -1, 0, 0.12, 1.52,
    "r8-i7-p28/space-1/wall/east-s", "fourth-red-yellow", isis.index, "street", PaintingAtlasLayer.artworkIsisPorticoPriest);
  // South portico solid wall piers (kept <= 1.44 m strictly below cutaway interior wall height)
  addIsisWall(quads, baseY, -11.4, 9.40, -4.5, 9.40, 0, -1, 0.12, 1.44,
    "r8-i7-p28/space-1/wall/south-w", "fourth-red-yellow", isis.index, "street");
  addIsisWall(quads, baseY, -2.6, 9.40, 1.7, 9.40, 0, -1, 0.12, 1.44,
    "r8-i7-p28/space-1/wall/south-c", "fourth-red-yellow", isis.index, "street");
}

/** Room-tier attested MANN frescoes inside Ekklesiasterion (space-6) and Sacrarium (space-5). */
export function placeIsisRoomPaintings(map: CityMap, isis: MapBuilding | undefined, quads: PaintingQuad[]): void {
  if (!isis) return;
  const baseY = landmarkBaseY(map, isis) + 0.08;
  // Ekklesiasterion (space-6): West & North walls capped <= 1.52 m so both stay strictly backed by cutaway perimeter masonry.
  addIsisWall(quads, baseY, -19.15, -8.8, -19.15, 3.3, 1, 0, 0.14, 1.52,
    "r8-i7-p28/space-6/wall/west", "fourth-red-yellow", isis.index, "room", PaintingAtlasLayer.artworkIsisIoCanopus);
  addIsisWall(quads, baseY, -18.8, -9.30, -12.6, -9.30, 0, 1, 0.14, 1.52,
    "r8-i7-p28/space-6/wall/north", "fourth-yellow-white", isis.index, "room", PaintingAtlasLayer.artworkIsisIoCanopus);
  // Sacrarium (space-5): West perimeter wall (MANN inv. 8927 Osiris-Serapis) & North wall (MANN inv. 8929 Navigium Isidis), both <= 1.52 m.
  addIsisWall(quads, baseY, -19.15, 4.3, -19.15, 8.0, 1, 0, 0.14, 1.52,
    "r8-i7-p28/space-5/wall/west", "neutral-dado", isis.index, "room", PaintingAtlasLayer.artworkIsisOsiris);
  addIsisWall(quads, baseY, -18.8, 4.13, -12.6, 4.13, 0, 1, 0.08, 1.46,
    "r8-i7-p28/space-5/wall/north", "neutral-dado", isis.index, "room", PaintingAtlasLayer.artworkIsisNavigium);
}
