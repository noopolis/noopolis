// One repeating material tile, generated once per renderer. R is aggregate, G is mottling,
// B is fired clay and A is the recessed mortar mask. All four channels are data, not sRGB.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";

const size = 256;
function grain(x: number, y: number): number {
  let n = Math.imul(x, 0x9e3779b9) ^ Math.imul(y, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  return ((n ^ (n >>> 15)) & 65535) / 65535;
}

function noise(x: number, y: number, step: number): number {
  const i = Math.floor(x / step), j = Math.floor(y / step), cells = size / step;
  const u = x / step - i, v = y / step - j;
  const row = (k: number): number => grain(i, k) * (1 - u) + grain((i + 1) % cells, k) * u;
  return row(j) * (1 - v) + row((j + 1) % cells) * v;
}

export function streetTexture(): DataTexture {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const grit = grain(x, y), fleck = noise(x, y, 4), stain = noise(x, y, 32);
    // Eight stretchers by 32 courses. A chipped top lip catches light below each bed joint.
    const row = y >> 3, across = (x + (row & 1) * 16) % size;
    const dx = across % 32 + .5, dy = y % 8 + .5;
    const edge = Math.min(dx, 32 - dx, dy, 8 - dy) + .52 * (fleck - .5) + .32 * (grit - .5);
    const clay = grain(across >> 5, row + 37);
    pixels[i++] = 255 * grit;
    pixels[i++] = 255 * (.57 * stain + .28 * noise(x, y, 16) + .15 * fleck);
    pixels[i++] = 29 + 133 * clay + 42 * fleck + 22 * grit + (dy === 6.5 ? 25 : 0);
    pixels[i++] = 255 * Math.max(0, Math.min(1, 1.12 - edge));
  }
  const tile = new DataTexture(pixels, size, size);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
