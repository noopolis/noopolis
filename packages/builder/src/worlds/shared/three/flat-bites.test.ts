import { expect, test } from "vitest";
import { portionAt } from "./flat-bites.ts";

for (const tall of [true, false]) {
  test("the mouth opens for the piece, chews and closes for " + (tall ? "tall" : "small"), () => {
    const at = (phase: number) => portionAt({ elapsed: (tall ? 16 : 18) + phase, duration: 2100 }, tall);
    expect(at(2).jaw).toBe(0);
    expect(at(2.64).jaw).toBeGreaterThan(.6);
    expect(at(2.64).scale).toBe(1);
    expect(at(3.35).carried).toBe(false);
    expect(at(3.35).jaw).toBeGreaterThan(.1);
    expect(at(3.35).jaw).toBeLessThan(.2);
    expect(at(5).jaw).toBe(0);
  });

  test("a seek restores each pickup and the empty plate for " + (tall ? "tall" : "small"), () => {
    for (const duration of [120, 2100, 2700]) {
      const at = (elapsed: number) => portionAt({ elapsed, duration }, tall);
      expect(at(duration).removed).toBe(12);
      expect(at(duration / 2).removed).toBe(6);
      expect(at(0).removed).toBe(0);
      const seen = new Set<number>();
      for (let t = 0; t <= duration; t += .25) {
        const bite = at(t);
        if (bite.carried) seen.add(bite.removed);
      }
      expect([...seen]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    }
  });
}
