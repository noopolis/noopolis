import assert from "node:assert/strict";
import { test } from "vitest";
import { cafeService } from "./cafe-service-route.ts";
import { MODEL_PER_METRE } from "./vehicle-sizes.ts";
import { FLOOR } from "./furniture.ts";
import type { IndoorFoot, Placed } from "./live-anchor-types.ts";
import type { Point3 } from "./interior-types.ts";

const m = .7, base = 10, inside = { id: "cafe", floor: 0 };
// A room whose walks go straight from one point to the next.
const indoor = (from?: { at: Point3 }, to?: { at: Point3 }): IndoorFoot => {
  const a = from!.at, b = to!.at, span = Math.hypot(b[0] - a[0], b[2] - a[2]), heading = Math.atan2(b[2] - a[2], b[0] - a[0]);
  const walk = (t: number) => ({ at: [a[0] + (b[0] - a[0]) * t, a[1], a[2] + (b[2] - a[2]) * t] as Point3, mode: "walk" as const, heading,
    stride: span * t, scale: m, inside });
  return Object.assign(walk, { legs: [{ span }], observed: () => undefined });
};
const at = (x: number, z: number, more: Partial<Placed> = {}): Placed => ({ at: [x, base, z], inside, interiorScale: m, indoor, ...more });
// The staff line runs along x behind the counter; the guests sit on the +z side.
const maker = at(0, 0), runner = at(2.4, 0), guest = at(1, 3, { heading: Math.PI / 2, posture: "seated", serve: { at: [1.6, base, 3 + .6 * m * MODEL_PER_METRE], inside } }), stander = at(1, 1, { heading: -Math.PI / 2 });
const service = (room: Point3 = [1, base, 3]) =>
  cafeService(maker, runner, room, (id) => id === "gus" ? guest : id === "dev" ? stander : undefined, 1.34)!;

test("the service stands on the floor's top and lays its cups on the counter's room side", () => {
  const floor = base + FLOOR * m, cafe = service();
  assert.deepEqual(cafe.maker, [0, floor, 0], "the maker stands on the floor, not in its slab");
  assert.ok(Math.abs(cafe.front - Math.PI / 2) < 1e-9, "the staff face the room");
  for (const [name, cup] of [["pass", cafe.passCup], ["till", cafe.till]] as const) {
    assert.ok(cup[2] > 0, `the ${name} is on the counter's room side`);
    assert.ok(Math.abs(cup[1] - floor - .9 * MODEL_PER_METRE * m) < 1e-9, `the ${name} sits on the counter top`);
  }
  assert.ok(cafe.passCup[0] > 0 && cafe.passCup[0] < 1, "the pass is at the maker's side");
  assert.ok(cafe.till[0] > 1.4, "the till is at the runner's end");
  const flipped = service([1, base, -3]);
  assert.ok(flipped.passCup[2] < 0, "a room on the other side turns the counter round");
});

test("the runner walks from its post to where a table's guest is served from and back, and turns to the counter there", () => {
  const cafe = service(), out = cafe.route("post", { guest: "gus" }), back = cafe.route({ guest: "gus" }, "pass");
  const stop = out.at(out.length).at, seat = guest.at;
  assert.deepEqual([stop[0], stop[2]], [1.6, 3 + .6 * m * MODEL_PER_METRE], "the runner stands where the guest's place says, at the table's side");
  assert.ok(Math.abs(out.at(out.length).heading - Math.PI) < 1e-9, "facing the table before the guest");
  const short = cafe.route("post", { guest: "dev" }), beside = short.at(short.length).at;
  assert.ok(Math.abs(Math.hypot(stander.at[0] - beside[0], stander.at[2] - beside[2]) - .5 * MODEL_PER_METRE * m) < 1e-6, "a guest at the counter is served from half a metre");
  assert.deepEqual(back.at(0).at, stop, "the way back starts where it stopped");
  assert.ok(Math.abs(back.at(back.length).heading - cafe.front) < 1e-9, "at the pass it faces the counter");
  assert.ok(Math.abs(back.at(back.length).at[0] - .98 * MODEL_PER_METRE * m) < 1e-9, "it picks up beside the maker");
  assert.ok(back.length > out.length, "the way to the pass goes by its post");
  const cup = cafe.tableCup("gus")!;
  assert.ok(cup[2] > seat[2] && Math.abs(cup[1] - base - (FLOOR + .73 * MODEL_PER_METRE) * m) < 1e-9, "the cup stands on the table before the guest");
  const atCounter = cafe.tableCup("dev")!;
  assert.ok(atCounter[2] < 1 && Math.abs(atCounter[1] - base - (FLOOR + 1.05 * MODEL_PER_METRE) * m) < 1e-9, "a guest standing at the counter has it on the counter top");
});
