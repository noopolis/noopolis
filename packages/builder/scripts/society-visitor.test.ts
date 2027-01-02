import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";

function visit(id = "nico", spot = "doorway") {
  const { where, world, autonomy, view } = setup();
  where[id] = { place: "flat", moving: false };
  for (const other of ["diego", "lucia", "alma"]) if (other !== id) where[other] = { place: "shop", moving: false };
  view.simTimeSec = 0;
  world.of(id).spot = spot;
  const say = (beat: number, extra?: string, wait?: string) => {
    const prior = world.record.length;
    if (extra === "take") world.log("take", { agent: id, item: "cash 257" });
    world.speak(id, "I'll let you get back to your morning.", "normal");
    if (extra && extra !== "take") world.log(extra, { agent: id });
    autonomy.recordTurn(id, beat, world.record.slice(prior).filter(s => s.agent === id), wait);
    return world.of(id).said.at(-1)?.untilSec ?? 0;
  };
  const ready = (n: number) => {
    view.simTimeSec = n;
    return autonomy.selectWakes(n, new Set()).some(a => a.id === id);
  };
  return { world, view, where, say, ready, autonomy };
}

it("permits a single decision after a visitor finishes speaking, even when they also picked up an item", () => {
  for (const extra of [undefined, "take"]) {
    const { ready, say, autonomy, where } = visit();
    const end = say(0, extra);
    let tick = 1;
    while (tick <= end + 30 && !ready(tick)) tick++;
    expect(tick - end).toBeGreaterThanOrEqual(12);
    expect(tick - end).toBeLessThanOrEqual(20);
    expect(autonomy.wakeTiming("nico", tick)).toMatchObject({ source: "visitor", delaySec: tick, lateSec: 0 });
    expect(where.nico).toEqual({ place: "flat", moving: false });
    say(tick);
    expect(ready(tick + 40)).toBe(false);
    expect(ready(tick + 360)).toBe(true);
    expect(autonomy.wakeTiming("nico", tick + 360)?.source).toBe("routine");
  }
});

it("respects a visitor's choices, residents' own rhythms, and trips to the kitchen", () => {
  for (const kind of ["wait", "go", "leave", "used", "spot", "phone-draft", "clock", "goal", "host", "inside"]) {
    const { ready, say, world } = visit(kind === "host" ? "lucia" : "nico", kind === "inside" ? "kitchen" : "doorway");
    if (kind === "clock") world.of("nico").clockWait = { signaled: false, time: "08:30", minute: 510 };
    say(0, ["clock", "goal", "host", "inside"].includes(kind) ? undefined : kind, kind === "goal" ? "Mum" : undefined);
    expect(ready(60), kind).toBe(false);
  }
});

it("allows an earlier stimulus without retaining a second visitor timer after the response", () => {
  const { say, ready, autonomy } = visit();
  const end = say(0);
  autonomy.wake("nico", "called?", 0);
  expect(ready(end + 6)).toBe(true);
  expect(autonomy.wakeTiming("nico", end + 6)?.source).toBe("signal");
  autonomy.recordTurn("nico", end + 6, [{ kind: "wait", minute: 480, time: "08:00", tick: end + 6, agent: "nico" }]);
  expect(ready(end + 45)).toBe(false);
});
