// Seamless 256x256 mipmapped RG derivative normal map for calm canal water ripples (canal-surface.ts).
// Hardware mipmaps keep distant ripples smooth and flicker-free without runtime shader loops.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";
import { decodeSteps, finishSteps, type WorkSteps } from "../../core/index.ts";

const SIZE = 256;
const TAU = Math.PI * 2;

function tileHash(x: number, y: number, period: number): number {
  const xi = ((x % period) + period) % period;
  const yi = ((y % period) + period) % period;
  let n = Math.imul(xi + period * 13, 0x9e3779b9) ^ Math.imul(yi + period * 29, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  return ((n ^ (n >>> 15)) & 65535) / 65535;
}

function periodicNoise(u: number, v: number, period: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const wx = fx * fx * (3 - 2 * fx);
  const wy = fy * fy * (3 - 2 * fy);
  const a = tileHash(ix, iy, period);
  const b = tileHash(ix + 1, iy, period);
  const c = tileHash(ix, iy + 1, period);
  const d = tileHash(ix + 1, iy + 1, period);
  return (a * (1 - wx) + b * wx) * (1 - wy) + (c * (1 - wx) + d * wx) * wy;
}

function waveHeight(u: number, v: number): number {
  // Smooth organic multi-octave height field combining gentle periodic swells and fine cross ripples.
  const swell =
    0.26 * Math.sin(TAU * (u * 2 + v * 1) + 0.4) +
    0.22 * Math.sin(TAU * (u * 3 - v * 2) + 1.9) +
    0.16 * Math.sin(TAU * (u * 1 + v * 4) + 3.1);
  const n1 = periodicNoise(u, v, 8) - 0.5;
  const n2 = periodicNoise(u + 0.31, v + 0.17, 16) - 0.5;
  const n3 = periodicNoise(u + 0.67, v + 0.53, 32) - 0.5;
  return swell * 0.28 + n1 * 0.65 + n2 * 0.35 + n3 * 0.16;
}

let cachedPixels: Uint8Array<ArrayBuffer> | undefined;
let pendingRows: WorkSteps<Uint8Array<ArrayBuffer>> | undefined;

function* waterNormalSteps(): WorkSteps<Uint8Array<ArrayBuffer>> {
  const heights = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    for (let x = 0; x < SIZE; x++) {
      heights[y * SIZE + x] = waveHeight(x / SIZE, v);
    }
    yield;
  }
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const gain = 14.0;
  for (let y = 0; y < SIZE; y++) {
    const ym = (y + SIZE - 1) & (SIZE - 1);
    const yp = (y + 1) & (SIZE - 1);
    for (let x = 0; x < SIZE; x++) {
      const xm = (x + SIZE - 1) & (SIZE - 1);
      const xp = (x + 1) & (SIZE - 1);
      const dx = (heights[y * SIZE + xp]! - heights[y * SIZE + xm]!) * gain;
      const dz = (heights[yp * SIZE + x]! - heights[ym * SIZE + x]!) * gain;
      const h = heights[y * SIZE + x]!;
      const o = (y * SIZE + x) * 4;
      pixels[o] = Math.max(0, Math.min(255, Math.round((0.5 + 0.5 * Math.tanh(dx)) * 255)));
      pixels[o + 1] = Math.max(0, Math.min(255, Math.round((0.5 + 0.5 * Math.tanh(dz)) * 255)));
      pixels[o + 2] = Math.max(0, Math.min(255, Math.round((0.5 + 0.5 * Math.tanh(h * 1.8)) * 255)));
      pixels[o + 3] = 255;
    }
    yield;
  }
  return cachedPixels ??= pixels;
}

export function buildWaterNormalPixels(): Uint8Array<ArrayBuffer> {
  return cachedPixels ?? finishSteps(pendingRows ??= waterNormalSteps());
}

let preparing: Promise<Uint8Array<ArrayBuffer> | undefined> | undefined;

/** Build a few rows per frame while the rest of the city loads. */
export function prepareWaterNormalPixels(): Promise<Uint8Array<ArrayBuffer> | undefined> | undefined {
  if (!cachedPixels) return preparing ??= decodeSteps(pendingRows ??= waterNormalSteps(), () => !!cachedPixels).finally(() => { preparing = undefined; });
}

export function waterNormalMap(): DataTexture {
  const tex = new DataTexture(buildWaterNormalPixels(), SIZE, SIZE);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
