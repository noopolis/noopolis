// The carved stones of the Colosseum in their file: from farther away a stone has fewer faces, and is as light as from near.
import { expect, it } from "vitest";
import { loadColosseumStones } from "#colosseum-stones";
import { openStonePack, type StoneArrays } from "../../../shared/three/index.ts";

/** How much of the open sky the faces of a stone see, each by its size. */
function light({ position: p, look, index }: StoneArrays): number {
  let area = 0, seen = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!], e = (v: number, k: number): number => p[v * 3 + k]! - p[a * 3 + k]!;
    const size = Math.hypot(e(b, 1) * e(c, 2) - e(b, 2) * e(c, 1), e(b, 2) * e(c, 0) - e(b, 0) * e(c, 2), e(b, 0) * e(c, 1) - e(b, 1) * e(c, 0));
    area += size; seen += size * (look[a * 4 + 1]! + look[b * 4 + 1]! + look[c * 4 + 1]!) / 765;
  }
  return seen / area;
}

it("draws a carved stone as light from afar as from near", async () => {
  const stones = Object.entries(await openStonePack((await loadColosseumStones())!));
  expect(stones.map(([name]) => name).sort()).toEqual(["capital", "dolphin", "griffin", "panel", "scroll"]);
  for (const [name, { levels }] of stones) {
    const [near, ...far] = levels.map(({ arrays }) => light(arrays));
    for (const l of far) expect(l, name).toBeGreaterThan(near! - .03);
    expect(levels.map(({ arrays }) => arrays.index.length)).toEqual(levels.map(({ arrays }) => arrays.index.length).sort((a, b) => b - a));
  }
});
