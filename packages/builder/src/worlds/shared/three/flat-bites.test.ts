import { expect, test } from "vitest";
import type { OpenFlat, PlacedFixture } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { portionAt, portions } from "./flat-bites.ts";
import { FlatTasks } from "./flat-tasks.ts";
import type { TrafficItem } from "./scene-input.ts";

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

test("no food stands before someone who only sits at the table", () => {
  const table = { name: "dining-table", at: [0, 0, 0], scale: [.6, .83, 1], heading: 0 } as unknown as PlacedFixture;
  const bed = { id: "a", at: [0, 0, 0], heading: 0, scale: 1, cover: { height: .5 } };
  const flat = { beds: [{ plan: { keeper: bed, berths: [bed] } }], fixtures: [table], near: true, lockdown: true,
    meals: new Map([["eater", { elapsed: 300, duration: 600 }]]) } as unknown as OpenFlat;
  const tasks = new FlatTasks();
  const served = (act: "sit" | "eat") => {
    const at = (id: string, z: number) => ({ id, at: [0, 0, z], turn: [1, 0], scale: 1, roomLight: 4, mesh: {}, character: { id, character: "robot" } }) as unknown as TrafficItem;
    const body = (id: string, does: string) => ({ body: { id, rest: { kind: "table", act: does } } }) as unknown as BodyTraffic;
    tasks.update(flat, [body("eater", "eat"), body("other", act)], [at("eater", -.5), at("other", .5)], 0);
    return [...tasks.servings.values()].map((s) => s.removed);
  };
  expect(served("sit").sort((a, b) => a - b)).toEqual([6, portions]);
});
