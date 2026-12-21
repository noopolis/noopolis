// Shared binder connecting the ancient paintings kit directly onto ancient-house-kit CitySolids surface IDs.
// Preserves doorways, 3D gold panel frames, tessellated floor borders, impluvia, peristyle gardens, and lamps.
import type { CitySolids, MeshFace, Point2 } from "../../../shared/layout/index.ts";
import { floorToAtlasLayer, makeWallSurface, styleToAtlasLayer } from "./ancient-paintings-kit.ts";
import {
  isSafePaintingText,
  type FloorPaintingBinding, type FloorPaintingKind, type PaintingQuad, type PompeianStyle, type WallPaintingBinding,
} from "./ancient-paintings-types.ts";
import type { Point3 } from "./street-path-types.ts";

export type LocalToWorld = (localMetres: readonly number[]) => Point3;

const PANEL_INSET_M = 0.008;
const FLOOR_LIFT_M = 0.0025;
const EMBLEMA_Y_M = 0.022;
const THRESHOLD_Y_M = 0.028;
const THRESHOLD_MARGIN_M = 0.055;
const FLOOR_TILE_M = 2.6;

function faceBounds(f: MeshFace): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; span: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of f.points) {
    const x = p[0] ?? 0, y = p[1] ?? 0, z = p[2] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ, span: Math.hypot(maxX - minX, maxZ - minZ) };
}

function localWallInwardNormal(f: MeshFace): Point2 | null {
  if (f.points.length < 4) return null;
  const p0 = f.points[0]!, p1 = f.points[1]!, p3 = f.points[3]!;
  const dx = (p1[0] ?? 0) - (p0[0] ?? 0), dz = (p1[2] ?? 0) - (p0[2] ?? 0);
  const dy = (p3[1] ?? 0) - (p0[1] ?? 0);
  const len = Math.hypot(dx, dz);
  if (len < 0.05 || Math.abs(dy) < 0.1) return null;
  const sign = dy >= 0 ? 1 : -1;
  // Cross (p1 - p0) x (p3 - p0) gives [-dz, +dx] * sign in local (x, z), matching ancient-house-kit's +d inward vector.
  return [(-dz / len) * sign, (dx / len) * sign];
}

function paintHouseWall(
  faces: readonly MeshFace[],
  binding: WallPaintingBinding,
  buildingIndex: number,
  excludedAddresses: ReadonlySet<string>,
  toWorld: LocalToWorld,
  tier: "street" | "room",
): PaintingQuad[] {
  const addr = binding.address.trim().toUpperCase();
  const excluded = excludedAddresses.has(addr) || !isSafePaintingText(`${binding.notes} ${binding.source}`);
  const style: PompeianStyle = excluded ? "neutral-dado" : binding.style;

  // Select only housekit's inner framed panels (y = 1.08..2.80 m, h = 1.72 m), excluding the 1.04..2.84 m gold frame behind it.
  const framed: MeshFace[] = [];
  const plain: MeshFace[] = [];
  for (const f of faces) {
    if (f.points.length !== 4) continue;
    const b = faceBounds(f);
    const h = b.maxY - b.minY;
    if (b.span < 0.45) continue;
    if (b.minY >= 1.06 && b.maxY <= 2.82 && h >= 1.65 && h <= 1.76) framed.push(f);
    else if (b.minY <= 1.0 && b.maxY >= 2.2) plain.push(f);
  }
  const targets = framed.length ? framed : plain;
  if (!targets.length) return [];

  const heroIndex = Math.floor(targets.length / 2);
  const out: PaintingQuad[] = [];
  targets.forEach((f, idx) => {
    const nLoc = localWallInwardNormal(f);
    if (!nLoc) return;
    const b = faceBounds(f);
    const p0 = f.points[0]!, p1 = f.points[1]!;
    const y0 = framed.length ? b.minY : Math.max(b.minY, 0.06);
    const y1 = framed.length ? b.maxY : Math.min(b.maxY, 3.0);
    const aLoc = [(p0[0] ?? 0) + nLoc[0] * PANEL_INSET_M, y0, (p0[2] ?? 0) + nLoc[1] * PANEL_INSET_M];
    const bLoc = [(p1[0] ?? 0) + nLoc[0] * PANEL_INSET_M, y0, (p1[2] ?? 0) + nLoc[1] * PANEL_INSET_M];
    const topLoc = [aLoc[0]!, y1, aLoc[2]!];
    const inLoc = [aLoc[0]! + nLoc[0], y0, aLoc[2]! + nLoc[1]];
    const aW = toWorld(aLoc), bW = toWorld(bLoc), tW = toWorld(topLoc), inW = toWorld(inLoc);
    const wnx = inW[0] - aW[0], wnz = inW[2] - aW[2], wnLen = Math.hypot(wnx, wnz) || 1;
    const faceShade = typeof f.shade === "number" ? f.shade : 0.94;
    const surf = makeWallSurface(
      binding.surfaceId, [aW[0], aW[2]], [bW[0], bW[2]], [wnx / wnLen, wnz / wnLen], aW[1], tW[1], false, faceShade,
    );
    if (!surf) return;

    const isHeroArt = !excluded && binding.insetArtwork !== undefined && idx === heroIndex;
    const layer = isHeroArt ? binding.insetArtwork! : styleToAtlasLayer(style);
    const reps = isHeroArt ? 1 : Math.max(1, Math.round(surf.width / 1.15));
    out.push({
      corners: surf.corners,
      normal: surf.normal,
      uv: isHeroArt ? [0.004, 0.996, 0.996, 0.004] : [0, 1, reps, 0],
      layer,
      indoor: false,
      alphaBlend: false,
      graffito: false,
      tiling: !isHeroArt,
      fadeDist: 1.8,
      shade: faceShade,
      buildingIndex,
      tier,
      address: binding.address,
      recordId: isHeroArt ? `${binding.surfaceId}#artwork` : `${binding.surfaceId}#bay${idx}`,
    });
  });
  return out;
}

function paintHouseFloor(
  faces: readonly MeshFace[],
  binding: FloorPaintingBinding,
  buildingIndex: number,
  excludedAddresses: ReadonlySet<string>,
  toWorld: LocalToWorld,
  tier: "street" | "room",
): PaintingQuad[] {
  const addr = binding.address.trim().toUpperCase();
  const excluded = excludedAddresses.has(addr) || !isSafePaintingText(`${binding.notes} ${binding.source}`);
  const kind: FloorPaintingKind = excluded ? "cocciopesto" : binding.kind;
  const out: PaintingQuad[] = [];

  // Dedicated threshold mosaic slot (e.g. r6-i8-p5/1/cave-canem): inset inside housekit's 3D dark border frame.
  if (binding.surfaceId.endsWith("/cave-canem") && !excluded && binding.emblema !== undefined) {
    const bed = faces.find((f) => f.points.length === 4 && Math.abs((f.points[0]?.[1] ?? 0) - 0.024) < 0.01);
    if (!bed) return out;
    const b = faceBounds(bed);
    const x0 = b.minX + THRESHOLD_MARGIN_M, x1 = b.maxX - THRESHOLD_MARGIN_M;
    const z0 = b.minZ + THRESHOLD_MARGIN_M, z1 = b.maxZ - THRESHOLD_MARGIN_M;
    if (x1 <= x0 || z1 <= z0) return out;
    // Near-left (z0, street side) maps to bottom of Cave Canem so lettering reads upright when entering from Via delle Terme.
    out.push({
      corners: [
        toWorld([x0, THRESHOLD_Y_M, z0]),
        toWorld([x1, THRESHOLD_Y_M, z0]),
        toWorld([x1, THRESHOLD_Y_M, z1]),
        toWorld([x0, THRESHOLD_Y_M, z1]),
      ],
      normal: [0, 1, 0],
      uv: [0.004, 0.996, 0.996, 0.004],
      layer: binding.emblema,
      indoor: false,
      alphaBlend: false,
      graffito: false,
      tiling: false,
      fadeDist: 1.8,
      shade: 0.96,
      buildingIndex,
      tier,
      address: binding.address,
      recordId: binding.surfaceId,
    });
    return out;
  }

  // Room floor: exact polygon-clipped triangles from housekit with seamless planar UVs, sitting below 3D borders & courts.
  const layer = floorToAtlasLayer(kind);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const f of faces) {
    if (f.points.length !== 3) continue;
    const p0 = f.points[0]!, p1 = f.points[1]!, p2 = f.points[2]!;
    for (const p of [p0, p1, p2]) {
      const x = p[0] ?? 0, z = p[2] ?? 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const y = (p0[1] ?? 0.012) + FLOOR_LIFT_M;
    const w0 = toWorld([p0[0] ?? 0, y, p0[2] ?? 0]);
    const w1 = toWorld([p1[0] ?? 0, y, p1[2] ?? 0]);
    const w2 = toWorld([p2[0] ?? 0, y, p2[2] ?? 0]);
    const uv0: Point2 = [(p0[0] ?? 0) / FLOOR_TILE_M, (p0[2] ?? 0) / FLOOR_TILE_M];
    const uv1: Point2 = [(p1[0] ?? 0) / FLOOR_TILE_M, (p1[2] ?? 0) / FLOOR_TILE_M];
    const uv2: Point2 = [(p2[0] ?? 0) / FLOOR_TILE_M, (p2[2] ?? 0) / FLOOR_TILE_M];
    const floorShade = typeof f.shade === "number" ? f.shade : 0.96;
    out.push({
      corners: [w0, w1, w2, w2],
      normal: [0, 1, 0],
      uv: [0, 1, 1, 0],
      cornerUvs: [uv0, uv1, uv2, uv2],
      layer,
      indoor: false,
      alphaBlend: false,
      graffito: false,
      tiling: true,
      fadeDist: 1.8,
      shade: floorShade,
      buildingIndex,
      tier,
      address: binding.address,
      recordId: binding.surfaceId,
    });
  }

  // Optional central polychrome emblema (e.g. Choragus Mosaic in Tablinum Room 8 inside housekit's 3D floor border).
  if (!excluded && binding.emblema !== undefined && Number.isFinite(minX)) {
    const cx = binding.emblemaCenter?.[0] ?? (minX + maxX) * 0.5;
    const cz = binding.emblemaCenter?.[1] ?? (minZ + maxZ) * 0.5;
    const hs = (binding.emblemaSizeM ?? 1.75) * 0.5;
    out.push({
      corners: [
        toWorld([cx - hs, EMBLEMA_Y_M, cz - hs]),
        toWorld([cx + hs, EMBLEMA_Y_M, cz - hs]),
        toWorld([cx + hs, EMBLEMA_Y_M, cz + hs]),
        toWorld([cx - hs, EMBLEMA_Y_M, cz + hs]),
      ],
      normal: [0, 1, 0],
      uv: [0.004, 0.996, 0.996, 0.004],
      layer: binding.emblema,
      indoor: false,
      alphaBlend: false,
      graffito: false,
      tiling: false,
      fadeDist: 1.8,
      shade: 0.96,
      buildingIndex,
      tier,
      address: binding.address,
      recordId: `${binding.surfaceId}#emblema`,
    });
  }
  return out;
}

/** Binds wall & floor painting tables directly onto an ancient-house-kit CitySolids transformed into world scene units. */
export function paintHouseSolids(
  solids: CitySolids,
  wallBindings: readonly WallPaintingBinding[],
  floorBindings: readonly FloorPaintingBinding[],
  buildingIndex: number,
  excludedAddresses: ReadonlySet<string>,
  toWorld: LocalToWorld,
  tier: "street" | "room" = "room",
): PaintingQuad[] {
  const out: PaintingQuad[] = [];
  for (const wb of wallBindings) {
    const owner = solids.owners.get(wb.surfaceId);
    if (!owner?.faces.length) continue;
    out.push(...paintHouseWall(owner.faces, wb, buildingIndex, excludedAddresses, toWorld, tier));
  }
  for (const fb of floorBindings) {
    const owner = solids.owners.get(fb.surfaceId);
    if (!owner?.faces.length) continue;
    out.push(...paintHouseFloor(owner.faces, fb, buildingIndex, excludedAddresses, toWorld, tier));
  }
  return out;
}
