// How a flow vehicle runs through the signals on its route, as a pure function of the clock: free at its own pace,
// braking smoothly into a queue that packs behind the stop line once the signal turns amber, and leaving on green one
// car after another, each a reaction time after the one ahead, easing back onto its own slot a little over its pace. Cars inside their stopping distance at amber go through. Distances are route units and
// times ticks; the physical constants are metres and seconds. A stopped car takes the drawn length of the longest flow
// vehicle, a van (vehicle-sizes.ts), plus the gap a driver leaves.
import { metres, QUEUE_GAP_M, VEHICLE_SIZES } from "../../../shared/layout/index.ts";

const AMBER_TICKS = 1;
const METRE_UNITS = 1 / 1.75; // world units per metre at resident scale 1
const BRAKE_MPS2 = 2.6; // comfortable braking
const REACTION_S = 1.1; // each queued car starts this long after the one ahead
const LAUNCH_S = 2.4; // time constant of the launch towards cruising pace
const CATCH_UP = .3; // how much faster than its pace a released car runs, at least, until it is back on its slot

/** A signal's cycle: open for its first `openTicks` of every `cycleTicks`, shifted by `offsetTicks`. */
export interface RoadSignalTiming {
  readonly cycleTicks: number;
  readonly openTicks: number;
  readonly offsetTicks: number;
}

/** A signal on a route, `dist` along it. */
export interface RouteSignalStop {
  readonly dist: number;
  readonly signalIdx: number;
}

export interface QueueRoute {
  readonly length: number;
  readonly open?: boolean | undefined;
  readonly signals: readonly RouteSignalStop[];
}

/** Where a car is and whether it is held, given where it would be without signals (`rawDist`). */
export interface QueuedPosition { dist: number; waiting: boolean }

const wrap = (value: number, mod: number): number => ((value % mod) + mod) % mod;
const signedWrap = (value: number, mod: number): number => wrap(value + mod / 2, mod) - mod / 2;

// A smooth max(0, x), eased over `width` either side of zero: a car brakes onto its rest place at a steady rate.
const smoothPositive = (x: number, width: number): number => x >= width ? x : x <= -width ? 0 : (x + width) ** 2 / (4 * width);
const smootherStep = (x: number): number => x >= 1 ? 1 : x <= 0 ? 0 : x * x * x * (x * (6 * x - 15) + 10);

// Distance a car released from rest covers `t` ticks later, closing on its pace with a time constant of `launch` ticks.
const launchRun = (t: number, launch: number): number => t <= 0 ? 0 : t - launch * (1 - Math.exp(-t / launch));

/**
 * The car's distance along its route, `rawDist` being where its own pace alone would put it. `density` is the route's
 * flow vehicles per unit of length, which sets how tightly the queue packs; `tickSeconds` the clock's seconds per tick.
 *
 * Each signal holds a car by the moment its own slot crosses the stop line: the amber before that moment fixes where it
 * stands in the queue and the green after it when it leaves, so the car's lag behind its slot is continuous in time and
 * gone before the slot is half a route past the line.
 */
export function queuedDistance(rawDist: number, route: QueueRoute, signals: readonly RoadSignalTiming[], renderTick: number,
  speed: number, scale: number, density = 0, tickSeconds = 1, strictAmber = false): QueuedPosition {
  const len = route.length, raw = wrap(rawDist, len);
  if (!route.signals.length || speed <= 1e-4) return { dist: raw, waiting: false };
  const metre = scale * METRE_UNITS, seconds = 1 / Math.max(1e-3, tickSeconds);
  const brake = BRAKE_MPS2 * metre / (seconds * seconds);
  const width = Math.max(2 * metre, speed * speed / (2 * brake)), gap = metres(VEHICLE_SIZES.van.length + QUEUE_GAP_M) * scale;
  const pack = Math.min(.92, Math.max(0, density * gap)), reaction = REACTION_S * seconds, launch = LAUNCH_S * seconds;
  const stopMargin = 1.45 * scale + (strictAmber ? .02 : 0), caughtBy = len / 2 - width, cut = strictAmber ? speed * AMBER_TICKS : width;
  let lag = 0, waiting = false;
  for (const stop of route.signals) {
    const sig = signals[stop.signalIdx];
    if (!sig) continue;
    const line = stop.dist - stopMargin;
    if (line <= .5) continue;
    const cycle = Math.max(2, sig.cycleTicks), open = Math.max(1, Math.min(cycle - 1, sig.openTicks));
    const amberAt = Math.max(1, open - AMBER_TICKS), s = signedWrap(raw - line, len);
    // The amber before the slot crosses the line, and where the slot ran then: within its stopping distance it goes on.
    const crossing = renderTick - s / speed, sinceAmber = wrap(crossing - sig.offsetTicks - amberAt, cycle);
    const atAmber = -speed * sinceAmber;
    if (atAmber >= -cut) continue;
    // The first car held stood one stopping distance short at amber, so a car's place in the queue is how far its
    // own slot ran behind that one's then, packed from the free spacing down to the stopped spacing.
    const rest = pack * (atAmber + cut);
    // On the green after that amber the queue leaves from the front: this slot starts a reaction time per car ahead.
    const greenFor = renderTick - (crossing - sinceAmber + cycle - amberAt), starts = reaction * (-rest / gap);
    // Released, it pulls away from rest and then eases back onto its slot (its lag falls smoothly to nothing), a little
    // over its pace, faster if it must, to be on its slot before the slot is half a route past the line.
    const released = greenFor - starts;
    let behind = s - rest;
    if (released > 0) {
      const still = behind - speed * launchRun(released, launch), lagAfter = still + speed * launch * Math.exp(-released / launch);
      const ease = Math.max(3 * launch, 1.875 * lagAfter / (CATCH_UP * speed)), by = Math.max(launch, (caughtBy - s) / speed + released);
      const eased = smootherStep(released / Math.min(ease, by));
      behind = still * (1 - eased) - width * eased;
    }
    // A slot crossing just before the next amber is free of this queue as one crossing just after it is, so the hold
    // fades out over the last moments of the green: two neighbouring slots never stand far apart.
    const held = smoothPositive(behind, width) * smootherStep((cycle - sinceAmber) / (.5 * launch));
    // The signal that holds the car furthest back is the one it obeys.
    if (held > lag) {
      lag = held;
      waiting = held > .5 * metre && released < launch * .3;
    }
  }
  return { dist: wrap(raw - lag, len), waiting };
}

/** The way from `dist` to the next stop line of a route whose signal holds a car travelling at `speed`. */
export function redAhead(route: QueueRoute, signals: readonly RoadSignalTiming[], dist: number, renderTick: number, scale: number, speed = 0): number {
  let way = Infinity;
  const margin = 1.45 * scale + .02;
  for (const stop of route.signals) {
    const signal = signals[stop.signalIdx];
    let left = stop.dist - margin - dist;
    if (route.open === false && left < -.2) left += route.length;
    // A car standing right on the line is held by it.
    if (!signal || left < -.2 || left >= way) continue;
    const cycle = Math.max(2, signal.cycleTicks), open = Math.max(1, Math.min(cycle - 1, signal.openTicks));
    const phase = wrap(renderTick - signal.offsetTicks, cycle);
    if (phase < Math.max(1, open - AMBER_TICKS)) continue;
    // On amber alone, a moving car that will cross the line before red clears it.
    if (phase < open && speed > 0 && left <= speed * (open - phase)) continue;
    way = Math.max(0, left);
  }
  return way;
}

/** Pulls a newly entering car behind a stop line if it would otherwise appear right on a red light. */
export function behindRed(route: QueueRoute, signals: readonly RoadSignalTiming[], dist: number, renderTick: number, scale: number): number {
  const margin = 1.45 * scale + .02;
  for (const stop of route.signals) {
    const signal = signals[stop.signalIdx], line = stop.dist - margin;
    if (!signal) continue;
    let ahead = dist - line;
    if (route.open === false && ahead < -route.length / 2) ahead += route.length;
    if (ahead <= 0 || ahead > .25) continue;
    const cycle = Math.max(2, signal.cycleTicks), open = Math.max(1, Math.min(cycle - 1, signal.openTicks));
    if (wrap(renderTick - signal.offsetTicks, cycle) >= open) return route.open === false ? wrap(line, route.length) : Math.max(0, line);
  }
  return dist;
}
