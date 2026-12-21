import { benchmarkTimer } from "../../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { passable, standingSpots, walkOut, type Block, type RoomWalk, type Spot } from "./plan-standing.ts";

// Exact reference implementation from the original full-grid search, used to lock bit-for-bit equivalence.
function referenceStandingSpots(ideal: readonly Spot[], w: number, back: number, walk: RoomWalk, blocks: readonly Block[]): Spot[] | undefined {
  const CLEAR = .7, STEP = .1, RADIUS = .3, LEAN = .1, BUDGET = 60000;
  const reach = RADIUS - LEAN;
  const clear = ([x, z]: Spot): boolean =>
    !blocks.some(([l, r, n, f]) => x > l - reach && x < r + reach && z > n - reach && z < f + reach);
  const gap = ([px, pz]: Spot, path: readonly Spot[]): number => {
    let best = Infinity;
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1]!, [bx, bz] = path[i]!, dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz;
      const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / length)) : 0;
      best = Math.min(best, Math.hypot(px - ax - t * dx, pz - az - t * dz));
    }
    return best;
  };
  const okPair = (a: Spot, b: Spot): boolean => gap(b, walkOut(a, walk)) >= CLEAR && gap(a, walkOut(b, walk)) >= CLEAR;
  const free: Spot[] = [];
  for (let x = -w / 2 + RADIUS + .05; x <= w / 2 - RADIUS - .05 + 1e-9; x += STEP)
    for (let z = walk.door[1] - reach; z >= back + RADIUS + .05 - 1e-9; z -= STEP) if (clear([x, z])) free.push([x, z]);
  const ranked = ideal.map((spot) => [...clear(spot) ? [spot] : [],
    ...[...free].sort((a, b) => Math.hypot(a[0] - spot[0], a[1] - spot[1]) - Math.hypot(b[0] - spot[0], b[1] - spot[1]))]);
  let budget = BUDGET;
  const place = (chosen: readonly Spot[]): Spot[] | undefined => {
    if (chosen.length === ideal.length) return [...chosen];
    for (const spot of ranked[chosen.length]!) {
      if (--budget < 0) return undefined;
      if (!chosen.every((other) => okPair(spot, other))) continue;
      const found = place([...chosen, spot]);
      if (found || budget < 0) return found;
    }
    return undefined;
  };
  return place([]);
}

describe("standingSpots", () => {
  const walk: RoomWalk = { door: [0, 4], apron: .8 };

  test("returns ideal spots when every spot is clear and mutually passable", () => {
    const ideal: Spot[] = [[-1.5, 0], [0, 0], [1.5, 0]];
    const spots = standingSpots(ideal, 6, -2, walk, []);
    assert.deepEqual(spots, ideal);
  });

  test("matches the full-grid reference bit for bit across varied rooms, obstacles and crowds", () => {
    interface Case { name: string; ideal: Spot[]; w: number; back: number; walk: RoomWalk; blocks: Block[] }
    const cases: Case[] = [
      { name: "empty ideal", ideal: [], w: 6, back: -2, walk, blocks: [] },
      { name: "tiny room no grid cells", ideal: [[0, 0]], w: .5, back: 3.9, walk, blocks: [[-1, 1, -1, 1]] },
      { name: "tiny room ideal clear", ideal: [[0, 0]], w: .5, back: 3.9, walk, blocks: [] },
      { name: "full room no free cell", ideal: [[0, 0], [0, 0]], w: 4, back: -2, walk: { door: [0, 2], apron: .8 }, blocks: [[-5, 5, -5, 5]] },
      { name: "colliding spots center", ideal: [[0, 0], [0, 0], [0, 1]], w: 8, back: -3, walk, blocks: [[-.5, .5, -.5, .5]] },
      { name: "wide obstacle shell 2", ideal: [[0, 0]], w: 10, back: -4, walk, blocks: [[-2.4, 2.4, -2.4, 2.4]] },
      { name: "very wide obstacle shell 3", ideal: [[0, 0]], w: 12, back: -5, walk: { door: [0, 5], apron: .8 }, blocks: [[-4, 4, -4, 4]] },
      { name: "huge obstacle shell 4", ideal: [[-4, -4]], w: 20, back: -8, walk: { door: [0, 8], apron: .8 }, blocks: [[-10, 4, -10, 4]] },
      { name: "exact 0.7 m spacing", ideal: [[0, 0], [.7, 0]], w: 6, back: -2, walk, blocks: [] },
      { name: "tight room 4 people", ideal: [[0, 0], [0, 0], [0, 0], [0, 0]], w: 3, back: -1, walk: { door: [0, 2], apron: .8 }, blocks: [] },
      { name: "tight room impossible", ideal: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], w: 1.8, back: .2, walk: { door: [0, 2], apron: .8 }, blocks: [] },
      { name: "boundary block", ideal: [[0, 0], [0, 0]], w: 6, back: -2, walk: { door: [0, 3], apron: .8 }, blocks: [[-.5, .5, -.5, .5]] },
      { name: "many people in medium room", ideal: Array.from({ length: 8 }, () => [0, 0] as Spot), w: 5, back: -2, walk: { door: [0, 3], apron: .8 }, blocks: [[-.6, .6, -.6, .6]] },
    ];
    let seed = 42;
    const rand = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 100; i++) {
      const w = 1.5 + Math.round(rand() * 100) / 10;
      const back = -Math.round(rand() * 60) / 10;
      const dz = 1 + Math.round(rand() * 60) / 10;
      const dx = Math.round((rand() - .5) * w * 8) / 10;
      const apron = .5 + Math.round(rand() * 10) / 10;
      const nBlocks = Math.floor(rand() * 4);
      const blocks: Block[] = [];
      for (let b = 0; b < nBlocks; b++) {
        const cx = (rand() - .5) * w * .8, cz = back + rand() * (dz - back);
        const hw = .2 + rand() * 1.5, hd = .2 + rand() * 1.5;
        blocks.push([cx - hw, cx + hw, cz - hd, cz + hd]);
      }
      const count = 1 + Math.floor(rand() * 6);
      const ideal: Spot[] = Array.from({ length: count }, () => [
        Math.round((rand() - .5) * w * 8) / 10,
        Math.round((back + rand() * (dz - back)) * 10) / 10,
      ]);
      cases.push({ name: `rand-${i}`, ideal, w, back, walk: { door: [dx, dz], apron }, blocks });
    }
    for (const c of cases) {
      const expected = referenceStandingSpots(c.ideal, c.w, c.back, c.walk, c.blocks);
      const actual = standingSpots(c.ideal, c.w, c.back, c.walk, c.blocks);
      assert.deepEqual(actual, expected, `mismatch on case "${c.name}"`);
    }
  });

  test("resolves a large hall with colliding ideal spots without sorting the entire room grid", () => {
    const hallWalk: RoomWalk = { door: [0, 12], apron: 1 };
    const ideal: Spot[] = Array.from({ length: 8 }, (_, i) => [((i % 2) * .2) - .1, 0]);
    const timer = benchmarkTimer();
    const spots = standingSpots(ideal, 30, -12, hallWalk, []);
    const ms = timer?.();
    assert.ok(spots && spots.length === 8);
    for (let i = 0; i < spots.length; i++) {
      for (let j = 0; j < i; j++) assert.ok(passable(spots[i]!, spots[j]!, hallWalk));
    }
    if (ms !== undefined) assert.ok(ms < 40, `expected standingSpots on 30x24m hall to stay under 40ms (took ${ms.toFixed(1)}ms)`);
  });
});
