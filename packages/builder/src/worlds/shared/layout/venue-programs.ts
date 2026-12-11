// What each kind of place visitors come to holds inside: its rooms in order (the first is where guests are shown), who
// of its staff works in which, each room's floor and the one furnishing every floor plan (grid rooms and rooms on a real
// footprint alike) lays it out with.
import type { Person } from "@noopolis/model";
import type { FloorRoom } from "./city-layout-types.ts";
import type { PlanRoom } from "./interior-types.ts";
import { furnishCafe } from "./plan-furnish-cafe.ts";
import { aisles, counterRoom } from "./venue-counters.ts";
import { clearWays } from "./venue-ways.ts";
import type { CounterStyle } from "./venue-counters.ts";
import { cinemaRoom, classroomRoom, clinicRoom, communityRoom, gymRoom, kitchenRoom, readingRoom, stockRoom,
  tablesRoom } from "./venue-rooms.ts";
import { staffAt, FACE_BACK } from "./venue-kit.ts";
import type { VenueArea, VenueFurnished } from "./venue-kit.ts";

// A room of a program: its type and name, and whether it is a back room only some of the staff work in.
type ProgramRoom = readonly [type: string, name: string, back?: RegExp];
interface Program { rooms: readonly ProgramRoom[]; perFloor: number; count?: number }

const cooks = /bak|cook|chef|kitchen|pastry/i;
// The most staff one venue room holds.
const STAFF = 6;
const PROGRAMS: Readonly<Record<string, Program>> = {
  bakery: { rooms: [["bakery", "Bakery"], ["bakehouse", "Bakehouse", cooks]], perFloor: 2 },
  cafe: { rooms: [["cafe", "Coffee bar"], ["cafe", "Seating"]], perFloor: 2 },
  bar: { rooms: [["bar", "Bar"], ["lounge", "Lounge"]], perFloor: 2 },
  restaurant: { rooms: [["dining", "Dining room"], ["restaurant-kitchen", "Kitchen", cooks]], perFloor: 2 },
  grocery: { rooms: [["grocery", "Tills"], ["grocery-aisles", "Aisles"]], perFloor: 2 },
  market: { rooms: [["shop", "Shop"], ["stockroom", "Stockroom"]], perFloor: 2 },
  mall: { rooms: [["shop", "Shop"]], perFloor: 3, count: 6 },
  pharmacy: { rooms: [["pharmacy", "Pharmacy"], ["stockroom", "Stockroom"]], perFloor: 2 },
  clinic: { rooms: [["clinic", "Waiting room"], ["exam", "Exam room", /doctor|nurse|gp|physician|medic/i]], perFloor: 2 },
  library: { rooms: [["reading", "Reading room"], ["stacks", "Stacks"]], perFloor: 2 },
  "community-centre": { rooms: [["community-hall", "Hall"], ["activity", "Activity room"]], perFloor: 2 },
  gym: { rooms: [["gym", "Gym floor"], ["studio", "Studio"]], perFloor: 2 },
  cinema: { rooms: [["cinema", "Screening hall"], ["cinema", "Screening hall"]], perFloor: 2 },
};

const COUNTERS: Readonly<Record<string, CounterStyle>> = {
  bakery: "bakery", bar: "bar", pharmacy: "pharmacy", shop: "shop", grocery: "grocery",
};
const FURNISH: Readonly<Record<string, (a: VenueArea, people: readonly Person[]) => VenueFurnished>> = {
  ...Object.fromEntries(Object.entries(COUNTERS).map(([type, style]) => [type, (a: VenueArea, people: readonly Person[]) =>
    counterRoom(a, people, style)])),
  cafe: (a, people) => furnishCafe(a, { type: "cafe", name: "", people: [...people] }),
  dining: (a, people) => tablesRoom(a, people, "restaurant"),
  lounge: (a, people) => tablesRoom(a, people, "lounge"),
  bakehouse: (a, people) => kitchenRoom(a, people, true),
  "restaurant-kitchen": (a, people) => kitchenRoom(a, people, false),
  "grocery-aisles": (a, people) => ({ seats: staffAt(a, people, [[a.door, a.back + .8]], FACE_BACK, "stocking"),
    guests: aisles(a, a.back + .2, ["#c97754", "#89ab68", "#dfb567", "#7ca2a6"]) }),
  stockroom: stockRoom,
  clinic: (a, people) => clinicRoom(a, people, false),
  exam: (a, people) => clinicRoom(a, people, true),
  reading: readingRoom,
  stacks: (a, people) => ({ seats: staffAt(a, people, [[a.door, a.back + .8]], FACE_BACK, "shelving"),
    guests: aisles(a, a.back + .2, ["#8a4b3c", "#4f6f8a", "#c7a35a", "#5f8a5a"]) }),
  "community-hall": (a, people) => communityRoom(a, people, true),
  activity: (a, people) => communityRoom(a, people, false),
  gym: (a, people) => gymRoom(a, people, false),
  studio: (a, people) => gymRoom(a, people, true),
  cinema: cinemaRoom,
  classroom: classroomRoom,
};

const FLOORS: Readonly<Record<string, string>> = {
  bakery: "#e2cfa8", bakehouse: "#c9c3b4", cafe: "#d7bfa0", bar: "#8f6a52", lounge: "#7d5e4c",
  dining: "#cbb48e", "restaurant-kitchen": "#c4cac6", grocery: "#cfd4be", "grocery-aisles": "#d5d8c6", shop: "#d6c7a8",
  stockroom: "#b9ad97", pharmacy: "#e3ebe5", clinic: "#d5e0d8", exam: "#dde6e2", reading: "#c9a77c", stacks: "#c2a47e",
  "community-hall": "#c8b48f", activity: "#d3c4a2", gym: "#9eb3aa", studio: "#b9a88a", cinema: "#6f6b74",
};

/** The rooms a kind of place visitors come to is laid out as, or undefined for any other kind. */
export const venueProgram = (use: string | undefined): Program | undefined => use ? PROGRAMS[use] : undefined;
export const isVisitorVenueUse = (use: string | undefined): boolean => !!use && Object.hasOwn(PROGRAMS, use);
/** Whether a room is furnished as a venue's room, and seats everyone it is given. */
export const isVenueRoom = (type: string | undefined): boolean => !!type && Object.hasOwn(FURNISH, type);
export const venueFloorColor = (type: string | undefined): string | undefined => type ? FLOORS[type] : undefined;

/** A venue's rooms with its staff in them: back-room work to the back room, everyone else to the front, at most STAFF
 * to a room; a larger staff gets the program's rooms again, on more floors. */
export function venueRooms(program: Program, members: readonly Person[]): FloorRoom[] {
  const count = program.count ?? program.rooms.length, kinds = program.rooms.length, rooms: FloorRoom[] = [];
  const another = (): void => {
    for (let i = 0; i < count; i++) {
      const [type, name, back] = program.rooms[i % kinds]!;
      rooms.push({ type, name, people: [], ...(back && { staffOnly: true }) });
    }
  };
  another();
  for (const p of members) {
    const back = Math.max(0, program.rooms.findIndex(([, , role]) => role?.test(p.role ?? "")));
    let room = rooms.findIndex((r, j) => j % kinds === back && r.people.length < STAFF);
    if (room < 0) { another(); room = rooms.length - count + back; }
    rooms[room]!.people.push(p);
  }
  // Rooms that share a name are numbered.
  const seen = new Map<string, number>();
  return rooms.map((room) => {
    if (rooms.filter((r) => r.name === room.name).length < 2) return room;
    const k = (seen.get(room.name) ?? 0) + 1;
    seen.set(room.name, k);
    return { ...room, name: room.name + " " + k };
  });
}

/** Furnishes a venue's room (a classroom too) and seats its people; undefined for any other room. */
export function furnishVenue(a: VenueArea, room: PlanRoom): VenueFurnished | undefined {
  const furnished = room.type ? FURNISH[room.type]?.(a, room.people) : undefined;
  return furnished && a.walk ? clearWays(furnished.seats, furnished.guests, a.walk, a.x, a.w, a.back) : furnished;
}
