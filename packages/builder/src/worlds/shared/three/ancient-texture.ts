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

function tileNoise(x: number, y: number, step: number): number {
  const i = Math.floor(x / step), j = Math.floor(y / step), cells = SIZE / step;
  const u = x / step - i, v = y / step - j;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const row = (k: number): number => hash2(i, k) * (1 - su) + hash2((i + 1) % cells, k) * su;
  return row(j) * (1 - sv) + row((j + 1) % cells) * sv;
}

export function ancientTexture(): DataTexture {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const grit = hash2(x, y);
      const fleck = tileNoise(x, y, 4);
      const mid = tileNoise(x, y, 16);
      const broad = tileNoise(x, y, 32);
      const fine = tileNoise(x, y, 8);

      // 32 horizontal courses (8 px each) x 8 long stretchers (32 px each) matching flat Roman facing bricks.
      // Alternating half-bond with slight per-course shift to avoid mechanical vertical stacking.
      const row = y >> 3;
      const shift = ((row & 1) * 16 + Math.floor(hash2(row, 19) * 5)) % SIZE;
      const across = (x + shift) % SIZE;
      const dx = (across % 32) + 0.5;
      const dy = (y % 8) + 0.5;
      // Roman pozzolana-lime bed joints are thicker (~25-35% of course height) than vertical head joints.
      const bedDist = Math.min(dy, 8 - dy) * 0.85;
      const headDist = Math.min(dx, 32 - dx) * 1.15;
      const edge = Math.min(bedDist, headDist) + 0.48 * (fleck - 0.5) + 0.28 * (grit - 0.5);
      const brickId = hash2(across >> 5, row + 41);
      // Occasional darker over-fired kiln brick (~15% of stretchers).
      const kiln = brickId > 0.85 ? 0.76 : 0.86 + 0.28 * brickId;

      const aggregate = 0.62 * grit + 0.38 * fleck;
      const mottle = 0.50 * broad + 0.30 * mid + 0.20 * fine;
      const brickTone = Math.max(0, Math.min(1, kiln * (0.88 + 0.16 * fleck + 0.08 * grit) + (dy === 6.5 ? 0.08 : 0)));
      const mortar = Math.max(0, Math.min(1, 1.35 - edge));

      pixels[i++] = Math.round(255 * aggregate);
      pixels[i++] = Math.round(255 * mottle);
      pixels[i++] = Math.round(255 * brickTone);
      pixels[i++] = Math.round(255 * mortar);
    }
  }
  const tile = new DataTexture(pixels, SIZE, SIZE);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
