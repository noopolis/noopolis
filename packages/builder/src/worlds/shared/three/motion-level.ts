// The sharpness of a street view while its camera moves (dynamic resolution). At rest a picture has the full pixel
// ratio of the display tier. While the camera moves it may have fewer pixels, but only where the measured frames need it:
// a pixel budget picks the first level, then the frames do, and a view remembers what they said for each zoom, as a
// street costs less than the whole city. So a gesture starts at the size it can hold, changes it once at most, and the
// first picture at rest is sharp again. Looks only, like the tiers.
import type { AxisView } from "../layout/index.ts";

/** The most pixels a kept picture of the still city (still-layer.ts) may have: 12 bytes each, 65 MiB. A larger one is drawn whole each time. */
const MOST_PIXELS = Math.floor(65 * 2 ** 20 / 12);
/** Whether a picture of this many pixels is small enough to keep. */
export const mayKeep = (pixels: number): boolean => pixels <= MOST_PIXELS;
/** Units across the view from which on the still city is kept; nearer, bodies throw shadows and leaves visibly move. */
export const WIDE = 320;

/** Pixels of a moving picture before anything is measured, and the size a very large window may shrink to. */
export const PIXEL_BUDGET = 2_500_000;
const SLOW_GAP = 23, LONG_GAP = 36, CRAWL_GAP = 80, HEAVY_GAP = 40;
/** The mean frame that lets a view move sharp. A view gives way at two of five frames late, a mean of 23 at 60 Hz, so
 *  between the two it stays as it is. */
const EASY_GAP = 22;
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

/** Frame times of one kind of picture, judged as a whole and without the longest: a single stall says nothing. */
class Samples {
  private count = 0;
  private sum = 0;
  private slow = 0;
  private long = 0;
  private worst = 0;
  add(gap: number): void {
    this.count++; this.sum += gap; this.worst = Math.max(this.worst, gap);
    if (gap > SLOW_GAP) this.slow++;
    if (gap > LONG_GAP) this.long++;
  }
  clear(): void { this.count = this.sum = this.slow = this.long = this.worst = 0; }
  lasted(ms: number): boolean { return this.sum - this.worst >= ms; }
  get mean(): number { return (this.sum - this.worst) / Math.max(1, this.count - 1); }
  /** Two of five frames miss their time, or one in ten misses it twice. */
  get late(): boolean { const n = this.count - 1, long = this.longer; return (this.slow - Number(this.worst > SLOW_GAP)) * 5 >= n * 2 || (long >= 2 && long * 10 >= n); }
  get easy(): boolean { return this.mean <= EASY_GAP && this.longer * 20 <= this.count - 1; }
  private get longer(): number { return this.long - Number(this.worst > LONG_GAP); }
}

/** What the frames said about one doubling of the zoom: the `level` of its moving ones, unknown until they did, whether it
 *  drew whole sharp pictures in time at `rest`, and how long a try is shut. */
interface Zone { level?: number; rest: boolean; shut: number; wait: number }
const newZone = (): Zone => ({ rest: false, shut: -Infinity, wait: TRY_MOVING_MS });

export class MotionLevel {
  private ratios: number[] = [1];
  private key = "";
  private start = 0; // How often it began anew. The key alone cannot tell: a window may change its size and go back.
  private first = 0;
  private level = 0;
  private still = 0;
  private readonly zones = new Map<number, Zone>();
  private zone = newZone();
  private now = -Infinity;
  private wide = false;
  private going = false;
  private changed = false;
  private restWait = TRY_RESTING_MS;
  private restShut = -Infinity;
  private sharpUntil = -Infinity;
  private readonly moves = new Samples();
  private readonly rests = new Samples();

  /** The ratio to draw this picture at, `scale` pixels a unit of the city. `light`: a smaller picture costs no change of
   *  the canvas, so the first gesture may start at the budget; otherwise it starts sharp and gives way only once frames
   *  are late. `wide`: what the city shows at rest, kept or still opening, does not tell what it costs to move all of it. */
  ratio(moving: boolean, native: number, area: number, floor = 1, light = true, scale = 1, wide = false): number {
    const key = `${native}/${area}/${floor}/${light}`;
    if (key !== this.key) {
      this.key = key;
      this.start++;
      this.ratios = motionRatios(native, area, floor);
      const fits = light ? this.ratios.findIndex((ratio) => ratio ** 2 * area <= PIXEL_BUDGET) : 0;
      this.level = this.first = fits < 0 ? this.ratios.length - 1 : fits;
      this.still = 0;
      this.zones.clear();
      this.restShut = this.sharpUntil = -Infinity;
      this.restWait = TRY_RESTING_MS;
      this.going = false;
      this.moves.clear(); this.rests.clear();
    }
    this.wide = wide;
    const octave = Math.round(Math.log2(scale)), zone = this.zones.get(octave) ?? newZone(), entered = zone !== this.zone;
    this.zones.set(octave, this.zone = zone);
    if (entered || !moving) this.moves.clear();
    if (entered || moving) this.rests.clear();
    if (!moving) this.going = this.changed = false;
    else if (!this.going) { this.going = true; this.level = this.begins(zone); }
    else if (entered && this.now < zone.shut && !this.changed && zone.level! > this.level) {
      // The camera comes to where the frames were late a moment ago. Later on it stays as it is, and they are asked again.
      this.level = zone.level!;
      this.changed = true;
    }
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
    this.now = now;
    if (moving) this.move(now, gap); else this.rest(now, gap);
  }

  /** The level a gesture starts at. */
  private begins({ rest, level = this.first }: Zone): number { return rest && !this.wide ? 0 : level; }

  private levelNow(moving: boolean): number { return moving ? this.level : this.still; }

  private move(now: number, gap: number): void {
    this.moves.add(gap);
    if (!this.moves.lasted(DECIDE_MS)) return;
    const { zone } = this;
    // One change for a gesture. Only a picture that nearly stands still may go down again.
    if (this.moves.late) {
      if (this.level < this.ratios.length - 1 && (!this.changed || this.moves.mean > CRAWL_GAP)) {
        zone.level = ++this.level;
        zone.rest = false;
        this.changed = true;
        zone.shut = now + zone.wait;
        zone.wait = longer(zone.wait);
      }
    } else if (this.moves.easy && this.level < this.first) zone.level = this.level;
    this.moves.clear();
  }

  private rest(now: number, gap: number): void {
    this.rests.add(gap);
    const { zone, rests } = this, level = this.begins(zone);
    if (this.still) { if (now >= this.restShut) { this.still = 0; this.rests.clear(); } return; }
    if (!level) { if (rests.lasted(PROVE_MS)) this.rests.clear(); return; }
    // Close to the streets sharp pictures at rest prove that this machine can also move them, so the next gesture stays sharp.
    if (rests.lasted(PROVE_MS) && rests.easy) { zone.rest = !this.wide && now >= zone.shut; rests.clear(); }
    else if (rests.lasted(HEAVY_MS)) {
      // A running city that is too heavy to draw sharp runs at the level of motion, and tries again later.
      if (rests.mean > HEAVY_GAP && now >= this.sharpUntil) { this.still = level; this.restShut = now + this.restWait; this.restWait = longer(this.restWait); }
      rests.clear();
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
