// How much the cloud layer spends: four levels, each a buffer size (share of the drawing buffer, which dynamic
// resolution already scales), noise octaves, steps through the layer and how many frames the cached noise is kept.
// The display tier sets the highest level; while the tier is automatic a governor steps down when frames run over
// budget and back up when there is headroom. A view far out needs less than one close overhead. Looks only.
import type { QualityTier } from "../../contract/quality.ts";

export interface CloudLevel {
  // Cloud buffer side over the drawing buffer's.
  buffer: number;
  octaves: number;
  steps: number;
  // Frames between noise refreshes.
  refresh: number;
  // A second, finer noise tap and a look toward the sun at every step.
  detail: boolean;
  sunlight: boolean;
}

const lowest: CloudLevel = { buffer: .25, octaves: 2, steps: 3, refresh: 8, detail: false, sunlight: false };
export const cloudLevels: readonly CloudLevel[] = [
  lowest,
  { buffer: .35, octaves: 3, steps: 4, refresh: 4, detail: false, sunlight: true },
  { buffer: .5, octaves: 4, steps: 6, refresh: 2, detail: true, sunlight: true },
  { buffer: .5, octaves: 5, steps: 8, refresh: 1, detail: true, sunlight: true },
];

export const topLevel = cloudLevels.length - 1;
export const levelAt = (level: number): CloudLevel => cloudLevels[Math.max(0, Math.min(topLevel, level))] ?? lowest;

/** The highest cloud level a display tier draws. */
export const tierLevel = (tier: QualityTier): number => (tier === "high" ? topLevel : tier === "medium" ? topLevel - 1 : 1);

/** One level less once the clouds are small on screen: a view more than `far` world units across. */
export const viewLevel = (level: number, across: number, far: number): number => Math.max(0, across > far ? level - 1 : level);

export interface CloudGovernor {
  readonly level: number;
  // Counts a drawn frame at `now` ms and returns the level to draw it at.
  note(now: number): number;
}

// Median frame gaps over this budget step down, under the fast one count as headroom.
const budget = { slow: 1000 / 45, fast: 1000 / 57, samples: 30 };

// Steps one level at a time: down at most once per `hold` ms, up only after two fast windows in a row and twice the hold.
export function cloudGovernor(ceiling: () => number, hold = 2000): CloudGovernor {
  let level = ceiling(), last = NaN, changed = -Infinity, fast = 0, count = 0;
  const gaps = new Float64Array(budget.samples);
  return {
    get level() { return Math.min(level, ceiling()); },
    note(now) {
      const gap = now - last, top = ceiling();
      last = now;
      if (level > top) level = top;
      if (!(gap > 0 && gap <= 100)) return level;
      gaps[count++] = gap;
      if (count < gaps.length) return level;
      count = 0;
      gaps.sort();
      const median = gaps[gaps.length >> 1] ?? 0;
      fast = median < budget.fast ? fast + 1 : 0;
      if (median > budget.slow && level > 0 && now - changed >= hold) {
        level--;
        changed = now;
      } else if (fast >= 2 && level < top && now - changed >= hold * 2) {
        level++;
        changed = now;
        fast = 0;
      }
      return level;
    },
  };
}
