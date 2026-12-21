import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { citySolids } from "./city-solids.ts";
import type { InteriorPlace, PlanRoom } from "./interior-types.ts";
import { furnishOfficeSet } from "./plan-furnish-office.ts";
import { furnishPlanRoom, seatCapacity } from "./plan-furnish.ts";

const staff = (count: number): Person[] => Array.from({ length: count }, (_, i): Person => ({
  id: "p" + i, name: "P" + i, role: "Reporter", teamIds: ["desk"], tools: [], traits: [],
  story: "", goal: "", instructions: "", runtime: { name: "picoclaw" },
}));
const area = (w = 7.2, d = 7) => ({ m: citySolids(), w, back: -d / 2, front: d / 2 - 1.2, owner: "news" });

test("each office set seats exactly its own people, one desk each, and says what they do there", () => {
  for (const [set, people, doing] of [["pods", 6, "writing"], ["private", 1, "editing"], ["board", 3, "laying out"], ["research", 2, "researching"]] as const) {
    const room: PlanRoom = { type: "office", set, name: set, people: staff(people) };
    const furnished = furnishOfficeSet(area(), room)!;
    assert.equal(furnished.seats.length, people, `${set}: a seat for each person and no empty desks`);
    assert.deepEqual(new Set(furnished.seats.map((seat) => seat.doing)), new Set([doing]), set);
    assert.equal(new Set(furnished.seats.map((seat) => seat.p.id)).size, people, `${set}: one desk each`);
  }
});

test("a set room is furnished by its set, not as a generic office of rows of empty desks", () => {
  const room: PlanRoom = { type: "office", set: "pods", name: "Newsroom", people: staff(6) };
  assert.equal(seatCapacity(room, 1, 1, 0), Infinity, "a set room seats its people in any cell");
  const place: InteriorPlace = { id: "news", kind: "office", use: "press", unitSites: [], plan: { floors: [[room]] } };
  const furnished = furnishPlanRoom(citySolids(), place, room, { index: 0, i: 0, width: 7.2, depth: 7, front: 1.2 });
  assert.equal(furnished.seats.length, 6);
  assert.ok(furnished.seats.every((seat) => seat.doing === "writing"));
});

test("the conference table seats the whole newsroom of 13, every chair reached round its open end", () => {
  const a = area(7.4, 7.2);
  const conference = furnishOfficeSet(a, { type: "meeting", set: "table", name: "Conference room", people: [] })!;
  assert.equal(conference.seats.length, 0);
  assert.ok(conference.guests.length >= 13, `a chair for everyone (${conference.guests.length})`);
  assert.ok(conference.guests.every((guest) => guest.seated));
  // The guests on the far side walk round the table's free end: a walkway of a metre stays between it and the wall.
  const reach = Math.max(...conference.guests.map((guest) => guest.at[0]));
  assert.ok(reach + .25 <= a.w / 2 - 1, `the free end leaves a walkway (${reach.toFixed(2)} of ${a.w / 2})`);
  const sides = new Set(conference.guests.map((guest) => Math.round(guest.at[2] * 10)));
  assert.ok(sides.size >= 3, "chairs on both long sides and at the head");
});

test("office set desks give each seat a rolling chair with a unique id while generic desks stay isolated", () => {
  const podsArea = area(8, 6);
  const furnished = furnishOfficeSet(podsArea, { type: "office", set: "pods", name: "Pods", people: staff(2) })!;
  const chairIds = furnished.seats.map((seat) => seat.chair?.id).filter(Boolean);
  assert.equal(chairIds.length, 2);
  assert.equal(new Set(chairIds).size, 2);
  const genericSolids = citySolids();
  const genericRoom: PlanRoom = { type: "office", name: "Generic", people: staff(1) };
  const genericPlace: InteriorPlace = { id: "gen", kind: "office", use: "work", unitSites: [], plan: { floors: [[genericRoom]] } };
  const generic = furnishPlanRoom(genericSolids, genericPlace, genericRoom, { index: 0, i: 0, width: 6, depth: 6, front: 1.2 });
  assert.ok(generic.seats.every((seat) => !seat.chair));
});
