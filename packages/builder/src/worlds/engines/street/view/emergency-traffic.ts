import { worldUnitsPerMeter } from "@noopolis/model";
import { smooth, type NormalizedLiveFrame } from "../../../core/index.ts";
import { metres, routeMotion } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { cityDriveSide } from "../layout/city-traffic-config.ts";
import { emergencyRoutes, type PatrolRoute } from "../layout/emergency-routes.ts";
import { patrolGuide, type PlannedPatrol } from "./emergency-guide.ts";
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

export const passPoses = (routes: readonly PatrolRoute[], tick: number, step: number, scale: number, map: CityMap): TrafficPose[] =>
  plannedPasses(routes, tick, step, scale, map).map(p => p.pose);

function plannedPasses(routes: readonly PatrolRoute[], tick: number, step: number, scale: number, map: CityMap): PlannedPatrol[] {
  const seconds = tick * step, metre = worldUnitsPerMeter(scale);
  if (!Number.isFinite(seconds) || seconds < 0) return [];
  const baseSlot = Math.floor(seconds / PASS_SLOT);
  const units: PlannedPatrol[] = [];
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
    units.push({ route, travel: travelAt(tick), pose: {
      id, vehicleId: id, driver: id + "/driver", riderCount: 2,
      at: [x, y + map.groundOffset(x, z), z], heading,
      mode: medical ? "van" : "drive", scale, moving: true, waiting: false,
      response: { model, siren, flash },
      motion: () => routeMotion(travelAt, d => sample(d)[3], { tick, tickSeconds: step, metre }, false),
    } });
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

export const patrolPose = (route: PatrolRoute, index: number, tick: number, step: number, scale: number, map: CityMap): TrafficPose =>
  plannedPatrol(route, index, tick, step, scale, map).pose;

function plannedPatrol(route: PatrolRoute, index: number, tick: number, step: number, scale: number, map: CityMap): PlannedPatrol {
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
  return { route, travel, pose: { id, vehicleId: id, driver: id+"/driver", riderCount: 2, at: [x,y+map.groundOffset(x,z),z], heading,
    mode: model.endsWith("-ambulance") ? "van" : "drive", scale, moving: !waiting, waiting,
    response: { model, siren, flash },
    motion: () => routeMotion(t => position(t).travel,d => sample(d)[3],{ tick,tickSeconds: step,metre },waiting) } };
}

// Work in the road frame. A driver loses a little distance while pulling to the kerb,
// holds the gap until the light bar has passed and then merges back. Never edit replay data.
function shiftPose(pose: TrafficPose, lateral: number, lag: number, brake: boolean): TrafficPose {
  const [x,y,z] = pose.at!, h = pose.heading ?? 0, c = Math.cos(h), s = Math.sin(h);
  const motion = pose.motion;
  return { ...pose, at: [x!-s*lateral-c*lag,y!,z!+c*lateral-s*lag],
    ...(brake ? motion ? { motion: () => ({ ...motion(), braking: true }) } : { waiting: true } : {}) };
}

export function yieldToPatrols(base: readonly TrafficPose[], units: readonly TrafficPose[], side: "left" | "right", scale: number, calm?: (pose: TrafficPose) => number): TrafficPose[] {
  const result = base.slice(), hand = side === "left" ? -1 : 1, unit = metres(scale);
  for (const responder of units) {
    const [x,,z] = responder.at!, h = responder.heading!, c = Math.cos(h), s = Math.sin(h);
    let dodge = 0, hold = 0;
    for (let i=0; i<result.length; i++) {
      const car = result[i]!;
      if (!car.at || !modes.has(car.mode ?? "") || car.parked || car.offstage || car.response?.siren) continue;
      const dx = (car.at[0]!-x!)/unit, dz = (car.at[2]!-z!)/unit;
      if (Math.abs(dx)>30 || Math.abs(dz)>30 || Math.abs(car.at[1]!-responder.at![1]!)>1.5*unit) continue;
      const along = c*dx+s*dz, across = c*dz-s*dx, align = Math.cos((car.heading ?? 0)-h);
      if (Math.abs(align)<.84 || Math.abs(across)>4.4) continue;
      if (!responder.response?.siren) {
        if (align>0 && Math.abs(across)<1.86 && along>=0 && along<6.9) hold = Math.max(hold,6.9-along);
        continue;
      }
      // Both directions react before the unit reaches them. A car facing the
      // unit pulls to the opposite kerb, leaving a corridor down the middle.
      const give = smooth(-13,-6,along)*(1-smooth(8,29,along))*(calm?.(car) ?? 1);
      if (!give) continue;
      const lag = car.waiting ? 0 : give*1.65;
      const aside = align>0 ? .98 : Math.max(.58,Math.min(1.82,3.55+hand*across));
      result[i] = shiftPose(car,hand*unit*give*aside,lag*unit,along>5);
      if (align>0) dodge = Math.max(dodge,give*Math.max(0,1.35-hand*across));
    }
    result.push(shiftPose(responder,-hand*unit*Math.min(1.47,dodge),hold*unit,hold>0));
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
  const guide = patrolGuide(scale);
  const render = (base: readonly TrafficPose[], map: CityMap | undefined, frame: NormalizedLiveFrame | null | undefined) => {
    prepare(frame ? map : undefined, frame?.traffic as SessionTrafficInput | undefined);
    if (!map || !frame || !routes.length) { mix?.(0,[]); return base; }
    const step = frame.tickSeconds || 1, tick = frame.renderTick;
    const planned = routes[0]?.open
      ? plannedPasses(routes, tick, step, scale, map)
      : routes.map((route,i) => plannedPatrol(route,i,tick,step,scale,map));
    const { units, guided, calm } = guide(planned, base, tick, step, map);
    if (!units.length && !guided.length) { mix?.(tick*step,[]); return base; }
    const combined = yieldToPatrols(base,units,cityDriveSide(map.city),scale,calm);
    guide.drawn(combined.slice(base.length));
    combined.push(...guided);
    mix?.(tick*step,combined.slice(base.length).filter(pose => pose.response?.siren));
    return combined;
  };
  return Object.assign(render, { prepare, held: guide.held });
}
