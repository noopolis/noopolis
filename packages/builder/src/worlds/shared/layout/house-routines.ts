import type { Posture } from "./city-solids.ts";
import { passageOf, type WalkFloor } from "./indoor-walk.ts";
import type { Point3 } from "./interior-types.ts";
import { headingToWorld, toWorld } from "./place-frame.ts";
import type { LocatedBuilding, LocatedSite, PlacedBedSite } from "./live-anchor-types.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { bodyScaleOf, mealAt, type HouseholdMeals } from "@noopolis/model";

// Household room-to-room routines mapped by local minute of the day.
export type HousePhase = "sleep" | "kitchen" | "living" | "day";
export type HouseRoomType = "bedroom" | "kitchen" | "living";

export interface HouseRoutineSpot {
  at: Point3;
  heading: number;
  scale: number;
  inside: { id: string; floor: number };
  posture: Posture;
  room: HouseRoomType;
}

interface RoomSlot {
  dx: number;
  dz: number;
  heading: number;
  posture: Posture;
  seatTop?: number;
}

// Local room dimensions of a furnished house room in city-interiors.ts.
const HOUSE_ROOM_WIDTH = 5.45;
const HOUSE_ROOM_DEPTH = 4.9;
const FLOOR_SLAB_TOP = 0.14;

const SLEEP_START = 22 * 60 + 30;
const SLEEP_END = 6 * 60 + 30;

// The meals a household keeps when its day gives none (home-meals.ts gives each household its own).
const USUAL_MEALS: HouseholdMeals = {
  breakfast: { kind: "breakfast", start: SLEEP_END, end: 7 * 60 + 45 },
  dinner: { kind: "dinner", start: 18 * 60 + 30, end: 20 * 60 },
};

// Kitchen: the family at the table's four chairs (city-interiors.ts `kitchen`), then cooks at the back counter.
const kitchenSlots: readonly RoomSlot[] = [
  { dx: -0.83, dz: 0.92, heading: Math.PI / 2, posture: "seated", seatTop: 0.65 },
  { dx: 0.83, dz: 0.92, heading: Math.PI / 2, posture: "seated", seatTop: 0.65 },
  { dx: -0.7, dz: -0.05, heading: Math.PI / 2, posture: "seated", seatTop: 0.65 },
  { dx: 0.7, dz: -0.05, heading: Math.PI / 2, posture: "seated", seatTop: 0.65 },
  { dx: -1.55, dz: -0.58, heading: -Math.PI / 2, posture: "working" },
  { dx: -0.10, dz: -0.58, heading: -Math.PI / 2, posture: "working" },
];

// Living room: sofa cushions facing the coffee table, plus standing spots for family conversation.
const livingSlots: readonly RoomSlot[] = [
  { dx: -0.63, dz: -0.80, heading: Math.PI / 2, posture: "seated", seatTop: 0.72 },
  { dx: 0.63, dz: -0.80, heading: Math.PI / 2, posture: "seated", seatTop: 0.72 },
  { dx: -1.38, dz: 0.52, heading: -Math.PI / 4, posture: "standing" },
  { dx: 1.38, dz: 0.52, heading: (-3 * Math.PI) / 4, posture: "standing" },
  { dx: 0, dz: 1.38, heading: -Math.PI / 2, posture: "standing" },
  { dx: -1.70, dz: -0.25, heading: 0, posture: "standing" },
];

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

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

function findRoom(site: LocatedSite, type: "kitchen" | "living"): { floor: number; roomIndex: number } | undefined {
  const building = site.building;
  const floorIndices = building.unitSites.length > 1
    ? [site.floor]
    : building.plan.floors.map((_, index) => index);
  for (const floor of floorIndices) {
    const rooms = building.plan.floors[floor] ?? [];
    const roomIndex = rooms.findIndex(room => room.type === type);
    if (roomIndex !== -1) return { floor, roomIndex };
  }
  return undefined;
}

// Place a household member at a furniture-aligned spot inside the house's kitchen or living room.
export function houseRoomSpot(
  site: LocatedSite,
  personId: string,
  roomType: "kitchen" | "living",
  readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
): HouseRoutineSpot | undefined {
  if (site.kind !== "house") return undefined;
  const memberIndex = site.members.findIndex(member => member.id === personId);
  if (memberIndex === -1) return undefined;
  const target = findRoom(site, roomType);
  if (!target) return undefined;
  const floor = readFloor(site.building, target.floor);
  const passage = passageOf(floor, target.roomIndex);
  if (!passage) return undefined;
  const [left, right, back, front] = passage.bounds;
  const width = right - left;
  const depth = front - back;
  if (width <= 0 || depth <= 0) return undefined;

  const slots = roomType === "kitchen" ? kitchenSlots : livingSlots;
  const slot = slots[memberIndex % slots.length]!;
  const overflow = Math.floor(memberIndex / slots.length);
  const member = site.members[memberIndex];
  const memberScale = member ? bodyScaleOf(member) : 1;

  const dx = slot.dx + (overflow ? (overflow % 2 ? 0.32 : -0.32) : 0);
  const dz = slot.dz + (overflow ? 0.25 * overflow : 0);
  const marginX = Math.min(0.35, width * 0.2);
  const marginZ = Math.min(0.35, depth * 0.2);
  const wx = clamp((left + right) / 2 + (dx / HOUSE_ROOM_WIDTH) * width, left + marginX, right - marginX);
  const wz = clamp((back + front) / 2 + (dz / HOUSE_ROOM_DEPTH) * depth, back + marginZ, front - marginZ);
  const localY = slot.posture === "seated" && slot.seatTop !== undefined
    ? slot.seatTop - robotSeatHeight * memberScale
    : FLOOR_SLAB_TOP;
  const wy = floor.base + localY * floor.sy;

  // A floor laid out in its building's plan turns the spot into the world.
  const { frame } = floor;
  return {
    at: frame ? toWorld(frame, [wx, wy, wz]) : [wx, wy, wz],
    heading: frame ? headingToWorld(frame, slot.heading) : slot.heading,
    scale: floor.sy,
    inside: { id: site.building.id, floor: target.floor },
    posture: slot.posture,
    room: roomType,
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
  const phase = housePhase(minute, meals);
  if (phase === "day") return undefined;
  if (phase === "sleep") {
    const berth = bed(site.id, personId);
    if (!berth) return undefined;
    return {
      at: berth.at,
      heading: berth.heading,
      scale: berth.scale,
      inside: berth.inside,
      posture: "sleeping",
      room: "bedroom",
    };
  }
  return houseRoomSpot(site, personId, phase, readFloor);
}
