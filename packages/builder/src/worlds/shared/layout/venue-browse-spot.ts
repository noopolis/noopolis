// Maps an autonomous shopper's chosen supermarket/venue section ("produce", "dairy cold case", "aisle 1",
// "aisle 2", "bakery", "checkout") to a physical 3D standing spot inside `grocery` ("Tills") or `grocery-aisles` ("Aisles").
import { passageOf, type WalkFloor } from "./indoor-walk.ts";
import { headingToWorld, toWorld } from "./place-frame.ts";
import type { LocatedBuilding, LocatedSite } from "./live-anchor-types.ts";
import type { HouseRoutineSpot } from "./house-routines.ts";
import type { InteriorSeat } from "./interior-types.ts";
import { chairTop } from "./furniture.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { FACE_DOOR } from "./venue-kit.ts";

/** A floor with the places of who works there. */
export type StaffedFloor = WalkFloor & { seats?: readonly Pick<InteriorSeat, "p" | "at" | "heading" | "aisleX" | "station" | "chair" | "seated" | "seatTop" | "rest">[] | undefined };
// The counter before who stands at it: its top over the floor and how far ahead it begins.
const COUNTER: Readonly<Record<string, { top: number; front: number }>> = { grocery: { top: .9, front: .36 } };

const hashSlot = (id: string, len: number): number => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return len > 0 ? (h >>> 0) % len : 0;
};

// The staff room behind the sales floor is no room of the picture: who goes there walks to the door at the back.
const BACK = /^(going to the back|back hallway|staff bathroom)$/;
/** Whether somebody at this spot of a venue is behind the staff door, out of sight. */
export const behindStaffDoor = (spotName: string | undefined): boolean => spotName?.trim().toLowerCase() === "staff bathroom";

// Whoever works here is at their own place, behind the counter or on the chair of their desk, and not among the guests; on an office chair its own
// measures count (officeSeatSpot), so that is left to the caller.
function ownPost(building: LocatedBuilding, index: number, personId: string, floor: StaffedFloor): HouseRoutineSpot | "chair" | undefined {
  const own = floor.seats?.find((seat) => seat.p.id === personId);
  if (!own) return undefined;
  if (own.chair) return "chair";
  const heading = own.heading ?? FACE_DOOR, counter = own.seated ? undefined : COUNTER[own.station ?? ""];
  const at: [number, number, number] = [own.at[0], floor.base + (own.seated ? (own.seatTop ?? chairTop) - robotSeatHeight : 0) * floor.sy, own.at[2]];
  return { at: floor.frame ? toWorld(floor.frame, at) : at, heading: floor.frame ? headingToWorld(floor.frame, heading) : heading, scale: floor.sy, floorY: floor.base,
    aisleX: own.aisleX, inside: { id: building.id, floor: index }, posture: own.seated ? "seated" : "standing", room: "living", ...(own.rest && { rest: own.rest }), ...(counter && { rest: { kind: "stand", top: counter.top * floor.sy, front: counter.front * floor.sy } }) };
}

/** Resolves a 3D indoor browsing spot for `personId` at `spotName` inside a multi-room venue (e.g. grocery). */
export function venueBrowseSpot(
  site: LocatedSite | undefined,
  personId: string,
  spotName: string,
  readFloor: (building: LocatedBuilding, floor: number) => StaffedFloor,
): HouseRoutineSpot | undefined {
  if (!site || site.kind === "house" || site.building.kind === "park") return undefined;
  const building = site.building;
  const floorIndex = site.floor ?? 0;
  const rooms = building.plan.floors[floorIndex] ?? [];
  const clean = spotName.trim().toLowerCase().replace(/^returning to /, "");
  const wantAisles = /aisle|dairy|cold|bakery|pantry|dry/.test(clean);
  let roomIndex = rooms.findIndex((room) => (wantAisles ? room.type === "grocery-aisles" : room.type === "grocery"));
  if (roomIndex < 0) roomIndex = rooms.findIndex((room) => room.type === "grocery-aisles" || room.type === "grocery" || !room.staffOnly);
  if (roomIndex < 0) return undefined;
  const floor = readFloor(building, floorIndex);
  const passage = passageOf(floor, roomIndex);
  if (passage && BACK.test(clean)) {
    const [x, , z] = passage.door, [left, right, far, near] = passage.bounds, inward = Math.sign((far + near) / 2 - z) || 1;
    const at: [number, number, number] = [Math.min(right - .1, Math.max(left + .1, x)), floor.base, z + inward * .12], heading = -inward * Math.PI / 2;
    return { at: floor.frame ? toWorld(floor.frame, at) : at, heading: floor.frame ? headingToWorld(floor.frame, heading) : heading,
      scale: floor.sy, floorY: floor.base, inside: { id: building.id, floor: floorIndex }, posture: "standing", room: "living" };
  }
  const own = !wantAisles && !/produce|shel(?:f|ves)/.test(clean) && ownPost(building, floorIndex, personId, floor);
  if (own) return own === "chair" ? undefined : own;
  const guests = passage?.guests;
  if (!guests?.length) return undefined;

  // Partition guest spots cleanly so checkout, produce, cold-case, aisle 1, and aisle 2 stand at distinct 3D zones.
  const n = guests.length;
  let chosenIndex = hashSlot(personId + "/" + clean, n);
  if (clean.includes("checkout") || clean.includes("till")) chosenIndex = hashSlot(personId, Math.max(1, Math.min(3, Math.ceil(n / 2))));
  else if (clean.includes("produce")) chosenIndex = n - 1 - hashSlot(personId, Math.max(1, Math.min(2, Math.floor(n / 2))));
  else if (clean.includes("dairy") || clean.includes("cold")) chosenIndex = hashSlot(personId, Math.max(1, Math.min(3, Math.ceil(n / 3))));
  else if (clean.includes("aisle 1")) chosenIndex = Math.min(n - 1, Math.floor(n / 3) + hashSlot(personId, Math.max(1, Math.ceil(n / 3))));
  else if (clean.includes("aisle 2") || clean.includes("bakery")) chosenIndex = Math.min(n - 1, Math.floor((2 * n) / 3) + hashSlot(personId, Math.max(1, n - Math.floor((2 * n) / 3))));

  const guest = guests[chosenIndex] ?? guests[0]!;
  const frame = floor.frame;
  const at = frame ? toWorld(frame, [guest.at[0], floor.base, guest.at[2]]) : [guest.at[0], floor.base, guest.at[2]] as [number, number, number];
  const heading = frame ? headingToWorld(frame, guest.heading) : guest.heading;
  return {
    at,
    heading,
    scale: floor.sy,
    floorY: floor.base,
    inside: { id: building.id, floor: floorIndex },
    posture: "standing",
    room: "living",
  };
}
