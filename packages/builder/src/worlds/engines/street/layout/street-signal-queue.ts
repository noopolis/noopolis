// How a flow vehicle runs through the signals on its route, as a pure function of the clock: free at its own pace,
// braking smoothly into a queue that packs behind the stop line once the signal turns amber, and leaving on green one
// car after another, each a reaction time after the one ahead, accelerating to a little over its pace until it is
// back on its own slot. Cars inside their stopping distance at amber go through. Distances are route units and
// times ticks; the physical constants are metres and seconds.
import type { RoadSignalTiming, RouteSignalStop } from "./street-traffic-routes.ts";

const AMBER_TICKS = 1;
const METRE_UNITS = 1 / 1.75; // world units per metre at resident scale 1
const BRAKE_MPS2 = 2.6; // comfortable braking
const GAP_M = 6.2; // stopped car length plus the gap to the car ahead
const REACTION_S = 1.1; // each queued car starts this long after the one ahead
const LAUNCH_S = 2.4; // time constant of the launch towards cruising pace
const CATCH_UP = .3; // how much faster than its pace a released car runs until it is back on its slot

export interface QueueRoute {
  readonly length: number;
  readonly signals: readonly RouteSignalStop[];
}

/** Where a car is and whether it is held, given where it would be without signals (`rawDist`). */
export interface QueuedPosition { dist: number; waiting: boolean }

const wrap = (value: number, mod: number): number => ((value % mod) + mod) % mod;
const signedWrap = (value: number, mod: number): number => wrap(value + mod / 2, mod) - mod / 2;

// A smooth minimum: the smaller value, eased over `width` where the two are close (a car braking onto its rest place).
function smoothMin(a: number, b: number, width: number): number {
  const h = Math.max(width - Math.abs(a - b), 0) / width;
  return Math.min(a, b) - h * h * width / 4;
}

// Distance a car released from rest covers `t` ticks later: it closes on (1 + CATCH_UP) times its pace with a time
// constant of `launch` ticks, starting at zero speed.
function launched(t: number, speed: number, launch: number): number {
  if (t <= 0) return 0;
  return (1 + CATCH_UP) * speed * (t - launch * (1 - Math.exp(-t / launch)));
}

/**
 * The car's distance along its route, `rawDist` being where its own pace alone would put it. `density` is the route's
 * flow vehicles per unit of length, which sets how tightly the queue packs; `tickSeconds` the clock's seconds per tick.
 */
export function queuedDistance(rawDist: number, route: QueueRoute, signals: readonly RoadSignalTiming[], renderTick: number,
  speed: number, scale: number, density = 0, tickSeconds = 1): QueuedPosition {
  const len = route.length, raw = wrap(rawDist, len);
  if (!route.signals.length || speed <= 1e-4) return { dist: raw, waiting: false };
  const metre = scale * METRE_UNITS, seconds = 1 / Math.max(1e-3, tickSeconds);
  const brake = BRAKE_MPS2 * metre / (seconds * seconds);
  const width = Math.max(2 * metre, speed * speed / (2 * brake)), gap = GAP_M * metre;
  const pack = Math.min(.92, Math.max(0, density * gap)), reaction = REACTION_S * seconds, launch = LAUNCH_S * seconds;
  const stopMargin = 1.45 * scale;
  let lag = 0, waiting = false;
  for (const stop of route.signals) {
    const sig = signals[stop.signalIdx];
    if (!sig) continue;
    const line = stop.dist - stopMargin;
    if (line <= .5) continue;
    const cycle = Math.max(2, sig.cycleTicks), open = Math.max(1, Math.min(cycle - 1, sig.openTicks));
    const amberAt = Math.max(1, open - AMBER_TICKS), phase = wrap(renderTick - sig.offsetTicks, cycle);
    const sinceAmber = wrap(phase - amberAt, cycle), s = signedWrap(raw - line, len);
    // Where the car ran when the signal last turned amber: within its stopping distance it goes on through.
    const atAmber = s - speed * sinceAmber;
    if (atAmber >= -width) continue;
    // The first car held stood one stopping distance short at amber, so a car's place in the queue is how far its
    // own slot ran behind that one's then, packed from the free spacing down to the stopped spacing.
    const rest = pack * (atAmber + width);
    // On green the queue leaves from the front: this slot starts a reaction time per car ahead of it.
    const greenFor = phase < amberAt ? phase : -1, starts = reaction * (-rest / gap);
    const place = greenFor < 0 ? rest : rest + launched(greenFor - starts, speed, launch);
    const at = smoothMin(s, place, width);
    // The signal that holds the car furthest back is the one it obeys.
    if (s - at > lag) {
      lag = s - at;
      waiting = s - at > .5 * metre && (greenFor < 0 || greenFor < starts + launch * .3);
    }
  }
  return { dist: wrap(raw - lag, len), waiting };
}
