// Reusable pure-geometry wall and floor painting kit for ancient cities (Pompeii, Rome, Athens, later cities).
// Builds textured wall schemes (Four Pompeian Styles), mosaic floors, framed fresco panels, painted election notices,
// and scratched graffiti against stable surface IDs or arbitrary wall/floor segments. No three.js, no DOM.
import type { CitySolids, Point2 } from "../../../shared/layout/index.ts";
import type { Point3 } from "./street-path-types.ts";
import {
  PaintingAtlasLayer, isSafeInscription, isSafePaintingText,
  type FloorPaintingBinding, type FloorPaintingKind, type InscriptionRecord, type PaintingAtlasLayerId,
  type PaintingQuad, type PompeianStyle, type SurfaceId, type SurfaceQuad, type WallPaintingBinding,
} from "./ancient-paintings-types.ts";

export const INSCRIPTION_ATLAS_COLS = 4;
export const INSCRIPTION_ATLAS_ROWS = 12;
export const INSCRIPTION_ATLAS_SLOTS = INSCRIPTION_ATLAS_COLS * INSCRIPTION_ATLAS_ROWS;

/** Ordered normal offsets (scene units) from base surfaces so stacked painted layers never occlude lower layers. */
export const PAINTED_LAYER_OFFSET = {
  floorBase: 0.009,
  floorEmblema: 0.014,
  wallFresco: 0.015,
  wallInsetArtwork: 0.023,
  wallInscription: 0.028,
} as const;
const STYLE_TILE_WIDTH = 1.25; // ~3.0 m per repeating architectural bay in scene units
const FLOOR_TILE_SIZE = 1.15; // ~2.76 m per repeating mosaic / opus sectile module

export function styleToAtlasLayer(style: PompeianStyle): PaintingAtlasLayerId {
  switch (style) {
    case "first": return PaintingAtlasLayer.style1Incrustation;
    case "second": return PaintingAtlasLayer.style2Architectural;
    case "third-black": return PaintingAtlasLayer.style3Black;
    case "third-red": return PaintingAtlasLayer.style3Red;
    case "fourth-red-yellow": return PaintingAtlasLayer.style4RedYellow;
    case "fourth-yellow-white": return PaintingAtlasLayer.style4YellowWhite;
    case "neutral-dado": return PaintingAtlasLayer.plasterNeutralDado;
  }
}

export function floorToAtlasLayer(kind: FloorPaintingKind): PaintingAtlasLayerId {
  switch (kind) {
    case "mosaic-bw": return PaintingAtlasLayer.mosaicBwGeometric;
    case "opus-sectile": return PaintingAtlasLayer.mosaicOpusSectile;
    case "cocciopesto": return PaintingAtlasLayer.floorCocciopesto;
    case "emblema": return PaintingAtlasLayer.mosaicBwGeometric;
  }
}

/** Inset UVs for slot `index` inside the 4x12 procedural inscription atlas (prevents neighbour bleed). */
export function inscriptionSlotUv(slotIndex: number): readonly [number, number, number, number] {
  const clamped = Math.max(0, Math.min(INSCRIPTION_ATLAS_SLOTS - 1, slotIndex));
  const col = clamped % INSCRIPTION_ATLAS_COLS;
  const row = Math.floor(clamped / INSCRIPTION_ATLAS_COLS);
  const padU = 1.5 / 1024;
  const padV = 1.5 / 1024;
  const u0 = col / INSCRIPTION_ATLAS_COLS + padU;
  const u1 = (col + 1) / INSCRIPTION_ATLAS_COLS - padU;
  const v0 = row / INSCRIPTION_ATLAS_ROWS + padV;
  const v1 = (row + 1) / INSCRIPTION_ATLAS_ROWS - padV;
  return [u0, v0, u1, v1];
}

function offsetPoint(p: Point3, n: Point3, d: number): Point3 {
  return [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d];
}

function lerp3(a: Point3, b: Point3, t: number): Point3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Builds a vertical wall SurfaceQuad from horizontal endpoints `a -> b` facing outward `normal`. */
export function makeWallSurface(
  surfaceId: SurfaceId,
  a: Point2,
  b: Point2,
  normal: Point2,
  yBottom: number,
  yTop: number,
  indoor: boolean,
  shade = 0.92,
): SurfaceQuad | null {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const height = yTop - yBottom;
  if (width < 0.08 || height < 0.08) return null;
  // Ensure counter-clockwise winding and left-to-right UVs when viewed from `normal` side.
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const dotRight = dx * normal[1] - dz * normal[0];
  const left = dotRight >= 0 ? a : b;
  const right = dotRight >= 0 ? b : a;
  return {
    surfaceId,
    kind: "wall",
    corners: [
      [left[0], yBottom, left[1]],
      [right[0], yBottom, right[1]],
      [right[0], yTop, right[1]],
      [left[0], yTop, left[1]],
    ],
    normal: [normal[0], 0, normal[1]],
    width,
    height,
    indoor,
    shade,
  };
}

/** Builds a horizontal floor SurfaceQuad centered at (cx, y, cz) oriented by unit axes uAxis (width) and vAxis (depth). */
export function makeFloorSurface(
  surfaceId: SurfaceId,
  cx: number,
  cz: number,
  y: number,
  width: number,
  depth: number,
  uAxis: Point2,
  vAxis: Point2,
  indoor: boolean,
  shade = 0.96,
): SurfaceQuad | null {
  if (width < 0.08 || depth < 0.08) return null;
  const hw = width * 0.5, hd = depth * 0.5;
  const pt = (su: number, sv: number): Point3 => [
    cx + uAxis[0] * su * hw + vAxis[0] * sv * hd,
    y,
    cz + uAxis[1] * su * hw + vAxis[1] * sv * hd,
  ];
  return {
    surfaceId,
    kind: "floor",
    corners: [pt(-1, 1), pt(1, 1), pt(1, -1), pt(-1, -1)],
    normal: [0, 1, 0],
    width,
    height: depth,
    indoor,
    shade,
  };
}

/** Paints a wall surface with a Pompeian style scheme and optional framed central artwork panel. */
export function paintWallSurface(
  surface: SurfaceQuad,
  binding: WallPaintingBinding,
  buildingIndex: number,
  tier: "street" | "room",
  excludedAddresses: ReadonlySet<string> = new Set(),
): PaintingQuad[] {
  const addr = binding.address.trim().toUpperCase();
  const excluded = excludedAddresses.has(addr) || !isSafePaintingText(`${binding.notes} ${binding.source}`);
  const style: PompeianStyle = excluded ? "neutral-dado" : binding.style;
  const [bl, br, tr, tl] = surface.corners;
  const d = PAINTED_LAYER_OFFSET.wallFresco;
  const tileRepeats = Math.max(1, Math.round(surface.width / STYLE_TILE_WIDTH));
  const out: PaintingQuad[] = [{
    corners: [offsetPoint(bl, surface.normal, d), offsetPoint(br, surface.normal, d), offsetPoint(tr, surface.normal, d), offsetPoint(tl, surface.normal, d)],
    normal: surface.normal, uv: [0, 1, tileRepeats, 0], layer: styleToAtlasLayer(style),
    indoor: surface.indoor, alphaBlend: false, graffito: false, tiling: true,
    fadeDist: tier === "room" ? 1.8 : 0.9, shade: surface.shade, buildingIndex, tier, address: binding.address, recordId: binding.surfaceId,
  }];
  if (!excluded && binding.insetArtwork !== undefined && surface.width >= 0.48 && surface.height >= 0.55) {
    const aspect = binding.insetAspect ?? 1;
    const panelH = Math.min(surface.height * 0.48, (surface.width * (binding.insetWidthFraction ?? 0.52)) / aspect);
    const panelW = panelH * aspect;
    const u0 = 0.5 - (panelW / surface.width) * 0.5, u1 = 0.5 + (panelW / surface.width) * 0.5;
    const v0 = Math.max(0.24, 0.54 - (panelH / surface.height) * 0.5), v1 = Math.min(0.86, 0.54 + (panelH / surface.height) * 0.5);
    const b0 = lerp3(bl, br, u0), b1 = lerp3(bl, br, u1), t0 = lerp3(tl, tr, u0), t1 = lerp3(tl, tr, u1);
    const d2 = PAINTED_LAYER_OFFSET.wallInsetArtwork;
    out.push({
      corners: [
        offsetPoint(lerp3(b0, t0, v0), surface.normal, d2), offsetPoint(lerp3(b1, t1, v0), surface.normal, d2),
        offsetPoint(lerp3(b1, t1, v1), surface.normal, d2), offsetPoint(lerp3(b0, t0, v1), surface.normal, d2),
      ],
      normal: surface.normal, uv: [0.004, 0.996, 0.996, 0.004], layer: binding.insetArtwork,
      indoor: surface.indoor, alphaBlend: false, graffito: false, tiling: false,
      fadeDist: 1.8, shade: surface.shade, buildingIndex, tier, address: binding.address, recordId: `${binding.surfaceId}#artwork`,
    });
  }
  return out;
}

/** Paints a floor surface with mosaic / opus sectile / cocciopesto and optional central polychrome emblema. */
export function paintFloorSurface(
  surface: SurfaceQuad,
  binding: FloorPaintingBinding,
  buildingIndex: number,
  tier: "street" | "room",
  excludedAddresses: ReadonlySet<string> = new Set(),
): PaintingQuad[] {
  const addr = binding.address.trim().toUpperCase();
  const excluded = excludedAddresses.has(addr) || !isSafePaintingText(`${binding.notes} ${binding.source}`);
  const kind: FloorPaintingKind = excluded ? "cocciopesto" : binding.kind;
  const [bl, br, tr, tl] = surface.corners;
  const d = PAINTED_LAYER_OFFSET.floorBase;
  const isFullEmblema = !excluded && kind === "emblema" && binding.emblema !== undefined && (binding.emblemaScale ?? 0.65) >= 0.95;
  const uRep = isFullEmblema ? 1 : Math.max(1, Math.round(surface.width / FLOOR_TILE_SIZE));
  const vRep = isFullEmblema ? 1 : Math.max(1, Math.round(surface.height / FLOOR_TILE_SIZE));
  const out: PaintingQuad[] = [{
    corners: [offsetPoint(bl, surface.normal, d), offsetPoint(br, surface.normal, d), offsetPoint(tr, surface.normal, d), offsetPoint(tl, surface.normal, d)],
    normal: surface.normal,
    uv: isFullEmblema ? [0.004, 0.996, 0.996, 0.004] : [0, vRep, uRep, 0],
    layer: isFullEmblema ? binding.emblema! : floorToAtlasLayer(kind),
    indoor: surface.indoor,
    alphaBlend: false,
    graffito: false,
    tiling: !isFullEmblema,
    fadeDist: 1.8,
    shade: surface.shade,
    buildingIndex,
    tier,
    address: binding.address,
    recordId: binding.surfaceId,
  }];
  if (!excluded && !isFullEmblema && binding.emblema !== undefined && surface.width >= 0.45 && surface.height >= 0.45) {
    const scale = Math.max(0.32, Math.min(0.85, binding.emblemaScale ?? 0.56));
    const side = Math.min(surface.width, surface.height) * scale;
    const hu = (side / surface.width) * 0.5;
    const hv = (side / surface.height) * 0.5;
    const b0 = lerp3(bl, br, 0.5 - hu), b1 = lerp3(bl, br, 0.5 + hu);
    const t0 = lerp3(tl, tr, 0.5 - hu), t1 = lerp3(tl, tr, 0.5 + hu);
    const d2 = PAINTED_LAYER_OFFSET.floorEmblema;
    out.push({
      corners: [
        offsetPoint(lerp3(b0, t0, 0.5 - hv), surface.normal, d2),
        offsetPoint(lerp3(b1, t1, 0.5 - hv), surface.normal, d2),
        offsetPoint(lerp3(b1, t1, 0.5 + hv), surface.normal, d2),
        offsetPoint(lerp3(b0, t0, 0.5 + hv), surface.normal, d2),
      ],
      normal: surface.normal,
      uv: [0.004, 0.996, 0.996, 0.004],
      layer: binding.emblema,
      indoor: surface.indoor,
      alphaBlend: false,
      graffito: false,
      tiling: false,
      fadeDist: 1.8,
      shade: surface.shade,
      buildingIndex,
      tier,
      address: binding.address,
      recordId: `${binding.surfaceId}#emblema`,
    });
  }
  return out;
}

/** Places a real inscription (programmata, trade/event sign, or scratched graffito) on a wall span. */
export function paintInscriptionOnWall(
  wallStart: Point2,
  wallEnd: Point2,
  normal: Point2,
  yBase: number,
  record: InscriptionRecord,
  slotIndex: number,
  buildingIndex: number,
  tier: "street" | "room",
  indoor: boolean,
  excludedAddresses: ReadonlySet<string>,
  fractionAlong = 0.5,
  wallOffset: number = PAINTED_LAYER_OFFSET.wallInscription,
): PaintingQuad | null {
  if (!isSafeInscription(record, excludedAddresses)) return null;
  const dx = wallEnd[0] - wallStart[0], dz = wallEnd[1] - wallStart[1];
  const wallLen = Math.hypot(dx, dz);
  if (wallLen < 0.22) return null;
  const isGraffito = record.kind === "graffito";
  const isSign = record.kind === "sign";
  // Authentic Pompeian scale in scene units (1 unit = 2.4 m): programmata ~2.0-2.5 m wide painted on wall, graffiti ~1.5 m.
  const targetW = isGraffito ? 0.62 : isSign ? 1.06 : 1.04;
  const w = Math.min(wallLen * 0.88, targetW);
  const h = w / (isGraffito ? 2.65 : isSign ? 2.35 : 2.35);
  const margin = w * 0.51;
  const centerDist = Math.max(margin, Math.min(wallLen - margin, wallLen * fractionAlong));
  const ux = dx / wallLen, uz = dz / wallLen;
  // Orient left->right so text reads naturally when facing the wall from the `normal` side.
  const dotRight = ux * normal[1] - uz * normal[0];
  const rx = dotRight >= 0 ? ux : -ux;
  const rz = dotRight >= 0 ? uz : -uz;
  const offset = Math.max(wallOffset, PAINTED_LAYER_OFFSET.wallInscription);
  const cx = wallStart[0] + ux * centerDist + normal[0] * offset;
  const cz = wallStart[1] + uz * centerDist + normal[1] * offset;
  // Eye/brush height above sidewalk or room floor (~1.25 m for graffiti, ~1.55 m for programmata & signs).
  const y0 = yBase + (isGraffito ? 0.44 : isSign ? 0.56 : 0.50);
  const y1 = y0 + h;
  const hw = w * 0.5;
  const bl: Point3 = [cx - rx * hw, y0, cz - rz * hw];
  const br: Point3 = [cx + rx * hw, y0, cz + rz * hw];
  const tr: Point3 = [cx + rx * hw, y1, cz + rz * hw];
  const tl: Point3 = [cx - rx * hw, y1, cz - rz * hw];
  const [u0, v0, u1, v1] = inscriptionSlotUv(slotIndex);
  const light = 0.82 + 0.08 * normal[1] + 0.06 * normal[0];
  return {
    corners: [bl, br, tr, tl],
    normal: [normal[0], 0, normal[1]],
    uv: [u0, v1, u1, v0],
    layer: -1 - slotIndex,
    indoor,
    alphaBlend: true,
    graffito: isGraffito,
    tiling: false,
    fadeDist: isGraffito ? 0.35 : 0.85,
    shade: light,
    buildingIndex,
    tier,
    address: record.address,
    recordId: record.id,
  };
}

/** Extracts stable wall and floor SurfaceQuads from a house kit CitySolids keyed by owner surfaceId. */
export function extractSurfacesFromSolids(
  solids: CitySolids,
  surfaceIds: readonly SurfaceId[],
  indoor: boolean,
): SurfaceQuad[] {
  const out: SurfaceQuad[] = [];
  for (const surfaceId of surfaceIds) {
    const owner = solids.owners.get(surfaceId);
    if (!owner?.faces.length) continue;
    const isFloor = surfaceId.endsWith("/floor") || surfaceId.endsWith("/cave-canem");
    if (isFloor) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = -Infinity;
      for (const face of owner.faces) {
        for (const p of face.points) {
          const x = p[0] ?? 0, y = p[1] ?? 0, z = p[2] ?? 0;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
          if (y > maxY) maxY = y;
        }
      }
      const floor = makeFloorSurface(surfaceId, (minX + maxX) * 0.5, (minZ + maxZ) * 0.5, maxY, maxX - minX, maxZ - minZ, [1, 0], [0, 1], indoor);
      if (floor) out.push(floor);
      continue;
    }
    // Group vertical wall faces into their largest clear vertical span (avoiding door openings).
    for (const face of owner.faces) {
      if (face.points.length < 4) continue;
      const a = face.points[0]!, b = face.points[1]!, c = face.points[2]!;
      const dx = (b[0] ?? 0) - (a[0] ?? 0), dz = (b[2] ?? 0) - (a[2] ?? 0);
      const len = Math.hypot(dx, dz), dy = Math.abs((c[1] ?? 0) - (a[1] ?? 0));
      if (len < 0.25 || dy < 0.35) continue;
      const nx = -dz / len, nz = dx / len;
      const yMin = Math.min(...face.points.map((p) => p[1] ?? 0));
      const yMax = Math.max(...face.points.map((p) => p[1] ?? 0));
      const wall = makeWallSurface(surfaceId, [a[0] ?? 0, a[2] ?? 0], [b[0] ?? 0, b[2] ?? 0], [nx, nz], yMin, yMax, indoor);
      if (wall) out.push(wall);
    }
  }
  return out;
}

/** Applies wall and floor painting bindings directly onto an ancient house kit CitySolids by stable surfaceId. */
export function applyPaintingsToSolids(
  solids: CitySolids,
  wallBindings: readonly WallPaintingBinding[],
  floorBindings: readonly FloorPaintingBinding[],
  buildingIndex: number,
  excludedAddresses: ReadonlySet<string>,
  tier: "street" | "room" = "room",
  indoor = false,
): PaintingQuad[] {
  const quads: PaintingQuad[] = [];
  const wallMap = new Map(wallBindings.map((b) => [b.surfaceId, b]));
  const floorMap = new Map(floorBindings.map((b) => [b.surfaceId, b]));
  const ids = [...wallMap.keys(), ...floorMap.keys()];
  for (const surface of extractSurfacesFromSolids(solids, ids, indoor)) {
    const wb = wallMap.get(surface.surfaceId);
    if (wb && surface.kind === "wall") {
      quads.push(...paintWallSurface(surface, wb, buildingIndex, tier, excludedAddresses));
      continue;
    }
    const fb = floorMap.get(surface.surfaceId);
    if (fb && surface.kind === "floor") {
      quads.push(...paintFloorSurface(surface, fb, buildingIndex, tier, excludedAddresses));
    }
  }
  return quads;
}
