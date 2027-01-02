// Named residents can change rooms while the session still records them at the same address.
import { smooth } from "../../../core/index.ts";
import { mindHomesSettled, isMindControlled, isMindTyping, mindHomeAction, bedMotion, bedside, carried, chairAt, chairHeight, chairSitPose, CHAIR_STRETCH, MODEL_PER_METRE, robotPillowOffset, robotSeatedBack, robotSeatHeight, settledStep,
  settledWalk, sitsOnLegs, walkGaitScale, type BedCover, type SettledWalk, type SitMotion } from "../../../shared/layout/index.ts";
import type { Anchor, HomeActivity, HouseRoutineSpot, IndoorFoot, Placed, WalkPoint } from "../../../shared/layout/index.ts";
import type { StreetAgent, StreetLocate, StreetPose } from "../three/street-movement.ts";
import { WALK_MPS } from "../layout/street-walk-pace.ts";
import type { HomeRequest } from "./street-home-request.ts";

export { homeRequest, type HomeRequest } from "./street-home-request.ts";

/** A rolling-chair office seat as a routine spot so HomeWalks sits on and rises from it cleanly. */
export function officeSeatSpot(anchor: Anchor | undefined, scale: number): HouseRoutineSpot | undefined {
  if (!anchor || anchor.offstage || !anchor.chair || !anchor.inside) return undefined;
  const chair = anchor.chair, floorY = anchor.floorY ?? anchor.at[1];
  return {
    at: [anchor.at[0], chair.at[1] + chair.cushion - robotSeatHeight * scale, anchor.at[2]],
    heading: anchor.heading ?? chair.heading,
    scale,
    inside: anchor.inside,
    ...(anchor.aisleX !== undefined && { aisleX: anchor.aisleX }),
    floorY,
    posture: "seated",
    room: "bedroom",
    ...(anchor.rest && { rest: anchor.rest }),
    chair,
  };
}

/** When a same-building office trip began, for cold-seeking into the middle of rising, walking or sitting. */
export function officeTripRequest(agent: StreetAgent, locate: StreetLocate, scale: number): HomeRequest | undefined {
  if (!agent.from || agent.departedAt === undefined) return undefined;
  const from = locate(agent.from, agent.id);
  if (from.offstage) return undefined;
  const size = Math.min(scale, from.interiorScale ?? scale);
  return { tick: agent.departedAt - 1, from: { place: agent.from, phase: "day", spot: officeSeatSpot(from, size), anchor: from } };
}

type BalconyDoor = NonNullable<HouseRoutineSpot["balconyDoor"]>;
export interface BalconyPassage { door: BalconyDoor; open: number }

const sameDoor = (a: BalconyDoor | undefined, b: BalconyDoor): boolean =>
  a?.place === b.place && a.at.every((v, i) => v === b.at[i]);

interface Walk {
  route: IndoorFoot;
  length: number;
  distance: number;
  waitFor?: { stop: Stop; pose: StreetPose };
  crossing?: { door: BalconyDoor; approach: number; landingSpan: number; outward: boolean; opened: number };
  // Starting after standing up or ending before sitting down, it eases from and to planted feet (walk-settle.ts).
  settled?: SettledWalk;
  fromBed?: number;
}

// A resident can leave the stove for the fridge without changing rooms.
// Retain the action object until a new action, expiration or handover.
// No place filter here. Looking at an older stop must not evict a newer task.
const activityAt = (id: string) => isMindControlled(id) ? mindHomeAction(id, undefined) ?? null : undefined;

interface Stop {
  action: ReturnType<typeof activityAt>;
  typing: boolean;
  place: string | undefined;
  phase: HomeActivity;
  pose: StreetPose;
  point: WalkPoint | undefined;
  cover?: BedCover;
  roll?: number;
  transition?: { pose: StreetPose; cover: BedCover; elapsed: number; waking: boolean };
  balconyDoor?: BalconyDoor;
  walk?: Walk;
  // A seat measured to its floor: sitting down onto it after the walk, and standing up before walking away.
  seat?: SitMotion;
  rise?: { pose: StreetPose; seat: SitMotion; delay: number; duration: number };
  // Runs in simulation seconds: an office trip, which 60x playback finishes inside the same-building trip, and whoever
  // decides alone, whose body must keep up with the next choice.
  simulated?: boolean;
}

// How long sitting down and standing up take, in the clock's seconds, and where one stands beside the seat before
// sitting, in metres at the body's scale: a person out to its side, a little ahead of its middle; a robot, wider and
// stiffer, further out and back from the desk, so its legs and forearms clear the seat and the desk as it turns there.
const SIT_SECONDS = 1.9, RISE_SECONDS = 1.6, BESIDE = [.46, .58] as const, AHEAD = [.08, -.2] as const;
// Before a rolling chair, clear of its corners and the desk edge as it swivels round to face the body.
const CHAIR_STAND = [.72, .95] as const;
// A stable time to finish the last mouthful, including after a seek.
function departure(id: string, seat: SitMotion) {
  if (!seat.dining) return { delay: 0, duration: RISE_SECONDS * (seat.chair ? CHAIR_STRETCH : 1) };
  let seed = 2166136261;
  for (const ch of id) seed = Math.imul(16777619, seed ^ ch.charCodeAt(0));
  const phase = ((seed >>> 0) % 100) / 100;
  return { delay: seat.settled === 1 ? 1.5 * phase : 0, duration: (133 / 24 + Number(!!seat.meal)) * (.94 + .12 * phase) };
}

const settledOf = (stop: Stop | undefined): number | undefined => stop?.rise?.seat.settled ?? stop?.seat?.settled;

export class HomeWalks {
  // Whether a body is drawn as a robot, which stands further from a seat before sitting on it.
  private readonly robot: (id: string) => boolean;
  constructor(robot: (id: string) => boolean = () => false) { this.robot = robot; }
  private stops = new Map<string, Stop>();
  private arrivals = new Map<string, Placed>();
  private lastTick: number | undefined;
  private settled = mindHomesSettled();
  private delta = 0;
  private secondsPerTick = 1;
  private simSecondsPerTick = 1;
  private minute = 0;

  frame(tick: number | undefined, secondsPerTick: number, minute = 0, simSecondsPerTick = secondsPerTick, seeking = false): void {
    this.minute = minute;
    const delta = tick !== undefined && this.lastTick !== undefined ? tick - this.lastTick : 0;
    const settled = mindHomesSettled();
    // At fast playback one picture can span several ticks. Use the same quarter second as seatShift.
    const jump = delta > 1.001 && (seeking || delta * secondsPerTick > .25);
    if (tick === undefined || delta < 0 || jump || settled !== this.settled) { this.stops.clear(); this.arrivals.clear(); }
    this.settled = settled;
    this.delta = Math.max(0, delta);
    this.secondsPerTick = secondsPerTick;
    this.simSecondsPerTick = Math.max(secondsPerTick, simSecondsPerTick);
    this.lastTick = tick;
  }

  // A scheduled visit to another room of the home or office uses the same walk as a clock-driven activity.
  residentFrame(agent: StreetAgent, locate: StreetLocate): StreetAgent {
    if (!agent.moving && !agent.offstage) return agent;
    const dest = agent.to && !agent.offstage ? locate(agent.to, agent.id) : undefined;
    if (dest && !dest.offstage && dest.inside && !agent.vehicleId && !agent.service) {
      const from = agent.from && locate(agent.from, agent.id);
      const office = Boolean(from && !from.offstage && from.chair || dest.chair);
      if (from && !from.offstage && from.inside?.id === dest.inside.id && (office || (from.household || dest.household) && this.stops.has(agent.id))) {
        return { ...agent, moving: false, place: agent.to };
      }
    }
    if (dest && !dest.offstage && (dest.household || dest.chair)) this.arrivals.set(agent.id, dest);
    else this.arrivals.delete(agent.id);
    this.stops.delete(agent.id);
    return agent;
  }

  cached(id: string, place: string | undefined, phase: HomeActivity): StreetPose | undefined {
    const stop = this.stops.get(id);
    if (!stop) return undefined;
    // Sitting down or standing up turns back as soon as the request changes (arrive); a walk or a bed finishes first.
    const asked = stop.place === place && stop.phase === phase && stop.action === activityAt(id) && stop.typing === isMindTyping(id);
    const turning = stop.rise || !stop.walk && stop.seat && stop.seat.settled < 1;
    return asked || !turning && (stop.walk || stop.transition || stop.rise) ? this.sample(stop) : undefined;
  }

  // `since` is when the request began, in ticks, and what was asked before it: the motion runs from then, so a body
  // seeked into the middle of it stands where one played there does.
  arrive(place: string | undefined, phase: HomeActivity, base: StreetPose, anchor: Anchor, spot?: HouseRoutineSpot, since?: HomeRequest): StreetPose {
    if (!this.stops.has(base.id) && since?.from) {
      const savedTick = this.lastTick, savedDelta = this.delta;
      this.lastTick = since.tick;
      this.delta = 0;
      const fromAnchor = since.from.anchor ?? anchor;
      const fromBase = fromAnchor !== anchor && !fromAnchor.offstage ? { ...base, at: fromAnchor.at, heading: fromAnchor.heading ?? base.heading, inside: fromAnchor.inside } : base;
      this.arrive(since.from.place, since.from.phase, fromBase, fromAnchor, since.from.spot, since.from.since);
      this.lastTick = savedTick;
      this.delta = savedDelta;
    }
    const previous = this.stops.get(base.id);
    const simulated = !anchor.offstage && !anchor.household || isMindControlled(base.id);
    const rate = simulated ? this.simSecondsPerTick : this.secondsPerTick, frameSeconds = this.delta * rate;
    const elapsed = since && this.lastTick !== undefined ? Math.max(0, this.lastTick - since.tick) * rate : frameSeconds;
    if (previous && since && frameSeconds > elapsed) this.step(previous, frameSeconds - elapsed);
    const home = !anchor.offstage && anchor.inside ? anchor : undefined;
    const pose = spot ? { ...base, at: spot.at, heading: spot.heading, scale: spot.scale, inside: spot.inside,
      seated: false, posture: spot.posture, rest: spot.rest,
      ...(spot.balconyDoor && { balconyPassage: { door: spot.balconyDoor, open: 1 } }) } : base;
    const point = home && this.walkPoint(home, spot, this.robot(base.id) ? 1 : 0);
    const stop: Stop = { place, phase, action: activityAt(base.id), typing: isMindTyping(base.id), pose: spot?.chair ? this.onChair(pose, spot, base.id) : pose, point, ...(simulated && { simulated }) };
    if (spot?.balconyDoor) stop.balconyDoor = spot.balconyDoor;
    if (spot?.cover) {
      stop.cover = spot.cover;
      if (previous || this.arrivals.has(base.id)) stop.transition = { pose, cover: spot.cover, elapsed: 0, waking: false };
    } else if (previous?.cover) {
      // A room may first have opened after the sleeper settled in it.
      const last = since?.from?.spot;
      if (last?.cover?.clearance && !previous.cover.clearance && home) {
        previous.cover = last.cover;
        previous.point = this.walkPoint(home, last, 0);
      }
      stop.transition = { pose: previous.pose, cover: previous.cover, elapsed: 0, waking: true };
    }
    // Still standing up, the body is beside the seat it leaves, not yet where that walk was going.
    const start = previous?.rise && previous.point ? { ...previous.point, at: [previous.rise.seat.stand[0], previous.point.at[1], previous.rise.seat.stand[2]] as [number, number, number] } : previous?.point ?? this.arrivals.get(base.id);
    this.arrivals.delete(base.id);
    let route: IndoorFoot | undefined;
    if (start?.inside && point && home?.indoor && start.inside.id === point.inside?.id) {
      route = home.indoor(start, point);
      const length = route.legs?.reduce((sum, leg) => sum + leg.span, 0) ?? 0;
      if (length > .001) {
        stop.walk = { route, length, distance: 0 };
        this.balconyCrossing(stop.walk, stop.balconyDoor, previous);
      }
    }
    // Leaving a seat measured to its floor, the body first stands up from it, from however far it has settled, facing
    // the way it walks off.
    const settled = settledOf(previous), sitting = previous?.rise?.seat ?? previous?.seat;
    if (previous && sitting && settled && settled > 0 && stop.walk) {
      const facing = stop.walk.route(0, Number(pose["interiorScale"] ?? pose.scale ?? 1)).heading;
      stop.rise = { ...departure(base.id, sitting), pose: previous.rise?.pose ?? previous.pose, seat: { ...sitting, settled, facing } };
    }
    // Coming to one, it sits down after the walk, from where it stood beside the seat; with no walk, as it was, facing
    // as it did while standing up from it.
    if (spot && point && sitsOnLegs(spot.rest) && spot.posture === "seated") {
      const end = stop.walk?.route(1, Number(pose["interiorScale"] ?? pose.scale ?? 1)).heading;
      const chairFloor = spot.chair?.at[1] ?? spot.floorY;
      const stand: [number, number, number] = [point.at[0], chairFloor, point.at[2]];
      stop.seat = { stand, ...(spot.dining && { dining: true }),
        ...(spot.dining && spot.rest?.kind === "table" && (!spot.rest.act || spot.rest.act === "eat") && { meal: true }),
        ...(spot.dining && spot.rest?.act === "scroll" && { reading: { elapsed: 0, remaining: Infinity } }),
        ...(spot.rest?.act === "read" && spot.room === "bedroom" && { reading: { elapsed: stop.walk ? 0 : Infinity, remaining: Infinity } }),
        facing: end ?? sitting?.facing ?? spot.heading, settled: stop.walk ? 0 : settled ?? 1,
        ...spot.chair && { chair: { ...spot.chair, height: Number(stop.pose.at?.[1]) + robotSeatHeight * spot.scale - chairFloor } } };
    }
    const phone = spot?.rest?.kind === "stand" && (spot.rest.act === "scroll" || spot.rest.act === "call");
    const rises = !!stop.rise, sits = !!stop.seat && stop.walk !== undefined;
    if (stop.walk && previous?.cover?.clearance) {
      const edge = previous.cover.edge;
      stop.walk.fromBed = (previous.pose.heading ?? 0) + (edge ? edge * Math.PI / 2 : Math.PI);
      stop.walk.settled = settledWalk(stop.walk.length, walkGaitScale(pose), true, true);
    } else if (stop.walk && !stop.walk.crossing && (rises || sits || phone))
      stop.walk.settled = settledWalk(stop.walk.length, walkGaitScale(pose), rises, true);
    this.stops.set(base.id, stop);
    return this.sample(stop, elapsed);
  }

  private balconyCrossing(walk: Walk, destination: BalconyDoor | undefined, previous: Stop | undefined): void {
    const door = destination ?? previous?.balconyDoor, legs = walk.route.legs;
    if (!door || !legs) return;
    // The two balcony legs join the rail, threshold and inner landing.
    const outward = !!destination;
    const crossingLegs = outward ? legs.slice(-2) : legs.slice(0, 2);
    const span = crossingLegs.reduce((sum, leg) => sum + leg.span, 0);
    const landingSpan = (outward ? legs.at(-3) : legs[2])?.span ?? 0;
    let opened = outward ? 0 : 1;
    for (const other of this.stops.values()) {
      if (other === previous) continue;
      if (sameDoor(other.balconyDoor, door)) opened = 1;
      const crossing = other.walk?.crossing;
      if (previous && sameDoor(crossing?.door, door))
        walk.waitFor = { stop: other, pose: previous.pose };
    }
    walk.crossing = { door, outward, landingSpan, approach: outward ? Math.max(0, walk.length - span) : span, opened };
  }

  private walkPoint(home: Placed, spot: HouseRoutineSpot | undefined, body: 0 | 1): WalkPoint {
    if (!spot) return home;
    if (spot.stand) return { at: spot.stand, inside: spot.inside };
    if (spot.cover) {
      const [x, , z] = bedside(spot.cover, spot.scale), c = Math.cos(spot.heading), s = Math.sin(spot.heading);
      // A straight line from the door to the far side can cut through the mattress.
      const point = (u: number): WalkPoint["at"] => [spot.at[0] + u*c - z*s, spot.floorY, spot.at[2] + u*s + z*c];
      const foot = robotPillowOffset * spot.scale - spot.cover.length - .24 * spot.scale;
      return { at: point(x), inside: spot.inside, approach: spot.cover.edge ? point(foot) : undefined };
    }
    if (sitsOnLegs(spot.rest) && spot.posture === "seated") {
      // Beside the seat on its aisle side, so the walk never ends in the chair or under the desk.
      const metre = MODEL_PER_METRE * spot.scale, beside = BESIDE[body], ahead = AHEAD[body];
      if (spot.chair) {
        // Before the chair rolled out and swivelled to face that side.
        const out = carried(spot.chair, chairAt(spot.chair, 1), spot.at, spot.heading), h = out.heading;
        return { at: [out.at[0] + CHAIR_STAND[body] * metre * Math.cos(h), spot.floorY, out.at[2] + CHAIR_STAND[body] * metre * Math.sin(h)], inside: spot.inside,
          aisleX: spot.aisleX };
      }
      const c = Math.cos(spot.heading), s = Math.sin(spot.heading);
      const side = Math.abs(s) > .3 && spot.aisleX !== undefined ? Math.sign((spot.aisleX - spot.at[0]) * -s) || 1 : 1;
      return { at: [spot.at[0] + ahead * metre * c - side * beside * metre * s, spot.floorY, spot.at[2] + ahead * metre * s + side * beside * metre * c],
        inside: spot.inside, aisleX: spot.aisleX };
    }
    return { at: [spot.at[0], spot.floorY, spot.at[2]], inside: spot.inside, aisleX: spot.aisleX };
  }

  // A seat on a rolling chair: its cushion at the height the sitter needs, within the chair's lift (a robot cannot bend
  // its legs to any other), and the body on it as drawn, not as the room's seat was measured.
  private onChair(pose: StreetPose, spot: HouseRoutineSpot, id: string): StreetPose {
    // Its legs cannot bend to another height: the cushion rides just over their length, so its feet clear the floor
    // as the chair rolls with it.
    const chair = spot.chair!, robot = this.robot(id), height = chairHeight(chair, robot ? robotSeatHeight * spot.scale + .01 * chair.scale[1] : undefined);
    const floor = chair.at[1], seat = floor + height, was = floor + (spot.rest?.floor ?? height), rest = spot.rest && { ...spot.rest, floor: height,
      ...spot.rest.top !== undefined && { top: spot.rest.top + was - seat } };
    // A robot sits forward enough that its back clears the backrest and its shins clear the cushion front edge.
    const c = Math.cos(chair.heading), s = Math.sin(chair.heading), along = (spot.at[0] - chair.at[0]) * c + (spot.at[2] - chair.at[2]) * s;
    const forward = robot ? Math.max(0, robotSeatedBack * spot.scale - chair.back - along, .24 * chair.scale[2] - .13 * spot.scale - along) : 0;
    return { ...pose, at: [spot.at[0] + forward * c, seat - robotSeatHeight * spot.scale, spot.at[2] + forward * s], ...rest && { rest } };
  }

  private sample(stop: Stop, seconds = this.delta * (stop.simulated ? this.simSecondsPerTick : this.secondsPerTick)): StreetPose {
    const pose = this.step(stop, seconds);
    return pose.sit?.chair ? chairSitPose(pose) : pose;
  }

  // The stop `seconds` on. Each part hands the time it did not use to the next, so many short frames and one long one
  // end in the same place.
  private step(stop: Stop, seconds: number): StreetPose {
    const t = stop.transition;
    // Leave the sheet before walking away. Walk to the edge before climbing in.
    if (t && (!stop.walk || t.waking)) {
      const length = t.waking ? t.cover.clearance ? 24 : 8 : 6;
      t.elapsed += seconds;
      if (t.elapsed < length) {
        const part = t.elapsed / length;
        // A short stretch, then time to turn, sit and put weight on the heels.
        const exit = !t.waking ? 1 - part : !t.cover.clearance ? part
          : part + .1 * Math.sin(part * Math.PI);
        return { ...t.pose, bed: bedMotion(t.cover, t.pose.id, this.minute, exit) };
      }
      seconds = t.elapsed - length;
      delete stop.transition;
    }
    // Stand up before walking away; sit down once there.
    if (stop.rise) {
      const { seat, duration: length } = stop.rise;
      const wait = Math.min(seconds, stop.rise.delay);
      stop.rise.delay -= wait;
      if (stop.rise.delay > 0) return stop.rise.pose;
      seconds -= wait;
      seat.settled -= seconds / length;
      if (seat.settled > 0) return { ...stop.rise.pose, sit: { ...seat, rising: true } };
      seconds = -seat.settled * length;
      delete stop.rise;
    }
    const { walk, pose } = stop;
    if (!walk) {
      if (stop.seat && stop.seat.settled < 1) {
        const duration = stop.seat.dining ? 136 / 24 + Number(!!stop.seat.meal) : SIT_SECONDS * (stop.seat.chair ? CHAIR_STRETCH : 1);
        const left = (1 - stop.seat.settled) * duration;
        stop.seat.settled = Math.min(1, stop.seat.settled + seconds / duration);
        seconds = Math.max(0, seconds - left);
        if (stop.seat.settled < 1) return { ...pose, sit: { ...stop.seat } };
      }
      if (stop.seat?.reading) {
        const reading = stop.seat.reading;
        reading.elapsed += seconds;
        return { ...pose, sit: { ...stop.seat, reading: { ...reading } } };
      }
      // Seated on a rolling chair, the chair is drawn with the body, where it was rolled to.
      if (stop.seat?.chair) return { ...pose, sit: { ...stop.seat } };
      if (!stop.cover) return pose;
      const bed = bedMotion(stop.cover, pose.id, this.minute);
      // Fast playback can cross the whole turn in one tick. Keep it visible between clock seeks.
      if (stop.roll !== undefined) bed.roll = stop.roll + Math.max(-seconds * .8, Math.min(seconds * .8, bed.roll - stop.roll));
      stop.roll = bed.roll;
      return { ...pose, bed };
    }
    if (walk.waitFor) {
      if (walk.waitFor.stop.walk && this.stops.get(walk.waitFor.stop.pose.id) === walk.waitFor.stop) return walk.waitFor.pose;
      delete walk.waitFor;
    }
    const scale = Number(pose["interiorScale"] ?? pose.scale ?? 1);
    const speed = WALK_MPS * scale, crossing = walk.crossing;
    let distance = walk.distance + seconds * speed;
    let passage: BalconyPassage | undefined;
    if (crossing && (crossing.outward ? distance >= crossing.approach : distance <= crossing.approach)) {
      if (crossing.outward && crossing.opened < 1) {
        const seconds = (distance - crossing.approach) / speed;
        const wait = Math.min(1 - crossing.opened, seconds);
        crossing.opened += wait;
        distance = crossing.approach + (seconds - wait) * speed;
      }
      passage = { door: crossing.door, open: crossing.opened };
    }
    walk.distance = distance;
    const settled = walk.settled && settledStep(walk.settled, distance, walkGaitScale(pose));
    const end = walk.settled?.total ?? walk.length;
    if (walk.distance >= end) { delete stop.walk; return this.step(stop, (walk.distance - end) / speed); }
    const step = { ...walk.route((settled?.distance ?? walk.distance) / walk.length, scale), ...settled && { step: settled.step, passing: settled.passing } };
    if (walk.settled && walk.fromBed !== undefined && distance < walk.settled.ease) {
      const turn = walk.fromBed - step.heading;
      step.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - smooth(0, walk.settled.ease, distance));
    }
    if (walk.settled?.end && !stop.seat && pose.heading !== undefined) {
      const out = walk.settled.total - walk.distance;
      if (out < walk.settled.ease && walk.settled.ease > 0) {
        const turn = smooth(1, 0, out / walk.settled.ease);
        step.heading += Math.atan2(Math.sin(pose.heading - step.heading), Math.cos(pose.heading - step.heading)) * turn;
      }
    }
    const [x, y, z] = step.at;
    // The balcony legs already carry the surface height. Blend out the indoor deck offset on the approach.
    let deck = 1;
    if (crossing) {
      const fromLanding = crossing.outward ? crossing.approach - distance : distance - crossing.approach;
      deck = Math.max(0, Math.min(1, fromLanding / Math.max(.001, crossing.landingSpan)));
    }
    return { ...pose, ...step, at: [x, y + deck * .14 * step.scale, z], scale: pose.scale, posture: "standing", rest: undefined, moving: !passage || passage.open >= 1, seated: false, balconyPassage: passage };
  }
}
