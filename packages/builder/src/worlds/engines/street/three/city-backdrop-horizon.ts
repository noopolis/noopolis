// Builds the far regional horizon mesh (terrainGroundLayout: 10 floats per vertex) plus optional static
// countryside structures (villas, tombs, extra-mural roads, ports, vineyard rows and orchards) from a city's
// baked MapHorizon heightfield so distant mountains, cultivated plains, rivers and ancient coastlines draw in
// their real places with smooth normals and zero impact on city depth or shadow precision.
import { finishSteps, renderLook, type WorkSteps } from "../../../core/index.ts";
import type { HorizonDraw } from "../../../shared/three/index.ts";
import { RemadeVertices, Surface, surfaceOf, terrainGroundFloats } from "../../../shared/three/index.ts";
import type { CityMap, MapHorizon } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { groundPalette } from "./city-ground-layers.ts";
import { rgb, type Rgb } from "./city-backdrop-sink.ts";
import { terrainColorSpec, vertexTerrainColor } from "./city-backdrop-terrain.ts";
import { HAZE, surveyWeight, waterSurface } from "./city-horizon-fade.ts";
import { riverVertices } from "./city-horizon-river.ts";
import { buildHorizonStructuresInSteps } from "./city-backdrop-horizon-features.ts";
import { buildPompeiiHorizonStructuresInSteps } from "./pompeii-hinterland-draw.ts";

const PLAIN_LOW: Rgb = rgb("#889158");
const PLAIN_DRY: Rgb = rgb("#a99b6d");
const PLAIN_LOAM: Rgb = rgb("#8f7e58");
const VINEYARD_ROW: Rgb = rgb("#526e38");
const VINEYARD_SOIL: Rgb = rgb("#7e7c4d");
const OLIVE_GROVE: Rgb = rgb("#697d49");
const WOODS: Rgb = rgb("#425b36");
const SCRUB: Rgb = rgb("#7c7d4d");
const ROCK_DARK: Rgb = rgb("#4d4640");
const ROCK_TUFF: Rgb = rgb("#84786a");
const ASH_LIGHT: Rgb = rgb("#aba194");
const CLIFF: Rgb = rgb("#7a6c5a");
const SEA_SHALLOW: Rgb = rgb("#3a7080");
const SEA_DEEP: Rgb = rgb("#21495b");
const SEA_HORIZON: Rgb = rgb("#6c95ab");
const RIVER: Rgb = rgb("#3f7474");
const SAND: Rgb = rgb("#b8a684");

const mix = (a: Rgb, b: Rgb, t: number): Rgb => {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

const hash2 = (x: number, z: number): number => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const fbm = (x: number, z: number): number => {
  const a = 0.5 + 0.5 * Math.sin(x * 0.0085 + Math.cos(z * 0.0072) * 1.9);
  const b = 0.5 + 0.5 * Math.cos(z * 0.019 - Math.sin(x * 0.016) * 1.4);
  const c = hash2(Math.round(x * 0.06), Math.round(z * 0.06));
  return a * 0.5 + b * 0.32 + c * 0.18;
};

// Rectilinear centuriated agricultural field pattern rotated to match ancient survey axes (~14 deg).
function centuriatedColor(x: number, z: number, foothill: boolean): { color: Rgb; surface: number } {
  const ca = 0.9703, sa = 0.2419;
  const u = x * ca + z * sa, v = -x * sa + z * ca;
  const cellW = foothill ? 165 : 210, cellH = foothill ? 130 : 165;
  const gx = Math.floor(u / cellW), gz = Math.floor(v / cellH);
  const fu = ((u % cellW) + cellW) % cellW / cellW;
  const fv = ((v % cellH) + cellH) % cellH / cellH;
  const id = hash2(gx, gz);
  const border = fu < 0.045 || fu > 0.955 || fv < 0.045 || fv > 0.955;
  if (border) return { color: PLAIN_LOAM, surface: surfaceOf(Surface.gravel, 0) };
  // Parallel vine or orchard rows inside each centuriated parcel.
  const rowAxis = (gx + gz) % 2 === 0 ? u : v;
  const stripe = 0.5 + 0.5 * Math.sin(rowAxis * 0.28);
  if (foothill || id < 0.44) {
    return { color: mix(VINEYARD_SOIL, VINEYARD_ROW, 0.35 + 0.65 * stripe), surface: surfaceOf(Surface.grass, 0) };
  }
  if (id < 0.70) {
    return { color: mix(PLAIN_LOW, OLIVE_GROVE, 0.3 + 0.7 * stripe), surface: surfaceOf(Surface.grass, 0) };
  }
  if (id < 0.88) {
    return { color: mix(PLAIN_DRY, PLAIN_LOW, 0.25 + 0.5 * stripe), surface: surfaceOf(Surface.grass, 0) };
  }
  return { color: mix(PLAIN_LOAM, PLAIN_DRY, 0.35 + 0.45 * stripe), surface: surfaceOf(Surface.gravel, 0) };
}

function horizonStyleAt(
  x: number,
  z: number,
  h: number,
  maxH: number,
  ny: number,
  biome: number,
  seaNear: boolean,
  hasFeatures: boolean,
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
    const field = hasFeatures ? centuriatedColor(x, z, true).color : mix(VINEYARD_ROW, WOODS, 0.22 + 0.5 * n);
    const rocky = Math.min(0.4, Math.max(0, (slope - 0.34) * 1.2));
    return { color: mix(field, ROCK_TUFF, rocky), surface: surfaceOf(Surface.grass, 0) };
  }
  if (hasFeatures) return centuriatedColor(x, z, false);
  // Ease into foothill colours over several survey cells. A hard height threshold
  // would turn individual posts into a visible staircase at the widest zoom.
  const plain = mix(PLAIN_LOW, PLAIN_DRY, 0.25 + 0.6 * n);
  const hills = mix(SCRUB, WOODS, 0.25 + 0.55 * n);
  const land = mix(plain, hills, (h - 6) / 42);
  return { color: mix(land, ROCK_TUFF, slope - 0.24), surface: surfaceOf(Surface.grass, 0) };
}

function sampleTriangulatedHeight(hz: MapHorizon, heights: Float32Array, x: number, z: number): number {
  const [x0, x1, z0, z1] = hz.bounds;
  const u = Math.max(0, Math.min(hz.cols - 1.0001, ((x - x0) / (x1 - x0)) * (hz.cols - 1)));
  const v = Math.max(0, Math.min(hz.rows - 1.0001, ((z - z0) / (z1 - z0)) * (hz.rows - 1)));
  const c0 = Math.floor(u), r0 = Math.floor(v), fx = u - c0, fz = v - r0;
  const i00 = r0 * hz.cols + c0;
  const h00 = heights[i00]!, h10 = heights[i00 + 1]!;
  const h01 = heights[i00 + hz.cols]!, h11 = heights[i00 + hz.cols + 1]!;
  if (Math.abs(h00 - h11) <= Math.abs(h10 - h01)) {
    return fz >= fx
      ? h00 + (h01 - h00) * fz + (h11 - h01) * fx
      : h00 + (h10 - h00) * fx + (h11 - h10) * fz;
  }
  return fx + fz <= 1
    ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
    : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}

// How far the perimeter reaches on, past the survey.
const LIMIT = 50000;
const horizonCache = new WeakMap<CityMap, HorizonDraw>();

// Where water meets land, a triangle's corners carry different surface codes. The shader takes the first corner's
// (webgl-renderer.ts), and the triangles are laid out for the last one's: turn each round, its front stays its front.
function lastCornerFirst(vertices: Float32Array): void {
  const stride = terrainGroundFloats, last = new Float32Array(stride);
  for (let at = 0; at < vertices.length; at += 3 * stride) {
    last.set(vertices.subarray(at + 2 * stride, at + 3 * stride));
    vertices.copyWithin(at + stride, at, at + 2 * stride);
    vertices.set(last, at);
  }
}
/** The lowest ground of a hilly city within the triangles round a post, less a step. Between two posts on hills the
 * coarse triangles would otherwise pass over the street in the valley and hide the sky from it. */
function lowestRound(map: CityMap, x: number, z: number, dx: number, dz: number): number {
  let low = Infinity;
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) low = Math.min(low, map.groundOffset(x + dx * i / 8, z + dz * j / 8));
  return low - .15;
}

/** A horizon whose fields are drawn closer in the detailed look: which of the two it is, and how to get the other. */
const twins = new WeakMap<HorizonDraw, { readonly detailed: boolean; other(): HorizonDraw }>();
const detailed = (): boolean => renderLook() === "detailed";
/** The same horizon as the look of this moment draws it. */
export function horizonInLook(draw: HorizonDraw | null): HorizonDraw | null {
  const twin = draw && twins.get(draw);
  return twin && twin.detailed !== detailed() ? twin.other() : draw;
}

/** Builds a cached HorizonDraw payload for maps that carry a far regional heightfield, or null otherwise. */
export function buildHorizonDraw(map: CityMap, hz = map.horizon): HorizonDraw | null {
  return finishSteps(buildHorizonDrawInSteps(map, hz));
}

// A regional mesh can contain a quarter million vertices. Share the opening frame budget
// with tile indexing instead of blocking the first draw on the whole survey.
export function* buildHorizonDrawInSteps(map: CityMap, hz = map.horizon): WorkSteps<HorizonDraw | null> {
  if (!hz || hz.cols < 2 || hz.rows < 2) return null;
  // A synthetic plain or a caller's alternate survey must never replace the map's own mesh.
  const cached = hz === map.horizon && horizonCache.get(map);
  if (cached) return cached;
  const { surface, heights, maxH } = yield* horizonGround(map, hz);
  yield;
  const roadJoin = {
    bounds: map.bounds,
    ways: map.ways,
    ...(map.hasTerrain && { groundOffset: map.groundOffset }),
  };
  const sampleH = (x: number, z: number): number => sampleTriangulatedHeight(hz, heights, x, z);
  const pompeii = map.city === "pompeii" ? hz.features : undefined, lifelike = !!pompeii && detailed();
  const structures = hz.features
    ? pompeii
      ? yield* buildPompeiiHorizonStructuresInSteps(map, pompeii, sampleH, roadJoin, lifelike)
      : yield* buildHorizonStructuresInSteps(hz.features, sampleH, roadJoin)
    : undefined;
  const [x0, x1, z0, z1] = hz.bounds, reach = 2 * LIMIT + Math.max(-x0, x1) + Math.max(-z0, z1) + GROUND_Y + maxH + 40;
  // The page lets go of the ground once the GPU has it, and works it out again after a graphics reset.
  const vertices = new RemadeVertices(surface, () => finishSteps(horizonGround(map, hz)).surface);
  const draw: HorizonDraw = { vertices, ...(structures && structures.length > 0 && { structures }), reach };
  if (pompeii) {
    let other: HorizonDraw | undefined;
    twins.set(draw, { detailed: lifelike, other: () => {
      if (!other) {
        other = { ...draw, structures: finishSteps(buildPompeiiHorizonStructuresInSteps(map, pompeii, sampleH, roadJoin, !lifelike)) };
        twins.set(other, { detailed: !lifelike, other: () => draw });
      }
      return other;
    } });
  }
  if (hz === map.horizon) horizonCache.set(map, draw);
  return draw;
}

/** The ground of a horizon in terrainGroundLayout, with the heights it stands at. */
function* horizonGround(map: CityMap, hz: MapHorizon): WorkSteps<{ surface: Float32Array; heights: Float32Array; maxH: number }> {
  const { cols, rows, bounds, biomes } = hz;
  const heights = hz.heights.slice();
  const [x0, x1, z0, z1] = bounds;
  const [ml, mr, mn, mf] = map.bounds;
  const dx = (x1 - x0) / (cols - 1), dz = (z1 - z0) / (rows - 1);
  const hasFeatures = !!hz.features;

  let maxH = 1;
  for (let i = 0; i < heights.length; i++) if (heights[i]! > maxH) maxH = heights[i]!;

  // Join the regional survey to the detailed city before computing normals. Sample
  // once per post, not once for every triangle that shares it.
  if (map.hasTerrain) {
    for (let r = 0; r < rows; r++) {
      if (r % 4 === 0) yield;
      const z = z0 + r * dz, cz = Math.max(mn, Math.min(mf, z));
      for (let c = 0; c < cols; c++) {
        const x = x0 + c * dx, cx = Math.max(ml, Math.min(mr, x));
        const distance = Math.hypot(x - cx, z - cz);
        if (distance >= 90) continue;
        const t = distance / 90, blend = t * t * (3 - 2 * t);
        const h = map.groundOffset(cx, cz) - (distance < 2 ? .15 : 0);
        const i = r * cols + c;
        // Keep coarse triangles below the Forum terrace. Lower only posts whose entire
        // triangle fan sits on the detailed map, preserving the join at the city edge.
        const interior = x - dx >= ml && x + dx <= mr && z - dz >= mn && z + dz <= mf;
        heights[i] = interior && map.city === "pompeii" ? Math.min(0, h) : interior && map.city === "rome" ? lowestRound(map, x, z, dx, dz) : h + (heights[i]! - h) * blend;
      }
    }
  }

  // Level the ground before the final two rows. A coastal survey meets
  // its plain at sea level, even when the city uses a different datum.
  const sea = biomes.indexOf(1);
  const level = sea < 0 ? 0 : heights[sea]!;
  const weights = new Float32Array(heights.length);
  for (let r = 0; r < rows; r++) {
    if (r % 4 === 0) yield;
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const weight = surveyWeight(bounds, x0 + c * dx, z0 + r * dz);
      weights[i] = weight;
      heights[i] = level + (heights[i]! - level) * weight;
    }
  }

  // Smooth unit normals via central finite differences.
  const normals = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    if (r % 4 === 0) yield;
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

  // Precompute per-grid-vertex colours and surface codes, feathering into the city's land colour at map.bounds.
  const landColor = groundPalette(map.city).land.color;
  const spec = terrainColorSpec(map, landColor);
  const landSurface = surfaceOf(groundPalette(map.city).land.surface);
  const colors = new Float32Array(cols * rows * 4);
  for (let r = 0; r < rows; r++) {
    if (r % 4 === 0) yield;
    const z = z0 + r * dz;
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * dx;
      const idx = r * cols + c;
      const ny = normals[idx * 3 + 1]!;
      const seaNear = (c > 0 && biomes[idx - 1] === 1)
        || (c + 1 < cols && biomes[idx + 1] === 1)
        || (r > 0 && biomes[idx - cols] === 1)
        || (r + 1 < rows && biomes[idx + cols] === 1);
      // River cells mark the carved bed. Its precise banks are drawn separately.
      const biome = hz.river && biomes[idx] === 2 ? 0 : biomes[idx]!;
      const styled = horizonStyleAt(x, z, heights[idx]!, maxH, ny, biome, seaNear, hasFeatures);
      const ex = x < ml ? ml - x : x > mr ? x - mr : 0;
      const ez = z < mn ? mn - z : z > mf ? z - mf : 0;
      const edgeDist = Math.hypot(ex, ez);
      let color = styled.color;
      // Ground shader uses a flat surface code per triangle; keep all non-water land on landSurface so coarse
      // horizon quads never split diagonally into sawtooth teeth around the city or across fields.
      let surface = biome === 1 || biome === 2 ? styled.surface : landSurface;
      const edgeFade = hasFeatures ? 36 : 120;
      if (biomes[idx] !== 1 && biomes[idx] !== 2 && edgeDist < edgeFade) {
        const t = edgeDist / edgeFade;
        const blend = t * t * (3 - 2 * t);
        const local = vertexTerrainColor(heights[idx]!, [normals[idx * 3]!, ny, normals[idx * 3 + 2]!], spec, landColor);
        color = mix(local, styled.color, blend);
      }
      const weight = weights[idx]!;
      if (weight < 1) {
        // Fade open sea into coastal blue mist rather than olive-grey land haze so no grey sea-edge band appears.
        color = mix(biomes[idx] === 1 ? SEA_HORIZON : HAZE, color, weight);
        if (surface === Surface.water) surface = waterSurface(weight);
        else if (weight < .2) surface = Surface.grass;
      }
      const o = idx * 4;
      colors[o] = color[0];
      colors[o + 1] = color[1];
      colors[o + 2] = color[2];
      colors[o + 3] = surface;
    }
  }

  // The perimeter already has one colour, normal and height. Extend
  // that neutral plane only, with no land cover sampled outside the grid.
  const vertices = new Float32Array((rows + 1) * (cols + 1) * 6 * terrainGroundFloats);
  let at = 0;
  const push = (c: number, r: number): void => {
    const col = Math.min(cols - 1, Math.max(0, c)), row = Math.min(rows - 1, Math.max(0, r));
    const idx = row * cols + col;
    const co = idx * 4, no = idx * 3;
    vertices[at++] = x0 + col * dx + (c - col) * LIMIT;
    vertices[at++] = GROUND_Y + heights[idx]!;
    vertices[at++] = z0 + row * dz + (r - row) * LIMIT;
    vertices[at++] = colors[co]!;
    vertices[at++] = colors[co + 1]!;
    vertices[at++] = colors[co + 2]!;
    vertices[at++] = colors[co + 3]!;
    vertices[at++] = normals[no]!;
    vertices[at++] = normals[no + 1]!;
    vertices[at++] = normals[no + 2]!;
  };

  for (let r = 0; r < rows - 1; r++) {
    if (r % 4 === 0) yield;
    for (let c = 0; c < cols - 1; c++) {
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

  for (let r = -1; r < rows; r++) {
    for (let c = -1; c < cols; c++) {
      if (r >= 0 && r < rows - 1 && c >= 0 && c < cols - 1) continue;
      push(c, r); push(c, r + 1); push(c + 1, r + 1);
      push(c, r); push(c + 1, r + 1); push(c + 1, r);
    }
  }
  yield;
  const water = yield* riverVertices(hz, vertices, biomes.includes(2) ? RIVER : groundPalette(map.city).water.color);
  const surface = water.length ? new Float32Array(at + water.length) : vertices;
  if (water.length) {
    surface.set(vertices);
    surface.set(water, at);
  }
  yield;
  lastCornerFirst(surface);
  return { surface, heights, maxH };
}
