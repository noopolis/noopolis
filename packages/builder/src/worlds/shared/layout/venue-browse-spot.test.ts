import { expect, it } from "vitest";
import type { WalkFloor } from "./indoor-walk.ts";
import type { LocatedSite } from "./live-anchor-types.ts";
import { behindStaffDoor, venueBrowseSpot } from "./venue-browse-spot.ts";

// A shop floor six wide and four deep, its door at the back.
const shop = { id: "shop", kind: "shop", floor: 0, members: [], building: { id: "b", kind: "shop", plan: { floors: [[{ type: "grocery", name: "Tills", people: [] }]] } } } as unknown as LocatedSite;
const floor = { index: 0, base: 0, sy: 1, passages: [{ room: 0, door: [1, 0, -2], bounds: [-3, 3, -2, 2],
  guests: [{ at: [0, 0, 0], heading: 0 }, { at: [1, 0, 1], heading: 0 }, { at: [-1, 0, 1], heading: 0 }, { at: [2, 0, 1.5], heading: 0 }] }] } as unknown as WalkFloor;
const at = (name: string) => venueBrowseSpot(shop, "nico", name, () => floor)!;

it("sends who works there to the door at the back, and back to the same place", () => {
  const door = at("going to the back");
  expect(door.at[0]).toBeCloseTo(1);
  expect(door.at[2]).toBeCloseTo(-1.88);
  expect(Math.sin(door.heading)).toBeCloseTo(-1);
  expect(at("back hallway").at).toEqual(door.at);
  expect(at("returning to checkout")).toEqual(at("checkout"));
});

it("keeps somebody out of sight only while they are behind that door", () => {
  expect(["staff bathroom", "going to the back", "returning to checkout", "back hallway", undefined].map(behindStaffDoor)).toEqual([true, false, false, false, false]);
});

it("keeps who works there behind the counter at the till, and sends them among the shelves like anybody else", () => {
  const staffed = { ...floor, seats: [{ p: { id: "nico" }, at: [.5, 0, -1.2], aisleX: 2, station: "grocery" }] } as unknown as WalkFloor;
  const own = (id: string, name: string) => venueBrowseSpot(shop, id, name, () => staffed);
  expect(own("nico", "checkout")).toMatchObject({ at: [.5, 0, -1.2], posture: "standing", rest: { kind: "stand", top: .9 } });
  expect(own("nico", "returning to checkout")).toEqual(own("nico", "checkout"));
  expect(own("lucia", "checkout")).toEqual(venueBrowseSpot(shop, "lucia", "checkout", () => floor));
  expect(own("nico", "produce")).toEqual(at("produce"));
});

it("seats who works there on the chair of their desk, with the desk before them", () => {
  const rest = { kind: "desk", floor: .2, top: .11 }, desk = { ...floor, seats: [{ p: { id: "elena" }, at: [0, 1.5, 0], aisleX: 0, heading: 2, seated: true, seatTop: .5, rest }] } as unknown as WalkFloor;
  const spot = venueBrowseSpot(shop, "elena", "triage desk", () => desk)!;
  expect(spot).toMatchObject({ posture: "seated", heading: 2, rest });
  expect(spot.at[1]).toBeCloseTo(.5 - .366);
});

it("leaves an office chair to its own measures", () => {
  const desk = { ...floor, seats: [{ p: { id: "elena" }, at: [0, 0, 0], aisleX: 0, chair: {} }] } as unknown as WalkFloor;
  expect(venueBrowseSpot(shop, "elena", "triage desk", () => desk)).toBeUndefined();
});
