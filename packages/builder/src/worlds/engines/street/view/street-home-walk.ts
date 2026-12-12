// Named residents can change rooms while the session still records them at the same address.
import { bedMotion, bedside, robotPillowOffset, type BedCover } from "../../../shared/layout/index.ts";
import type { Anchor, HomeActivity, HouseRoutineSpot, IndoorFoot, Placed, WalkPoint } from "../../../shared/layout/index.ts";
import type { StreetAgent, StreetLocate, StreetPose } from "../three/street-movement.ts";
import { WALK_MPS } from "../layout/street-walk-pace.ts";

interface Stop {
  place: string | undefined;
  phase: HomeActivity;
  pose: StreetPose;
  point: WalkPoint | undefined;
  cover?: BedCover;
  roll?: number;
  transition?: { pose: StreetPose; cover: BedCover; elapsed: number; waking: boolean };
  walk?: { route: IndoorFoot; length: number; distance: number };
}

export class HomeWalks {
  private stops = new Map<string, Stop>();
  private arrivals = new Map<string, Placed>();
  private lastTick: number | undefined;
  private seconds = 0;
  private minute = 0;

  frame(tick: number | undefined, secondsPerTick: number, minute = 0): void {
    this.minute = minute;
    const delta = tick !== undefined && this.lastTick !== undefined ? tick - this.lastTick : 0;
    if (tick === undefined || delta < 0 || delta > 1.001) { this.stops.clear(); this.arrivals.clear(); }
    this.seconds = Math.max(0, delta) * secondsPerTick;
    this.lastTick = tick;
  }

  // A scheduled visit to another room of the home uses the same walk as a clock-driven activity.
  residentFrame(agent: StreetAgent, locate: StreetLocate): StreetAgent {
    if (!agent.moving && !agent.offstage) return agent;
    const dest = agent.to && !agent.offstage ? locate(agent.to, agent.id) : undefined;
    if (dest && !dest.offstage && dest.inside && !agent.vehicleId && !agent.service) {
      const from = agent.from && locate(agent.from, agent.id);
      if (from && !from.offstage && from.inside?.id === dest.inside.id && (from.household || dest.household) && this.stops.has(agent.id)) {
        return { ...agent, moving: false, place: agent.to };
      }
    }
    if (dest && !dest.offstage && dest.household) this.arrivals.set(agent.id, dest);
    else this.arrivals.delete(agent.id);
    this.stops.delete(agent.id);
    return agent;
  }

  cached(id: string, place: string | undefined, phase: HomeActivity): StreetPose | undefined {
    const stop = this.stops.get(id);
    return stop && (stop.walk || stop.transition || (stop.place === place && stop.phase === phase)) ? this.sample(stop) : undefined;
  }

  arrive(place: string | undefined, phase: HomeActivity, base: StreetPose, anchor: Anchor, spot?: HouseRoutineSpot): StreetPose {
    const previous = this.stops.get(base.id);
    const home = !anchor.offstage && anchor.inside ? anchor : undefined;
    const pose = spot ? { ...base, at: spot.at, heading: spot.heading, scale: spot.scale, inside: spot.inside,
      seated: false, posture: spot.posture, rest: spot.rest } : base;
    const point = home && this.walkPoint(home, spot);
    const stop: Stop = { place, phase, pose, point };
    if (spot?.cover) {
      stop.cover = spot.cover;
      if (previous || this.arrivals.has(base.id)) stop.transition = { pose, cover: spot.cover, elapsed: 0, waking: false };
    } else if (previous?.cover) {
      stop.transition = { pose: previous.pose, cover: previous.cover, elapsed: 0, waking: true };
    }
    const start = previous?.point ?? this.arrivals.get(base.id);
    this.arrivals.delete(base.id);
    if (start?.inside && point && home?.indoor && start.inside.id === point.inside?.id) {
      const route = home.indoor(start, point), length = route.legs?.reduce((sum, leg) => sum + leg.span, 0) ?? 0;
      if (length > .001) stop.walk = { route, length, distance: 0 };
    }
    this.stops.set(base.id, stop);
    return this.sample(stop);
  }

  private walkPoint(home: Placed, spot: HouseRoutineSpot | undefined): WalkPoint {
    if (!spot) return home;
    if (spot.cover) {
      const [x, , z] = bedside(spot.cover, spot.scale), c = Math.cos(spot.heading), s = Math.sin(spot.heading);
      // A straight line from the door to the far side can cut through the mattress.
      const point = (u: number): WalkPoint["at"] => [spot.at[0] + u*c - z*s, spot.floorY, spot.at[2] + u*s + z*c];
      const foot = robotPillowOffset * spot.scale - spot.cover.length - .24 * spot.scale;
      return { at: point(x), inside: spot.inside, approach: spot.cover.edge ? point(foot) : undefined };
    }
    return { at: [spot.at[0], spot.floorY, spot.at[2]], inside: spot.inside, aisleX: spot.aisleX };
  }

  private sample(stop: Stop): StreetPose {
    const t = stop.transition;
    // Leave the sheet before walking away. Walk to the edge before climbing in.
    if (t && (!stop.walk || t.waking)) {
      t.elapsed += this.seconds;
      const progress = t.elapsed / (t.waking ? 8 : 6);
      if (progress < 1) return { ...t.pose, bed: bedMotion(t.cover, t.pose.id, this.minute, t.waking ? progress : 1 - progress) };
      delete stop.transition;
    }
    const { walk, pose } = stop;
    if (!walk) {
      if (!stop.cover) return pose;
      const bed = bedMotion(stop.cover, pose.id, this.minute);
      // Fast playback can cross the whole turn in one tick. Keep it visible between clock seeks.
      if (stop.roll !== undefined) bed.roll = stop.roll + Math.max(-this.seconds * .8, Math.min(this.seconds * .8, bed.roll - stop.roll));
      stop.roll = bed.roll;
      return { ...pose, bed };
    }
    const scale = Number(pose["interiorScale"] ?? pose.scale ?? 1);
    walk.distance += this.seconds * WALK_MPS * scale;
    if (walk.distance >= walk.length) { delete stop.walk; return this.sample(stop); }
    const step = walk.route(walk.distance / walk.length, scale);
    const [x, y, z] = step.at;
    return { ...pose, ...step, at: [x, y + .14 * step.scale, z], scale: pose.scale, posture: "standing", rest: undefined, moving: true, seated: false };
  }
}
