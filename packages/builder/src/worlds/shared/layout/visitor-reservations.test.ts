import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety } from "@noopolis/model";
import { visitorReservations, type VisitorArea } from "./visitor-spaces.ts";

interface Seat { x: number }
const seats: Seat[] = [{ x: 0 }, { x: .3 }, { x: 1 }, { x: 1.2 }, { x: 2 }];
const cafe: VisitorArea<Seat> = { points: () => seats, touch: (a, b) => Math.abs(a.x - b.x) < .5 };

test("a guest leaves a seat free where the two would touch", () => {
  const reserve = visitorReservations<Seat>(emptySociety("Cafe"), () => undefined);
  assert.deepEqual(["ada", "ben", "cem", "dora"].map((id) => reserve(cafe, id)?.x), [0, 1, 2, undefined]);
  assert.equal(reserve(cafe, "ben")?.x, 1);
});
