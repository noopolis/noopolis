import { worldUnitsPerMeter } from "@noopolis/model";
import { smooth, type NormalizedLiveFrame } from "../../../core/index.ts";
import { metres, routeMotion } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { cityDriveSide } from "../layout/city-traffic-config.ts";
import { emergencyRoutes, type PatrolRoute } from "../layout/emergency-routes.ts";
import { boxOverlap } from "../layout/street-box-overlap.ts";
import { parkedClearNudge } from "../layout/street-accident-field.ts";
import { sampleSmoothedLaneCurve } from "../layout/street-road-curves.ts";
import { queuedDistance } from "../layout/street-signal-queue.ts";
import type { SessionTrafficInput } from "../layout/street-traffic-placement.ts";

const wrap = (value: number, period: number): number => ((value%period)+period)%period;
const shift = 180, call = 36, ramp = 4;
const PASS_SLOT = 900, PASS_GUARD = 90, FIRST_PASS_MIN = 360, PASS_CHANCE = 0.65;
const modes = new Set(["drive","car","taxi","van"]);

function slotHash(slot: number, salt: number): number {
  let h = Math.imul(slot ^ salt, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const slotActive = (slot: number): boolean => slot >= 0 && slotHash(slot, 0x13579bdf) < PASS_CHANCE;

function slotRouteIndex(slot: number, count: number): number {
  const raw = Math.floor(slotHash(slot, 0x48151623) * count);
  if (count < 2) return raw;
  for (let prev = slot - 1; prev >= Math.max(0, slot - 4); prev--) {
    if (!slotActive(prev)) continue;
    const prevIdx = Math.floor(slotHash(prev, 0x48151623) * count);
    return prevIdx === raw ? (raw + 1) % count : raw;
  }
  return raw;
}

interface ScheduledPass {
  readonly slot: number;
  readonly route: PatrolRoute;
  readonly model: string;
  readonly medical: boolean;
  readonly siren: boolean;
  readonly pace: number;
  readonly depart: number;
  readonly duration: number;
}

function scheduledPass(slot: number, routes: readonly PatrolRoute[], metre: number): ScheduledPass | null {
  if (!routes.length || !slotActive(slot)) return null;
  const minOff = slot === 0 ? FIRST_PASS_MIN : PASS_GUARD;
  const depart = slot * PASS_SLOT + minOff + slotHash(slot, 0x2468ace0) * (PASS_SLOT - PASS_GUARD - minOff);
  const route = routes[slotRouteIndex(slot, routes.length)]!;
  const medical = slotHash(slot, 0x369cf147) < 0.68;
  const fleet = route.model.replace(/-(ambulance|police)$/, "");
  const model = fleet + (medical ? "-ambulance" : "-police");
  const siren = medical ? slotHash(slot, 0x5a3c9e11) < 0.72 : slotHash(slot, 0x5a3c9e11) < 0.35;
  const pace = siren ? 10.5 + slotHash(slot, 0x6b4d2f88) * 2.0 : 7.5 + slotHash(slot, 0x6b4d2f88) * 1.5;
  const duration = route.length / (pace * metre);
  return { slot, route, model, medical, siren, pace, depart, duration };
}

export function passPoses(routes: readonly PatrolRoute[], tick: number, step: number, scale: number, map: CityMap): TrafficPose[] {
  const seconds = tick * step, metre = worldUnitsPerMeter(scale);
  if (!Number.isFinite(seconds) || seconds < 0) return [];
  const baseSlot = Math.floor(seconds / PASS_SLOT);
  const units: TrafficPose[] = [];
  for (let slot = baseSlot - 1; slot <= baseSlot + 1; slot++) {
    const pass = scheduledPass(slot, routes, metre);
    if (!pass || seconds < pass.depart || seconds > pass.depart + pass.duration) continue;
    const { route, model, medical, siren, pace, depart } = pass;
    const travelAt = (t: number): number => (t * step - depart) * pace * metre;
    const sample = (travel: number) => sampleSmoothedLaneCurve(
      route.curve.points, route.curve.cumLen, route.curve.headings,
      route.start + Math.max(0, Math.min(route.length, travel)),
    );
    const [x, y, z, heading] = sample(travelAt(tick));
    const pulse = wrap(seconds * 2 + slot * 0.17, 1);
    const flash = !siren ? null : pulse < 0.36 ? "port" : pulse >= 0.5 && pulse < 0.86 ? "starboard" : null;
    const id = "response/" + model + "/pass-" + slot;
    units.push({
      id, vehicleId: id, driver: id + "/driver", riderCount: 2,
      at: [x, y + map.groundOffset(x, z), z], heading,
      mode: medical ? "van" : "drive", scale, moving: true, waiting: false,
      response: { model, siren, flash },
      motion: () => routeMotion(travelAt, d => sample(d)[3], { tick, tickSeconds: step, metre }, false),
    });
  }
  return units;
}

// Integral of a trapezoid. A vehicle on a call gains speed over four seconds and
// coasts back down over four. Accumulated travel stays continuous across shifts.
function boost(seconds: number): number {
  const phase = wrap(seconds,shift), lap = Math.floor(seconds/shift);
  return lap*(call-ramp) + (phase < ramp ? phase*phase/(2*ramp) : phase < call-ramp ? phase-ramp/2
    : call-ramp-Math.max(0,call-phase)**2/(2*ramp));
}

export function patrolPose(route: PatrolRoute, index: number, tick: number, step: number, scale: number, map: CityMap): TrafficPose {
  const { model, curve, length } = route;
  const seconds = tick*step, offset = index*call+11+Math.floor(index/5)*17;
  const phase = wrap(seconds+offset,shift), siren = phase < call;
  const pulse = wrap(seconds*2+index*.17,1);
  const flash = !siren ? null : pulse < .36 ? "port" : pulse >= .5 && pulse < .86 ? "starboard" : null;
  const metre = worldUnitsPerMeter(scale), pace = 6.5+index*.13;
  const position = (t: number) => {
    const time = t*step+offset;
    const raw = length*wrap(.077+index*.381966,1) + metre*(pace*t*step+5.5*boost(time));
    const onCall = wrap(time,shift);
    const urgency = smooth(0,ramp,onCall)*(1-smooth(call-ramp,call,onCall));
    if (urgency === 1 || !route.signals.length) return { travel: raw, waiting: false };
    const stop = queuedDistance(raw,route,route.timing,t,pace*metre*step,scale,0,step);
    const delay = wrap(raw-stop.dist+length/2,length)-length/2;
    return { travel: raw-delay*(1-urgency), waiting: stop.waiting && !urgency };
  };
  const sample = (travel: number) => sampleSmoothedLaneCurve(curve.points,curve.cumLen,curve.headings,route.start+wrap(travel,length));
  const { travel, waiting } = position(tick);
  const [x,y,z,heading] = sample(travel);
  const id = "response/"+model+"/"+index;
  return { id, vehicleId: id, driver: id+"/driver", riderCount: 2, at: [x,y+map.groundOffset(x,z),z], heading,
    mode: model.endsWith("-ambulance") ? "van" : "drive", scale, moving: !waiting, waiting,
    response: { model, siren, flash },
    motion: () => routeMotion(t => position(t).travel,d => sample(d)[3],{ tick,tickSeconds: step,metre },waiting) };
}

// Work in the road frame. A driver loses a little distance while pulling to the kerb,
// holds the gap until the light bar has passed and then merges back. Never edit replay data.
function shiftPose(pose: TrafficPose, lateral: number, lag: number, brake: boolean): TrafficPose {
  const [x,y,z] = pose.at!, h = pose.heading ?? 0, c = Math.cos(h), s = Math.sin(h);
  const motion = pose.motion;
  return { ...pose, at: [x!-s*lateral-c*lag,y!,z!+c*lateral-s*lag],
    ...(brake ? motion ? { motion: () => ({ ...motion(), braking: true }) } : { waiting: true } : {}) };
}

function poseHalfBox(pose: TrafficPose, unit: number): readonly [hl: number, hw: number] {
  if (pose.tow?.kind === "flatbed") return [4.5 * unit, 1.15 * unit];
  if (pose.mode === "bus") return [6.0 * unit, 1.28 * unit];
  if (pose.mode === "tram") return [9.0 * unit, 1.23 * unit];
  if (pose.mode === "van") return [2.95 * unit, 1.0 * unit];
  return [2.35 * unit, .92 * unit];
}

function clearOfObstacles(
  x: number, z: number, heading: number, hl: number, hw: number, y: number, unit: number,
  others: readonly TrafficPose[], skipIdx: number, pad = .14, skipSet?: ReadonlySet<TrafficPose>,
): boolean {
  const c = Math.cos(heading), s = Math.sin(heading);
  for (let i = 0; i < others.length; i++) {
    if (i === skipIdx) continue;
    const o = others[i]!;
    if (!o.at || o.offstage || skipSet?.has(o) || o.mode === "signal" || o.mode === "walk" || o.mode === "cycle") continue;
    if (Math.abs((o.at[1] ?? y) - y) > 1.5 * unit) continue;
    const [ohl, ohw] = poseHalfBox(o, unit);
    if (Math.abs(o.at[0]! - x) > hl + ohl + hw + ohw + 2 * unit || Math.abs(o.at[2]! - z) > hl + ohl + hw + ohw + 2 * unit) continue;
    const oh = o.heading ?? 0;
    if (boxOverlap(x, z, c, s, hl, hw, o.at[0]!, o.at[2]!, Math.cos(oh), Math.sin(oh), ohl, ohw, pad * unit) > 0) return false;
  }
  return true;
}

export function yieldToPatrols(base: readonly TrafficPose[], units: readonly TrafficPose[], side: "left" | "right", scale: number, map?: CityMap): TrafficPose[] {
  const result = base.slice(), hand = side === "left" ? -1 : 1, unit = metres(scale);
  const stacked = new Set(base.filter((o, i) => o.parked && o.at && base.some((q, j) => j !== i && !q.parked && q.at && Math.hypot(q.at[0]! - o.at![0]!, q.at[2]! - o.at![2]!) < .1 * unit)));
  const hazards = base.filter(p => p.at && (p.damage || p.tow));
  const nearHazard = (p: TrafficPose) => Boolean(p.at && hazards.some(hz => Math.hypot(p.at![0]! - hz.at![0]!, p.at![2]! - hz.at![2]!) < 95 * unit));
  for (const responder of units) {
    const [x, y = 0, z] = responder.at!, h = responder.heading!, c = Math.cos(h), s = Math.sin(h);
    const [rhl, rhw] = poseHalfBox(responder, unit);
    let dodge = 0, hold = 0;
    for (let i = 0; i < result.length; i++) {
      const car = result[i]!;
      if (!car.at || car.offstage || car.mode === "signal" || car.mode === "walk" || car.mode === "cycle") continue;
      if (car.parked && !hazards.length) continue;
      if (Math.abs((car.at[1] ?? y) - y) > 1.5 * unit) continue;
      const dx = (car.at[0]! - x!) / unit, dz = (car.at[2]! - z!) / unit;
      if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
      const along = c * dx + s * dz, across = c * dz - s * dx, align = Math.cos((car.heading ?? 0) - h);
      const immovable = Boolean(car.damage || car.tow || car.response || !modes.has(car.mode ?? "") || (car.waiting && nearHazard(car)) || (car.parked && hazards.length > 0));
      if (immovable) {
        if (Math.abs(across) < 2.25 && along >= -1.5 && along < 9.0) {
          const [ohl] = poseHalfBox(car, unit);
          hold = Math.max(hold, (rhl + ohl) / unit + 1.8 - along);
        }
        continue;
      }
      if (Math.abs(align) < .84 || Math.abs(across) > 4.4) continue;
      if (!responder.response?.siren) {
        if (align > 0 && Math.abs(across) < 1.86 && along >= 0 && along < 6.9) hold = Math.max(hold, 6.9 - along);
        continue;
      }
      // Both directions react before the unit reaches them. A car facing the
      // unit pulls to the opposite kerb, leaving a corridor down the middle.
      const give = smooth(-13, -6, along) * (1 - smooth(8, 29, along));
      if (!give) continue;
      const lag = car.waiting ? 0 : give * 1.65;
      const aside = align > 0 ? .98 : Math.max(.58, Math.min(1.82, 3.55 + hand * across));
      const shifted = shiftPose(car, hand * unit * give * aside, lag * unit, along > 5);
      const [chl, chw] = poseHalfBox(car, unit);
      const wasClear = clearOfObstacles(car.at[0]!, car.at[2]!, car.heading ?? 0, chl, chw, y, unit, result, i, .05);
      if (!wasClear || clearOfObstacles(shifted.at![0]!, shifted.at![2]!, shifted.heading ?? 0, chl, chw, y, unit, result, i, .10)) {
        result[i] = shifted;
        if (align > 0) dodge = Math.max(dodge, give * Math.max(0, 1.35 - hand * across));
      } else if (align > 0 && Math.abs(across) < 2.1 && along >= -1.0 && along < 8.5) {
        hold = Math.max(hold, (rhl + chl) / unit + 1.8 - along);
      }
    }
    let placed = shiftPose(responder, hold > 0 ? 0 : -hand * unit * Math.min(1.47, dodge), hold * unit, hold > 0);
    if (map && placed.at) {
      const nudge = parkedClearNudge(placed.at[0]!, placed.at[2]!, h, rhl / unit, rhw / unit, -hand, map);
      if (nudge) placed = { ...placed, at: [placed.at[0]! - s * nudge, placed.at[1]!, placed.at[2]! + c * nudge] };
    }
    if (!clearOfObstacles(placed.at![0]!, placed.at![2]!, h, rhl, rhw, y, unit, result, -1, .12, stacked)) {
      let resolved = false;
      for (let back = Math.max(hold, 0) + 1; back <= 120; back += back < 32 ? 1.5 : 2.5) {
        const cand = shiftPose(responder, 0, back * unit, true);
        if (clearOfObstacles(cand.at![0]!, cand.at![2]!, h, rhl, rhw, y, unit, result, -1, .14, stacked)) {
          placed = { ...cand, moving: false, waiting: true };
          resolved = true;
          break;
        }
      }
      if (!resolved) continue;
    } else if (hold > 0) {
      placed = { ...placed, moving: false, waiting: true };
    }
    result.push(placed);
  }
  return result;
}

// Spatial audio hook for a mixer. Each frame replaces all sources, including silence on reset.
export type SirenMix = (seconds: number, sources: readonly TrafficPose[]) => void;

export function emergencyTraffic(_project: string, scale: number, mix?: SirenMix) {
  let known: CityMap | undefined, previous: SessionTrafficInput | undefined;
  let routes: PatrolRoute[] = [];
  const prepare = (map: CityMap | undefined, input: SessionTrafficInput | undefined): void => {
    if (!map) { known = undefined; previous = undefined; routes = []; return; }
    // Only the first frame and a seek carry the network. The following ticks use those same roads.
    if (known !== map || (input && (previous?.road !== input.road || previous?.signals !== input.signals))) {
      routes = emergencyRoutes(map,input,scale);
      known = map;
      previous = input;
    }
  };
  const held = new Map<string, { travel: number; tick: number }>();
  const holdOnHazards = (units: TrafficPose[], base: readonly TrafficPose[], tick: number, step: number, map: CityMap): TrafficPose[] => {
    const unit = metres(scale), hazards = base.filter(p => p.at && (p.damage || p.tow));
    if (!hazards.length) { held.clear(); return units; }
    return units.map((u, idx) => {
      const route = routes[idx];
      if (!u.id || !u.at || !route || route.open) return u;
      const [rhl, rhw] = poseHalfBox(u, unit), y = u.at[1] ?? 0;
      const prev = held.get(u.id);
      if (prev && Math.abs(tick - prev.tick) > 2) held.delete(u.id);
      const near = hazards.some(hz => Math.hypot(u.at![0]! - hz.at![0]!, u.at![2]! - hz.at![2]!) < 110 * unit);
      if (!near && !held.has(u.id)) return u;
      const curClear = clearOfObstacles(u.at[0]!, u.at[2]!, u.heading ?? 0, rhl, rhw, y, unit, base, -1, .14);
      if (curClear && !held.has(u.id)) return u;
      // Find closest route distance and step backward along the patrol curve until cleanly behind the accident queue.
      const len = route.length, stepM = 1.5 * unit;
      let bestS = 0, bestD2 = Infinity;
      for (let s = 0; s <= len; s += 3 * unit) {
        const pt = sampleSmoothedLaneCurve(route.curve.points, route.curve.cumLen, route.curve.headings, route.start + s);
        const d2 = (pt[0]! - u.at[0]!) ** 2 + (pt[2]! - u.at[2]!) ** 2;
        if (d2 < bestD2) { bestD2 = d2; bestS = s; }
      }
      const prevS = held.get(u.id)?.travel;
      let candS = prevS !== undefined ? prevS : bestS;
      const sampleAt = (s: number) => sampleSmoothedLaneCurve(route.curve.points, route.curve.cumLen, route.curve.headings, route.start + wrap(s, len));
      if (prevS !== undefined) {
        const aheadStep = Math.min(12 * unit * Math.max(0.1, (tick - held.get(u.id)!.tick) * step), wrap(bestS - prevS, len));
        const tryS = wrap(prevS + aheadStep, len), pt = sampleAt(tryS);
        if (aheadStep > 0 && aheadStep < 25 * unit && clearOfObstacles(pt[0]!, pt[2]!, pt[3]!, rhl, rhw, y, unit, base, -1, .18)) {
          candS = tryS;
          if (wrap(bestS - candS, len) < 1 * unit) { held.delete(u.id); return u; }
        }
      } else {
        for (let back = stepM; back <= 90 * unit; back += stepM) {
          const s = wrap(bestS - back, len), pt = sampleAt(s);
          if (clearOfObstacles(pt[0]!, pt[2]!, pt[3]!, rhl, rhw, y, unit, base, -1, .18)) { candS = s; break; }
        }
      }
      held.set(u.id, { travel: candS, tick });
      const [px, py, pz, ph] = sampleAt(candS);
      return { ...u, at: [px!, py! + map.groundOffset(px!, pz!), pz!], heading: ph!, moving: false, waiting: true };
    });
  };
  const render = (base: readonly TrafficPose[], map: CityMap | undefined, frame: NormalizedLiveFrame | null | undefined) => {
    prepare(frame ? map : undefined, frame?.traffic as SessionTrafficInput | undefined);
    if (!map || !frame || !routes.length) { held.clear(); mix?.(0,[]); return base; }
    const step = frame.tickSeconds || 1, tick = frame.renderTick;
    const rawUnits = routes[0]?.open
      ? passPoses(routes, tick, step, scale, map)
      : routes.map((route,i) => patrolPose(route,i,tick,step,scale,map));
    const units = holdOnHazards(rawUnits, base, tick, step, map);
    if (!units.length) { mix?.(tick*step,[]); return base; }
    const combined = yieldToPatrols(base,units,cityDriveSide(map.city),scale,map);
    mix?.(tick*step,combined.slice(base.length).filter(pose => pose.response?.siren));
    return combined;
  };
  return Object.assign(render, { prepare });
}
