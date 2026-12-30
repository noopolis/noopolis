import assert from "node:assert/strict";
import { test } from "vitest";
import { doralG20Summit } from "../../../../simulation/summit/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { doralHall } from "./doral-hall-people.ts";

test("the back row sits forward of the chair backs along the normal of the oval", () => {
  const view = { right: [1, 0, 0], down: [0, 1, 0], front: [0, 0, 1], scale: 1, w: 1, h: 1, ox: 0, oy: 0 } as const;
  const hall = doralHall(() => [0, 0, 0]);
  const guests = [{ id: "guest", place: "legends-ballroom" }];
  const seats = hall(view, guests)!.figures.slice(37);
  assert.equal(seats.length, 27);
  for (const { x, z, ahead, across } of seats) {
    // The model's second row is 2.15 units beyond the 12 by 5.8 ellipse, all scaled by 0.6.
    const edge = Math.hypot(12 * ahead, 5.8 * across);
    const forward = .6 * (edge + 2.15) + CITY_UNIT * (x * ahead + z * across);
    assert.ok(forward > .08 && forward < .1, String(forward));
  }
  const members = doralG20Summit().people.map(({ id }) => ({ id, place: "legends-ballroom" }));
  const places = hall(view, members)!.figures.slice(0, 37);
  assert.equal(places.filter(({ id }) => members.some(p => p.id === id)).length, 19);
});
