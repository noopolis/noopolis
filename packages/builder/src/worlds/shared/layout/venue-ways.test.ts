import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import type { InteriorSeat } from "./interior-types.ts";
import { clearWays } from "./venue-ways.ts";

const person = (id: string): Person => ({ id, name: id, role: "Clerk", teamIds: ["shop"], tools: [], story: "", goal: "", instructions: "" });
const standing = (id: string, x: number, z: number, aisleX: number): InteriorSeat => ({ p: person(id), x, z, at: [x, 0, z], aisleX });
const walk = { door: [0, 3] as [number, number], apron: .6 };
// How near one standing body comes to another's straight or aisle way out, as clearWays reckons it.
const blocks = (seat: InteriorSeat, other: InteriorSeat): boolean =>
  Math.abs(other.z - seat.z) < .7 && Math.min(seat.x, seat.aisleX) - .7 < other.x && other.x < Math.max(seat.x, seat.aisleX) + .7;

test("a line of staff sharing one aisle behind a counter is moved so nobody walks out past another", () => {
  const line = [standing("a", -2, -2, 2.5), standing("b", -.9, -2, 2.5), standing("c", .2, -2, 2.5)];
  assert.ok(blocks(line[0]!, line[1]!), "the line as laid out blocks the far end");
  const { seats } = clearWays(line, [], walk, 0, 6, -3);
  for (const seat of seats) for (const other of seats) if (seat !== other) assert.ok(!blocks(seat, other), seat.p.id + " passes " + other.p.id);
});

test("one member of staff keeps their aisle, and no guest stands on a way out", () => {
  const clerk = standing("a", -2, -2, 2.5);
  const { seats, guests } = clearWays([clerk], [{ at: [2.5, 0, 0], heading: 0 }, { at: [-2, 0, 0], heading: 0 }], walk, 0, 6, -3);
  assert.deepEqual(seats, [clerk]);
  assert.deepEqual(guests.map((guest) => guest.at[0]), [-2]);
});

test("a robot built into the counter walks nowhere, so the one who serves keeps the aisle round the counter's end", () => {
  const maker = { ...standing("maker", -2, -2, 2.5), p: { ...person("maker"), stationary: true } };
  const runner = standing("runner", .2, -2, 2.5);
  assert.ok(blocks(maker, runner), "the maker's way out, if it had one, would pass the runner");
  const { seats } = clearWays([maker, runner], [{ at: [-2, 0, 0], heading: 0 }], walk, 0, 6, -3);
  assert.deepEqual(seats, [maker, runner], "nobody is moved to walk straight out through the counter");
});
