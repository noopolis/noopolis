import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";
import { squareLife, squareMemory } from "./street-square-life.ts";

const asked = vi.hoisted((): unknown[][] => []);
vi.mock("../../../core/index.ts", async (load) => {
  const core = await load<typeof import("../../../core/index.ts")>();
  return { ...core, liveNoise: (...keys: unknown[]) => { asked.push(keys); return core.liveNoise(...keys); } };
});
beforeEach(() => { asked.length = 0; });

const square: CrowdPlaceArea = { id: "forum", x: 40, y: 0.33, z: -20, halfW: 14, halfD: 10 };
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `crowd-at.forum.${i}`);
const habits = (): number => asked.filter((keys) => keys.includes("sweep") || keys.includes("break")).length;

it("draws what a person alone does once for as long as they stay, and the same as without a memory", () => {
  const memory = squareMemory(), seen = new Set<string>(), people = [...ids(40), "marcus"];
  squareLife(square, people, "rome", 300, 0.7, memory);
  assert.ok(habits() > 0);
  asked.length = 0;
  for (let tick = 300.2; tick < 340; tick += 0.2) {
    const kept = squareLife(square, people, "rome", tick, 0.7, memory), repeated = habits();
    assert.equal(repeated, 0, `${repeated} habits drawn again at ${tick}`);
    assert.deepEqual(kept, squareLife(square, people, "rome", tick, 0.7));
    for (const pose of kept) seen.add(pose.activity);
    asked.length = 0;
  }
  for (const activity of ["browsing", "smoking", "talking", "listening", "walking"]) assert.ok(seen.has(activity), activity);
});

it("forgets who left, and gives another run its own people", () => {
  const memory = squareMemory();
  squareLife(square, ids(200), "rome", 300, 0.7, memory);
  squareLife(square, ids(20), "rome", 300.2, 0.7, memory);
  assert.equal(memory.traits.size, 20);
  memory.tick = NaN;
  assert.deepEqual(squareLife(square, ids(20), "another", 300.4, 0.7, memory), squareLife(square, ids(20), "another", 300.4, 0.7));
});
