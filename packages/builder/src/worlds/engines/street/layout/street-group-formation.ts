// Pure layout offsets so linked group walkers move side by side (couples), in a tight
// cluster (families/friends), or in a 2-to-3 abreast herd trailing behind a flagged guide (tours).
import { liveNoise } from "../../../core/index.ts";

export interface GroupWalkerPose {
  id: string;
  at?: number[] | undefined;
  heading?: number | undefined;
  moving?: boolean | undefined;
  child?: boolean | undefined;
  group?: string | undefined;
  guide?: boolean | undefined;
  groupSize?: number | undefined;
  stage?: string | undefined;
  surface?: string | undefined;
}

export interface GroupCorridorBounds {
  readonly cx: number;
  readonly cz: number;
  readonly nx: number;
  readonly nz: number;
  readonly halfWidth: number;
  readonly along?: readonly [min: number, max: number];
}

export type GroupCorridorLookup = (x: number, z: number) => GroupCorridorBounds | undefined;

const MAX_COHESION_RADIUS = 32;

function surfaceHalfWidth(surface: string | undefined): number | undefined {
  if (surface === "bridge") return 0.1;
  if (surface === "sidewalk") return 0.28;
  if (surface === "footpath" || surface === "alley") return 0.22;
  if (surface === "shared-street") return 0.36;
  if (surface === "pavement" || surface === "courtyard") return 0.85;
  return undefined;
}

function memberRank(pose: GroupWalkerPose): number {
  const dot = pose.id.indexOf(".");
  if (dot > 0) {
    const num = Number(pose.id.slice(dot + 1));
    if (Number.isFinite(num)) return num;
  }
  return Number.MAX_SAFE_INTEGER;
}

function compareGroupMembers(a: GroupWalkerPose, b: GroupWalkerPose): number {
  const guideDiff = Number(Boolean(b.guide)) - Number(Boolean(a.guide));
  if (guideDiff) return guideDiff;
  const childDiff = Number(Boolean(a.child)) - Number(Boolean(b.child));
  if (childDiff) return childDiff;
  const rankDiff = memberRank(a) - memberRank(b);
  if (rankDiff) return rankDiff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Local (along, side) offset in model metres for member `index` of a `size`-member linked group. */
export function groupFormationOffset(
  index: number,
  size: number,
  isTour: boolean,
  id: string,
): readonly [along: number, side: number] {
  if (size <= 1) return [0, 0];
  if (isTour || size >= 7) {
    if (index === 0) return [0.55, 0];
    const k = index - 1;
    const cols = size >= 14 ? 3 : 2;
    const row = Math.floor(k / cols);
    const col = k % cols;
    const jitterSide = (liveNoise(id, "gs") - 0.5) * 0.16;
    const jitterAlong = (liveNoise(id, "ga") - 0.5) * 0.16;
    const side = (col - (cols - 1) / 2) * 0.44 + jitterSide;
    const along = -0.55 - row * 0.56 + jitterAlong;
    return [along, side];
  }
  if (size === 2) {
    return index === 0 ? [0.03, -0.34] : [-0.03, 0.34];
  }
  const row = Math.floor(index / 2);
  const col = index % 2;
  const jitterSide = (liveNoise(id, "gs") - 0.5) * 0.12;
  const jitterAlong = (liveNoise(id, "ga") - 0.5) * 0.12;
  const side = (col === 0 ? -0.34 : 0.34) + jitterSide;
  const along = -row * 0.52 + jitterAlong;
  return [along, side];
}

/**
 * Applies side-by-side / cluster / guided-tour formations to moving outdoor walkers sharing a
 * `group` id, keeping every member inside the walkable corridor surface in both directions.
 */
export function applyGroupFormations<T extends GroupWalkerPose>(
  walkers: readonly T[],
  scale: number,
  corridorAt?: GroupCorridorLookup,
  groundAt?: (x: number, z: number) => number,
): T[] {
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < walkers.length; i++) {
    const w = walkers[i]!;
    if (!w.group || !w.moving || w.stage === "waiting" || !w.at || w.at.length < 3) continue;
    let list = buckets.get(w.group);
    if (!list) buckets.set(w.group, (list = []));
    list.push(i);
  }
  if (!buckets.size) return [...walkers];

  const out = [...walkers];
  const maxSpread = MAX_COHESION_RADIUS * Math.max(0.25, scale);

  for (const indices of buckets.values()) {
    if (indices.length < 2) continue;
    const sorted = [...indices].sort((a, b) => compareGroupMembers(walkers[a]!, walkers[b]!));
    const leaderIdx = sorted[0]!;
    const leader = walkers[leaderIdx]!;
    const anchor = leader.at!;
    const ax = anchor[0] ?? 0, ay = anchor[1] ?? 0, az = anchor[2] ?? 0;
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az)) continue;

    // Only apply tight formation to members currently walking together within cohesion range.
    const cohesive: number[] = [];
    for (const idx of sorted) {
      const at = walkers[idx]!.at!;
      const dx = (at[0] ?? 0) - ax, dz = (at[2] ?? 0) - az;
      if (Number.isFinite(dx) && Number.isFinite(dz) && Math.hypot(dx, dz) <= maxSpread) {
        cohesive.push(idx);
      }
    }
    if (cohesive.length < 2) continue;

    const heading = typeof leader.heading === "number" && Number.isFinite(leader.heading) ? leader.heading : 0;
    const fx = Math.cos(heading), fz = Math.sin(heading);
    const rx = -fz, rz = fx;
    const isTour = Boolean(leader.guide) || cohesive.length >= 7;
    const rawOffsets = cohesive.map((idx, rank) => groupFormationOffset(rank, cohesive.length, isTour, walkers[idx]!.id));

    let rawMin = Infinity, rawMax = -Infinity;
    for (const [, s] of rawOffsets) {
      const scaled = s * scale;
      if (scaled < rawMin) rawMin = scaled;
      if (scaled > rawMax) rawMax = scaled;
    }
    const rawHalf = (rawMax - rawMin) / 2;
    const rawMid = (rawMin + rawMax) / 2;
    const bounds = corridorAt?.(ax, az);

    if (bounds) {
      const hw = bounds.halfWidth;
      const align = bounds.nx * rx + bounds.nz * rz >= 0 ? 1 : -1;
      const cnx = bounds.nx * align, cnz = bounds.nz * align;
      const tx = cnz, tz = -cnx;
      const leaderLat = (ax - bounds.cx) * cnx + (az - bounds.cz) * cnz;
      const compress = rawHalf > hw && rawHalf > 1e-6 ? hw / rawHalf : 1;
      const spanHalf = rawHalf * compress;
      const maxCenter = Math.max(0, hw - spanHalf);
      const centerLat = Math.max(-maxCenter, Math.min(maxCenter, leaderLat));

      for (let rank = 0; rank < cohesive.length; rank++) {
        const idx = cohesive[rank]!;
        const pose = walkers[idx]!;
        const [along, rawSide] = rawOffsets[rank]!;
        const memberLat = centerLat + (rawSide * scale - rawMid) * compress;
        const shift = along * scale;
        const distance = bounds.along
          ? Math.max(bounds.along[0], Math.min(bounds.along[1], shift * align)) * align
          : shift;
        const x = bounds.cx + cnx * memberLat + tx * distance;
        const z = bounds.cz + cnz * memberLat + tz * distance;
        const y = groundAt ? groundAt(x, z) : (pose.at?.[1] ?? ay);
        out[idx] = {
          ...pose,
          at: [x, y, z],
          heading,
          groupSize: cohesive.length,
          ...(isTour && rank === 0 ? { guide: true } : {}),
        };
      }
      continue;
    }

    const fallbackHw = surfaceHalfWidth(leader.surface);
    const compress = fallbackHw !== undefined && rawHalf > fallbackHw && rawHalf > 1e-6 ? fallbackHw / rawHalf : 1;
    for (let rank = 0; rank < cohesive.length; rank++) {
      const idx = cohesive[rank]!;
      const pose = walkers[idx]!;
      const [along, rawSide] = rawOffsets[rank]!;
      const side = (rawSide * scale - rawMid) * compress;
      const x = ax + fx * along * scale + rx * side;
      const z = az + fz * along * scale + rz * side;
      const y = groundAt ? groundAt(x, z) : (pose.at?.[1] ?? ay);
      out[idx] = {
        ...pose,
        at: [x, y, z],
        heading,
        groupSize: cohesive.length,
        ...(isTour && rank === 0 ? { guide: true } : {}),
      };
    }
  }
  return out;
}
