// Maps an autonomous shopper's chosen supermarket/venue section ("produce", "dairy cold case", "aisle 1",
// "aisle 2", "bakery", "checkout") to a physical 3D standing spot inside `grocery` ("Tills") or `grocery-aisles` ("Aisles").
import { passageOf, type WalkFloor } from "./indoor-walk.ts";
import { headingToWorld, toWorld } from "./place-frame.ts";
import type { LocatedBuilding, LocatedSite } from "./live-anchor-types.ts";
import type { HouseRoutineSpot } from "./house-routines.ts";

const hashSlot = (id: string, len: number): number => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return len > 0 ? (h >>> 0) % len : 0;
};

/** Resolves a 3D indoor browsing spot for `personId` at `spotName` inside a multi-room venue (e.g. grocery). */
export function venueBrowseSpot(
  site: LocatedSite | undefined,
  personId: string,
  spotName: string,
  readFloor: (building: LocatedBuilding, floor: number) => WalkFloor,
): HouseRoutineSpot | undefined {
  if (!site || site.kind === "house" || site.building.kind === "park") return undefined;
  const building = site.building;
  const floorIndex = site.floor ?? 0;
  const rooms = building.plan.floors[floorIndex] ?? [];
  const clean = spotName.trim().toLowerCase();
  const wantAisles = /aisle|dairy|cold|bakery|pantry|dry/.test(clean);
  let roomIndex = rooms.findIndex((room) => (wantAisles ? room.type === "grocery-aisles" : room.type === "grocery"));
  if (roomIndex < 0) roomIndex = rooms.findIndex((room) => room.type === "grocery-aisles" || room.type === "grocery" || !room.staffOnly);
  if (roomIndex < 0) return undefined;
  const floor = readFloor(building, floorIndex);
  const passage = passageOf(floor, roomIndex);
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
