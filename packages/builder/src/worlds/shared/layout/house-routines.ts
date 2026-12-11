import type { Posture } from "./city-solids.ts";
import { scaleRest, type KitchenWork, type RestTag } from "./home-place.ts";
import { passageOf, type WalkFloor } from "./indoor-walk.ts";
import type { Point3 } from "./interior-types.ts";
import { headingToWorld, toWorld } from "./place-frame.ts";
import type { LocatedBuilding, LocatedSite, PlacedBedSite } from "./live-anchor-types.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { ageGroup, bodyScaleOf, mealAt, type HouseholdMeals } from "@noopolis/model";

// Household room-to-room routines mapped by local minute of the day.
export type HousePhase = "sleep" | "kitchen" | "living" | "day";
// "cook": at the stove before dinner; "work": at the kitchen table on a laptop through the working day.
export type HomeActivity = HousePhase | "bath" | "bedroom" | "cook" | "work";
export type HouseRoomType = "bedroom" | "kitchen" | "living" | "bath";

export interface HouseRoutineSpot {
  at: Point3;
  heading: number;
  scale: number;
  inside: { id: string; floor: number };
  aisleX?: number;
  floorY: number;
  posture: Posture;
  room: HouseRoomType;
  // What the body rests on there, when the furniture says (home-place.ts).
  rest?: RestTag | undefined;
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

// The half hour before dinner one member cooks, the household taking turns by member.
const COOK_LEAD = 35;
// Working hours at home for the first member, while home: a morning and an afternoon at the kitchen table.
const WORK_HOURS: readonly (readonly [number, number])[] = [[9 * 60 + 15, 12 * 60], [13 * 60 + 30, 17 * 60 + 30]];

// A short wash after breakfast, a rest on the bed before sleep, and time in the living room
// between meals for residents with no scheduled trips. Members use the bathroom in turn; one cooks before dinner and
// works at the kitchen table through the day whenever home.
export function homeActivity(site: LocatedSite | undefined, id: string, minute: number | undefined, meals = USUAL_MEALS): HomeActivity {
  const phase = housePhase(minute, meals);
  if (site?.kind !== "house" || minute === undefined || phase === "sleep" || phase === "kitchen") return phase;
  const index = site.members.findIndex(person => person.id === id);
  if (index < 0) return phase;
  const m = normalizeMinute(minute), wash = meals.breakfast.end + index * 8;
  if (m >= meals.dinner.start - COOK_LEAD && m < meals.dinner.start && index === 0) return "cook";
  if (index === 0 && WORK_HOURS.some(([from, to]) => m >= from && m < to) && !(m >= wash && m < wash + 16)) return "work";
  if (m >= wash && m < wash + 8) return "bath";
  if (m >= SLEEP_START - 12 || (m >= wash + 8 && m < wash + 16)) return "bedroom";
  if (phase === "day") {
    if (m >= 12 * 60 && m < 12 * 60 + 35) return "kitchen";
    if (!site.members[index]?.trips?.length || m >= 10 * 60 + 30) return "living";
  }
  return phase;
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

// Place a household member at a furniture-aligned spot inside the house's kitchen or living room: a seat by member, or
// for `task` the stove or the fridge (a seat where the kitchen has neither), or their kitchen seat made a desk.
export function houseRoomSpot(
  site: LocatedSite,
  personId: string,
  roomType: HouseRoomType,
  readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
  task?: KitchenWork | "work",
): HouseRoutineSpot | undefined {
  if (site.kind !== "house") return undefined;
  const memberIndex = site.members.findIndex(member => member.id === personId);
  if (memberIndex === -1) return undefined;
  const target = findRoom(site, roomType, personId);
  if (!target) return undefined;
  const floor = readFloor(site.building, target.floor);
  const passage = passageOf(floor, target.roomIndex);
  if (!passage) return undefined;
  const member = site.members[memberIndex]!;
  const places = passage.homePlaces, seats = places?.filter(p => !p.use);
  const work = task === "stove" || task === "fridge" ? places?.find(p => p.use === task) : undefined;
  const found = roomType === "bedroom" ? places?.find(p => p.resident === personId)
    : work ?? seats?.[roomType === "bath" ? 0 : memberIndex];
  if (!found) return undefined;
  const slot = task === "work" && found.rest ? { ...found, rest: { ...found.rest, kind: "desk" as const } } : found;
  const at: Point3 = [...slot.at];
  const size = bodyScaleOf(member);
  if (slot.posture === "seated") at[1] -= robotSeatHeight * size * floor.sy;
  const frame = floor.frame;
  return {
    at: frame ? toWorld(frame, at) : at,
    heading: frame ? headingToWorld(frame, slot.heading) : slot.heading,
    scale: floor.sy * (ageGroup(member) === "teen" ? size : 1),
    aisleX: slot.aisleX, floorY: floor.base,
    inside: { id: site.building.id, floor: target.floor },
    posture: slot.posture,
    room: roomType,
    ...(slot.rest && { rest: scaleRest(slot.rest, floor.sy) }),
  };
}

// Resolve a resident's current at-home spot for the given clock minute.
export function houseRoutineSpot(
  site: LocatedSite | undefined,
  personId: string,
  minute: number | undefined,
  readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
  bed: (household: string, personId: string) => PlacedBedSite | undefined,
  meals?: HouseholdMeals,
): HouseRoutineSpot | undefined {
  if (!site || site.kind !== "house") return undefined;
  const phase = homeActivity(site, personId, minute, meals);
  if (phase === "day") return undefined;
  if (phase === "sleep") {
    const berth = bed(site.id, personId);
    if (!berth) return undefined;
    return {
      at: berth.at,
      heading: berth.heading,
      scale: berth.scale, floorY: readFloor(site.building, berth.inside.floor).base,
      inside: berth.inside,
      posture: "sleeping",
      room: "bedroom",
      rest: { kind: "bed" },
    };
  }
  if (phase === "cook" || phase === "work")
    return houseRoomSpot(site, personId, "kitchen", readFloor, phase === "cook" ? "stove" : "work") ?? houseRoomSpot(site, personId, "living", readFloor);
  return houseRoomSpot(site, personId, phase, readFloor, phase === "kitchen" ? kitchenWorkAt(site, personId, minute, meals) : undefined);
}

/** Who cooks as a meal starts: the first of the household at the stove for its first twelve minutes, the second at the
 * fridge for its first three. */
export function kitchenWorkAt(site: LocatedSite, personId: string, minute: number | undefined, meals = USUAL_MEALS): KitchenWork | undefined {
  const meal = minute === undefined ? undefined : mealAt(meals, minute), index = site.members.findIndex((member) => member.id === personId);
  if (!meal || minute === undefined) return undefined;
  const into = normalizeMinute(minute) - meal.start;
  return index === 0 && into < 12 ? "stove" : index === 1 && into < 3 ? "fridge" : undefined;
}
