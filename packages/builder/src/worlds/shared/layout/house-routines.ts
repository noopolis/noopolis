import type { Posture } from "./city-solids.ts";
import { type HomePlace, type KitchenWork, type RestTag } from "./home-place.ts";
import type { HomeAct } from "./home-acts.ts";
import type { RollingChair } from "./chair-types.ts";
import { stayHomeActivity, type StayActivity } from "./home-day.ts";
import { liesDown, clearMindHomeSpots, isMindControlled, isMindTyping, mindHomeAction, mindHomeRoom, mindHomeBefore, mindOnBed, mindSleepOverride } from "./mind-home-spots.ts";
import { passageOf, type WalkFloor } from "./indoor-walk.ts";
import type { BedCover, Point3 } from "./interior-types.ts";
import { headingToWorld, toWorld } from "./place-frame.ts";
import type { LocatedBuilding, LocatedSite, PlacedBedSite } from "./live-anchor-types.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { ageGroup, bodyScaleOf, householdMeals, mealAt, type Person, type Society, type HomeMoment, type HouseholdMeals } from "@noopolis/model";

// Household room-to-room routines mapped by local minute of the day.
export type HousePhase = "sleep" | "kitchen" | "living" | "day";
// "cook": at the stove before dinner; "work": at the kitchen table on a laptop through the working day; the rest is the
// day of someone who stays home (home-day.ts).
export type HomeActivity = HousePhase | "bath" | "bedroom" | "cook" | "work" | "linen" | StayActivity;
export type HouseRoomType = "bedroom" | "kitchen" | "living" | "bath";

export interface HouseRoutineSpot {
  /** A clear point in front of a broad cushion, where there is no aisle beside the sitter. */
  stand?: Point3;
  dining?: boolean;
  at: Point3;
  heading: number;
  scale: number;
  inside: { id: string; floor: number };
  aisleX?: number;
  floorY: number;
  balconyDoor?: { place: string; at: Point3 };
  posture: Posture;
  cover?: BedCover;
  room: HouseRoomType;
  // What the body rests on there, when the furniture says (home-place.ts).
  rest?: RestTag | undefined;
  // An office chair that rolls out to meet the sitter and back in with them (chair-roll.ts), where the room has one.
  chair?: RollingChair | undefined;
}

const SLEEP_START = 22 * 60 + 30;
const SLEEP_END = 6 * 60 + 30;

// The meals a household keeps when its day gives none (home-meals.ts gives each household its own).
const USUAL_MEALS: HouseholdMeals = {
  breakfast: { kind: "breakfast", start: SLEEP_END, end: 7 * 60 + 45 },
  dinner: { kind: "dinner", start: 18 * 60 + 30, end: 20 * 60 },
};

function normalizeMinute(minute: number): number {
  const wrapped = minute % 1440;
  return wrapped < 0 ? wrapped + 1440 : wrapped;
}

// Map local time of day to the household's current room phase: asleep, up and about in the living room before
// breakfast, at the kitchen table for breakfast and dinner, in the living room after dinner.
export function housePhase(minute: number | undefined, meals: HouseholdMeals = USUAL_MEALS): HousePhase {
  if (minute === undefined || !Number.isFinite(minute)) return "day";
  const m = normalizeMinute(minute);
  if (m >= SLEEP_START || m < Math.min(SLEEP_END, meals.breakfast.start)) return "sleep";
  if (mealAt(meals, m)) return "kitchen";
  if (m < meals.breakfast.start) return "living";
  if (m >= meals.dinner.end && m < SLEEP_START) return "living";
  return "day";
}

export function isBedtime(minute: number | undefined): boolean {
  return housePhase(minute) === "sleep";
}

// Minds use the same local clock and household order as the street locator, even when the frame
// represents someone at home by the society id. A visitor does not inherit the hosts' sleep or home activity.
function householdResolver(project: Society): (id: string, place: string | undefined, minute: number) => HomeActivity | undefined {
  const meals = householdMeals(project), own = new Map<string, string>();
  const homes = new Map(project.teams.filter(t => meals.has(t.id))
    .map(t => [t.id, { kind: "house", members: [] as Person[], moments: t.homeDay?.moments }]));
  for (const person of project.people) for (const team of person.teamIds) {
    const home = homes.get(team);
    if (!home) continue;
    home.members.push(person);
    if (!own.has(person.id)) own.set(person.id, team);
  }
  return (id, place, minute) => {
    const key = !place || place === project.id || place === project.rootGroupId && !homes.has(place) ? own.get(id) : place;
    const home = key && homes.get(key);
    if (!home || !home.members.some(person => person.id === id)) return undefined;
    return homeActivity(home, id, minute, meals.get(key), home.moments);
  };
}

export function householdSleep(project: Society): (id: string, place: string | undefined, minute: number) => boolean {
  const resolve = householdResolver(project);
  return (id, place, minute) => {
    const override = mindSleepOverride(id);
    if (override !== undefined) return override;
    const activity = resolve(id, place, minute);
    return activity === "sleep" || activity === "nap";
  };
}

/** What a resident currently does at home (reading, watching TV, cooking, working, applauding...), or undefined away. */
export function householdActivity(project: Society): (id: string, place: string | undefined, minute: number) => HomeActivity | undefined {
  return householdResolver(project);
}

// The half hour before dinner one member cooks, the household taking turns by member.
const COOK_LEAD = 35;
// Working hours at home for the first member, while home: a morning and an afternoon at the kitchen table.
const WORK_HOURS: readonly (readonly [number, number])[] = [[9 * 60 + 15, 12 * 60], [13 * 60 + 30, 17 * 60 + 30]];

// Someone with no trips stays home and lives a whole day there (home-day.ts). For the others, while home: a short wash
// after breakfast, a rest on the bed before sleep, and time in the living room between meals. Members use the bathroom
// in turn; one cooks before dinner and works at the kitchen table through the day whenever home.
function rawHomeActivity(site: Pick<LocatedSite, "kind" | "members"> | undefined, id: string, minute: number | undefined, meals = USUAL_MEALS,
  moments: readonly HomeMoment[] = []): HomeActivity {
  const index = site?.kind === "house" ? site.members.findIndex(person => person.id === id) : -1;
  if (site && index >= 0 && minute !== undefined && Number.isFinite(minute) && !site.members[index]?.trips?.length)
    return stayHomeActivity(site.members, index, minute, meals, moments);
  const phase = housePhase(minute, meals);
  // Residents with trips also get up in turn, before the household gathers for breakfast.
  if (phase === "sleep" && index > 0 && minute !== undefined &&
    normalizeMinute(minute) >= Math.min(SLEEP_END, meals.breakfast.start) - index * 3 && normalizeMinute(minute) < SLEEP_END)
    return "living";
  if (site?.kind !== "house" || minute === undefined || phase === "sleep" || phase === "kitchen") return phase;
  if (index < 0) return phase;
  const m = normalizeMinute(minute), wash = meals.breakfast.end + index * 8;
  if (m >= meals.dinner.start - COOK_LEAD && m < meals.dinner.start && index === 0) return "cook";
  if (index === 0 && WORK_HOURS.some(([from, to]) => m >= from && m < to) && !(m >= wash && m < wash + 16)) return "work";
  if (m >= wash && m < wash + 8) return "bath";
  if (m >= SLEEP_START - 12 || (m >= wash + 8 && m < wash + 16)) return "bedroom";
  if (phase === "day") {
    if (m >= 12 * 60 && m < 12 * 60 + 35) return "kitchen";
    if (m >= 10 * 60 + 30) return "living";
  }
  return phase;
}

export function homeActivity(site: Pick<LocatedSite, "kind" | "members"> | undefined, id: string, minute: number | undefined, meals = USUAL_MEALS,
  moments: readonly HomeMoment[] = []): HomeActivity {
  const act = rawHomeActivity(site, id, minute, meals, moments);
  if (act !== "bath" || site?.kind !== "house" || minute === undefined) return act;
  const index = site.members.findIndex(person => person.id === id);
  if (index <= 0) return act;
  // Single-occupancy bathroom: if an earlier household member is already using it, take a useful alternate task.
  for (let j = 0; j < index; j++) {
    if (rawHomeActivity(site, site.members[j]!.id, minute, meals, moments) === "bath") {
      return index % 2 === 0 ? "window" : "read";
    }
  }
  return act;
}

/** Live at-home activity including any autonomous LLM sleep override or room choice while awake. */
export function liveHomeActivity(site: Pick<LocatedSite, "id" | "kind" | "members"> | undefined, id: string, minute: number | undefined, meals = USUAL_MEALS,
  moments: readonly HomeMoment[] = []): HomeActivity {
  const override = mindSleepOverride(id);
  if (override === true) { clearMindHomeSpots(id); return "sleep"; }
  if (site?.kind === "house" && isMindControlled(id)) return mindHomeBefore(id, site.id, minute)?.prevRoom ?? mindHomeRoom(id, site.id) ?? "bedroom";
  const base = homeActivity(site, id, minute, meals, moments);
  if (override === false) return (site?.kind === "house" && mindHomeRoom(id, site.id)) || (base === "sleep" || base === "nap" ? "bedroom" : base);
  if (base === "sleep" || base === "nap") { clearMindHomeSpots(id); return base; }
  return (site?.kind === "house" && mindHomeRoom(id, site.id)) || base;
}

/** The floors a household looks for a room on: its own first (the guests' floor of a flat up the stair), then the rest. */
export function homeFloors(building: LocatedBuilding): number[] {
  const own = building.frame?.guestFloor ?? 0;
  return [own, ...building.plan.floors.map((_, index) => index).filter(index => index !== own)];
}

function findRoom(site: LocatedSite, type: HouseRoomType, personId: string): { floor: number; roomIndex: number } | undefined {
  const building = site.building;
  const floorIndices = building.unitSites.length > 1 ? [site.floor] : homeFloors(building);
  for (const floor of floorIndices) {
    const rooms = building.plan.floors[floor] ?? [];
    const roomIndex = rooms.findIndex(room => room.type === type &&
      (type !== "bedroom" || (room.sleepers ?? room.people).some(p => p.id === personId)));
    if (roomIndex !== -1) return { floor, roomIndex };
  }
  return undefined;
}

// The shared rooms a household routine can use. Bedrooms are already covered by their assigned sleepers.
export function sharedHomeFloors(site: LocatedSite): number[] {
  const member = site.members[0];
  if (!member || site.kind !== "house") return [];
  return (["kitchen", "living", "bath"] as const).flatMap(type => {
    const room = findRoom(site, type, member.id);
    return room ? [room.floor] : [];
  });
}

/** The room of a type that a member uses, on the floor it is laid out on. */
export function memberRoom(site: LocatedSite, personId: string, type: HouseRoomType, readFloor: (building: LocatedBuilding, floor: number) => WalkFloor) {
  const target = findRoom(site, type, personId), floor = target && readFloor(site.building, target.floor);
  const passage = floor && passageOf(floor, target.roomIndex);
  return passage && { floor, index: target.floor, passage };
}

// Place a household member at a furniture-aligned spot inside the house's kitchen or living room: a seat by member, or
// for `task` the stove or the fridge (a seat where the kitchen has neither), or their kitchen seat made a desk.
export function houseRoomSpot(
  site: LocatedSite,
  personId: string,
  roomType: HouseRoomType,
  readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
  task?: KitchenWork | "work",
  act?: HomeAct,
): HouseRoutineSpot | undefined {
  if (site.kind !== "house") return undefined;
  const memberIndex = site.members.findIndex(member => member.id === personId);
  if (memberIndex === -1) return undefined;
  const room = memberRoom(site, personId, roomType, readFloor);
  if (!room) return undefined;
  const { floor, passage } = room, places = passage.homePlaces, seats = places?.filter(p => !p.use && !p.window);
  const work = task && task !== "work" ? places?.find(p => p.use === task) : undefined;
  const found = roomType === "bedroom" ? places?.find(p => p.resident === personId)
    : work ?? seats?.[roomType === "bath" ? 0 : memberIndex] ?? (seats?.length ? seats[memberIndex % seats.length] : undefined);
  if (!found) return undefined;
  const slot = task === "work" && found.rest ? { ...found, rest: { ...found.rest, kind: "desk" as const } } : found;
  return spotOf(site, memberIndex, floor, room.index, act ? withAct(slot, act) : slot, roomType);
}

// A place with what the hands do there: on its own furniture, else on a chair or on one's feet.
const withAct = (place: HomePlace, act: HomeAct): HomePlace =>
  ({ ...place, rest: { ...place.rest ?? { kind: place.posture === "seated" ? "chair" : "stand" }, act } });

// What is done out of an open window (home-poses.ts), and how much of the step in from the wall is left to the sill there.
const OUT: ReadonlySet<HomeAct> = new Set(["applaud", "cheer", "pots"]), SILL = .3;

// A member's place at a home room's window (home-windows.ts), the household side by side: the living room's first.
export function windowSpot(site: LocatedSite, personId: string, readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
  act: HomeAct): HouseRoutineSpot | undefined {
  const memberIndex = site.kind === "house" ? site.members.findIndex(member => member.id === personId) : -1;
  if (memberIndex < 0) return undefined;
  let availableIndex = memberIndex;
  for (const roomType of ["living", "kitchen", "bedroom"] as const) {
    const target = findRoom(site, roomType, personId);
    if (!target) continue;
    const floor = readFloor(site.building, target.floor);
    const passage = passageOf(floor, target.roomIndex);
    const windows = passage?.homePlaces?.filter(p => p.window) ?? [];
    const balconies = OUT.has(act) ? passage?.balconies ?? [] : [];
    const place = balconies[availableIndex] ?? windows[availableIndex - balconies.length];
    if (!place) {
      availableIndex -= balconies.length + windows.length;
      continue;
    }
    if (place.balcony) return spotOf(site, memberIndex, floor, target.floor, {
      ...place, at: place.balcony.at, rest: { kind: "stand", act, sill: place.balcony.rail },
    }, roomType);
    if (place.phoneAt && (act === "scroll" || act === "call")) return spotOf(site, memberIndex, floor, target.floor, {
      ...place, at: place.phoneAt, aisleX: place.phoneAt[0], rest: { kind: "stand", act },
    }, roomType);
    // Out at the open window for the applause: a step up to the sill, to lean out over it.
    const sill = place.rest?.sill;
    if (!sill || !OUT.has(act)) return spotOf(site, memberIndex, floor, target.floor, { ...place, rest: { kind: "stand", act } }, roomType);
    const step = sill * (1 - SILL), at: Point3 = [place.at[0] + Math.cos(place.heading) * step, place.at[1], place.at[2] + Math.sin(place.heading) * step];
    return spotOf(site, memberIndex, floor, target.floor, { ...place, at, rest: { kind: "stand", act, sill: sill * SILL } }, roomType);
  }
  return undefined;
}

function spotOf(site: LocatedSite, memberIndex: number, floor: WalkFloor, floorIndex: number, slot: HomePlace, roomType: HouseRoomType): HouseRoutineSpot {
  const member = site.members[memberIndex]!;
  const at: Point3 = [...slot.at];
  const size = bodyScaleOf(member);
  if (slot.posture === "seated") at[1] -= robotSeatHeight * size * floor.sy;
  const frame = floor.frame;
  return {
    at: frame ? toWorld(frame, at) : at,
    heading: frame ? headingToWorld(frame, slot.heading) : slot.heading,
    scale: floor.sy * (ageGroup(member) === "teen" ? size : 1),
    aisleX: slot.aisleX, floorY: slot.balcony?.at[1] ?? floor.base,
    ...(slot.balcony && { balconyDoor: { place: site.id, at: frame ? toWorld(frame, slot.balcony.door) : slot.balcony.door } }),
    inside: { id: site.building.id, floor: floorIndex },
    posture: slot.posture,
    room: roomType,
    ...(slot.rest && { rest: slot.rest }),
  };
}

function lyingInBed(berth: PlacedBedSite | undefined, readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
  site: LocatedSite, awake: boolean): HouseRoutineSpot | undefined {
  if (!berth) return undefined;
  return {
    at: berth.at, cover: berth.cover, heading: berth.heading, scale: berth.scale, inside: berth.inside,
    floorY: readFloor(site.building, berth.inside.floor).base,
    room: "bedroom", posture: "sleeping", rest: { kind: "bed", ...(awake && { awake }) },
  };
}

// What the hands and the back do in a quiet act: the phone wherever they sit, back in the cushions or along them.
const restOf = (prop: string | undefined, action: string): HomeAct | undefined => /\bphone\b/.test(action) ? "scroll"
  : prop !== "sofa" ? undefined : /^(?:rest|lie down)$/.test(action) ? "lie" : /^(?:sit back|take a breather)$/.test(action) ? "rest" : undefined;

// Resolve a resident's current at-home spot for the given clock minute.
export function houseRoutineSpot(
  site: LocatedSite | undefined,
  personId: string,
  minute: number | undefined,
  readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
  bed: (household: string, personId: string) => PlacedBedSite | undefined,
  meals?: HouseholdMeals,
  moments?: readonly HomeMoment[],
): HouseRoutineSpot | undefined {
  if (!site || site.kind !== "house") return undefined;
  const override = mindSleepOverride(personId);
  if (isMindControlled(personId) && override !== true) {
    // The street walker also asks for the instant before a change, to recover the prior furniture anchor.
    const previous = mindHomeBefore(personId, site.id, minute);
    const room = previous?.prevRoom ?? mindHomeRoom(personId, site.id) ?? "bedroom";
    const use = previous ? previous.prevAction : mindHomeAction(personId, site.id);
    const prop = use?.prop, typing = !previous && isMindTyping(personId);
    if (room === "bedroom" && use && liesDown(use.prop, use.action)) {
      const spot = lyingInBed(bed(site.id, personId), readFloor, site, true);
      if (spot) return spot;
    }
    if (prop === "window" && room === "living") {
      const pose = typing || /\bphone\b/.test(use?.action ?? "") ? "scroll" : use?.action === "applaud" ? "applaud" : "window";
      const window = windowSpot(site, personId, readFloor, pose);
      if (window?.room === room) return window;
      return houseRoomSpot(site, personId, room, readFloor, undefined, pose);
    }
    const task = prop === "desk" ? "work" : prop === "kettle" || prop === "stove" ? "stove"
      : prop === "fridge" ? prop : (prop === "sink" || prop === "tap") && room === "kitchen" ? "sink" : undefined;
    const act = typing ? "scroll" : prop === "tv" ? "tv" : prop === "book" || use?.action === "read" ? "read"
      : prop === "sewing table" || prop === "pencils" ? "tinker" : prop === "table" && use?.action === "eat" ? "eat"
        : restOf(prop, use?.action ?? "");
    const seat = houseRoomSpot(site, personId, room, readFloor, task, act);
    // Nobody who decides alone eats because they sit at a table.
    const spot = seat?.rest?.kind === "table" && !act ? { ...seat, rest: { ...seat.rest, act: "sit" as const } } : seat;
    if (spot && room === "bedroom" && !(previous ? previous.prevOnBed : mindOnBed(personId, site.id))) {
      // Each stored seat lies .18 inside the foot of the mattress (city-beds.ts).
      const [x, , z] = spot.at, reach = .18 + .26 * spot.scale;
      return { ...spot, posture: "standing", rest: act ? { kind: "stand", act } : undefined,
        at: [x + reach * Math.cos(spot.heading), spot.floorY, z + reach * Math.sin(spot.heading)] };
    }
    return spot ?? houseRoomSpot(site, personId, "living", readFloor);
  }
  const phase = override === true ? "sleep" : homeActivity(site, personId, minute, meals, moments);
  const isAsleep = override !== undefined ? override : (phase === "sleep" || phase === "nap");
  if (isAsleep) {
    clearMindHomeSpots(personId);
    return lyingInBed(bed(site.id, personId), readFloor, site, false);
  }
  const chosen = mindHomeRoom(personId, site.id) ?? (override === false && (phase === "sleep" || phase === "nap") ? "bedroom" : undefined);
  if (chosen) return houseRoomSpot(site, personId, chosen, readFloor) ?? houseRoomSpot(site, personId, "living", readFloor);
  if (phase === "day") return undefined;
  if (phase === "cook" || phase === "work")
    return houseRoomSpot(site, personId, "kitchen", readFloor, phase === "cook" ? "stove" : "work") ?? houseRoomSpot(site, personId, "living", readFloor);
  const stay = STAY[phase as StayActivity];
  if (stay) {
    const [room, task, act] = stay, seat = (r: HouseRoomType, a?: HomeAct) => houseRoomSpot(site, personId, r, readFloor, undefined, a);
    if (room === "window") return windowSpot(site, personId, readFloor, act ?? "window") ?? seat("bedroom", act) ?? seat("living", act);
    return houseRoomSpot(site, personId, room, readFloor, task, act) ?? seat(room, act) ?? seat("living", act);
  }
  return houseRoomSpot(site, personId, phase as HouseRoomType, readFloor, phase === "kitchen" ? kitchenWorkAt(site, personId, minute, meals) : undefined);
}

// Where each part of a stay-home day happens: the room (or a window), the kitchen work and what the hands do.
const STAY: Partial<Record<StayActivity, readonly [HouseRoomType | "window", (KitchenWork | "work" | undefined)?, HomeAct?]>> = {
  eat: ["kitchen"], stove: ["kitchen", "stove"], fridge: ["kitchen", "fridge"], sink: ["kitchen", "sink"], work: ["kitchen", "work"],
  tinker: ["kitchen", undefined, "tinker"], read: ["bedroom", undefined, "read"], scroll: ["window", undefined, "scroll"],
  call: ["window", undefined, "call"], applaud: ["window", undefined, "applaud"], window: ["window", undefined, "window"],
  game: ["living", undefined, "game"], sofa: ["living", undefined, "scroll"], meme: ["living", undefined, "meme"],
  laugh: ["living", undefined, "laugh"],
};

/** Who cooks as a meal starts: the first of the household at the stove for its first twelve minutes, the second at the
 * fridge for its first three. */
export function kitchenWorkAt(site: LocatedSite, personId: string, minute: number | undefined, meals = USUAL_MEALS): KitchenWork | undefined {
  const meal = minute === undefined ? undefined : mealAt(meals, minute), index = site.members.findIndex((member) => member.id === personId);
  if (!meal || minute === undefined) return undefined;
  const into = normalizeMinute(minute) - meal.start;
  return index === 0 && into < 12 ? "stove" : index === 1 && into < 3 ? "fridge" : undefined;
}
