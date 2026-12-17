import { worldUnitsPerMeter } from "@noopolis/model";
import { smooth, type NormalizedLiveFrame } from "../../../core/index.ts";
import { metres, routeMotion } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { cityDriveSide } from "../layout/city-traffic-config.ts";
import { emergencyRoutes, type PatrolRoute } from "../layout/emergency-routes.ts";
import { sampleSmoothedLaneCurve } from "../layout/street-road-curves.ts";
import { queuedDistance } from "../layout/street-signal-queue.ts";
import type { SessionTrafficInput } from "../layout/street-traffic-placement.ts";

const wrap = (value: number, period: number): number => ((value%period)+period)%period;
const shift = 180, call = 36, ramp = 4;
const modes = new Set(["drive","car","taxi","van"]);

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

export function yieldToPatrols(base: readonly TrafficPose[], units: readonly TrafficPose[], side: "left" | "right", scale: number): TrafficPose[] {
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
      const give = smooth(-13,-6,along)*(1-smooth(8,29,along));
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

export function emergencyTraffic(project: string, scale: number, mix?: SirenMix) {
  let known: CityMap | undefined, previous: SessionTrafficInput | undefined;
  let routes: PatrolRoute[] = [];
  const prepare = (map: CityMap | undefined, input: SessionTrafficInput | undefined): void => {
    if (!map) { known = undefined; previous = undefined; routes = []; return; }
    // Only the first frame and a seek carry the network. The following ticks use those same roads.
    if (known !== map || (input && (previous?.road !== input.road || previous?.signals !== input.signals))) {
      routes = emergencyRoutes(map,input,scale,project);
      known = map;
      previous = input;
    }
  };
  const render = (base: readonly TrafficPose[], map: CityMap | undefined, frame: NormalizedLiveFrame | null | undefined) => {
    prepare(frame ? map : undefined, frame?.traffic as SessionTrafficInput | undefined);
    if (!map || !frame || !routes.length) { mix?.(0,[]); return base; }
    const step = frame.tickSeconds || 1, tick = frame.renderTick;
    const units = routes.map((route,i) => patrolPose(route,i,tick,step,scale,map));
    const combined = yieldToPatrols(base,units,cityDriveSide(map.city),scale);
    mix?.(tick*step,combined.slice(base.length).filter(pose => pose.response?.siren));
    return combined;
  };
  return Object.assign(render, { prepare });
}
