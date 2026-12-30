// Whether a bus or tram fits among the bodies around it, and how far it is behind the one ahead.
import { boxOverlap } from "./street-box-overlap.ts";
import type { GridBody } from "./street-car-following.ts";

const SWEEP = [.2, .4, .5, .6, .8] as const;

export const gapBetween = (x: number, z: number, c: number, s: number, long: number, wide: number, o: GridBody, side: number): number => {
  const dx = o.x - x, dz = o.z - z, along = dx * c + dz * s;
  if (along <= 0) return Infinity;
  const across = Math.abs(-dx * s + dz * c);
  if (across > wide + o.long + o.wide + side) return Infinity;
  const cos = Math.abs(c * o.cos + s * o.sin), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  if (across > wide + o.long * sin + o.wide * cos + side) return Infinity;
  return along - long - o.long * cos - o.wide * sin;
};

export const hitsBodies = (
  bodies: readonly GridBody[], atRoad: number, x: number, z: number, c: number, s: number, long: number, wide: number,
  pad: number, sx?: number, sz?: number, sc?: number, ss?: number, movePad = pad,
): boolean => {
  for (let i = 0; i < bodies.length; i++) {
    const o = bodies[i]!;
    if (o.hidden) continue;
    const moved = o.turn === -2 && o.at === atRoad && (o.prevX !== o.x || o.prevZ !== o.z);
    if (boxOverlap(x, z, c, s, long, wide, o.x, o.z, o.cos, o.sin, o.long, o.wide, pad) > 0) return true;
    if (sx !== undefined || moved) {
      const sp = moved ? movePad : Math.max(pad, movePad * .7);
      const ax0 = sx ?? x, az0 = sz ?? z, ac0 = sc ?? c, as0 = ss ?? s;
      const flipSelf = ac0 * c + as0 * s < 0 ? -1 : 1, asc = ac0 * flipSelf, ass = as0 * flipSelf;
      const flipOther = moved && o.prevCos * o.cos + o.prevSin * o.sin < 0 ? -1 : 1;
      const opc = o.prevCos * flipOther, ops = o.prevSin * flipOther;
      if (moved && sx === undefined && boxOverlap(x, z, c, s, long, wide, o.prevX, o.prevZ, opc, ops, o.long, o.wide, pad) > 0) return true;
      for (let k = 0; k < SWEEP.length; k++) {
        const f = SWEEP[k]!, ax = ax0 + (x - ax0) * f, az = az0 + (z - az0) * f, ac = asc + (c - asc) * f, as = ass + (s - ass) * f, n = Math.hypot(ac, as) || 1;
        const ox = moved ? o.prevX + (o.x - o.prevX) * f : o.x, oz = moved ? o.prevZ + (o.z - o.prevZ) * f : o.z;
        const oc = moved ? opc + (o.cos - opc) * f : o.cos, os = moved ? ops + (o.sin - ops) * f : o.sin, on = Math.hypot(oc, os) || 1;
        if (boxOverlap(ax, az, ac / n, as / n, long, wide, ox, oz, oc / on, os / on, o.long, o.wide, sp) > 0) return true;
      }
    }
  }
  return false;
};
