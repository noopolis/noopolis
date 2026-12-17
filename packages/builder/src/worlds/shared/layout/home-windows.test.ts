import assert from "node:assert/strict";
import { test } from "vitest";
import { windowPlaces } from "./home-windows.ts";

// A room 5 m wide and 3 m deep whose only outer wall is its far side (z = -1.5), with no furniture.
const outer = [[[-2.5, -1.5], [2.5, -1.5]]] as const;
const apart = (places: ReturnType<typeof windowPlaces>): number => Math.min(...places.flatMap((p, i) =>
  places.slice(i + 1).map((q) => Math.hypot((p.at[0] ?? 0) - (q.at[0] ?? 0), (p.at[2] ?? 0) - (q.at[2] ?? 0)))));

test("a household of three gets three window spots along a long wall, none shared", () => {
  const places = windowPlaces(outer, 5, 3, []);
  assert.ok(places.length >= 3, `${places.length} spots`);
  assert.ok(apart(places) >= 0.6, `closest two are ${apart(places).toFixed(2)} m apart`);
  assert.ok(places.every((p) => p.window && p.heading === places[0]?.heading), "all face out of the same wall");
});

test("a short wall still gives the couple's pair and nothing that overlaps it", () => {
  const short = [[[-0.9, -1.5], [0.9, -1.5]]] as const;
  const places = windowPlaces(short, 5, 3, []);
  assert.equal(places.length, 2);
  assert.ok(apart(places) >= 0.6);
});

test("after a pair fills one wall, a third person can use the next window wall", () => {
  const corner = [[[-.9, -1.5], [.9, -1.5]], [[2.5, -.9], [2.5, .9]]] as const;
  const places = windowPlaces(corner, 5, 3, []);
  assert.ok(places.length >= 3);
  assert.equal(places[0]!.heading, places[1]!.heading);
  assert.notEqual(places[0]!.heading, places[2]!.heading);
  assert.ok(apart(places) >= .6);
});
