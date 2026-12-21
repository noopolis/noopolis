import { test } from "vitest";
import assert from "node:assert/strict";
import { projectHomePlace, restTagOf, scaleRest, homeSeat } from "./home-place.ts";

test("a rest tag's measures scale with its place and its kind and arm side do not", () => {
  const tag = { kind: "sofa", armrest: -1, back: .24, backTop: .49, front: .23, arm: .5, armTop: .13 } as const;
  assert.deepEqual(scaleRest(tag, 2), { kind: "sofa", armrest: -1, back: .48, backTop: .98, front: .46, arm: 1, armTop: .26 });
  // Projected into a room at half size and turned a quarter: the seat moves, the tag halves.
  const seat = homeSeat(1, .5, 2, 0, .3, 1, tag);
  const placed = projectHomePlace(seat, ([x, y, z]) => [-z * .5 + 10, y * .5, x * .5], Math.PI / 2);
  assert.deepEqual(placed.rest, scaleRest(tag, .5));
  assert.equal(placed.heading, Math.PI / 2);
});

test("a rest tag reads back from a live pose's loose fields and nothing else does", () => {
  assert.deepEqual(restTagOf({ kind: "stove", top: .8, front: .26, armrest: 0, back: "far", extra: 1 }), { kind: "stove", top: .8, front: .26 });
  assert.deepEqual(restTagOf({ kind: "sofa", armrest: 1, arm: Number.NaN }), { kind: "sofa", armrest: 1 });
  for (const junk of [undefined, null, 3, "sofa", {}, { kind: "throne" }]) assert.equal(restTagOf(junk), undefined);
});
