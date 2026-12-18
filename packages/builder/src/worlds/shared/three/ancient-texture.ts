// Procedural 256x256 mipmapped material tile for ancient Mediterranean masonry and paving (Imperial Rome AD 320
// and Classical Athens c. 400 BC). Built once per renderer on first ancient-city frame and disposed with it.
// Channels are linear data, not sRGB:
//   R: fine mineral aggregate (limestone grit, volcanic tuff/basalt grain, compacted gravel pebbles)
//   G: multi-octave trowel plaster mottling, moisture staining and earth variation
//   B: fired Roman opus latericium brick tone (32 shallow courses x 8 long stretchers -> ~4.5 cm brick, ~33 cm face
//      when tiled at 1.10 x 0.96 city units [2.64 x 2.30 m], per Ostia/Constantinian brick module ranges)
//   A: recessed pozzolana-lime mortar mask for the brick courses (~2.5 cm bed joint, organic chipped edge)
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";

const SIZE = 256;

function hash2(x: number, y: number): number {
  let n = Math.imul(x, 0x9e3779b9) ^ Math.imul(y, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  return ((n ^ (n >>> 15)) & 65535) / 65535;
}

function noiseGrid(step: number): Float64Array {
  const cells = SIZE / step, grid = new Float64Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) grid[j * cells + i] = hash2(i, j);
  return grid;
}

function sampleGrid(grid: Float64Array, x: number, step: number, cells: number, r0: number, r1: number, sv: number): number {
  const i = Math.floor(x / step), u = x / step - i, su = u * u * (3 - 2 * u);
  const i1 = (i + 1) % cells;
  const a = grid[r0 + i]! * (1 - su) + grid[r0 + i1]! * su;
  const b = grid[r1 + i]! * (1 - su) + grid[r1 + i1]! * su;
  return a * (1 - sv) + b * sv;
}

let cachedPixels: Uint8Array | null = null;

function ancientPixels(): Uint8Array {
  if (cachedPixels) return cachedPixels;
  const g4 = noiseGrid(4), g8 = noiseGrid(8), g16 = noiseGrid(16), g32 = noiseGrid(32);
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0, i = 0; y < SIZE; y++) {
    const j4 = y >> 2, v4 = y / 4 - j4, sv4 = v4 * v4 * (3 - 2 * v4), r4a = j4 * 64, r4b = ((j4 + 1) & 63) * 64;
    const j8 = y >> 3, v8 = y / 8 - j8, sv8 = v8 * v8 * (3 - 2 * v8), r8a = j8 * 32, r8b = ((j8 + 1) & 31) * 32;
    const j16 = y >> 4, v16 = y / 16 - j16, sv16 = v16 * v16 * (3 - 2 * v16), r16a = j16 * 16, r16b = ((j16 + 1) & 15) * 16;
    const j32 = y >> 5, v32 = y / 32 - j32, sv32 = v32 * v32 * (3 - 2 * v32), r32a = j32 * 8, r32b = ((j32 + 1) & 7) * 8;
    // 32 horizontal courses (8 px each) x 8 long stretchers (32 px each) matching flat Roman facing bricks.
    // Alternating half-bond with slight per-course shift to avoid mechanical vertical stacking.
    const row = y >> 3;
    const shift = ((row & 1) * 16 + Math.floor(hash2(row, 19) * 5)) % SIZE;
    const dy = (y % 8) + 0.5;
    // Roman pozzolana-lime bed joints are thicker (~25-35% of course height) than vertical head joints.
    const bedDist = Math.min(dy, 8 - dy) * 0.85;
    const highlight = dy === 6.5 ? 0.08 : 0;
    for (let x = 0; x < SIZE; x++) {
      const grit = hash2(x, y);
      const fleck = sampleGrid(g4, x, 4, 64, r4a, r4b, sv4);
      const mid = sampleGrid(g16, x, 16, 16, r16a, r16b, sv16);
      const broad = sampleGrid(g32, x, 32, 8, r32a, r32b, sv32);
      const fine = sampleGrid(g8, x, 8, 32, r8a, r8b, sv8);

      const across = (x + shift) % SIZE;
      const dx = (across % 32) + 0.5;
      const headDist = Math.min(dx, 32 - dx) * 1.15;
      const edge = Math.min(bedDist, headDist) + 0.48 * (fleck - 0.5) + 0.28 * (grit - 0.5);
      const brickId = hash2(across >> 5, row + 41);
      // Occasional darker over-fired kiln brick (~15% of stretchers).
      const kiln = brickId > 0.85 ? 0.76 : 0.86 + 0.28 * brickId;

      const aggregate = 0.62 * grit + 0.38 * fleck;
      const mottle = 0.50 * broad + 0.30 * mid + 0.20 * fine;
      const brickTone = Math.max(0, Math.min(1, kiln * (0.88 + 0.16 * fleck + 0.08 * grit) + highlight));
      const mortar = Math.max(0, Math.min(1, 1.35 - edge));

      pixels[i++] = Math.round(255 * aggregate);
      pixels[i++] = Math.round(255 * mottle);
      pixels[i++] = Math.round(255 * brickTone);
      pixels[i++] = Math.round(255 * mortar);
    }
  }
  return (cachedPixels = pixels);
}

export function ancientTexture(): DataTexture {
  const tile = new DataTexture(ancientPixels(), SIZE, SIZE);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
