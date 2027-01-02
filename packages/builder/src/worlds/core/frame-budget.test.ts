import { expect, it, vi } from "vitest";
import { decodeSteps, FrameBudget } from "./frame-budget.ts";

it("shares the allowance across tasks and repaints without starving the next frame", () => {
  const budget = new FrameBudget();
  budget.begin(10, "current");
  budget.charge("labels", 1);
  budget.charge("bodies", 2);
  budget.begin(10, "current");
  expect(budget.allowance("tiles")).toBe(1);
  budget.charge("tiles", 2);
  expect(budget.allowance("decode")).toBe(0);
  budget.begin(44, "current");
  expect(budget.allowance("decode")).toBeCloseTo(2.2);
  budget.begin(61, "current");
  expect(budget.allowance("decode")).toBeCloseTo(2.45);
});

it("reserves time for postprocessing and never awards a fresh slice on the same frame", () => {
  const left = (look: string): number => {
    const budget = new FrameBudget();
    for (let i = 0; i < 20; i++) budget.begin(i * 16.7, look);
    budget.charge("tiles", 4);
    expect(budget.allowance("tiles")).toBe(0);
    return budget.allowance("bodies");
  };
  expect(["pixel", "current", "detailed", "cel"].map(left)).toEqual([3, 1, 0, 0]);
});

it("makes progress once per queue on busy frames and shares the exception between files", () => {
  const budget = new FrameBudget();
  for (let frame = 0; frame < 5; frame++) {
    budget.begin(frame * 33, "pixel");
    budget.charge("labels", 8);
    for (const kind of ["decode", "prepare", "firstFrame"] as const) {
      expect(budget.slice(kind)).toBeGreaterThan(0);
      budget.charge(kind, 0);
      expect(budget.slice(kind)).toBe(0);
    }
  }
});

it("shares the first live frame allowance with work already done and subsequent repaints", () => {
  const budget = new FrameBudget();
  budget.begin(40, "current");
  budget.charge("labels", 3);
  expect(budget.slice("firstFrame")).toBe(5);
  budget.charge("firstFrame", 5);
  budget.begin(40, "current");
  expect(budget.slice("firstFrame")).toBe(0);
  expect(budget.slice("tiles")).toBe(0);
});

it("lets the opening phone map place people once per frame even when tiles take the shared slice", () => {
  const budget = new FrameBudget();
  budget.begin(40, "detailed");
  budget.charge("tiles", 12);
  expect(budget.slice("firstFrame")).toBe(.01);
  expect(budget.slice("phoneOpening")).toBe(8);
  budget.charge("phoneOpening", 2);
  budget.begin(40, "detailed");
  expect(budget.slice("phoneOpening")).toBe(6);
  budget.charge("phoneOpening", 6);
  expect(budget.slice("phoneOpening")).toBe(0);
  expect(budget.slice("tiles")).toBe(0);
  budget.begin(74, "detailed");
  expect(budget.slice("phoneOpening")).toBe(8);
  expect(budget.slice("tiles")).toBeCloseTo(2.2);
  expect(budget.slice("stillTiles")).toBe(14);
  budget.charge("stillTiles", 10);
  expect(budget.slice("stillTiles")).toBe(4);
  budget.begin(108, "detailed");
  expect(budget.slice("stillTiles")).toBe(9);
});

it("resumes a busy decoder next frame and cancels superseded files before reading them", async () => {
  const timeline = { currentTime: 50 };
  let callback: (() => void) | undefined, now = 0, count = 0;
  vi.stubGlobal("document", { timeline });
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => { callback = run; return 1; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("performance", { now: () => now });
  function* file(): Generator<void, number> {
    count++;
    now += 10;
    yield;
    return 17;
  }
  try {
    expect(await decodeSteps(file(), () => true)).toBeUndefined();
    const result = decodeSteps(file());
    expect(count).toBe(1);
    expect(callback).toBeDefined();
    timeline.currentTime += 17;
    callback!();
    expect(await result).toBe(17);
  } finally { vi.unstubAllGlobals(); }
});

it("leaves half a busy frame for preparation until that queue drains", () => {
  const budget = new FrameBudget();
  budget.begin(0, "current");
  budget.charge("tiles", 4);
  budget.charge("prepare", .1);
  budget.begin(33, "current");
  expect(budget.slice("tiles")).toBeCloseTo(1.1);
  budget.charge("tiles", 1.1);
  expect(budget.slice("prepare")).toBeCloseTo(1.1);
  budget.charge("prepare", 1.1);
  expect(budget.allowance("tiles")).toBeCloseTo(0);
  budget.begin(50, "current");
  budget.charge("prepare", 1.5);
  expect(budget.slice("tiles")).toBeCloseTo(.95);
  budget.begin(67, "current");
  budget.begin(84, "current");
  expect(budget.slice("tiles")).toBeCloseTo(2.95);
});

it("uses healthy frames to finish resident preparation while tiles keep streaming", () => {
  const budget = new FrameBudget();
  for (let i = 0; i < 10; i++) budget.begin(i * 16.7, "current");
  budget.charge("prepare", 1);
  budget.begin(167, "current");
  expect(budget.slice("tiles")).toBe(1.25);
  budget.charge("tiles", 1.25);
  expect(budget.slice("prepare")).toBe(3.75);
  budget.begin(183.7, "current");
  expect(budget.slice("tiles")).toBe(4);
});

it("keeps decode and preparation allowances open alongside tile builds in software WebGL mode", () => {
  const budget = new FrameBudget();
  budget.setSoftware(true);
  budget.begin(0, "current");
  expect(budget.slice("tiles")).toBe(250);
  budget.charge("tiles", 250);
  expect(budget.slice("decode")).toBe(150);
  budget.charge("decode", 120);
  expect(budget.slice("bodies")).toBe(60);
  budget.charge("bodies", 60);
  expect(budget.slice("firstFrame")).toBe(70);
  budget.begin(500, "detailed");
  expect(budget.slice("decode")).toBe(150);
});

it("gives work half of a slow software frame, but not after a mere pause", () => {
  const budget = new FrameBudget();
  budget.setSoftware(true);
  budget.begin(0, "current");
  budget.begin(100, "current");
  budget.begin(60_100, "current");
  expect(budget.slice("tiles")).toBe(250);
  budget.begin(64_100, "current");
  expect(budget.slice("tiles")).toBe(1000);
  budget.begin(124_100, "current");
  budget.begin(184_100, "current");
  expect(budget.slice("tiles")).toBe(2000);
  budget.begin(184_200, "current");
  expect(budget.slice("tiles")).toBe(250);
});

it("shares the still map slice across all repaints and releases it on the next moving frame", () => {
  const budget = new FrameBudget();
  budget.begin(40, "current");
  budget.charge("labels", 2);
  expect(budget.slice("stillTiles")).toBe(7);
  budget.charge("stillTiles", 7);
  budget.begin(40, "current");
  expect(budget.slice("stillTiles")).toBe(0);
  expect(budget.slice("tiles")).toBe(0);
  budget.begin(75, "current");
  expect(budget.slice("tiles")).toBeCloseTo(2.2);
});

it("gives the color atlas a bounded slice after tile work has used the ordinary allowance", () => {
  const budget = new FrameBudget();
  budget.begin(10, "current");
  budget.charge("stillTiles", 9);
  expect(budget.allowance("decode")).toBe(0);
  expect(budget.allowance("houseAtlas")).toBe(3);
  budget.charge("houseAtlas", 2);
  budget.begin(10, "current");
  expect(budget.allowance("houseAtlas")).toBe(1);
  budget.begin(32, "current");
  expect(budget.allowance("houseAtlas")).toBe(3);
});

it("shares the opening tile allowance across redraws and restores the normal allowance on touch", () => {
  const budget = new FrameBudget();
  budget.begin(10, "current");
  expect(budget.allowance("openingTiles")).toBe(18);
  budget.charge("openingTiles", 12);
  budget.begin(10, "current");
  expect(budget.allowance("openingTiles")).toBe(6);
  expect(budget.allowance("tiles")).toBe(0);
  budget.begin(26, "current");
  expect(budget.allowance("tiles")).toBeLessThanOrEqual(4);
});
