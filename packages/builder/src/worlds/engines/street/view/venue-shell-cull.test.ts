import { expect, test } from "vitest";
import { shellOf, venueCulled } from "./venue-shell-cull.ts";

test("only complete finite wall coordinates can hide a figure", () => {
  const valid = [0, 0, 5, 6];
  expect(shellOf({ shell: valid })).toBe(valid);
  expect(venueCulled({ venue: "test", shell: valid }, 20, [10, 2, 0], 0, 0, 0)).toBe(true);
  for (const shell of [null, [], [0, 0, 5], [0, 0, 5, 6, 7], ["0", 0, 5, 6], [0, null, 5, 6], [0, 0, NaN, 6], [0, 0, 5, Infinity]]) {
    expect(shellOf({ shell })).toBeUndefined();
    expect(venueCulled({ venue: "test", shell }, 20, [10, 2, 0], 0, 0, 0)).toBe(false);
  }
});

test("an oval wall hides what is inside it from a street eye, and nothing that stands outside its narrow side", () => {
  const oval = [10, 20, 28, 9, 0.6, 0.8, 1.4] as const, at = (u: number, v: number): [number, number] => [10 + 0.6 * u - 0.8 * v, 20 + 0.8 * u + 0.6 * v];
  const culled = (eye: readonly [number, number, number], u: number, v: number): boolean => { const [x, z] = at(u, v); return venueCulled({ venue: "test", shell: oval }, 20, eye, x, 1, z); };
  const street = (u: number, v: number): [number, number, number] => { const [x, z] = at(u, v); return [x, 1.2, z]; };
  for (const eye of [street(0, 40), street(45, 0), street(-30, -30)]) {
    expect(culled(eye, 0, 0)).toBe(true);
    expect(culled(eye, 26, 0)).toBe(true);
    expect(culled(eye, 0, 18)).toBe(true);
    // Inside a circle of the long radius, but in the street beside the oval.
    expect(culled(eye, 0, 24)).toBe(false);
  }
  expect(culled(street(5, 5), 0, 0)).toBe(false);
  expect(culled([10, 80, 20], 0, 0)).toBe(false);
});
