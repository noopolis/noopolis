import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { decisionClock } from "./society-decision-clock.ts";
import { logWake } from "./society-turn-evidence.ts";

it("keeps scheduled delay distinct from a deferred selection, cancellation and clock reset", () => {
  const clock = decisionClock();
  clock.schedule("p", 3, 240, "routine");
  expect(clock.due("p")).toBe(243);
  clock.select("p", 17, 248);
  expect(clock.timing("p", 17)).toEqual({ source: "routine", delaySec: 240, lateSec: 5 });
  expect(clock.timing("p", 18)).toBeUndefined();
  clock.schedule("p", 248, 300, "waiting");
  clock.select("p", 19, 250, 249);
  expect(clock.timing("p", 19)).toEqual({ source: "signal", lateSec: 1 });
  clock.forget("p");
  expect(clock.timing("p", 19)).toBeUndefined();
  clock.schedule("q", 3, 240, "initial");
  clock.reset();
  expect(clock.due("q")).toBeUndefined();
});

it("records the wake cause only for the selected person and keeps it out of the prompt", () => {
  for (const source of ["routine", "waiting", "signal"] as const) {
    const { world, view, autonomy } = setup();
    view.simTimeSec = 0;
    autonomy.noteOutcome("lucia", 0, false, true, source === "waiting" ? "private reminder" : undefined);
    if (source === "signal") autonomy.wake("lucia", "emergency", 1);
    view.simTimeSec = source === "signal" ? 18 : 500;
    const selected = autonomy.selectWakes(2, new Set()).map(a => a.id);
    expect(selected).toContain("lucia");
    expect(autonomy.wakeTiming("diego", 2)).toBeUndefined();
    const timing = autonomy.wakeTiming("lucia", 2);
    expect(timing?.source).toBe(source);
    if (timing && timing.source !== "signal") expect(timing.delaySec + timing.lateSec).toBe(500);
    logWake(world, "lucia", 2, "Kitchen", [], view, timing);
    expect(world.record.at(-1)).toMatchObject({ kind: "wake", text: "Kitchen", timing: { source } });
    expect(JSON.stringify(timing)).not.toContain("private reminder");
  }
});
