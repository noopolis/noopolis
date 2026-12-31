// Display only. The map uses CSS pixels per world unit. Keep the finer level a little
// longer on the way out so a small turn or wheel correction keeps its working set.
import type { QualityTier } from "./quality.ts";

export const detailLimits = {
  high: { district: 5, street: 8, vertices: 3_500_000 },
  medium: { district: 7, street: 12, vertices: 2_400_000 },
  low: { district: 10, street: 16, vertices: 1_500_000 },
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
// A climb that fails soon after shows what the device cannot hold: that level stays shut.
const WINDOW_MS = 3000, TRIAL_MS = 20_000;
export class DetailPressure {
  private step = 0;
  private since = -Infinity;
  private samples = 0;
  private slow = 0;
  private fast = 0;
  private from = 0;
  private last = -Infinity;
  private climbed = -Infinity;
  private least = 0;

  /** How many steps the detail is down. */
  get strain(): number { return this.step; }

  /** Forgets all it measured, the shut level too. */
  reset(): void { Object.assign(this, new DetailPressure()); }

  note(now: number, gap: number, heap: number, phone = false): void {
    if (gap <= 0 || gap > 2000) return;
    if (now - gap - this.last > 1000) this.samples = this.slow = this.fast = 0;
    this.last = now;
    if (!this.samples) this.from = now - gap;
    if (gap > (phone ? 36 : 23)) this.slow++;
    if (gap < (phone ? 34 : 18)) this.fast++;
    if (++this.samples < 45 && now - this.from < WINDOW_MS) return;
    const slow = this.slow >= this.samples / 5;
    if ((slow || heap > .82) && (now - this.since >= WINDOW_MS || (heap > .82 && !this.step))) {
      this.step = Math.min(2, this.step + 1);
      this.since = now;
      if (slow && now - this.climbed < TRIAL_MS) this.least = this.step;
    } else if (this.fast >= 42 && heap < .68 && this.step > this.least && now - this.since >= 8000) {
      this.step--;
      this.since = this.climbed = now;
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

export function measuringZoom(search = globalThis.location?.search): boolean {
  return new URLSearchParams(search).get("zoomStats") === "1";
}
