import { describe, expect, it } from "vitest";
import { citySolids } from "./city-solids.ts";
import type { InteriorFinish, PlanRoom } from "./interior-types.ts";
import { furnishPeriod } from "./plan-furnish-period.ts";

const ALTBAU: InteriorFinish = { stove: "#ece4d0" }, PLATTE: InteriorFinish = { wallUnit: "#5e3f2a" };
const MARBLE = "rgb(230,224,212)";
const room: PlanRoom = { type: "living", name: "Salon", people: [], set: "front" };
const css = (hex: string): string => "rgb(" + [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",") + ")";

// A front room w by d, its door strip 1.5 deep, furnished with a finish: the faces of each colour, and its blocks.
function furnish(w: number, d: number, finish: InteriorFinish | undefined) {
  const m = citySolids(), back = -d / 2, front = d / 2 - 1.5;
  const { blocks } = furnishPeriod({ m, w, d, back, front, walk: { door: [w / 2 - .8, d / 2], apron: .9 } }, room, finish);
  const count = (colour: string): number => m.faces.filter((face) => face.paint.css === colour).length;
  return { count, blocks, back, front };
}

describe("the party wall of a front room", () => {
  const sizes = [3.2, 4, 4.8, 5.6, 7].flatMap((w) => [4.4, 5, 6].map((d) => [w, d] as const));

  it("keeps the marble mantel where the finish names no piece", () => {
    for (const [w, d] of sizes) expect(furnish(w, d, undefined).count(MARBLE)).toBeGreaterThan(0);
  });

  for (const [name, finish] of [["Kachelofen", ALTBAU], ["Schrankwand", PLATTE]] as const)
    it(`stands a Berlin ${name} there instead, against the wall and inside the room`, () => {
      for (const [w, d] of sizes) {
        const { count, blocks, back } = furnish(w, d, finish);
        expect(count(MARBLE)).toBe(0);
        expect(count(css((finish.stove ?? finish.wallUnit)!))).toBeGreaterThan(0);
        // The first piece set down is the one on the party wall.
        const [l, r, n] = blocks[0]!;
        expect(l).toBeGreaterThanOrEqual(-w / 2);
        expect(r).toBeLessThanOrEqual(w / 2);
        expect(n).toBeLessThan(back + .05);
      }
    });
});
