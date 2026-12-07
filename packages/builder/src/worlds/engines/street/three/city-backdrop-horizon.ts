// Builds the far regional horizon mesh (terrainGroundLayout: 10 floats per vertex) from a city's baked
// MapHorizon heightfield so distant mountains, plains, rivers and ancient coastlines draw in their real places
// with smooth normals, rock/ash/vegetation surface variation and zero impact on city depth or shadow precision.
import type { HorizonDraw } from "../../../shared/three/scene-frame.ts";
import { Surface, surfaceOf, terrainGroundFloats } from "../../../shared/three/ground-shader.ts";
import type { CityMap, MapHorizon } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { groundPalette } from "./city-ground-layers.ts";
import { rgb, type Rgb } from "./city-backdrop-sink.ts";

const PLAIN_LOW: Rgb = rgb("#8c925e");
const PLAIN_DRY: Rgb = rgb("#a49b6f");
const VINEYARD: Rgb = rgb("#6c8246");
const WOODS: Rgb = rgb("#445d37");
const SCRUB: Rgb = rgb("#807f4f");
const ROCK_DARK: Rgb = rgb("#4d4640");
const ROCK_TUFF: Rgb = rgb("#84786a");
const ASH_LIGHT: Rgb = rgb("#aba194");
const CLIFF: Rgb = rgb("#7a6c5a");
const SEA_SHALLOW: Rgb = rgb("#3a7080");
const SEA_DEEP: Rgb = rgb("#21495b");
const RIVER: Rgb = rgb("#3f7474");
const SAND: Rgb = rgb("#b5a382");

const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

const hash2 = (x: number, z: number): number => {
  const s = Math.sin(x * 0.0173 + z * 0.0317) * 43758.5453;
  return s - Math.floor(s);
};

const fbm = (x: number, z: number): number => {
  const a = 0.5 + 0.5 * Math.sin(x * 0.0085 + Math.cos(z * 0.0072) * 1.9);
  const b = 0.5 + 0.5 * Math.cos(z * 0.019 - Math.sin(x * 0.016) * 1.4);
  const c = hash2(Math.round(x * 0.06), Math.round(z * 0.06));
  return a * 0.5 + b * 0.32 + c * 0.18;
};

function horizonStyleAt(
  x: number,
  z: number,
  h: number,
  maxH: number,
  ny: number,
  biome: number,
  seaNear: boolean,
): { color: Rgb; surface: number } {
  if (biome === 1) {
    const deep = Math.min(1, Math.max(0, (-x - 320) / 1400));
    return { color: mix(SEA_SHALLOW, SEA_DEEP, deep), surface: surfaceOf(Surface.water, 0) };
  }
  if (biome === 2) {
    return { color: RIVER, surface: surfaceOf(Surface.water, 0) };
  }
  const n = fbm(x, z);
  const slope = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(0.15, ny);
  if (seaNear && h < 4.5) {
    return { color: mix(SAND, PLAIN_DRY, Math.min(1, h / 4.5)), surface: surfaceOf(Surface.gravel, 0) };
  }
  if (biome === 6) {
    return { color: mix(CLIFF, ROCK_DARK, 0.35 * n), surface: surfaceOf(Surface.gravel, 0) };
  }
  if (biome === 5) {
    // High volcanic cone: stratified rock ridges, radial scree ribs, dark basalt ravines and pale ash summit rock.
    const elevT = Math.min(1, Math.max(0, (h - maxH * 0.30) / Math.max(1, maxH * 0.65)));
    const strata = 0.5 + 0.5 * Math.sin(h * 0.22 + n * 5.2);
    const baseRock = mix(ROCK_DARK, ROCK_TUFF, 0.28 + 0.58 * strata);
    const ashTint = mix(baseRock, ASH_LIGHT, elevT * (0.52 + 0.38 * n));
    const steepDark = mix(ashTint, ROCK_DARK, Math.min(0.52, Math.max(0, (slope - 0.28) * 1.15)));
    return { color: steepDark, surface: surfaceOf(Surface.gravel, 0) };
  }
  if (biome === 4) {
    const rockMix = Math.min(0.75, Math.max(0, (slope - 0.28) * 1.4));
    const veg = mix(WOODS, SCRUB, 0.3 + 0.55 * n);
    return { color: mix(veg, ROCK_TUFF, rockMix), surface: surfaceOf(rockMix > 0.35 ? Surface.gravel : Surface.woods, 0) };
  }
  if (biome === 3) {
    const field = mix(VINEYARD, WOODS, 0.22 + 0.5 * n);
    const rocky = Math.min(0.4, Math.max(0, (slope - 0.34) * 1.2));
    return { color: mix(field, ROCK_TUFF, rocky), surface: surfaceOf(Surface.grass, 0) };
  }
  return { color: mix(PLAIN_LOW, PLAIN_DRY, 0.25 + 0.6 * n), surface: surfaceOf(Surface.grass, 0) };
}

/** Builds a cached HorizonDraw payload for maps that carry a far regional heightfield, or null otherwise. */
export function buildHorizonDraw(map: CityMap): HorizonDraw | null {
  const hz: MapHorizon | undefined = map.horizon;
  if (!hz || hz.cols < 2 || hz.rows < 2) return null;
  const { cols, rows, bounds, heights, biomes } = hz;
  const [x0, x1, z0, z1] = bounds;
  const [ml, mr, mn, mf] = map.bounds;
  const dx = (x1 - x0) / (cols - 1), dz = (z1 - z0) / (rows - 1);

  let maxH = 1;
  for (let i = 0; i < heights.length; i++) if (heights[i]! > maxH) maxH = heights[i]!;

  // Smooth unit normals via central finite differences.
  const normals = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    const r0 = Math.max(0, r - 1), r1 = Math.min(rows - 1, r + 1);
    const spanZ = Math.max(1e-4, (r1 - r0) * dz);
    for (let c = 0; c < cols; c++) {
      const c0 = Math.max(0, c - 1), c1 = Math.min(cols - 1, c + 1);
      const spanX = Math.max(1e-4, (c1 - c0) * dx);
      const dhdx = (heights[r * cols + c1]! - heights[r * cols + c0]!) / spanX;
      const dhdz = (heights[r1 * cols + c]! - heights[r0 * cols + c]!) / spanZ;
      const nx = -dhdx, ny = 1, nz = -dhdz;
      const len = Math.hypot(nx, ny, nz) || 1;
      const o = (r * cols + c) * 3;
      normals[o] = nx / len;
      normals[o + 1] = ny / len;
      normals[o + 2] = nz / len;
    }
  }

  // Precompute per-grid-vertex colours and surface codes once, feathering seamlessly into the city's land colour
  // along map.bounds so no rectangular border appears where the detailed DEM ground meets the far horizon.
  const landColor = groundPalette(map.city).land.color;
  const landSurface = surfaceOf(groundPalette(map.city).land.surface);
  const colors = new Float32Array(cols * rows * 4);
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * dz;
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * dx;
      const idx = r * cols + c;
      const ny = normals[idx * 3 + 1]!;
      const seaNear = (c > 0 && biomes[idx - 1] === 1)
        || (c + 1 < cols && biomes[idx + 1] === 1)
        || (r > 0 && biomes[idx - cols] === 1)
        || (r + 1 < rows && biomes[idx + cols] === 1);
      const styled = horizonStyleAt(x, z, heights[idx]!, maxH, ny, biomes[idx]!, seaNear);
      const ex = x < ml ? ml - x : x > mr ? x - mr : 0;
      const ez = z < mn ? mn - z : z > mf ? z - mf : 0;
      const edgeDist = Math.hypot(ex, ez);
      let color = styled.color;
      let surface = styled.surface;
      if (biomes[idx] !== 1 && biomes[idx] !== 2 && edgeDist < 220) {
        const t = edgeDist / 220;
        const blend = t * t * (3 - 2 * t);
        color = mix(landColor, styled.color, blend);
        if (edgeDist < 60) surface = landSurface;
      }
      const o = idx * 4;
      colors[o] = color[0];
      colors[o + 1] = color[1];
      colors[o + 2] = color[2];
      colors[o + 3] = surface;
    }
  }

  // Skip quads lying strictly inside the detailed city map bounds (keeping 1-cell overlap under the rim).
  const pad = 12;
  let kept = 0;
  for (let r = 0; r < rows - 1; r++) {
    const za = z0 + r * dz, zb = za + dz;
    for (let c = 0; c < cols - 1; c++) {
      const xa = x0 + c * dx, xb = xa + dx;
      if (xa > ml + pad && xb < mr - pad && za > mn + pad && zb < mf - pad) continue;
      kept++;
    }
  }

  const vertices = new Float32Array(kept * 6 * terrainGroundFloats);
  let at = 0;
  const push = (c: number, r: number): void => {
    const idx = r * cols + c;
    const x = x0 + c * dx, z = z0 + r * dz;
    const cx = Math.max(ml, Math.min(mr, x));
    const cz = Math.max(mn, Math.min(mf, z));
    const edgeDist = Math.hypot(x - cx, z - cz);
    let h = heights[idx]!;
    if (map.hasTerrain && edgeDist < 90) {
      const t = edgeDist / 90;
      const s = t * t * (3 - 2 * t);
      const cityH = map.groundOffset(cx, cz) - (edgeDist < 2 ? 0.12 : 0);
      h = cityH + (h - cityH) * s;
    }
    const y = GROUND_Y + h;
    const co = idx * 4, no = idx * 3;
    vertices[at++] = x;
    vertices[at++] = y;
    vertices[at++] = z;
    vertices[at++] = colors[co]!;
    vertices[at++] = colors[co + 1]!;
    vertices[at++] = colors[co + 2]!;
    vertices[at++] = colors[co + 3]!;
    vertices[at++] = normals[no]!;
    vertices[at++] = normals[no + 1]!;
    vertices[at++] = normals[no + 2]!;
  };

  for (let r = 0; r < rows - 1; r++) {
    const za = z0 + r * dz, zb = za + dz;
    for (let c = 0; c < cols - 1; c++) {
      const xa = x0 + c * dx, xb = xa + dx;
      if (xa > ml + pad && xb < mr - pad && za > mn + pad && zb < mf - pad) continue;
      const h00 = heights[r * cols + c]!, h10 = heights[r * cols + c + 1]!;
      const h01 = heights[(r + 1) * cols + c]!, h11 = heights[(r + 1) * cols + c + 1]!;
      if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
        push(c, r); push(c, r + 1); push(c + 1, r + 1);
        push(c, r); push(c + 1, r + 1); push(c + 1, r);
      } else {
        push(c, r); push(c, r + 1); push(c + 1, r);
        push(c + 1, r); push(c, r + 1); push(c + 1, r + 1);
      }
    }
  }

  const reach = Math.max(Math.abs(x0), Math.abs(x1)) + Math.max(Math.abs(z0), Math.abs(z1)) + GROUND_Y + maxH * 1.15 + 40;
  return { vertices, reach };
}
