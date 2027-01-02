import { expect, it } from "vitest";
import { seenAct } from "./seen-act.ts";

it("names only what can be seen", () => {
  expect(["think something over (60s)", "see that everything is in its place (40s)", "support Lucía (300s)", "get through the shift (600s)"].map(seenAct)).toEqual([undefined, undefined, undefined, undefined]);
  expect(seenAct("sit and think (90s)")).toBe("sitting (90s)");
  expect(seenAct("stand and think (90s)")).toBe("standing (90s)");
  for (const act of ["lean on the counter (60s)", "look out at the street (60s)", "watch the people in the shop (60s)", "drink from the thermos (60s)", "sit and wait (60s)", "read (600s)"]) expect(seenAct(act)).toBe(act);
});
