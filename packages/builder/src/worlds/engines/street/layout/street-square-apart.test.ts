import { describe, expect, it } from "vitest";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";
import { CROWD_CLOCK_SECONDS } from "./street-walk-pace.ts";
import { keepApart, squareSteps } from "./street-square-apart.ts";
import { squareMemory, squareOccupants, type SquarePose } from "./street-square-life.ts";

const area = { id: "square", x: 0, y: .33, z: 0, halfW: 9, halfD: 9 };
function square(tick: number): SquarePose[] {
  const out: SquarePose[] = [];
  squareOccupants([area], [{ id: "ada", siteId: "square" }], { square: 160 }, "seed", tick, .7, [-20, 20, -20, 20], (pose) => { out.push(pose); });
  return out;
}

describe("people on a square", () => {
  it("never stand or walk inside each other", () => {
    for (let tick = 0; tick < 200; tick += 3.7) {
      const all = square(tick);
      expect(all).toHaveLength(161);
      let nearest = Infinity;
      for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) nearest = Math.min(nearest, Math.hypot(all[i]!.x - all[j]!.x, all[i]!.z - all[j]!.z) * 2.4);
      expect(nearest).toBeGreaterThan(.45);
    }
  });

  it("go round somebody who stands in their way without a sudden step", () => {
    const pose = (id: string, x: number, z: number, moving: boolean) => ({ id, x: x / 2.4, y: .33, z: z / 2.4, heading: 0, moving, activity: "walking" });
    for (const beside of [0, .02, -.02, .2, -.4]) {
      let last: readonly { x: number; z: number }[] | undefined;
      for (let x = -3; x < 3; x += .08) {
        const now = keepApart([pose("walks", x, beside, true), pose("stands", 0, 0, false)], () => false);
        expect(Math.hypot(now[0]!.x - now[1]!.x, now[0]!.z - now[1]!.z) * 2.4).toBeGreaterThan(.45);
        for (const i of [0, 1]) if (last) expect(Math.abs(now[i]!.z - last[i]!.z) * 2.4, `${beside} at ${x}`).toBeLessThan(.05);
        last = now;
      }
    }
  });

  it("are no more than fit a small one, and named people are always among them", () => {
    const small = { ...area, halfW: 2.1, halfD: 2.1 }, all: SquarePose[] = [];
    squareOccupants([small], [{ id: "ada", siteId: "square" }], { square: 240 }, "seed", 100, .7, [-20, 20, -20, 20], (pose) => { all.push(pose); });
    expect(all.some(({ id }) => id === "ada")).toBe(true);
    expect(all.length).toBeLessThan(60);
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++)
      expect(Math.hypot(all[i]!.x - all[j]!.x, all[i]!.z - all[j]!.z) * 2.4).toBeGreaterThan(.45);
  });
});

it("plans once between arrivals and checks the road between two clear ends of a walk", () => {
  const square: CrowdPlaceArea = { ...area, obstructed: () => false, ring: [[-9, -9], [9, -9], [9, 9], [-9, 9]] };
  const road = (x: number) => Math.abs(x) < .35;
  let plans = 0;
  const memory = squareMemory();
  const walk = (seconds: number, ids: string[]) => squareSteps(square, ids, "seed", .7, seconds / CROWD_CLOCK_SECONDS, () => false, tick => {
    plans++;
    return ids.map((id, i) => ({ id, x: tick * CROWD_CLOCK_SECONDS * 2 - 1, y: 0, z: 2 * i, heading: 0,
      moving: true, stride: tick, activity: "walking", groupSize: 1 }));
  }, road, memory);
  for (let frame = 0; frame < 60; frame++) expect(road(walk(frame / 60, ["a"])[0]!.x)).toBe(false);
  expect(plans).toBe(2);
  expect(walk(.99, ["a", "b"]).map(p => p.id)).toEqual(["a", "b"]);
  expect(plans).toBe(4);
});
