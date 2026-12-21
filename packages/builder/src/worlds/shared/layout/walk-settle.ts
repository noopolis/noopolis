import { walkPhaseFromDistance, walkStrideLength } from "./walk-gait.ts";

// A walk that starts after standing up or ends before sitting down, so its first and last steps fall on planted feet.
// `length` is the route walked; the walk takes `total` of nominal distance (clock time at walking speed), easing its
// speed and the swing of its legs up from rest over the first `ease` (half a stride) and down to rest over the last.
export interface SettledWalk { length: number; total: number; ease: number; start: boolean; end: boolean }

export function settledWalk(length: number, scale: number, start: boolean, end: boolean): SettledWalk {
  const ends = Number(start) + Number(end), ease = ends ? Math.min(walkStrideLength(scale) / 2, length / ends) : 0;
  return { length, total: length + ease * ends / 2, ease, start, end };
}

// Where the walk stands at a nominal distance, and its legs' step and passing, which reach 0 (the still pose) at an
// eased end. The legs keep their rate; only how far they swing and how far the body moves eases.
export function settledStep(walk: SettledWalk, nominal: number, scale: number): { distance: number; step: number; passing: number } {
  const { ease, total, length } = walk, n = Math.min(total, Math.max(0, nominal));
  let distance = n, amount = 1;
  if (walk.start && n < ease) [distance, amount] = [n * n / (2 * ease), n / ease];
  else {
    const offset = walk.start ? ease / 2 : 0, out = total - n;
    distance = n - offset;
    if (walk.end && out < ease) [distance, amount] = [length - out * out / (2 * ease), out / ease];
  }
  const phase = walkPhaseFromDistance(n, scale);
  return { distance: Math.min(length, Math.max(0, distance)), step: amount * Math.sin(phase), passing: amount * Math.cos(phase) };
}
