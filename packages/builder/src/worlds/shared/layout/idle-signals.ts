// Small moving numbers that idle bodies blend into poses, after the creature signals of Molty (a breath that swings,
// noise that wanders, a look that holds a place and comes back, a blink now and then, a habit every so often). Molty's
// signals carry state from frame to frame; these carry none: each is a pure function of the time `t` (seconds) and a
// seed, worked out from fixed slots of time, so a seek, a pause or a replay lands on exactly the same value.

/** A seeded unit number in [0, 1) for slot `n` of a signal. */
export function slotUnit(seed: number, n: number): number {
  let h = Math.imul((seed * 4294967296) | 0, 0x9e3779b1) ^ Math.imul(n | 0, 0x85ebca6b) ^ Math.imul((n / 4294967296) | 0, 0xc2b2ae35);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (x: number): number => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const tau = 2 * Math.PI;

/** Wanders smoothly in [-1, 1], about `rate` turns a second. */
export function wander(t: number, rate: number, seed: number): number {
  const x = t * rate, i = Math.floor(x), f = x - i;
  const a = slotUnit(seed, i) * 2 - 1, b = slotUnit(seed, i + 1) * 2 - 1;
  return a + (b - a) * smooth(f);
}

/** Swings from -1 to 1 `rate` times a second, each swing a little different (`vary`); `rise` is the share going up. */
export function swing(t: number, rate: number, seed: number, vary = .15, rise = .5): number {
  const phase = t * rate + vary * wander(t, rate * .37, seed + .5), f = phase - Math.floor(phase);
  return f < rise ? -Math.cos(Math.PI * f / rise) : Math.cos(Math.PI * (f - rise) / (1 - rise));
}

// Slots of `every[1]` seconds, each starting its event at a seeded moment in its first `every[1] - every[0]` seconds,
// so the gap between two events runs from about `every[0]` to `2 * every[1] - every[0]`.
function slotStart(t: number, every: readonly [number, number], seed: number): { slot: number; start: number } {
  const [least, most] = every, slot = Math.floor(t / most);
  const at = (n: number): number => n * most + slotUnit(seed, n) * (most - least);
  return at(slot) <= t ? { slot, start: at(slot) } : { slot: slot - 1, start: at(slot - 1) };
}

/** 0, then a smooth pulse to 1 and back lasting `lasts` seconds now and then; `twice` is the chance of a second one. */
export function pulse(t: number, every: readonly [number, number], lasts: number, seed: number, twice = 0): number {
  const { slot, start } = slotStart(t, every, seed), d = t - start;
  const bump = (x: number): number => x < 0 || x > lasts ? 0 : Math.sin(Math.PI * x / lasts) ** 2;
  return Math.max(bump(d), slotUnit(seed + .25, slot) < twice ? bump(d - lasts * 1.6) : 0);
}

/** Holds a place in [lo, hi] and moves to the next now and then, there in `move` seconds; `home` is the chance the
 * next place is 0. */
export function hold(t: number, every: readonly [number, number], move: number, seed: number, home = .3, lo = -1, hi = 1): number {
  const { slot, start } = slotStart(t, every, seed);
  const place = (n: number): number => slotUnit(seed + .75, n) < home ? 0 : lo + (hi - lo) * slotUnit(seed + .5, n);
  return place(slot - 1) + (place(slot) - place(slot - 1)) * smooth((t - start) / move);
}

/** A habit: one of a few actions now and then, by weight, never the same twice running; each lasts its own seconds. */
export interface Habit { readonly weight: number; readonly lasts: number }
export interface HabitNow { readonly index: number; readonly phase: number; readonly elapsed: number }

export function habit(t: number, every: readonly [number, number], habits: readonly Habit[], seed: number): HabitNow | null {
  if (!habits.length) return null;
  const { slot, start } = slotStart(t, every, seed);
  const pick = (n: number): number => {
    const total = habits.reduce((sum, h) => sum + h.weight, 0);
    let roll = slotUnit(seed + .125, n) * total;
    for (let i = 0; i < habits.length; i++) if ((roll -= habits[i]!.weight) < 0) return i;
    return habits.length - 1;
  };
  // Each slot's pick steps past the one before it, worked out from the start of a fixed block of slots, so it holds no
  // state and neighbouring slots agree (all but now and then across a block's edge).
  const from = Math.floor(slot / 16) * 16 - 16;
  let index = pick(from);
  for (let n = from + 1; n <= slot; n++) {
    const next = pick(n);
    index = habits.length > 1 && next === index ? (next + 1 + Math.floor(slotUnit(seed + .375, n) * (habits.length - 1))) % habits.length : next;
  }
  const elapsed = t - start, lasts = habits[index]!.lasts;
  return elapsed >= 0 && elapsed <= lasts ? { index, phase: elapsed / lasts, elapsed } : null;
}

/** How far into a habit's held pose: eases in over `ramp` of its length, holds, and eases back out. */
export const envelope = (phase: number, ramp = .2): number => smooth(phase / ramp) * smooth((1 - phase) / ramp);

/** A fast beat in [-1, 1] at `rate` per second, for a wag, a lick or a scratch. */
export const beat = (t: number, rate: number, seed = 0): number => Math.sin(tau * (t * rate + seed));

/** A damped spring's answer to a step from 0 to 1 made `τ` seconds ago: `omega` its natural speed (radians a second),
 * `zeta` its damping (under 1 overshoots a little and settles). Closed form, so it carries no state. */
export function springStep(τ: number, omega: number, zeta = .7): number {
  if (τ <= 0) return 0;
  const decay = Math.exp(-zeta * omega * τ);
  if (zeta >= 1) return 1 - decay * (1 + omega * τ);
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - decay * (Math.cos(wd * τ) + zeta * omega / wd * Math.sin(wd * τ));
}

/** Like `hold`, but each move to the next place springs there, overshooting a little and settling, as a head turning to
 * look or a hand settling does. */
export function springHold(t: number, every: readonly [number, number], omega: number, seed: number, home = .3, lo = -1, hi = 1, zeta = .55): number {
  const [least, most] = every, slot = Math.floor(t / most);
  const at = (n: number): number => n * most + slotUnit(seed, n) * (most - least);
  const now = at(slot) <= t ? slot : slot - 1, start = at(now);
  const place = (n: number): number => slotUnit(seed + .75, n) < home ? 0 : lo + (hi - lo) * slotUnit(seed + .5, n);
  const from = place(now - 1), to = place(now);
  return from + (to - from) * springStep(t - start, omega, zeta);
}
