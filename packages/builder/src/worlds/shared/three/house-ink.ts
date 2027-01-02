// The houses' measured colours in half the memory, for phones: two bytes a spot of the ground with the number of its
// house's colour, and the colours of the city, each exactly as measured, in a few more rows below. Number 0 is the ground
// between the houses.
import { DataTexture, NearestFilter, RGFormat, UnsignedByteType } from "three";
import { finishSteps, type WorkSteps } from "../../core/index.ts";
import type { HouseColorSpec } from "./scene-frame.ts";

/** The different colours of a table, 0xbbggrr, and which of them each house takes. Counts from 1; 0 is a house without. */
export function houseInks(rgb: Uint8Array): { inks: number[]; own: Uint16Array } {
  const own = new Uint16Array(Math.floor(rgb.length / 3)), inks = [0], known = new Map([[0, 0]]);
  for (let i = 0; i < own.length; i++) {
    const colour = rgb[i * 3]! | rgb[i * 3 + 1]! << 8 | rgb[i * 3 + 2]! << 16;
    let ink = known.get(colour);
    if (ink === undefined) known.set(colour, ink = inks.push(colour) - 1);
    own[i] = ink;
  }
  return { inks, own };
}

/** Fills the spots whose middle lies in a ring with one number. The ring counts in spots. */
export function fillRing(out: Uint16Array, size: number, ring: readonly (readonly [number, number])[], ink: number): void {
  let top = Infinity, end = -Infinity;
  for (const [, z] of ring) { top = Math.min(top, z); end = Math.max(end, z); }
  const cuts: number[] = [];
  for (let row = Math.max(0, Math.ceil(top - .5)); row < Math.min(size, end - .5); row++) {
    cuts.length = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[i]!, [bx, bz] = ring[j]!, z = row + .5;
      if (az > z !== bz > z) cuts.push(ax + (z - az) / (bz - az) * (bx - ax));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const from = Math.max(0, Math.ceil(cuts[i]! - .5)), to = Math.min(size, Math.ceil(cuts[i + 1]! - .5));
      if (to > from) out.fill(ink, row * size + from, row * size + to);
    }
  }
}

/** The map of a city: `polygons` in the order they are laid, a later one over an earlier one. */
export function houseInkMap(bounds: HouseColorSpec["bounds"], polygons: ReturnType<HouseColorSpec["polygons"]>, rgb: Uint8Array, size: number): DataTexture {
  return finishSteps(houseInkMapSteps(bounds, polygons, rgb, size));
}

export function* houseInkMapSteps(bounds: HouseColorSpec["bounds"], polygons: ReturnType<HouseColorSpec["polygons"]>, rgb: Uint8Array, size: number): WorkSteps<DataTexture> {
  const { inks, own } = houseInks(rgb), height = size + Math.ceil(inks.length * 2 / size), data = new Uint16Array(size * height), [minX, maxX, minZ, maxZ] = bounds;
  const sx = size / Math.max(1e-3, maxX - minX), sz = size / Math.max(1e-3, maxZ - minZ);
  for (const { index, rings: [ring] } of polygons) {
    if (own[index] && ring && ring.length > 2) {
      fillRing(data, size, ring.map(([x, z]) => [(x - minX) * sx, (z - minZ) * sz] as const), own[index]);
    }
    yield;
  }
  // Two spots a colour: red and green, then blue.
  inks.forEach((colour, ink) => data.set([colour & 0xffff, colour >> 16], size * size + ink * 2));
  const texture = new DataTexture(new Uint8Array(data.buffer), size, height, RGFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}
