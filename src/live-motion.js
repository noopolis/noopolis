import { blendAtmosphere } from "./live-atmosphere.js";

// Interpolate only between consecutive observations from the same run.
const mix = (a, b, amount) => a + (b - a) * amount;
function sampleSteps(steps, amount, blend) {
  if (steps.length === 1) return steps[0];
  const offset = amount * (steps.length - 1);
  const lower = Math.min(steps.length - 2, Math.floor(offset));
  return blend(steps[lower], steps[lower + 1], offset - lower);
}
function mixPose(a, b, amount) {
  const difference = b[3] - a[3];
  return [mix(a[0], b[0], amount), mix(a[1], b[1], amount), mix(a[2], b[2], amount),
    a[3] + Math.atan2(Math.sin(difference), Math.cos(difference)) * amount];
}

// Simfile records a walker's corners at the times they were reached.
function footSample(part, time) {
  const { trail, trailTimes: times } = part;
  if (!trail?.length || times?.length !== trail.length) return { at: part.at };
  if (time < times[0]) return { at: trail[0], footMoving: false };
  let hi = times.length - 1, lo = 0;
  if (time >= times[hi]) return { at: trail[hi], footMoving: false };
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= time) lo = mid;
    else hi = mid;
  }
  const a = trail[lo], b = trail[hi];
  return { at: mixPose(a, b, (time - times[lo]) / (times[hi] - times[lo])),
    footMoving: a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2] };
}

function walkerAt(picture, next, amount) {
  const interval = next.arrivalFoot || next;
  const first = interval.trailTimes?.[0] ?? 0;
  if (next.exitBody && picture.stage === "riding" && next.stage === "egress" && interval.at && interval.trail?.length && amount >= first) {
    return { ...picture, stage: "egress", stageProgress: next.stageProgress * (amount - first) / (1 - first || 1),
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
      ...(Number.isFinite(section.startProgress) && { footProgress: mix(section.startProgress, section.endProgress, t) }) };
  }
  if (!interval.at || picture.stage === "riding")
    return picture.at ? { ...picture, at: undefined, footStage: undefined, navigation: undefined } : picture;
  return { ...picture, ...footSample(interval, amount), awaitingEntry: interval.awaitingEntry, navigation: interval.navigation };
}
function journey(old, next, tick) {
  if (!old) return null;
  if (old.from) {
    const arrival = next.place === old.to || (next.from === old.to && (next.departedAt === tick || next.progress === 0));
    if (arrival) return { pose: old, end: 1, motion: next.arrivalMotion };
    if (next.from === old.from && next.to === old.to && next.route === old.route &&
        next.departedAt === old.departedAt && next.progress >= old.progress)
      return { pose: old, end: next.progress, motion: next.motion };
  } else if (old.place === next.from && next.motion?.length) {
    if (next.service && next.departedAt === tick) return { hold: old };
    return { pose: { ...next, progress: next.motion[0] }, end: next.progress, motion: next.motion };
  }
  return null;
}

export function frameTransition(before, after, idle = false) {
  if (!before || before.loop !== after.loop || before.tick + 1 !== after.tick) return null;
  const previous = new Map(before.agents.map(agent => [agent.id, agent]));
  const tracks = after.agents.map(agent => journey(previous.get(agent.id), agent, after.tick));
  const cars = new Map((before.vehicles || []).map(car => [car.id, car]));
  const vehicleTracks = after.vehicles?.map(car => journey(cars.get(car.id), car, after.tick));
  const traffic = Number.isFinite(before.trafficDistance) && Number.isFinite(after.trafficDistance) && before.trafficDistance !== after.trafficDistance;
  if (!after.weather && !after.daylight && !traffic && !tracks.some(Boolean) && !vehicleTracks?.some(Boolean) &&
      !after.vehicles?.some(car => car.trail?.length > 1)) {
    if (!idle) return null;
    return fraction => fraction >= 1 ? after : { ...before, renderTick: before.tick + Math.max(0, fraction) };
  }

  const along = (track, amount, next) => {
    if (track.hold) return track.hold;
    const start = track.pose;
    const progress = track.motion?.length ? sampleSteps(track.motion, amount, mix) : mix(start.progress, track.end, amount);
    if (!start.stage) return { ...start, progress };
    const fraction = track.end > start.progress ? (progress - start.progress) / (track.end - start.progress) : amount;
    const end = start.stage === next.stage ? next.stageProgress : start.stage === "waiting" ? 0 : 1;
    return { ...start, progress, stageProgress: mix(start.stageProgress, end, fraction) };
  };
  return amount => {
    if (amount >= 1) return after;
    // A browser frame's timestamp can precede the clock reading that scheduled it.
    amount = Math.max(0, amount);
    const agents = after.agents.map((agent, i) => {
      const track = tracks[i];
      return track ? walkerAt(along(track, amount, agent), agent, amount) : agent;
    });
    const vehicles = after.vehicles?.flatMap((next, i) => {
      const old = cars.get(next.id);
      if (!old) return [];
      const track = vehicleTracks[i];
      const car = track ? along(track, amount, next) : old;
      const at = next.trail?.length ? sampleSteps(next.trail, amount, mixPose) : old.at;
      if (track?.motion?.length > 1) {
        const slice = Math.floor(amount * (track.motion.length - 1));
        car.waiting = car.progress < 1 && track.motion[slice] === track.motion[slice + 1];
      }
      return at ? { ...car, at } : car;
    });
    return { ...after, ...blendAtmosphere(before, after, amount), agents, ...(vehicles && { vehicles }), renderTick: before.tick + amount,
      ...(traffic ? { trafficDistance: mix(before.trafficDistance, after.trafficDistance, amount) } : {}) };
  };
}
