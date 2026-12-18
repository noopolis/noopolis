import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { passable, standingSpots, type Block, type RoomWalk, type Spot } from "./plan-standing.ts";

describe("standingSpots", () => {
  const walk: RoomWalk = { door: [0, 4], apron: .8 };

  test("returns ideal spots when every spot is clear and mutually passable", () => {
    const ideal: Spot[] = [[-1.5, 0], [0, 0], [1.5, 0]];
    const spots = standingSpots(ideal, 6, -2, walk, []);
    assert.deepEqual(spots, ideal);
  });

  test("shifts blocked or colliding spots to nearby clear and mutually passable positions", () => {
    const ideal: Spot[] = [[0, 0], [0, 0], [0, 1]];
    const blocks: Block[] = [[-.5, .5, -.5, .5]];
    const spots = standingSpots(ideal, 8, -3, walk, blocks);
    assert.ok(spots, "finds spots in an open room");
    assert.equal(spots.length, ideal.length);
    for (let i = 0; i < spots.length; i++) {
      const [x, z] = spots[i]!;
      assert.ok(!(x > -.7 && x < .7 && z > -.7 && z < .7), "spot stays clear of furniture");
      for (let j = 0; j < i; j++) {
        assert.ok(passable(spots[i]!, spots[j]!, walk), `spots ${i} and ${j} can walk out past each other`);
      }
    }
  });

  test("expands beyond the inner shell when a wide obstacle fills the immediate neighbourhood", () => {
    const ideal: Spot[] = [[0, 0]];
    const blocks: Block[] = [[-2.4, 2.4, -2.4, 2.4]];
    const spots = standingSpots(ideal, 10, -4, walk, blocks);
    assert.ok(spots && spots.length === 1);
    const [x, z] = spots[0]!;
    assert.ok(Math.hypot(x, z) > 1.5, "found spot outside the first 1.5 m shell");
    assert.ok(!(x > -2.6 && x < 2.6 && z > -2.6 && z < 2.6), "spot stays clear of the wide obstacle");
  });

  test("resolves a large hall with colliding ideal spots without sorting the entire room grid", () => {
    const hallWalk: RoomWalk = { door: [0, 12], apron: 1 };
    const ideal: Spot[] = Array.from({ length: 8 }, (_, i) => [((i % 2) * .2) - .1, 0]);
    const t0 = performance.now();
    const spots = standingSpots(ideal, 30, -12, hallWalk, []);
    const ms = performance.now() - t0;
    assert.ok(spots && spots.length === 8);
    for (let i = 0; i < spots.length; i++) {
      for (let j = 0; j < i; j++) assert.ok(passable(spots[i]!, spots[j]!, hallWalk));
    }
    assert.ok(ms < 40, `expected standingSpots on 30x24m hall to stay under 40ms (took ${ms.toFixed(1)}ms)`);
  });
});
