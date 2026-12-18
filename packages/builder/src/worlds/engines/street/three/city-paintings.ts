// Streamed tile levels and atlas descriptor for the shared ancient wall & floor painting kit.
// Cities without registered painting data (Rome, Amsterdam, modern cities) return empty levels with zero overhead.
import { cityPaintingsData, hasCityPaintings, resolveCityPaintingTier } from "../layout/ancient-paintings-registry.ts";
import type { PaintingQuad } from "../layout/ancient-paintings-types.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import {
  packPaintingMode, paintingFloats,
  type PaintingAtlasSpec, type TileBox, type TileData, type TileLevel,
} from "../../../shared/three/index.ts";
import type { BackdropIndex } from "./city-backdrop-index.ts";

const STREET_TILE = 48;
const STREET_FROM = 6;
const ROOM_TILE = 16;
const ROOM_FROM = 36;
const EMPTY_FLATS = new Float32Array(0);

interface PaintingBucket {
  box: [number, number, number, number];
  opaque: PaintingQuad[];
  decals: PaintingQuad[];
}

function quadBounds(q: PaintingQuad): readonly [number, number, number, number] {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, , z] of q.corners) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return [minX, maxX, minZ, maxZ];
}

function packQuads(quads: readonly PaintingQuad[]): Float32Array | undefined {
  if (!quads.length) return undefined;
  let vertCount = 0;
  for (const q of quads) vertCount += q.corners[2] === q.corners[3] ? 3 : 6;
  const out = new Float32Array(vertCount * paintingFloats);
  let o = 0;
  for (const q of quads) {
    const [bl, br, tr, tl] = q.corners;
    const [nx, ny, nz] = q.normal;
    const [u0, vBot, u1, vTop] = q.uv;
    const [c0, c1, c2, c3] = q.cornerUvs ?? [[u0, vBot], [u1, vBot], [u1, vTop], [u0, vTop]];
    const mode = packPaintingMode(q.indoor, q.alphaBlend, q.graffito, q.tiling);
    const verts: readonly [readonly [number, number, number], number, number][] = tr === tl
      ? [[bl, c0[0], c0[1]], [br, c1[0], c1[1]], [tr, c2[0], c2[1]]]
      : [
          [bl, c0[0], c0[1]], [br, c1[0], c1[1]], [tr, c2[0], c2[1]],
          [bl, c0[0], c0[1]], [tr, c2[0], c2[1]], [tl, c3[0], c3[1]],
        ];
    for (const [p, u, v] of verts) {
      out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2];
      out[o++] = nx; out[o++] = ny; out[o++] = nz;
      out[o++] = u; out[o++] = v;
      out[o++] = q.layer; out[o++] = mode; out[o++] = q.fadeDist; out[o++] = q.shade;
    }
  }
  return out;
}

function bucketQuads(quads: readonly PaintingQuad[], index: BackdropIndex, tileSize: number): Map<string, PaintingBucket> {
  const buckets = new Map<string, PaintingBucket>();
  for (const q of quads) {
    const [x0, x1, z0, z1] = quadBounds(q);
    const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
    const col = Math.floor((cx - index.left) / tileSize);
    const row = Math.floor((cz - index.near) / tileSize);
    const key = `${col}:${row}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { box: [x0, x1, z0, z1], opaque: [], decals: [] };
      buckets.set(key, bucket);
    } else {
      bucket.box[0] = Math.min(bucket.box[0], x0);
      bucket.box[1] = Math.max(bucket.box[1], x1);
      bucket.box[2] = Math.min(bucket.box[2], z0);
      bucket.box[3] = Math.max(bucket.box[3], z1);
    }
    if (q.alphaBlend) bucket.decals.push(q);
    else bucket.opaque.push(q);
  }
  return buckets;
}

/** Lazy tile level: resolves its painting tier only once the camera actually zooms into `from`. */
function makeLazyTierLevel(
  map: CityMap,
  tier: "street" | "room",
  index: BackdropIndex,
  tileSize: number,
  from: number,
  ceiling: number,
): TileLevel {
  let buckets: Map<string, PaintingBucket> | null = null;
  const ensure = (): Map<string, PaintingBucket> =>
    (buckets ??= bucketQuads(resolveCityPaintingTier(map, tier), index, tileSize));
  return {
    size: tileSize,
    from,
    floor: GROUND_Y,
    ceiling: ceiling + 0.5,
    box(column: number, row: number): TileBox | null {
      const bucket = ensure().get(`${column}:${row}`);
      return bucket ? [bucket.box[0], bucket.box[1], bucket.box[2], bucket.box[3]] : null;
    },
    build(column: number, row: number): TileData {
      const bucket = ensure().get(`${column}:${row}`);
      if (!bucket) return { flats: EMPTY_FLATS };
      const paintings = packQuads(bucket.opaque);
      const decals = packQuads(bucket.decals);
      return {
        flats: EMPTY_FLATS,
        ...(paintings && { paintings }),
        ...(decals && { decals }),
      };
    },
  };
}

/** Returns the inscription atlas specification for `map`, or undefined when the city has no painting kit data. */
export function ancientPaintingSpec(map: CityMap): PaintingAtlasSpec | undefined {
  const data = cityPaintingsData(map.city);
  if (!data) return undefined;
  return {
    key: `${data.cityId}:${data.inscriptions.length}`,
    inscriptions: data.inscriptions.map((rec) => ({
      text: rec.text,
      kind: rec.kind,
      paint: rec.paint,
    })),
    credits: data.credits.map((c) => ({
      id: c.id,
      subject: c.subject,
      author: c.author,
      licence: c.licence,
      ...(c.licenceUrl && { licenceUrl: c.licenceUrl }),
      ...(c.sourceUrl && { sourceUrl: c.sourceUrl }),
      ...(c.changes && { changes: c.changes }),
    })),
  };
}

/** Builds lazy streamed street-tier (48u) and room-tier (16u) painting tile levels for cities with registered paintings. */
export function ancientPaintingLevels(map: CityMap, index: BackdropIndex): TileLevel[] {
  if (!hasCityPaintings(map.city)) return [];
  const ceiling = GROUND_Y + index.top + map.maxGroundOffset;
  return [
    makeLazyTierLevel(map, "street", index, STREET_TILE, STREET_FROM, ceiling),
    makeLazyTierLevel(map, "room", index, ROOM_TILE, ROOM_FROM, ceiling),
  ];
}
