// One repeating material tile, shared by the renderers. R is aggregate, G is mottling,
// B is fired clay and A is the recessed mortar mask. All four channels are data, not sRGB.
import { finishSteps } from "../../core/index.ts";
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";

const size = 256;
function grain(x: number, y: number): number {
  let n = Math.imul(x, 0x9e3779b9) ^ Math.imul(y, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  return ((n ^ (n >>> 15)) & 65535) / 65535;
}

// The horizontal interpolation repeats for every pixel row in one cell of noise.
function noiseRows(step: number): (x: number, y: number) => number {
  const cells = size / step, rows = new Float64Array(cells * size);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const left = grain(i, j), right = grain((i + 1) % cells, j);
    for (let k = 0; k < step; k++) rows[j * size + i * step + k] = left * (1 - k / step) + right * (k / step);
  }
  return (x, y) => {
    const j = Math.floor(y / step), v = y / step - j;
    return rows[j * size + x]! * (1 - v) + rows[((j + 1) % cells) * size + x]! * v;
  };
}

let pixels: Uint8Array<ArrayBuffer> | undefined;
export function* prepareStreetTexture(): Generator<void, Uint8Array<ArrayBuffer>> {
  if (pixels) return pixels;
  const tile = new Uint8Array(size * size * 4);
  const fine = noiseRows(4), medium = noiseRows(16), coarse = noiseRows(32);
  for (let y = 0, i = 0; y < size; y++) {
    if (y && y % 16 === 0) yield;
    for (let x = 0; x < size; x++) {
      const grit = grain(x, y), fleck = fine(x, y), stain = coarse(x, y);
      // Eight stretchers by 32 courses. A chipped top lip catches light below each bed joint.
      const row = y >> 3, across = (x + (row & 1) * 16) % size;
      const dx = across % 32 + .5, dy = y % 8 + .5;
      const edge = Math.min(dx, 32 - dx, dy, 8 - dy) + .52 * (fleck - .5) + .32 * (grit - .5);
      const clay = grain(across >> 5, row + 37);
      tile[i++] = 255 * grit;
      tile[i++] = 255 * (.57 * stain + .28 * medium(x, y) + .15 * fleck);
      tile[i++] = 29 + 133 * clay + 42 * fleck + 22 * grit + (dy === 6.5 ? 25 : 0);
      tile[i++] = 255 * Math.max(0, Math.min(1, 1.12 - edge));
    }
  }
  pixels = tile;
  return tile;
}

export function streetTexture(): DataTexture {
  const tile = new DataTexture(finishSteps(prepareStreetTexture()), size, size);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
