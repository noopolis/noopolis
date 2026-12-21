// Customers stay in the rooms a place shows its guests into: a bakery's bakehouse is for its bakers. On a real
// footprint the floor lists its rooms' passages street door last, so a plan room is found by the room it carries.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { floorPlan } from "./city-layout.ts";
import { footprintFloor } from "./footprint-floor.ts";
import { planFootprint } from "./footprint-plan.ts";
import { passageOf } from "./indoor-walk.ts";
import type { PlanRoom } from "./interior-types.ts";
import { floorVisitorSpaces } from "./visitor-spaces.ts";
import { inOneStep } from "../../core/index.ts";

const person = (id: string, role: string): Person => ({ id, name: id, role, story: "", goal: "", instructions: "", tools: [], teamIds: ["bakery"] });
const staff = [person("ana", "Baker"), person("ben", "Shop assistant"), person("cy", "Baker")];
const inside = ([l, r, n, f]: readonly number[], at: readonly number[]): boolean =>
  (at[0] ?? NaN) >= (l ?? 0) && (at[0] ?? NaN) <= (r ?? 0) && (at[2] ?? NaN) >= (n ?? 0) && (at[2] ?? NaN) <= (f ?? 0);

// A long, deep building: its passages come deepest first, so plan order and list order differ.
const SHAPE: [number, number][][] = [[[0, 0], [16, 0], [16, 50], [0, 50]]], DOOR: [number, number] = [8, 0];
function bakery(rings = SHAPE, door = DOOR) {
  const { frame, floors } = planFootprint<PlanRoom>({
    rings, door, base: 0, eave: 3, kind: "office", scale: .8, storeys: 1,
    floors: [floorPlan({ kind: "office", use: "bakery", members: staff }, []).floors.flat()],
    spare: (floor, slot) => ({ type: "spare-office", name: "Spare " + floor + "/" + slot, people: [] }),
  });
  const place = { id: "bakery", kind: "office", use: "bakery", unitSites: [], plan: { floors }, frame, x: 12, z: 6,
    shell: { width: 24, depth: 12, base: 0, height: 3, first: 0, end: 0 } };
  return { floor: footprintFloor(place, 0), rooms: floors[0] ?? [] };
}

test("each plan room finds its own passage on a real footprint, and the bakehouse is for staff only", () => {
  const { floor, rooms } = bakery();
  const bakehouse = rooms.findIndex((room) => room.type === "bakehouse"), shop = rooms.findIndex((room) => room.type === "bakery");
  assert.ok(bakehouse >= 0 && shop >= 0);
  const back = passageOf(floor, bakehouse), front = passageOf(floor, shop);
  assert.notEqual(floor.passages[shop], front, "the list is not in plan order");
  assert.ok(back?.staffOnly && front && !front.staffOnly, "the bakehouse is a back room, the shop is not");
  for (const seat of floor.seats.filter((each) => each.p.role === "Baker"))
    assert.ok(inside(back.bounds, seat.at), seat.p.id + " bakes in the bakehouse's own passage");
});

test("a full shop never offers its customers the bakehouse", () => {
  const { floor, rooms } = bakery(), spaces = floorVisitorSpaces(floor, () => inOneStep(() => floor.faces));
  const front = passageOf(floor, rooms.findIndex((room) => room.type === "bakery")), back = floor.passages.find((each) => each.staffOnly);
  assert.ok(front && back);
  const offered = [...(spaces(front).extra?.() ?? [])];
  assert.ok(!offered.some((spot) => inside(back.bounds, spot.at)), "no overflow spot stands in the bakehouse");
});
