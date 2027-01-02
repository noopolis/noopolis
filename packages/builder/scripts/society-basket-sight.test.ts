import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, wakeParts } from "@noopolis/model";
import { shopFixture } from "./society-shop-fixture.ts";
import { logWake, sensedSituation } from "./society-turn-evidence.ts";

const milk = "La Serenísima whole milk";
async function aisle() {
  const setup = shopFixture();
  const { world, view, where, call, agents, autonomy } = setup;
  const spec = agents.find(a => a.id === "nico");
  if (!spec) throw new Error("Missing cashier");
  where.rosa = { moving: false, place: "dia-market" };
  world.settle(new Map([...world.state].map(([id, a]) => [id, a.place])));
  for (const id of ["lucia", "nico"]) await call(id, "go", { to: "dairy cold case" });
  await call("rosa", "go", { to: "produce" });
  const observe = async () => {
    const parts = wakeParts(world.wakeInput(spec.id, { messages: 0, posts: [], reach: [] }));
    const initial = sensedSituation(parts, world, spec, view);
    const heard = await autonomy.enrichWake(spec, parts, "", "");
    const text = autonomy.formatDeltaWake(spec, parts, "", true);
    logWake(world, spec.id, view.tick ?? 0, text, heard, view);
    return { initial: initial.situation, text };
  };
  return { ...setup, observe };
}

it("shows the public pickup once, without disclosing an earlier basket, price or balance or forcing a wake", async () => {
  const { call, world, observe, wakes, where } = await aisle();
  where.nico = { place: "dia-market", moving: false, sleeping: true };
  await call("lucia", "take", { item: "Ilolay butter" });
  where.nico = { place: "dia-market", moving: false };
  const before = wakes.length;
  expect(await call("lucia", "take", { item: milk })).toContain("in your basket");
  await call("lucia", "go", { to: "checkout" });
  expect(wakes.slice(before).some(w => w.startsWith("nico:"))).toBe(false);
  const picks = world.record.filter(e => e.kind === "pick");
  expect(picks).toMatchObject([{ sight: { by: [] } }, { sight: { by: ["nico"] } }]);
  const cue = "you saw Lucía Vega put " + milk + " in the basket.";
  const { initial, text } = await observe();
  expect(initial).toContain(cue);
  expect(text).toContain(cue);
  const sight = JSON.stringify(picks.at(-1)?.sight);
  expect(sight).not.toMatch(/butter|balance|price|total|62|\$/i);
  expect((await observe()).text).not.toContain(cue);
  const trace = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1 });
  expect(auditBehavior(trace).checkout.visibility).toMatchObject({ recorded: 2, shown: 1, rows: [
    { viewer: "nico", shown: true },
  ] });
});

it("distinguishes a return from a pickup and does not notify somebody who only came by later", async () => {
  const { call, world, observe } = await aisle();
  await call("nico", "go", { to: "checkout" });
  await call("lucia", "take", { item: milk });
  await call("nico", "go", { to: "dairy cold case" });
  await call("lucia", "hand", { item: milk, to: "shelf" });
  await call("lucia", "hand", { item: milk, to: "shelf" });
  expect(world.record.filter(e => e.kind === "return-item")).toHaveLength(1);
  const { text } = await observe();
  expect(text).toContain("you saw Lucía Vega put " + milk + " back.");
  expect(text).not.toContain(milk + " in the basket.");
});

it("keeps different events in order until the next decision and drops stale sightings", async () => {
  const { call, observe, clock } = await aisle();
  await call("lucia", "take", { item: milk });
  await call("lucia", "hand", { item: milk, to: "shelf" });
  const { text } = await observe();
  expect(text.indexOf(milk + " in the basket.")).toBeGreaterThan(0);
  expect(text.indexOf(milk + " back.")).toBeGreaterThan(text.indexOf(milk + " in the basket."));
  await call("lucia", "take", { item: milk });
  clock.simTimeSec += 121;
  expect((await observe()).text).not.toContain(milk + " in the basket.");
});
