// A square can contain tens of thousands of candidate spots. Keep one completed
// grid per square and let the view spread its first placement across frames.
import { liveNoise, type WorkSteps } from "../../../core/index.ts";
import { pointInRing } from "./city-map-plane.ts";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";

const TAU = Math.PI * 2;
const SLOT_SPACING = 1.7;
const EDGE_MARGIN = 0.9;
const BATCH = 256;

export interface Slot { x: number; z: number; angle: number }

const slotCache = new Map<string, readonly Slot[]>();
const blockedSlotCache = new WeakMap<(x: number, z: number) => boolean, Map<string, readonly Slot[]>>();

// Gathering spots spread over the square on a jittered grid, in a seeded order: a quiet square opens the first
// few, a busy one more.
export function* squareSlotSteps(area: CrowdPlaceArea, seed: string, scale: number, blocked?: (x: number, z: number) => boolean): WorkSteps<readonly Slot[]> {
  const key = `${seed}|${area.id}|${area.x}|${area.z}|${area.halfW}|${area.halfD}|${scale}`;
  const cache = blocked
    ? blockedSlotCache.get(blocked) ?? blockedSlotCache.set(blocked, new Map()).get(blocked)!
    : slotCache;
  const cached = cache.get(key);
  if (cached) return cached;
  const spacing = SLOT_SPACING * scale, margin = EDGE_MARGIN * scale;
  const w = Math.max(0, area.halfW - margin), d = Math.max(0, area.halfD - margin);
  const cols = Math.max(1, Math.round((2 * w) / spacing));
  const rows = Math.max(1, Math.round((2 * d) / spacing));
  const slots: Slot[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r * cols + c) % BATCH === 0) yield;
      const nx = (c + 0.5) / cols - 0.5, nz = (r + 0.5) / rows - 0.5;
      const out = Math.hypot(nx * 2, nz * 2);
      // The middle of a square stays full. The edges keep fewer knots.
      if (out > 1.05 && liveNoise(seed, area.id, "edge", r, c) > 0.5) continue;
      const jx = (liveNoise(seed, area.id, "slot-x", r, c) - 0.5) * 0.35, jz = (liveNoise(seed, area.id, "slot-z", r, c) - 0.5) * 0.35;
      const x = area.x + (nx + jx / cols) * 2 * w;
      const z = area.z + (nz + jz / rows) * 2 * d;
      if (area.ring && !pointInRing([x, z], area.ring) || area.closed?.(x, z) || area.obstructed?.(x, z) || blocked?.(x, z)) continue;
      slots.push({ x, z, angle: liveNoise(seed, area.id, "slot-angle", r, c) * TAU });
    }
  }
  if (!slots.length) slots.push({ x: area.x, z: area.z, angle: 0 });
  // A quiet square opens the middle first, then spots far from ones already open, so knots stay apart.
  // A full square uses every spot. The order does not depend on how many people are here.
  yield;
  const ranked = yield* spreadSlots(slots, area);
  if (cache.size > 256) cache.clear();
  cache.set(key, ranked);
  return ranked;
}

// One spot per patch, center patches first (any order in a mapped edge), then the leftovers. The old farthest-point pass was quadratic and
// froze a large square the first time it was drawn.
function* spreadSlots(slots: readonly Slot[], area: CrowdPlaceArea): WorkSteps<Slot[]> {
  if (slots.length < 2) return [...slots];
  const cell = 2.4;
  const buckets = new Map<string, { gx: number; gz: number; rank: number; list: Slot[] }>();
  let count = 0;
  for (const slot of slots) {
    if (++count % BATCH === 0) yield;
    const gx = Math.round((slot.x - area.x) / cell), gz = Math.round((slot.z - area.z) / cell);
    const key = gx + "," + gz;
    const found = buckets.get(key);
    if (found) found.list.push(slot);
    else {
      const rank = area.ring ? liveNoise(area.id, "patch", gx, gz) : gx * gx + gz * gz;
      buckets.set(key, { gx, gz, rank, list: [slot] });
    }
  }
  const cells = [...buckets.values()].sort((a, b) => a.rank - b.rank || a.gx - b.gx || a.gz - b.gz);
  for (const patch of cells) patch.list.sort((a, b) => a.x - b.x || a.z - b.z);
  const out: Slot[] = [];
  const rounds = Math.max(...cells.map(patch => patch.list.length));
  for (let round = 0; round < rounds; round++) for (const patch of cells) {
    const slot = patch.list[round];
    if (slot) out.push(slot);
  }
  return out;
}
