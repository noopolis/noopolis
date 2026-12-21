import { sampleSmoothedRoadTrail } from "../../worlds/contract/index.ts";
import { blendAtmosphere } from "./live-atmosphere.ts";
import type { FootObservation, FrameAgent, FrameVehicle, Journey, LiveFrame, Pose } from "./live-types.ts";

type NonEmpty<T> = [T, ...T[]];
const nonEmpty = <T>(items: T[] | undefined): items is NonEmpty<T> => !!items?.length;

// Interpolate only between consecutive observations from the same run.
const mix = (a: number, b: number, amount: number): number => a + (b - a) * amount;
function sampleSteps<T>(steps: NonEmpty<T>, amount: number, blend: (a: T, b: T, amount: number) => T): T {
  if (steps.length === 1) return steps[0];
  const offset = amount * (steps.length - 1);
  const lower = Math.min(steps.length - 2, Math.floor(offset));
  const a = steps[lower], b = steps[lower + 1];
  return a === undefined || b === undefined ? steps[0] : blend(a, b, offset - lower);
}
const at = (pose: Pose, i: number): number => pose[i] ?? NaN;
function mixPose(a: Pose, b: Pose, amount: number): Pose {
  const difference = at(b, 3) - at(a, 3);
  return [mix(at(a, 0), at(b, 0), amount), mix(at(a, 1), at(b, 1), amount), mix(at(a, 2), at(b, 2), amount),
    at(a, 3) + Math.atan2(Math.sin(difference), Math.cos(difference)) * amount];
}

// A rail car runs either end first. When its heading turns about by more than this between two samples it has
// reversed at the end of its line: the body stays on the track's axis instead of spinning round in its place.
const REVERSAL = 2.5;
const RAIL_MODES = new Set(["train", "rail", "tram", "subway", "metro", "monorail", "funicular"]);
function mixRailPose(a: Pose, b: Pose, amount: number): Pose {
  let turn = Math.atan2(Math.sin(at(b, 3) - at(a, 3)), Math.cos(at(b, 3) - at(a, 3)));
  if (Math.abs(turn) <= REVERSAL) return mixPose(a, b, amount);
  turn -= Math.sign(turn) * Math.PI;
  return [mix(at(a, 0), at(b, 0), amount), mix(at(a, 1), at(b, 1), amount), mix(at(a, 2), at(b, 2), amount), at(a, 3) + turn * amount];
}

// A recording can also turn a rail car's heading round over several samples, as it pulls in or where it stands. A
// rail car never turns on the spot: its body lies along its last move (or its first heading, before it has moved),
// the end nearer the recorded heading first.
const RAIL_MOVE = 0.05;
function railTrail(trail: NonEmpty<Pose>): NonEmpty<Pose> {
  const moves = trail.map((pose, i) => {
    const from = trail[i - 1];
    if (!from) return undefined;
    const dx = at(pose, 0) - at(from, 0), dz = at(pose, 2) - at(from, 2);
    return Math.hypot(dx, dz) > RAIL_MOVE ? Math.atan2(dz, dx) : undefined;
  });
  let along = moves.find(move => move !== undefined) ?? at(trail[0], 3);
  const [first, ...rest] = trail.map((pose, i): Pose => {
    along = moves[i] ?? along;
    const facing = Math.cos(at(pose, 3) - along) >= 0 ? along : along + Math.PI;
    return [at(pose, 0), at(pose, 1), at(pose, 2), facing];
  });
  return [first ?? trail[0], ...rest];
}

const ROAD_VEHICLE_MODES = new Set(["car", "drive", "van", "taxi"]);

// Simfile records a walker's or road vehicle's corners at the times they were reached.
// Road vehicles smooth multi-segment corners with tangent turning arcs so they never crab or snap.
function footSample(part: FootObservation, time: number, mode?: string): { at: Pose | undefined; footMoving?: boolean } {
  const { trail, trailTimes: times } = part;
  if (!nonEmpty(trail) || !times || times.length !== trail.length) return { at: part.at };
  if (mode && ROAD_VEHICLE_MODES.has(mode) && trail.length >= 3) {
    return { at: sampleSmoothedRoadTrail(trail, times, time), footMoving: time >= at(times, 0) && time < at(times, times.length - 1) };
  }
  if (time < at(times, 0)) return { at: trail[0], footMoving: false };
  let hi = times.length - 1, lo = 0;
  if (time >= at(times, hi)) return { at: trail[hi], footMoving: false };
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (at(times, mid) <= time) lo = mid;
    else hi = mid;
  }
  const a = trail[lo] ?? trail[0], b = trail[hi] ?? trail[0];
  return { at: mixPose(a, b, (time - at(times, lo)) / (at(times, hi) - at(times, lo))),
    footMoving: a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2] };
}

function walkerAt(picture: FrameAgent, next: FrameAgent, amount: number): FrameAgent {
  const interval = next.arrivalFoot || next;
  const first = interval.trailTimes?.[0] ?? 0;
  if (next.exitBody && picture.stage === "riding" && next.stage === "egress" && interval.at && interval.trail?.length && amount >= first) {
    return { ...picture, stage: "egress", stageProgress: Number(next.stageProgress) * (amount - first) / (1 - first || 1),
      ...footSample(interval, amount), awaitingEntry: undefined, vehicleId: undefined, navigation: interval.navigation };
  }
  if (interval.awaitingEntry || (picture.awaitingEntry && amount < first))
    return { ...picture, at: undefined, awaitingEntry: true, navigation: "crowded" };
  if (interval.footSegments?.length) {
    const section = interval.footSegments.find(part => amount >= part.from && amount <= part.to);
    if (!section) return { ...picture, at: undefined, footStage: undefined, navigation: undefined };
    const t = section.to > section.from ? (amount - section.from) / (section.to - section.from) : 1;
    if (section.awaitingEntry || t < (section.trailTimes?.[0] ?? 0))
      return { ...picture, at: undefined, awaitingEntry: true, footStage: section.stage, navigation: "crowded" };
    return { ...picture, ...footSample(section, t), awaitingEntry: section.awaitingEntry, footStage: section.stage, navigation: interval.navigation,
      ...(Number.isFinite(section.startProgress) && { footProgress: mix(Number(section.startProgress), Number(section.endProgress), t) }) };
  }
  if (!interval.at || picture.stage === "riding")
    return picture.at ? { ...picture, at: undefined, footStage: undefined, navigation: undefined } : picture;
  return { ...picture, ...footSample(interval, amount, next.mode ?? picture.mode), awaitingEntry: interval.awaitingEntry, navigation: interval.navigation };
}

interface Track<T extends Journey> { pose?: T; end?: number; motion?: number[] | undefined; hold?: T }
function journey<T extends Journey>(old: T | undefined, next: T, tick: number): Track<T> | null {
  if (!old) return null;
  if (old.from) {
    const arrival = next.place === old.to || (next.from === old.to && (next.departedAt === tick || next.progress === 0));
    if (arrival) return { pose: old, end: 1, motion: next.arrivalMotion };
    if (next.from === old.from && next.to === old.to && next.route === old.route &&
        next.departedAt === old.departedAt && Number(next.progress) >= Number(old.progress))
      return { pose: old, end: Number(next.progress), motion: next.motion };
  } else if (old.place === next.from && next.motion?.length) {
    if (next.service && next.departedAt === tick) return { hold: old };
    return { pose: { ...next, progress: next.motion[0] }, end: Number(next.progress), motion: next.motion };
  }
  return null;
}

// A sampler of the picture between two frames, or null when nothing moves between them.
export type FrameSampler = (amount: number) => LiveFrame;

export function frameTransition(before: LiveFrame | null | undefined, after: LiveFrame, idle = false): FrameSampler | null {
  if (!before || before.loop !== after.loop || before.tick + 1 !== after.tick) return null;
  const previous = new Map(before.agents.map(agent => [agent.id, agent]));
  const tracks = after.agents.map(agent => journey(previous.get(agent.id), agent, after.tick));
  const cars = new Map((before.vehicles || []).map(car => [car.id, car]));
  const vehicleTracks = after.vehicles?.map(car => journey(cars.get(car.id), car, after.tick));
  const traffic = Number.isFinite(before.trafficDistance) && Number.isFinite(after.trafficDistance) && before.trafficDistance !== after.trafficDistance;
  if (!after.scene && !after.weather && !after.daylight && !traffic && !(after.crowd?.travelling) && !tracks.some(Boolean) && !vehicleTracks?.some(Boolean) &&
      !after.vehicles?.some(car => Number(car.trail?.length) > 1)) {
    if (!idle) return null;
    return fraction => fraction >= 1 ? after : { ...before, renderTick: before.tick + Math.max(0, fraction) };
  }

  function along<T extends Journey>(track: Track<T>, amount: number, next: T): T | undefined {
    if (track.hold) return track.hold;
    const start = track.pose;
    if (!start) return undefined;
    const progress = nonEmpty(track.motion) ? sampleSteps(track.motion, amount, mix) : mix(Number(start.progress), Number(track.end), amount);
    if (!start.stage) return { ...start, progress };
    const begin = Number(start.progress), end = Number(track.end);
    const fraction = end > begin ? (progress - begin) / (end - begin) : amount;
    const target = start.stage === next.stage ? Number(next.stageProgress) : start.stage === "waiting" ? 0 : 1;
    return { ...start, progress, stageProgress: mix(Number(start.stageProgress), target, fraction) };
  }
  return amount => {
    if (amount >= 1) return after;
    // A browser frame's timestamp can precede the clock reading that scheduled it.
    amount = Math.max(0, amount);
    const agents = after.agents.map((agent, i) => {
      const track = tracks[i];
      const pose = track && along(track, amount, agent);
      return pose ? walkerAt(pose, agent, amount) : agent;
    });
    const vehicles = after.vehicles?.flatMap((next, i): FrameVehicle[] => {
      const old = cars.get(next.id);
      if (!old) return [];
      const track = vehicleTracks?.[i];
      const car = (track && along(track, amount, next)) || old;
      const rail = RAIL_MODES.has(String(next.mode));
      const where = nonEmpty(next.trail) ? sampleSteps(rail ? railTrail(next.trail) : next.trail, amount, rail ? mixRailPose : mixPose) : old.at;
      const motion = track?.motion;
      if (motion && motion.length > 1) {
        const slice = Math.floor(amount * (motion.length - 1));
        car.waiting = Number(car.progress) < 1 && motion[slice] === motion[slice + 1];
      }
      // The next observation names who is already waiting at the destination platform.
      const approaching = next.stop && next.dwellSince === after.tick && old.stop !== next.stop;
      return [{ ...car, ...(where && { at: where }), ...(approaching && { upcomingExchange: next }),
        ...(old.stop && !next.stop && { dwellUntil: after.tick }) }];
    });
    return { ...after, ...blendAtmosphere(before, after, amount), agents, ...(vehicles && { vehicles }), renderTick: before.tick + amount,
      ...(traffic ? { trafficDistance: mix(Number(before.trafficDistance), Number(after.trafficDistance), amount) } : {}) };
  };
}
