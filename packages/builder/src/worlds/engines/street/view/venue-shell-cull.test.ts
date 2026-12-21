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
