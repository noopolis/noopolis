import { beforeAll, describe, expect, it } from "vitest";
import { romansIn, type Figure } from "../../../shared/three/index.ts";
import { onSandFigure, type Part } from "./arena-fighters.ts";

beforeAll(async () => { while (!romansIn(() => {})) await new Promise((ok) => setTimeout(ok, 10)); }, 60_000);
const at = (part: Part, seconds: number, fights?: 0 | 1, id = "test." + part): Figure => onSandFigure({ id, at: [0, 0, 0], heading: 0, ...(fights !== undefined && { fights }) }, part, seconds)!;
/** Where the middle of what bone `bone` bears is. */
const bone = (f: Figure, n: number): [number, number, number] => [...f.bears!.pose.slice(n * 8 + 4, n * 8 + 7)] as [number, number, number];

describe("the people of the sand", () => {
  it("carry the arms of their kind, the greaves on their own legs", () => {
    for (const [part, file] of [["murmillo", 4], ["thraex", 5], ["umpire", 6], ["horn", 3]] as const) expect(at(part, 1).bears!.wears.person.id).toBe("roman-arms-" + file);
    for (const part of ["murmillo", "thraex"] as const) {
      const f = at(part, 5, 1);
      expect(f.wears!.person.id, "the body the greaves were fitted to").toBe("roman-belted-2");
      for (const n of [32, 33, 58, 59, 36, 37, 38, 39]) for (let i = 0; i < 7; i++) expect(f.bears!.pose[n * 8 + i]).toBeCloseTo(f.pose![n * 8 + i]!, 5);
    }
  });
  it("hold the shield before them in a fight and strike past it", () => {
    for (const part of ["murmillo", "thraex"] as const) {
      let near = 9, far = 0;
      for (let t = 20; t < 32; t += .1) { const f = at(part, t, 1), [x, , z] = bone(f, 1), sword = bone(f, 2)[2]; expect(z).toBeGreaterThan(.35); expect(Math.abs(x)).toBeLessThan(.2); near = Math.min(near, sword); far = Math.max(far, sword); }
      expect(far - near, part).toBeGreaterThan(.4);
      const still = Array.from({ length: 40 }, (_, i) => bone(at(part, 40 + i * .1, 0, "calm." + part), 2)[2]);
      expect(Math.max(...still) - Math.min(...still), "on guard").toBeLessThan(.02);
    }
  });
});
