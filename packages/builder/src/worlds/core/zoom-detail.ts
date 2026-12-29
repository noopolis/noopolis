// Display only. The map uses CSS pixels per world unit. Keep the finer level a little
// longer on the way out so a small turn or wheel correction keeps its working set.
import { chosenLook } from "./look.ts";
import type { QualityTier } from "./quality.ts";

export const detailLimits = {
  high: { district: 5, street: 8, vertices: 3_500_000, room: 20 },
  medium: { district: 7, street: 12, vertices: 2_400_000, room: 15 },
  low: { district: 10, street: 16, vertices: 1_500_000, room: 9 },
};

export class DetailRange {
  private level = 0;
  update(scale: number, tier: QualityTier): number {
    const { district, street } = detailLimits[tier];
    const enter = (level: number, threshold: number) => scale >= threshold * (this.level >= level ? .8 : 1);
    return this.level = enter(2, street) ? 2 : enter(1, district) ? 1 : 0;
  }
}

// The resolution governor can hit its pixel floor even on a busy machine. Sample
// the same draws for geometry. Isolated stalls and time spent off screen do not count.
export class DetailPressure {
  private step = 0;
  private since = -Infinity;
  private samples = 0;
  private slow = 0;
  private fast = 0;

  note(now: number, gap: number, heap: number, phone = false): void {
    if (gap <= 0 || gap > 500) return;
    if (gap > (phone ? 36 : 23)) this.slow++;
    if (gap < (phone ? 34 : 18)) this.fast++;
    if (++this.samples < 45) return;
    if ((this.slow >= 9 || heap > .82) && (now - this.since >= 4000 || (heap > .82 && !this.step))) {
      this.step = Math.min(2, this.step + 1);
      this.since = now;
    } else if (this.fast >= 42 && heap < .68 && this.step && now - this.since >= 8000) {
      this.step--;
      this.since = now;
    }
    this.samples = this.slow = this.fast = 0;
  }

  vertices(base: QualityTier): number {
    // At the minimum tier cache fewer off-camera tiles. A visible stand-in always has priority.
    return base === "low" ? detailLimits.low.vertices - this.step * 300_000 : detailLimits[this.tier(base)].vertices;
  }

  tier(base: QualityTier): QualityTier {
    if (!this.step || base === "low") return base;
    return this.step === 1 && base === "high" ? "medium" : "low";
  }
}

export const detailPressure = new DetailPressure();

/** The interior renderer also checks that the correct floor is open and ready. */
export function roomDetail(distanceMetres: number, tier: QualityTier = "high"): boolean {
  const look = chosenLook();
  return look !== null ? look === "detailed" : distanceMetres <= detailLimits[detailPressure.tier(tier)].room;
}

export function measuringZoom(search = globalThis.location?.search): boolean {
  return new URLSearchParams(search).get("zoomStats") === "1";
}
