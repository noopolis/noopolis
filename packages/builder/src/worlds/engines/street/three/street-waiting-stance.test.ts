import { describe, expect, it } from "vitest";
import { STANCE_ACROSS, STANCE_ALONG, waitingStance } from "./street-waiting-stance.ts";

// A queue along the kerb (x), facing the road (+z).
const crowd = Array.from({ length: 200 }, (_, i) => waitingStance(`cohort.${i}`, [i * .56, .3, 0], Math.PI / 2, 1));

describe("waiting stance", () => {
  it("is the same for the same person every time", () => {
    expect(waitingStance("cohort.7", [1, .3, 2], .4, .7)).toEqual(waitingStance("cohort.7", [1, .3, 2], .4, .7));
  });

  it("turns a queue its own ways: most toward the road, some up and down the street, never all one way", () => {
    const facing = crowd.map((p) => Math.atan2(Math.sin(p.heading - Math.PI / 2), Math.cos(p.heading - Math.PI / 2)));
    const road = facing.filter((h) => Math.abs(h) < .61).length / facing.length;
    const street = facing.filter((h) => Math.abs(Math.abs(h) - Math.PI / 2) < .3).length / facing.length;
    expect(road).toBeGreaterThan(.55);
    expect(road).toBeLessThan(.8);
    expect(street).toBeGreaterThan(.15);
    expect(new Set(facing.map((h) => h.toFixed(2))).size).toBeGreaterThan(100);
  });

  it("stands each person off their slot, but never into the next one", () => {
    const off = crowd.map((p, i) => [p.at[0]! - i * .56, p.at[2]!] as const);
    for (const [along, across] of off) {
      expect(Math.abs(along)).toBeLessThanOrEqual(STANCE_ALONG + 1e-9);
      expect(Math.abs(across)).toBeLessThanOrEqual(STANCE_ACROSS + 1e-9);
    }
    expect(off.filter(([along, across]) => Math.hypot(along, across) > .05).length).toBeGreaterThan(120);
    for (let i = 1; i < crowd.length; i++) expect(Math.hypot(crowd[i]!.at[0]! - crowd[i - 1]!.at[0]!, crowd[i]!.at[2]! - crowd[i - 1]!.at[2]!)).toBeGreaterThan(.2);
  });
});
