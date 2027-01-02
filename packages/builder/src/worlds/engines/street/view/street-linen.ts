import { simulationSource, type SimWorld, type Society } from "@noopolis/model";
import { parse } from "yaml";
import { realHome, type NormalizedLiveFrame } from "../../../core/index.ts";
import { dishesAt, dishSpots, thingsAt, thingSpots, isMindControlled, mindHomeAction, linenAt, linenFrame, linenPlan, LINEN_MINUTES, robotSeatHeight, type HouseRoutineSpot, type LinenPlan, type PlacedBed,
  type SceneCamera, type Sleeper, type streetLocator } from "../../../shared/layout/index.ts";
import { coupleFlat, modernHome, nearHome, preloadHome } from "./street-home-range.ts";
import { seatShift, type SeatProgress } from "./street-seat-shift.ts";
import type { StreetPose } from "../three/street-movement.ts";
import type { StreetCut } from "./street-playback-types.ts";

type Schedule = Pick<ReturnType<typeof streetLocator>, "houseSpot" | "housePhase" | "bed" | "seatIn">;

// The first awake minute from the actual household schedule, including people who go out to work.
function wake(schedule: Schedule, home: string, id: string): number {
  let lo = 0, hi = 720;
  while (hi > lo) {
    const mid = (lo + hi) >> 1;
    if (schedule.housePhase(home, mid, id) === "sleep") lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function sleepPartners(project: Pick<Society, "people" | "relations">): ReadonlyMap<string, string> {
  const partners = new Map<string, string>();
  const adults = new Set(project.people.filter(p => p.householdRole !== "child" &&
    p.age !== undefined && p.age >= 18).map(p => p.id));
  for (const { type, from, to } of project.relations) {
    if (type !== "Is partnered with" || !adults.has(from) || !adults.has(to)) continue;
    partners.set(from, to);
    partners.set(to, from);
  }
  return partners;
}

// Whoever decides alone eats for as long as their own act lasts, at any hour.
function ownMeal(id: string, home: string, minute: number): { elapsed: number; duration: number } | undefined {
  const act = mindHomeAction(id, home);
  if (act?.prop !== "table" || act.action !== "eat" || act.startedSec === undefined || act.untilSec === undefined) return;
  const duration = act.untilSec - act.startedSec, since = ((minute * 60 - act.startedSec) % 86400 + 86400) % 86400;
  // The picture can trail the news by a moment.
  return { elapsed: since > 43200 ? 0 : Math.min(since, duration), duration };
}

export function streetLinen(project: Society, schedule: Schedule) {
  const modern = modernHome(project);
  const lockdown = coupleFlat(project);
  const homes = new Map<string, string>();
  const books = new Map<string, { at: readonly number[]; turn: readonly number[]; side: number }>();
  const partners = sleepPartners(project);
  const spans = new Map<string, { start: number; end: number }>();
  const seats: SeatProgress = new Map();
  let near = false, diningUnit = 0;
  let previous: readonly PlacedBed[] | undefined, previousDay = -1, seed: string | undefined;
  let plans: LinenPlan[] = [];
  const hands = new Map<string, LinenPlan>();
  function planFloor(beds: readonly PlacedBed[], day: number): void {
    seed ??= project.worldFiles?.Simfile ? (parse(simulationSource(project)) as SimWorld).clock.seed : project.id;
    const groups = new Map<string, Sleeper[]>();
    homes.clear();
    books.clear();
    for (const bed of beds) {
      const person = project.people.find(p => p.id === bed.id);
      const home = person?.teamIds.find(id => project.teams.some(t => t.id === id && t.groupType === "Household"));
      if (!person || !home) continue;
      homes.set(person.id, home);
      const seat = lockdown && schedule.seatIn(home, person.id, "bedroom");
      if (seat) books.set(person.id, { at: seat.at, turn: [Math.cos(seat.heading), Math.sin(seat.heading)], side: -bed.cover.edge });
      const group = groups.get(bed.cover.id) ?? [];
      group.push({ bed, person, wake: wake(schedule, home, person.id) });
      groups.set(bed.cover.id, group);
    }
    plans = Array.from(groups.values(), group => linenPlan(group, seed!, day, minute =>
      group.some(({ bed }) => {
        const phase = schedule.housePhase(homes.get(bed.id)!, minute, bed.id);
        return phase === "sleep" || phase === "nap";
      })));
    previous = beds;
    previousDay = day;
  }

  function open(cut: StreetCut | undefined, camera: SceneCamera, frame: NormalizedLiveFrame | null | undefined,
    interior?: readonly Pick<StreetPose, "id">[]): void {
    hands.clear();
    const beds = cut?.inside?.beds, minute = frame?.daylight?.minute ?? frame?.localMinute;
    if (!modern || !cut || !beds?.length || minute === undefined || !frame || (cut.amount ?? 1) < .99) {
      if (cut) delete cut.flat;
      near = false; homes.clear();
      previous = undefined; plans = [];
      return;
    }
    const elapsed = frame.renderTick * (frame.tickSeconds ?? 60) / 60;
    const day = Math.round(((project.liveSession?.startMinute ?? 0) + elapsed - minute) / 1440);
    if (previous !== beds || day !== previousDay) {
      spans.clear();
      planFloor(beds, day);
    }
    if (!plans.length) { delete cut.flat; return; }
    const fixtures = cut.inside?.fixtures ?? [];
    diningUnit = fixtures.find(f => f.name === "cooker-60")?.scale[1] ?? 0;
    const residents = realHome(project, cut.id);
    near = nearHome(cut, camera, lockdown || residents, near);
    const preload = near || preloadHome(cut, camera, lockdown || residents);
    // A view can suggest a chore only to a scheduled resident. A mind already has its own activity.
    const available = (bed: PlacedBed) => !isMindControlled(bed.id) && (!interior || interior.some(p => p.id === bed.id));
    const states = plans.map(plan => {
      const state = linenAt(plan, minute);
      if (plan.habit === "leave" || state.stage === "sleep") return state;
      if (plan.berths.every(bed => isMindControlled(bed.id))) return linenAt({ ...plan, habit: "leave" }, minute);
      // The usual keeper may have left for work. Only a resident of this
      // bed still in the room can move its sheet.
      const keeper = available(plan.keeper) ? plan.keeper : plan.berths.find(available);
      if (near && keeper) hands.set(keeper.id, plan);
      if (state.stage !== "making" && state.stage !== "stripping" && state.stage !== "fresh") return state;
      if (!keeper) return linenAt(plan, (state.stage === "fresh" ? plan.replace : plan.start) - .1);
      if (keeper !== plan.keeper) state.plan = { ...plan, keeper };
      return state;
    });
    cut.flat = { beds: states, fixtures, near, preload, lockdown, ...(residents && { residents: true }), floor: cut.inside, eye: camera.perspective?.eye };
    const dishes = [...new Set(homes.values())].flatMap(home => dishSpots(dishesAt(home), (id, room) => schedule.seatIn(home, id, room), fixtures, near && lockdown));
    if (dishes.length) cut.flat.dishes = dishes;
    const things = [...new Set(homes.values())].flatMap(home => thingSpots(thingsAt(home), room => schedule.seatIn(home, "", room), fixtures));
    if (things.length) cut.flat.things = things;
    if (near && lockdown) {
      const now = minute + (frame.daylight ? 0 : (frame.renderTick - frame.tick) * (frame.tickSeconds ?? 60) / 60);
      const meals = new Map<string, { elapsed: number; duration: number }>();
      for (const [id, home] of homes) {
        if (isMindControlled(id)) {
          const meal = ownMeal(id, home, now);
          if (meal) meals.set(id, meal);
          continue;
        }
        let span = spans.get(id);
        if (!span || now < span.start || now >= span.end) {
          const eating = (m: number) => schedule.housePhase(home, (m + 1440) % 1440, id) === "eat";
          let start = Math.floor(now), end = start + 1;
          if (!eating(start)) continue;
          while (end - start < 1440 && eating(start - 1)) start--;
          while (end - start < 1440 && eating(end)) end++;
          spans.set(id, span = { start, end });
        }
        meals.set(id, { elapsed: (now - span.start) * 60, duration: (span.end - span.start) * 60 });
      }
      cut.flat.meals = meals;
      cut.flat.books = [...books.keys()].some(id => isMindControlled(id))
        ? new Map([...books].filter(([id]) => !isMindControlled(id))) : books;
    }
    if (near) cut.flat.night = { minute: day * 1440 + minute, seed: project.worldFiles?.Simfile ? seed! : "home", partners };
    if ((lockdown || residents) && near) {
      const night = new Set<string>();
      for (const [id, home] of homes) if (minute < wake(schedule, home, id) + 6) night.add(id);
      cut.flat.pyjamas = night;
    }
  }

  const chore = (id: string, minute?: number): LinenPlan | undefined => {
    const plan = hands.get(id);
    if (!plan || minute === undefined || isMindControlled(id)) return;
    // Remain by the bed for the last pat, before starting the next walk.
    const end = (plan.habit === "wash" && minute >= plan.replace ? plan.replace : plan.start) + LINEN_MINUTES;
    if (minute >= end && minute < end + .1) return plan;
    const { stage } = linenAt(plan, minute);
    return stage === "making" || stage === "stripping" || stage === "fresh" ? plan : undefined;
  };
  function houseSpot(home: string, id: string, minute: number | undefined): HouseRoutineSpot | undefined {
    const plan = chore(id, minute), bed = plan && schedule.bed(home, id);
    if (!bed) {
      const spot = schedule.houseSpot(home, id, minute);
      if (!spot || !near || !lockdown || homes.get(id) !== home) return spot;
      if (spot.cover) return { ...spot, cover: { ...spot.cover, clearance: .265 } };
      if (spot.posture !== "seated" || !spot.rest) return spot;
      const berth = schedule.bed(home, id);
      if (!berth) return spot;
      const floor = spot.at[1] + robotSeatHeight * spot.scale - (berth.at[1] - berth.cover.height);
      const seat = { ...spot, rest: { ...spot.rest, floor } };
      if ((spot.rest.kind === "table" || spot.rest.kind === "desk") && diningUnit) {
        const c = Math.cos(spot.heading), s = Math.sin(spot.heading);
        const side = id === "mara" ? .97 : -.97;
        const stand: HouseRoutineSpot["stand"] = [spot.at[0] + (s * side - c * .235) * diningUnit, spot.floorY,
          spot.at[2] - (c * side + s * .235) * diningUnit];
        return { ...seat, stand, dining: true };
      }
      if (spot.rest.kind === "sofa" || spot.rest.kind === "chair") {
        const step = spot.scale * .55;
        seat.stand = [spot.at[0] + Math.cos(spot.heading) * step, spot.floorY, spot.at[2] + Math.sin(spot.heading) * step];
      }
      return seat;
    }
    const { unit, width, point } = linenFrame(bed), edge = bed.cover.edge, floor = -bed.cover.height / unit;
    const at = edge ? point(edge * (width / 2 + .256), floor, .72) : point(bed.cover.offset / unit, floor, 2.08);
    return { at, floorY: at[1] - .14 * bed.scale, heading: bed.heading - edge * Math.PI / 2, scale: bed.scale,
      posture: "standing", room: "bedroom", inside: bed.inside, rest: { kind: "stand", act: "linen", top: bed.cover.height } };
  }
  return {
    open, houseSpot,
    housePhase(home: string, minute: number | undefined, id: string) {
      return chore(id, minute) ? "linen" as const : schedule.housePhase(home, minute, id);
    },
    // The street pose can predate the first view of this floor. A seek into a
    // chore must use the same standing anchor as the walk to the mattress.
    place(pose: StreetPose, frame?: NormalizedLiveFrame | null): StreetPose {
      const minute = frame?.daylight?.minute ?? frame?.localMinute;
      const home = homes.get(pose.id);
      if (!home || minute === undefined || isMindControlled(pose.id)) return pose;
      if (frame && pose.sit?.reading && !pose.sit.rising) {
        const tick = frame.tickSeconds ?? 60, rate = 60 * (frame.playbackSecondsPerTick ?? tick) / tick;
        const now = minute + (frame.daylight ? 0 : (frame.renderTick - frame.tick) * tick / 60);
        let end = Math.floor(now) + 1;
        while ((end - now) * rate < 4 && end - now < 1440) {
          const next = houseSpot(home, pose.id, end % 1440);
          if (pose.sit.dining ? !next?.dining || next.rest?.act !== "scroll" : next?.rest?.act !== "read") break;
          end++;
        }
        return { ...pose, sit: { ...pose.sit, reading: { ...pose.sit.reading, remaining: (end - now) * rate } } };
      }
      let spot: HouseRoutineSpot | undefined;
      if (chore(pose.id, minute)) spot = houseSpot(home, pose.id, minute);
      else if (lockdown && pose.moving && pose.at) {
        const before = houseSpot(home, pose.id, Math.floor(minute) - 1);
        if (before?.posture === "seated" && Math.hypot(pose.at[0]! - before.at[0], pose.at[2]! - before.at[2]) < .24 * before.scale)
          spot = before;
      }
      if (!spot) return lockdown ? seatShift(pose, m => houseSpot(home, pose.id, m), frame, seats) : pose;
      const placed: StreetPose = { ...pose, ...spot, moving: false, seated: false };
      if (spot.rest?.act === "linen") delete placed["activity"];
      delete placed.sit;
      delete placed.bed;
      return placed;
    },
  };
}
