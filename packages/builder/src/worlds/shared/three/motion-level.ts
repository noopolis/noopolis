// The sharpness of a street view while its camera moves (dynamic resolution). At rest a picture has the full pixel
// ratio of the display tier. While the camera moves it may have fewer pixels, at a level its view remembers: a pixel
// budget picks the first one, then the measured frames do. So a gesture starts at the size it can hold, changes it
// once at most, and the first picture at rest is sharp again. Looks only, like the tiers.
import type { AxisView } from "../layout/index.ts";

/** Pixels of a moving picture before anything is measured, and the size a very large window may shrink to. */
export const PIXEL_BUDGET = 2_500_000;
const SLOW_GAP = 23, FAST_GAP = 18.5, CRAWL_GAP = 80, HEAVY_GAP = 40;
const DECIDE_MS = 300, PROVE_MS = 1200, HEAVY_MS = 1500;
export const REST_MS = 250;
/** How long a level that was too heavy waits before it is tried again: three times as long each time, up to minutes. */
const TRY_MOVING_MS = 20_000, TRY_RESTING_MS = 10_000, TRY_AT_MOST_MS = 300_000;
const longer = (wait: number): number => Math.min(TRY_AT_MOST_MS, wait * 3);

/** What a picture was drawn with. `start` tells the pictures of one display size from those before it. */
export interface FrameLevel { readonly moving: boolean; readonly level: number; readonly lowest: boolean; readonly start: number }

/** The pixel ratios a view may have, the sharpest first. Between the native ratio and one sample for each CSS pixel only
 *  whole densities count: any other makes thin windows shimmer while the picture pans. Below that go very large windows,
 *  until they fit the budget, and the lowest tier, down to `floor`. */
export function motionRatios(native: number, area: number, floor = 1): number[] {
  const ratios = [native];
  for (let whole = Math.ceil(native) - 1; whole >= 1; whole--) ratios.push(whole);
  for (const ratio of [.75, .5])
    if (ratio < native && (ratio >= floor || (ratios.at(-1) ?? 1) ** 2 * area > PIXEL_BUDGET)) ratios.push(ratio);
  return ratios;
}

/** Frame times of one kind of picture, judged as a whole: a single stall among good frames says nothing. */
class Samples {
  private count = 0;
  private sum = 0;
  private slow = 0;
  private fast = 0;
  add(gap: number): void { this.count++; this.sum += gap; if (gap > SLOW_GAP) this.slow++; if (gap < FAST_GAP) this.fast++; }
  clear(): void { this.count = this.sum = this.slow = this.fast = 0; }
  lasted(ms: number): boolean { return this.count >= 2 && this.sum >= ms; }
  get mean(): number { return this.count ? this.sum / this.count : 0; }
  get late(): boolean { return this.slow * 4 >= this.count; }
  get smooth(): boolean { return this.fast >= this.count * .95; }
}

export class MotionLevel {
  private ratios: number[] = [1];
  private key = "";
  private start = 0; // How often it began anew. The key alone cannot tell: a window may change its size and go back.
  private level = 0;
  private still = 0;
  private changed = false;
  private wait = TRY_MOVING_MS;
  private shut = -Infinity;
  private restWait = TRY_RESTING_MS;
  private restShut = -Infinity;
  private sharpUntil = -Infinity;
  private readonly moves = new Samples();
  private readonly rests = new Samples();

  /** The ratio to draw this picture at. `light`: a smaller picture costs no change of the canvas, so the first gesture
   *  may start at the budget; otherwise it starts sharp and gives way only once frames are late. */
  ratio(moving: boolean, native: number, area: number, floor = 1, light = true): number {
    const key = `${native}/${area}/${floor}/${light}`;
    if (key !== this.key) {
      this.key = key;
      this.start++;
      this.ratios = motionRatios(native, area, floor);
      const fits = light ? this.ratios.findIndex((ratio) => ratio ** 2 * area <= PIXEL_BUDGET) : 0;
      this.level = fits < 0 ? this.ratios.length - 1 : fits;
      this.still = 0;
      this.shut = this.restShut = this.sharpUntil = -Infinity;
      [this.wait, this.restWait] = [TRY_MOVING_MS, TRY_RESTING_MS];
      this.moves.clear(); this.rests.clear();
    }
    if (!moving) { this.changed = false; this.moves.clear(); } else this.rests.clear();
    return this.ratios[this.levelNow(moving)] ?? native;
  }

  frame(moving: boolean): FrameLevel {
    const level = this.levelNow(moving);
    return { moving, level, lowest: level === this.ratios.length - 1, start: this.start };
  }

  /** A picture of this level took `gap` milliseconds until the display was ready for the next one. One drawn
   *  before the view began anew says nothing about it: a resized window is drawn again in the same display frame. */
  note(now: number, gap: number, { moving, level, start }: FrameLevel): void {
    if (start !== this.start || level !== this.levelNow(moving)) return;
    if (moving) this.move(now, gap); else this.rest(now, gap);
  }

  private levelNow(moving: boolean): number { return moving ? this.level : this.still; }

  private move(now: number, gap: number): void {
    this.moves.add(gap);
    if (!this.moves.lasted(DECIDE_MS)) return;
    // One change for a gesture. Only a picture that nearly stands still may go down again.
    if (this.moves.late && this.level < this.ratios.length - 1 && (!this.changed || this.moves.mean > CRAWL_GAP)) {
      this.level++;
      this.changed = true;
      this.shut = now + this.wait;
      this.wait = longer(this.wait);
    }
    this.moves.clear();
  }

  private rest(now: number, gap: number): void {
    this.rests.add(gap);
    if (!this.level) { if (this.rests.lasted(PROVE_MS)) this.rests.clear(); return; }
    if (this.still) { if (now >= this.restShut) { this.still = 0; this.rests.clear(); } return; }
    // Sharp pictures at rest prove that this machine can also move them, so the next gesture stays sharp.
    if (this.rests.lasted(PROVE_MS) && this.rests.smooth) { if (now >= this.shut) this.level = 0; this.rests.clear(); }
    else if (this.rests.lasted(HEAVY_MS)) {
      // A running city that is too heavy to draw sharp runs at the level of motion, and tries again later.
      if (this.rests.mean > HEAVY_GAP && now >= this.sharpUntil) { this.still = this.level; this.restShut = now + this.restWait; this.restWait = longer(this.restWait); }
      this.rests.clear();
    }
  }

  /** At rest an older picture of the still city stood in (still-layer.ts). It is cheap and says nothing about a whole one,
   *  only that this view is sharp again at no cost, if its sharp picture `fits` to be kept too. A city that is kept now and
   *  then does not turn soft again before its next try, so it never goes back and forth. */
  stood(now: number, gap: number, level: number, fits: boolean): void {
    if (level !== this.still) return;
    if (this.still && !fits) return this.rest(now, gap);
    if (this.still) this.sharpUntil = this.restShut;
    this.sharpen();
  }

  /** A view that stopped drawing gets its sharp picture, however slow. */
  sharpen(): void { this.still = 0; this.rests.clear(); }
}

/** Tells a moving camera from one at rest by what it was drawn with. */
export class CameraMotion {
  private pose: readonly number[] = [];
  private movedAt = -Infinity;
  /** Whether `view` differs from the last one, or did until a moment ago. */
  moving(view: AxisView, now: number): boolean {
    const eye = view.perspective, pose = [view.scale, view.ox, view.oy, ...view.right, ...view.front, ...(eye?.eye ?? []), eye?.focal ?? 0];
    if (this.pose.length && (pose.length !== this.pose.length || pose.some((value, i) => value !== this.pose[i]))) this.movedAt = now;
    this.pose = pose;
    return now - this.movedAt < REST_MS;
  }
}
