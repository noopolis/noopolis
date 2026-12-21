// Where the ambient road vehicles of a route run: each keeps its own slot whatever their number, and fades at the
// ends of an open route, where it wraps back to the start.

const GOLDEN_FRACTION = (Math.sqrt(5) - 1) / 2;
const FADE_TICKS = 1.5;

/**
 * Where along its route (0 to 1) the k-th flow vehicle runs at tick zero, the same for any number of vehicles: the
 * golden-ratio sequence spreads any count nearly evenly, so a vehicle joining or leaving never moves the others.
 */
export const flowSlot = (basePhase: number, k: number): number => (((basePhase + k * GOLDEN_FRACTION) % 1) + 1) % 1;

/**
 * How opaque a vehicle `dist` along a route is: it fades out over the last ticks of travel on an open route and in
 * over the first, in eighths so the painter batches few opacities. A closed route needs no fade.
 */
export function routeEndFade(route: { readonly points: Float32Array; readonly length: number }, dist: number, speed: number): number {
  const { points } = route, last = points.length - 2;
  if (Math.hypot(points[0]! - points[last]!, points[1]! - points[last + 1]!) < 0.5) return 1;
  const span = Math.min(speed * FADE_TICKS, route.length / 4);
  if (span <= 0) return 1;
  return Math.ceil(Math.min(1, Math.min(dist, route.length - dist) / span) * 8) / 8;
}
