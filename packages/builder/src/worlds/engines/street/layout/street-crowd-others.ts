// Room for the people a crowd meets: named agents, and those who stay on a square or wait at a stop. The lanes of a
// walk bend round them over several steps and draw together beside them; they themselves keep their places.
import type { WalkPolyline } from "./street-crowd-index.ts";
import { METRE, ROOM_STRIDE, type WalkRoom } from "./street-crowd-room.ts";

export interface Standing { readonly x: number; readonly y?: number | undefined; readonly z: number }
/** How far a walker keeps away, and from how far ahead a lane bends; how far over the edge people step where there is no room. */
const WAY = .68 * METRE, AHEAD = 7 * METRE, SPILL = .3 * METRE, FLOOR = 1, COARSE = 4;

/** Those met along a walk: how far along it, how far across, and how much each counts, in turn. */
export type Met = Float64Array;
/** Finds everyone met along a walk. */
export type Others = (walk: WalkPolyline, room: WalkRoom) => Met | undefined;

function squared(nodes: Float32Array, i: number, x: number, z: number): number {
  const dx = x - nodes[i * ROOM_STRIDE]!, dz = z - nodes[i * ROOM_STRIDE + 2]!;
  return dx * dx + dz * dz;
}
/** The nearest node to (x, z) among every `step`th one of a stretch and `at`. Every walk asks this of everyone near it in every picture, so it makes nothing. */
function nearest(nodes: Float32Array, x: number, z: number, at: number, from: number, to: number, step: number): number {
  let best = squared(nodes, at, x, z);
  for (let i = from; i <= to; i += step) {
    const far = squared(nodes, i, x, z);
    if (far < best) { best = far; at = i; }
  }
  return at;
}

export function othersAlong(others: readonly Standing[]): Others | undefined {
  if (!others.length) return undefined;
  const sorted = [...others].sort((a, b) => a.x - b.x);
  return (walk, room) => {
    const { nodes, count, step } = room, from = walk.minX - AHEAD, to = walk.maxX + AHEAD, top = walk.minZ - AHEAD, bottom = walk.maxZ + AHEAD;
    let low = 0, high = sorted.length, met: number[] | undefined;
    while (low < high) { const mid = (low + high) >> 1; if (sorted[mid]!.x < from) low = mid + 1; else high = mid; }
    for (; low < sorted.length && sorted[low]!.x <= to; low++) {
      const { x, y, z } = sorted[low]!;
      if (z < top || z > bottom) continue;
      const coarse = nearest(nodes, x, z, 0, 0, count - 1, COARSE);
      const at = nearest(nodes, x, z, coarse, Math.max(0, coarse - COARSE), Math.min(count - 1, coarse + COARSE), 1);
      const p = at * ROOM_STRIDE, nx = nodes[p + 3]!, nz = nodes[p + 4]!, dx = x - nodes[p]!, dz = z - nodes[p + 2]!;
      const across = dx * nx + dz * nz, along = dx * nz - dz * nx;
      // Whoever comes up a stair counts more and more.
      const level = y === undefined ? 1 : 1 - Math.abs(y - nodes[p + 1]!) / FLOOR;
      if (level <= 0 || Math.abs(along) > AHEAD) continue;
      if (across < nodes[p + 5]! - WAY || across > nodes[p + 6]! + WAY) continue;
      (met ??= []).push(at * step + along, across, level);
    }
    return met && Float64Array.from(met);
  };
}

/** Where someone `across` a walk whose way is free from `low` to `high` goes, past everyone met; `home` is their own line, which settles on which side they pass. */
export function pass(met: Met, s: number, across: number, home: number, low: number, high: number): number {
  let from = low, to = high, left = low, right = high;
  for (let i = 0; i < met.length; i += 3) {
    const ahead = Math.abs(met[i]! - s);
    if (ahead >= AHEAD) continue;
    const c = met[i + 1]!, t = 1 - ahead / AHEAD, near = t * t * (3 - 2 * t) * met[i + 2]!, under = c - WAY - low, over = high - c - WAY;
    const up = under < -SPILL || over < -SPILL ? over > under : home > c;
    if (up) {
      left = Math.max(left, Math.min(high + SPILL, c + WAY) * near + low * (1 - near));
      if (home > c) from = Math.max(from, low + (c - low) * near);
    } else {
      right = Math.min(right, Math.max(low - SPILL, c - WAY) * near + high * (1 - near));
      if (home <= c) to = Math.min(to, high - (high - c) * near);
    }
  }
  if (left === low && right === high) return across;
  if (left > low) right = Math.max(right, Math.min(high + SPILL, left + SPILL * 2));
  else left = Math.min(left, Math.max(low - SPILL, right - SPILL * 2));
  if (left > right) left = right = (left + right) / 2;
  const share = to > from ? (across - from) / (to - from) : .5;
  return left + (right - left) * (share < 0 ? 0 : share > 1 ? 1 : share);
}
