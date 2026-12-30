import { expect, it } from "vitest";
import { scoreChoices } from "./reply-votes.ts";

it("counters order bias, separates abstentions, and never converts reviewer preference into truth", () => {
  const result = scoreChoices(["A", "B", "A", "B", "A", "B"], "A A T N U B", "B B T N U B");
  expect(result).toMatchObject({ probes: 6, agree: 5, original: [1], alternative: [2], both: [3], neither: [4],
    unsure: [5], disagreements: [6], first: { original: 2 }, second: { original: 1 } });
  for (const bad of ["", "TA", "X"]) expect(() => scoreChoices(["B"], "A", bad)).toThrow();
  expect(() => scoreChoices(["C"], "A", "B")).toThrow("key");
});
