import { auditBehavior, buildBehaviorTrace, wakeParts } from "@noopolis/model";
import { expect, it } from "vitest";
import { tillNotices } from "./society-counter-memory.ts";
import { recentExperience } from "./society-continuity.ts";
import { shopFixture } from "./society-shop-fixture.ts";
import { logWake, sensedSituation } from "./society-turn-evidence.ts";

const cue = "08:40 at this till Lucía Vega paid";
async function transaction(atCounter = true, visible = true) {
  const f = shopFixture();
  const { world, call, clock, agents, autonomy, view } = f;
  const clerk = agents.find(a => a.id === "nico");
  if (!clerk) throw Error("Missing staff");
  const prompt = async () => {
    const parts = wakeParts(world.wakeInput(clerk.id, { reach: [], posts: [], messages: 0 }));
    const sales = tillNotices(world.of(clerk.id));
    world.of(clerk.id).notes = [];
    sensedSituation(parts, world, clerk, view);
    const presented = await autonomy.enrichWake(clerk, parts, "", "");
    const text = autonomy.formatDeltaWake(clerk, parts, "", true);
    logWake(world, clerk.id, view.tick ?? 0, text, presented, view, undefined, sales);
    return text;
  };
  const advance = (seconds: number) => {
    view.tick = seconds;
    clock.minute = 520 + Math.floor(seconds / 60);
    clock.time = "08:" + String(clock.minute - 480);
    clock.simTimeSec = 520 * 60 + seconds;
    world.clock(seconds);
  };
  advance(0);
  await call("lucia", "go", { to: "dairy" });
  expect(await call("lucia", "take", { item: "La Serenísima whole milk" })).toContain("basket");
  await call("lucia", "go", { to: "checkout" });
  if (!atCounter) world.of("nico").spot = "produce";
  expect(await call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" })).toContain("Paid $62");
  expect(recentExperience(world, "nico", 520)).not.toContain(cue);
  if (!visible) world.of("nico").notes = [];
  const paidAt = view.tick ?? 0;
  advance(paidAt + 2);
  const first = await prompt();
  world.of("nico").spot = "checkout";
  advance(paidAt + 180);
  return { ...f, prompt, first, advance };
}

it("recalls a recently observed customer on a later decision, with no basket details or amount", async () => {
  const { first, world, prompt, advance } = await transaction();
  expect(first).toContain("Lucía Vega paid $62");
  expect(first).not.toContain(cue);
  const next = await prompt();
  expect(next).toContain(cue);
  expect(next).not.toMatch(/whole milk|paid \$62/);
  expect(recentExperience(world, "lucia", 523)).not.toContain(cue);
  expect(recentExperience(world, "rosa", 523)).not.toContain(cue);
  advance(31 * 60);
  expect(recentExperience(world, "nico", 551)).not.toContain(cue);
});

it("requires both an observed notice and presence at the counter, ending on departure", async () => {
  for (const [here, visible] of [[false, true], [true, false]]) {
    const { prompt } = await transaction(here, visible);
    expect(await prompt()).not.toContain(cue);
  }
  const { world } = await transaction();
  world.log("go", { agent: "nico", place: "flat" });
  world.log("arrive", { agent: "nico", place: "dia-market" });
  expect(recentExperience(world, "nico", 523)).not.toContain(cue);
});

it("tracks the actual notice and later retrieval at different prompts", async () => {
  const { prompt, world } = await transaction();
  await prompt();
  const trace = buildBehaviorTrace({ worldEvents: world.record, durationSec: 200, simSecondsPerTick: 1 });
  expect(auditBehavior(trace).review.counterReceipts).toMatchObject([{
    agent: "nico", buyer: "lucia", seenSec: 2, nextSec: 180, recalledSec: 180,
  }]);
});

it("does not turn a later identical notice into a memory of a missed payment", async () => {
  const { world, advance, prompt } = await transaction(true, false);
  const previous = world.record.find(row => row.kind === "bank" && row.payment);
  if (!previous) throw Error("Missing sale");
  advance(240);
  world.log("bank", { ...previous, payment: "pay-2", minute: 524, tick: 240, time: "08:44" });
  const notice = "Lucía Vega paid $62 by debit card for La Serenísima whole milk";
  world.of("nico").tillNotices = [{ payment: "pay-2", notice }];
  world.notify("nico", notice);
  advance(241);
  expect(await prompt()).not.toContain(cue);
  advance(260);
  const next = await prompt();
  expect(next).toContain("08:44 at this till Lucía Vega paid");
  expect(next).not.toContain(cue);
  const trace = buildBehaviorTrace({ worldEvents: world.record, durationSec: 300, simSecondsPerTick: 1 });
  expect(auditBehavior(trace).review.counterReceipts.map(r => r.seenSec)).toEqual([null, 1]);
});
