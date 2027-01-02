import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "vitest";
import { finishSteps } from "../../../core/index.ts";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";
import { carriagewayBlock, squareLife, squareMemory, squareOccupantSteps, squareOccupants, STROLL_MPS, type SquarePose } from "./street-square-life.ts";
import { unitsPerCrowdStep } from "./street-walk-pace.ts";

const square: CrowdPlaceArea = { id: "dam-square", x: 40, y: 0.33, z: -20, halfW: 14, halfD: 10 };
const other: CrowdPlaceArea = { id: "rembrandtplein", x: 400, y: 0.33, z: 60, halfW: 9, halfD: 9 };
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `crowd-at.dam-square.${i}`);
const angleGap = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe("life on an open square", () => {
  it("is the same for the same square, people, seed and tick, in any order and from any camera", () => {
    const people = [...ids(24), "li-wei-chen", "roos-dekker"];
    const a = squareLife(square, people, "amsterdam", 4321.5, 0.7);
    assert.deepEqual(squareLife(square, people, "amsterdam", 4321.5, 0.7), a);
    const reversed = squareLife(square, [...people].reverse(), "amsterdam", 4321.5, 0.7);
    assert.deepEqual([...reversed].reverse(), a, "who stands where does not depend on the order people are listed");
    assert.notDeepEqual(squareLife(square, people, "other-seed", 4321.5, 0.7), a);

    const collect = (bounds: readonly [number, number, number, number]): SquarePose[] => {
      const out: SquarePose[] = [];
      squareOccupants([square, other], [{ id: "li-wei-chen", siteId: "dam-square" }, { id: "roos-dekker", siteId: "dam-square" }],
        { "dam-square": 24, rembrandtplein: 12 }, "amsterdam", 4321.5, 0.7, bounds, pose => out.push(pose));
      return out;
    };
    const both = collect([-1000, 1000, -1000, 1000]);
    const damOnly = collect([0, 80, -40, 0]);
    assert.equal(both.length, 26 + 12);
    assert.deepEqual(damOnly, both.filter(pose => pose.id === "li-wei-chen" || pose.id === "roos-dekker" || pose.id.startsWith("crowd-at.dam-square.")),
      "a square's people stand the same whether or not another square is in view");
  });

  it("gathers people in small groups that face each other, with one talker each", () => {
    const poses = squareLife(square, ids(30), "amsterdam", 900.25, 0.7);
    const groups = new Map<string, SquarePose[]>();
    for (const pose of poses) {
      assert.ok(Math.abs(pose.x - square.x) <= square.halfW && Math.abs(pose.z - square.z) <= square.halfD, `${pose.id} stays on the square`);
      if (pose.moving || pose.groupSize < 2) continue;
      // Members of one gathering stand within a few units of each other.
      const key = [...groups.keys()].find(k => groups.get(k)!.some(p => Math.hypot(p.x - pose.x, p.z - pose.z) < 0.65)) ?? pose.id;
      groups.set(key, [...(groups.get(key) ?? []), pose]);
    }
    const gatherings = [...groups.values()].filter(group => group.length >= 2);
    assert.ok(gatherings.length >= 3, `30 people form several gatherings (${gatherings.length})`);
    for (const group of gatherings) {
      const cx = group.reduce((s, p) => s + p.x, 0) / group.length, cz = group.reduce((s, p) => s + p.z, 0) / group.length;
      for (const pose of group) {
        assert.ok(angleGap(pose.heading, Math.atan2(cz - pose.z, cx - pose.x)) < Math.PI / 3, `${pose.id} faces the gathering`);
      }
      assert.equal(group.filter(pose => pose.activity === "talking").length, 1, "one member talks at a time");
    }
    assert.ok(poses.every(pose => pose.activity !== undefined));
  });

  it("keeps everyone visibly busy: through an hour nobody stands still and silent for five minutes", () => {
    const people = ids(18), still = new Map<string, { pose: SquarePose; since: number }>();
    const changedGathering = new Set<string>();
    const first = new Map<string, SquarePose>();
    let longest = 0;
    for (let tick = 0; tick < 720; tick += 0.5) {
      const poses = squareLife(square, people, "amsterdam", tick, 0.7);
      for (const pose of poses) {
        const start = first.get(pose.id);
        if (!start) first.set(pose.id, pose);
        else if (Math.hypot(start.x - pose.x, start.z - pose.z) > 3) changedGathering.add(pose.id);
        const mark = still.get(pose.id);
        const active = pose.moving || pose.activity === "talking" || !mark ||
          Math.hypot(mark.pose.x - pose.x, mark.pose.z - pose.z) > 0.2 || angleGap(mark.pose.heading, pose.heading) > 0.26;
        if (active) still.set(pose.id, { pose, since: tick });
        else longest = Math.max(longest, tick - mark.since);
      }
    }
    // Listening and browsing turn the head and hands too (robot-body-motion.ts); here only steps, turns and talk count.
    assert.ok(longest <= 60, `someone stood still and silent for ${longest} ticks`);
    assert.ok(changedGathering.size >= 6, `people drift between gatherings (${changedGathering.size} of 18 moved on)`);
  });

  it.each([12, 60])("walks between gatherings instead of jumping, and makes room smoothly (%i people)", (count) => {
    const people = ids(count);
    let previous = squareLife(square, people, "amsterdam", 0, 0.7);
    let largest = 0, standing = 0;
    for (let tick = 0.25; tick < 1200; tick += 0.25) {
      const poses = squareLife(square, people, "amsterdam", tick, 0.7);
      poses.forEach((pose, i) => {
        const was = previous[i]!, step = Math.hypot(pose.x - was.x, pose.z - was.z);
        largest = Math.max(largest, step);
        if (!pose.moving && !was.moving) standing = Math.max(standing, step);
      });
      previous = poses;
    }
    // A stroller covers a quarter of a crowd step's stroll; the gathering they head for may shift a little meanwhile.
    const stroll = unitsPerCrowdStep(0.7, STROLL_MPS) / 4;
    assert.ok(largest < 5 * stroll, `nobody jumps across the square in a quarter tick (largest step ${largest.toFixed(2)}, stroll ${stroll.toFixed(2)})`);
    // Someone joining or leaving a gathering eases the others aside instead of shoving them.
    assert.ok(standing < 0.25, `people standing in a gathering shift gently (largest step ${standing.toFixed(2)})`);
  });

  it("lets newcomers join without moving everyone else to another gathering during playback", () => {
    const first = ids(10), later = ids(16), memory = squareMemory();
    for (let tick = 300; tick <= 400; tick += 0.25) squareLife(square, first, "amsterdam", tick, 0.7, memory);
    const before = squareLife(square, first, "amsterdam", 400.25, 0.7, memory);
    const after = squareLife(square, later, "amsterdam", 400.5, 0.7, memory).slice(0, 10);
    const jumps = after.filter((pose, i) => Math.hypot(pose.x - before[i]!.x, pose.z - before[i]!.z) > 1.2);
    assert.deepEqual(jumps.map(pose => pose.id), [], "six arrivals leave the others where they were");
    const fresh = squareLife(square, later, "amsterdam", 400.5, 0.7).slice(0, 10);
    assert.ok(fresh.some((pose, i) => Math.hypot(pose.x - after[i]!.x, pose.z - after[i]!.z) > 1.2),
      "without a memory the busier square spreads people over more gatherings");
    squareLife(square, later, "amsterdam", 900, 0.7, memory);
    assert.deepEqual(squareLife(square, later, "amsterdam", 900.25, 0.7, memory), squareLife(square, later, "amsterdam", 900.25, 0.7),
      "a seek forgets the memory and draws what a fresh run draws");
  });

  it("keeps choosing on a square out of view, so looking away and back never moves anyone", () => {
    const near = [0, 80, -40, 0] as const, away = [300, 500, 0, 100] as const;
    const watched = new Map<string, ReturnType<typeof squareMemory>>(), glanced = new Map<string, ReturnType<typeof squareMemory>>();
    const lay = (memories: typeof watched, tick: number, bounds: readonly [number, number, number, number]): SquarePose[] => {
      const poses: SquarePose[] = [];
      squareOccupants([square], [], { "dam-square": tick < 400.5 ? 10 : 16 }, "amsterdam", tick, 0.7, bounds, pose => poses.push(pose), memories);
      return poses;
    };
    for (let tick = 300; tick <= 420; tick += 0.25) {
      lay(watched, tick, near);
      lay(glanced, tick, tick > 390 && tick < 420 ? away : near);
    }
    assert.deepEqual(lay(glanced, 420.25, near), lay(watched, 420.25, near));
  });

  it("keeps a busy square in knots of at most five, off the carriageway", () => {
    const road = carriagewayBlock([{ points: [[20, 0, -29], [60, 0, -29]], halfWidth: 1.6 }]);
    const poses = squareLife(square, ids(240), "times-square", 4800, 0.7, undefined, road);
    const standing = poses.filter(pose => !pose.moving);
    for (const pose of standing) assert.equal(road(pose.x, pose.z), false, `${pose.id} stands on the road`);
    const biggest = Math.max(...standing.map(pose => pose.groupSize));
    assert.ok(biggest <= 5, `a knot holds at most five (largest ${biggest})`);
    assert.ok(standing.some(pose => pose.groupSize === 1), "some people stand alone");
    assert.ok(standing.some(pose => pose.groupSize >= 2 && pose.groupSize <= 5), "others stand in small knots");
  });

  it("imports neither simulation nor three.js nor DOM modules", async () => {
    const source = await readFile(new URL("./street-square-life.ts", import.meta.url), "utf8");
    assert.doesNotMatch(source, /from\s+["'][^"']*(simulation|three|\/view\/|document|window)/u);
  });
});

it("reduces only anonymous squares and keeps everyone around a named resident", () => {
  const count = (people: { id: string; siteId: string }[], share: number) => {
    const poses: SquarePose[] = [];
    squareOccupants([square], people, { "dam-square": 24 }, "amsterdam", 4321.5, .7, [0, 100, -60, 60],
      pose => poses.push(pose), undefined, undefined, share);
    return poses;
  };
  assert.equal(count([], .25).length, 6);
  const named = [{ id: "roos-dekker", siteId: square.id }];
  assert.deepEqual(count(named, .25), count(named, 1));
});

it("splits a large grid, reuses it and draws the same people as an uninterrupted pass", () => {
  const plaza = { ...square, halfW: 50, halfD: 40 };
  const bounds = [-200, 200, -200, 200] as const;
  const crowd = { "dam-square": 100 }, expected: SquarePose[] = [], actual: SquarePose[] = [];
  let checks = 0;
  const blocked = () => { checks++; return false; };
  const run = () => squareOccupantSteps([plaza], [], crowd, "grid", 12, .7, bounds, pose => actual.push(pose), undefined, blocked);
  const steps = run();
  while (!checks) assert.ok(!steps.next().done);
  assert.ok(checks <= 256);
  assert.equal(actual.length, 0);
  finishSteps(steps);
  squareOccupants([plaza], [], crowd, "grid", 12, .7, bounds, pose => expected.push(pose));
  assert.deepEqual(actual, expected);
  actual.length = 0;
  assert.equal([...run()].length, 1);
  assert.deepEqual(actual, expected);
});
