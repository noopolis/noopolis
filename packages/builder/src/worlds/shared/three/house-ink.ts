// The houses' measured colours in a fifth of the memory, for phones: one byte a spot of the ground with the number of its
// house's colour, and the 255 colours of the city in one more row below. Number 0 is the ground between the houses.
import { DataTexture, NearestFilter, RedFormat, UnsignedByteType } from "three";
import type { HouseColorSpec } from "./scene-frame.ts";

const INKS = 255;

/** The colours that stand for all of a table's (median cut), and which of them each house takes. Counts from 1; 0 is a house without. */
export function houseInks(rgb: Uint8Array): { inks: Uint8Array; own: Uint8Array } {
  const own = new Uint8Array(Math.floor(rgb.length / 3)), inks = new Uint8Array((INKS + 1) * 3);
  const known = Array.from(own, (_, i) => i).filter((i) => rgb[i * 3]! | rgb[i * 3 + 1]! | rgb[i * 3 + 2]!);
  const boxOf = (houses: number[]) => {
    let part = 0, wide = 0;
    for (let k = 0; k < 3; k++) {
      let low = 255, high = 0;
      for (const i of houses) { const v = rgb[i * 3 + k]!; low = Math.min(low, v); high = Math.max(high, v); }
      if (high - low > wide) { wide = high - low; part = k; }
    }
    return { houses, part, wide };
  };
  const boxes = known.length ? [boxOf(known)] : [];
  while (boxes.length < INKS) {
    const widest = boxes.reduce((best, box, i) => box.wide > (boxes[best]?.wide ?? 0) ? i : best, 0), box = boxes[widest];
    if (!box?.wide) break;
    const { houses, part } = box, sorted = houses.sort((a, b) => rgb[a * 3 + part]! - rgb[b * 3 + part]!);
    let cut = sorted.length >> 1;
    while (cut > 1 && rgb[sorted[cut]! * 3 + part] === rgb[sorted[cut - 1]! * 3 + part]) cut--;
    while (cut < sorted.length - 1 && rgb[sorted[cut]! * 3 + part] === rgb[sorted[cut - 1]! * 3 + part]) cut++;
    boxes.splice(widest, 1, boxOf(sorted.slice(0, cut)), boxOf(sorted.slice(cut)));
  }
  boxes.forEach(({ houses }, n) => {
    for (let k = 0; k < 3; k++) inks[(n + 1) * 3 + k] = Math.round(houses.reduce((sum, i) => sum + rgb[i * 3 + k]!, 0) / houses.length);
    for (const i of houses) own[i] = n + 1;
  });
  return { inks, own };
}

/** Fills the spots whose middle lies in a ring with one number. The ring counts in spots. */
export function fillRing(out: Uint8Array, size: number, ring: readonly (readonly [number, number])[], ink: number): void {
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
  const { inks, own } = houseInks(rgb), data = new Uint8Array(size * (size + 1)), [minX, maxX, minZ, maxZ] = bounds;
  const sx = size / Math.max(1e-3, maxX - minX), sz = size / Math.max(1e-3, maxZ - minZ);
  for (const { index, rings: [ring] } of polygons) if (own[index] && ring && ring.length > 2)
    fillRing(data, size, ring.map(([x, z]) => [(x - minX) * sx, (z - minZ) * sz] as const), own[index]);
  data.set(inks, size * size);
  const texture = new DataTexture(data, size, size + 1, RedFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
