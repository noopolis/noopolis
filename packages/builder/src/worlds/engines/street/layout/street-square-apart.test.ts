import { describe, expect, it } from "vitest";
import { squareOccupants, type SquarePose } from "./street-square-life.ts";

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
});
