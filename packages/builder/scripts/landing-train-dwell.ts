// World-coordinate and visibility-cadence verification for station train arrival, dwell and departure.
import { CITY_UNIT } from "@noopolis/model";
import type { TrafficFrame } from "./landing-traffic-capture.ts";

// Real city coordinates are stored in CITY_UNIT (2.4 m) units; convert every distance check to metres.
export function worldMeters(a: readonly number[], b: readonly number[]): number {
  return Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[2] ?? 0) - (a[2] ?? 0)) * CITY_UNIT;
}

export const LOCKED_TRAIN_MIN_SCREEN_SPAN_PX = 100;
export const MAX_TRAIN_DWELL_WORLD_STEP_METERS = 0.12;
export const MAX_TRAIN_DWELL_WORLD_DRIFT_METERS = 0.36;
export const MIN_TRAIN_APPROACH_METERS = 12;
export const MIN_TRAIN_DEPARTURE_METERS = 2.4;
export const MIN_TRAIN_MOTION_COVERAGE = 0.01;
const VISIBILITY_CADENCE_FRAMES = 6;

interface TrainSample {
  readonly frame: number;
  readonly x: number;
  readonly y: number;
  readonly at: readonly number[];
  readonly stopped: boolean;
}

interface TrainVisibility {
  readonly stoppedByFrame: Map<number, number>;
  readonly movingByFrame: Map<number, number>;
}

const isVisibilityCadenceFrame = (frame: number, lastFrame: number): boolean =>
  frame % VISIBILITY_CADENCE_FRAMES === 0 || frame === lastFrame;

const boundaryCoverage = (frame: TrafficFrame | undefined, id: string): number =>
  frame?.visible?.find((sample) => sample.id === id)?.ratio ?? (frame?.items.some((item) => item.id === id) ? Infinity : 0);

function evaluateTrainTrack(
  samples: readonly TrainSample[],
  vis: TrainVisibility,
  opts: { lockedCamera: boolean; minDwellFrames: number; lastFrame: number; boundaryStart: number; boundaryEnd: number },
): number {
  if (samples.length < opts.minDwellFrames + 2 || opts.boundaryStart > 0.002 || opts.boundaryEnd > 0.002) return 0;

  if (opts.lockedCamera) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of samples) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    if (Math.hypot(maxX - minX, maxY - minY) < LOCKED_TRAIN_MIN_SCREEN_SPAN_PX) return 0;
  }

  let bestStart = -1;
  let bestEnd = -1;
  let runStart = -1;
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i]!;
    if (!cur.stopped) {
      runStart = -1;
      continue;
    }
    if (runStart < 0) {
      runStart = i;
    } else {
      const prev = samples[i - 1]!;
      const anchor = samples[runStart]!;
      const consecutive = cur.frame === prev.frame + 1;
      const stable = worldMeters(prev.at, cur.at) <= MAX_TRAIN_DWELL_WORLD_STEP_METERS &&
        worldMeters(anchor.at, cur.at) <= MAX_TRAIN_DWELL_WORLD_DRIFT_METERS;
      if (!consecutive || !stable) runStart = i;
    }
    if (i - runStart + 1 > bestEnd - bestStart + 1) {
      bestStart = runStart;
      bestEnd = i;
    }
  }

  if (bestStart <= 0 || bestEnd < 0 || bestEnd >= samples.length - 1 || bestEnd - bestStart + 1 < opts.minDwellFrames) {
    return 0;
  }

  const first = samples[0]!;
  const last = samples.at(-1)!;
  const dwellStart = samples[bestStart]!;
  const dwellEnd = samples[bestEnd]!;
  if (last.stopped) return 0;
  if (worldMeters(first.at, dwellStart.at) < MIN_TRAIN_APPROACH_METERS) return 0;
  if (worldMeters(dwellEnd.at, last.at) < MIN_TRAIN_DEPARTURE_METERS) return 0;

  // Require real onscreen moving visibility during approach on trace visibility cadence frames.
  let approachCadenceCount = 0;
  let approachMaxVis = 0;
  for (let i = 0; i < bestStart; i++) {
    const s = samples[i]!;
    if (s.stopped || !isVisibilityCadenceFrame(s.frame, opts.lastFrame)) continue;
    approachCadenceCount++;
    approachMaxVis = Math.max(approachMaxVis, vis.movingByFrame.get(s.frame) ?? 0);
  }
  if (approachCadenceCount === 0 || approachMaxVis < MIN_TRAIN_MOTION_COVERAGE) return 0;

  // Require real onscreen moving visibility during departure whenever a cadence frame falls in the exit window.
  let departureCadenceCount = 0;
  let departureMaxVis = 0;
  for (let i = bestEnd + 1; i < samples.length; i++) {
    const s = samples[i]!;
    if (s.stopped || !isVisibilityCadenceFrame(s.frame, opts.lastFrame)) continue;
    departureCadenceCount++;
    departureMaxVis = Math.max(departureMaxVis, vis.movingByFrame.get(s.frame) ?? 0);
  }
  if (departureCadenceCount > 0) {
    if (departureMaxVis < MIN_TRAIN_MOTION_COVERAGE) return 0;
  } else {
    // Exit window was shorter than 6 frames between cadence ticks: require >= 2 onscreen departing frames and live dwell visibility near exit.
    const departingCount = samples.length - 1 - bestEnd;
    let lateDwellVis = 0;
    for (let i = bestStart; i <= bestEnd; i++) {
      const f = samples[i]!.frame;
      if (f >= dwellEnd.frame - VISIBILITY_CADENCE_FRAMES) lateDwellVis = Math.max(lateDwellVis, vis.stoppedByFrame.get(f) ?? 0);
    }
    if (departingCount < 2 || lateDwellVis < MIN_TRAIN_MOTION_COVERAGE) return 0;
  }

  let maxDwellCoverage = 0;
  for (let i = bestStart; i <= bestEnd; i++) {
    maxDwellCoverage = Math.max(maxDwellCoverage, vis.stoppedByFrame.get(samples[i]!.frame) ?? 0);
  }
  return maxDwellCoverage;
}

/** Returns the highest verified stopped-dwell coverage among trains that arrived, dwelled stably and departed in view. */
export function verifiedStationTrainCoverage(
  frames: readonly TrafficFrame[],
  options: { readonly lockedCamera: boolean; readonly minDwellFrames: number },
): number {
  const lastFrame = frames.at(-1)?.frame ?? 0;
  const byTrain = new Map<string, TrainSample[]>();
  const visByTrain = new Map<string, TrainVisibility>();

  for (const frame of frames) {
    for (const item of frame.items) {
      if (item.mode !== "train") continue;
      let list = byTrain.get(item.id);
      if (!list) {
        list = [];
        byTrain.set(item.id, list);
      }
      list.push({ frame: frame.frame, x: item.x, y: item.y, at: item.at, stopped: item.stopped });
    }
    for (const sample of frame.visible ?? []) {
      let vis = visByTrain.get(sample.id);
      if (!vis) {
        vis = { stoppedByFrame: new Map(), movingByFrame: new Map() };
        visByTrain.set(sample.id, vis);
      }
      const target = sample.stopped ? vis.stoppedByFrame : vis.movingByFrame;
      target.set(frame.frame, Math.max(sample.ratio, target.get(frame.frame) ?? 0));
    }
  }

  let best = 0;
  for (const [id, samples] of byTrain) {
    const vis = visByTrain.get(id) ?? { stoppedByFrame: new Map(), movingByFrame: new Map() };
    const cov = evaluateTrainTrack(samples, vis, {
      lockedCamera: options.lockedCamera,
      minDwellFrames: options.minDwellFrames,
      lastFrame,
      boundaryStart: boundaryCoverage(frames[0], id),
      boundaryEnd: boundaryCoverage(frames.at(-1), id),
    });
    if (cov > best) best = cov;
  }
  return best;
}
