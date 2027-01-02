import { expect, test } from "vitest";
import { chairGroups } from "./flat-furniture.ts";

test("interleaved legs and cushions move with their own dining chair", () => {
  const rest = new Float32Array([1, 0, .3, -1, 0, .3, 1.5, .45, -.3, -1.5, .45, -.3]);
  const seats = chairGroups(rest, 1);
  expect(seats.map(s => s.indices)).toEqual([[0, 6], [3, 9]]);
  expect(seats.map(s => s.x)).toEqual([1.25, -1.25]);
});
