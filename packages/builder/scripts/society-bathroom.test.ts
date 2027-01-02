import { expect, it } from "vitest";
import { wakeText } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";

function flat() {
  const { agents, world, autonomy, view, where, wakes } = setup();
  const previous = new Map(agents.map(s => [s.id, world.placeOf(s.id)?.id]));
  const at = (s: number) => { view.simTimeSec = 28800 + s; view.tick = s; };
  const tick = (s: number) => { at(s); world.settle(previous); return autonomy.selectWakes(s, new Set()).map(a => a.id); };
  at(0);
  world.of("lucia").spot = "bathroom";
  for (const { id } of agents) autonomy.noteOutcome(id, 0, false, false);
  const wait = (goal?: string) => autonomy.noteOutcome("diego", 1, false, false, goal);
  const denied = () => expect(world.bathroomRefusal("diego")).toContain("door is shut");
  const release = () => { world.of("lucia").spot = "bedroom"; };
  const notes = () => world.of("diego").notes;
  return { denied, wait, release, tick, notes, world, where, wakes, view };
}

it("only withholds a just-refused door from that visitor for the current instant", () => {
  const { denied, tick, world } = flat();
  const destinations = (id: string) => world.targets(id).fields["go.to"];
  expect(destinations("diego")).toContain("bathroom");
  denied();
  expect(destinations("diego")).not.toContain("bathroom");
  expect(destinations("alma")).toContain("bathroom");
  tick(1);
  expect(destinations("diego")).toContain("bathroom");
  denied();
});

it("distinguishes clocks sharing a displayed time and forgets a previous session", () => {
  const { denied, world, view } = flat();
  const destinations = () => world.targets("diego").fields["go.to"];
  denied();
  view.tick = 1;
  world.clock(1);
  expect(destinations()).toContain("bathroom");
  view.tick = 0;
  world.clock(0);
  expect(destinations()).toContain("bathroom");
});

it("prompts an explicit waiter when the bathroom clears, without granting access or identifying anyone", () => {
  const { denied, wait, release, tick, notes, world, wakes } = flat();
  denied();
  wait("the bathroom to be free");
  expect(tick(2)).not.toContain("diego");
  expect(tick(135)).not.toContain("diego");
  release();
  expect(tick(136)).not.toContain("diego");
  world.of("alma").spot = "bathroom";
  expect(tick(153)).toContain("diego");
  expect(notes()).toEqual(["You heard the bathroom door open."]);
  expect(wakes.filter(w => w.includes("door opened"))).toEqual(["diego:bathroom door opened"]);
  const prompt = wakeText(world.wakeInput("diego", { posts: [], messages: 0, reach: [] }));
  expect(prompt).toContain("You heard the bathroom door open.");
  expect(prompt).not.toContain("is free");
  expect(world.bathroomRefusal("diego")).not.toContain("Alma");
  expect(world.roomOf("diego")).toBe("kitchen");
});

it.each(["changed goal", "unrelated wait", "ordinary pause", "sleep", "departure", "stale refusal", "no refusal"])(
  "drops interest on %s", reason => {
    const { denied, wait, release, tick, notes, world, where } = flat();
    if (reason !== "no refusal") denied();
    const after = reason === "stale refusal" ? 125 : 3;
    if (reason === "stale refusal") tick(121);
    wait(reason === "unrelated wait" ? "Mom to buy bathroom cleaner" : reason === "ordinary pause" ? undefined : "bathroom");
    tick(after);
    if (reason === "changed goal") wait("breakfast");
    if (reason === "sleep") where.diego = { moving: false, place: "flat", sleeping: true };
    if (reason === "departure") world.of("diego").outside = true;
    release();
    tick(after + 1);
    expect(notes()).toEqual([]);
  });
