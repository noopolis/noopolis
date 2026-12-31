// Which side of a carriage door the platform lies on, for the riders who step through it and the leaves that open to it.
import { inFootprint } from "../../../shared/layout/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";

export interface PlatformSide { edge: number; depth: number; sign: 1 | -1; cover: MapCover }

/** How far a platform's edge may lie from the side of a carriage, in metres, for its door to serve it. */
export const DOOR_REACH_M = .65;

export function platformSide(platforms: readonly MapCover[], x: number, z: number, heading: number, start = .5): PlatformSide | undefined {
  const nx = -Math.sin(heading), nz = Math.cos(heading), reach = start + 5;
  const close = platforms.filter(({ box: [l,r,n,f] }) => x > l-reach && x < r+reach && z > n-reach && z < f+reach);
  if (!close.length) return undefined;
  let best: PlatformSide | undefined;
  for (const sign of [1, -1] as const) {
    let edge = -1, end = -1, cover: MapCover | undefined;
    for (let s = start; s <= start + 4; s += .05) {
      const px = x + nx*s*sign, pz = z + nz*s*sign;
      const inside = close.find(({ box: [l,r,n,f], rings }) => px >= l && px <= r && pz >= n && pz <= f && inFootprint([px,pz], rings));
      if (inside && edge < 0) { edge = s; cover = inside; }
      if (edge >= 0) { if (inside !== cover) break; end = s; }
    }
    if (cover && end-edge > .25 && (!best || edge < best.edge)) best = { edge, depth: end-edge, sign, cover };
  }
  return best;
}
