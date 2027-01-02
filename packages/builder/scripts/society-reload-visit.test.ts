// A whole run that is saved and opened again. Somebody who paid and stayed inside is no new customer.
import { expect, it, vi } from "vitest";
import { paymentsOf } from "@noopolis/model";
import { loadMindModule } from "./mind-payload.ts";
import { startSociety, type SocietyEvent, type SocietyOptions } from "./society-mind.ts";
import { societyModule } from "./society-payload.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { WorldEntry } from "./society-world.ts";

const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/simulation/live/index.ts", async (actual) => ({
  ...await actual<typeof import("../src/simulation/live/index.ts")>(),
  readHoldings: async (id: string) => structuredClone(disk.get(id)),
  saveHoldings: async (id: string, state: unknown) => { disk.set(id, structuredClone(state)); },
}));

const person = (id: string, name: string, extra: Partial<AgentMindSpec> = {}): AgentMindSpec =>
  ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "home", bank: { balance: 50, creditLimit: 0 }, ...extra });
const agents = [person("ana", "Ana Lima", { items: [{ id: "card", kind: "token", label: "debit card", count: 1 }] }), person("max", "Max Weber")];
const places: SocietyOptions["places"] = [
  { id: "home", name: "Home", kind: "home" },
  { id: "cafe", name: "Brewed", kind: "shop", members: ["max"], bundles: [{ bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4, use: "drink" }] } }] },
];

it("opens a saved run with the same visit, so a paid customer pays once", async () => {
  const mind = societyModule(await loadMindModule() as unknown as Record<string, unknown>);
  const open = async (ticks: readonly number[]) => {
    const spots: string[] = [];
    const run = await startSociety({ ...mind, openBrowserMemory: (options) => mind.openBrowserMemory({ ...options, ledger: "memory" }) }, {
      agents, places, packages: ["banking"], models: {}, narrator: null, local: null, seed: "cafe", savedProject: "cafe", beatMs: 0,
      post: (event: SocietyEvent) => { if (event.kind === "spot") spots.push(event.agent + "@" + event.room); },
    });
    for (const tick of ticks) {
      const place = (id: string) => id === "ana" && tick < 2 ? "home" : "cafe";
      run.observe({ time: "09:00", minute: 540, day: 0, tick, simTimeSec: 32400 + tick * 5, simSecondsPerTick: 5, agents: agents.map(({ id }) => ({ id, place: place(id), moving: false })) });
      run.step();
      await run.idle();
      // The cup is empty soon, so only the visit itself can prevent a second sale.
      const cup = run.holding("ana")?.holding.items.find(i => i.label === "flat white");
      if (cup) run.edit("ana", { op: "remove", item: cup.id });
    }
    const files = await run.files();
    run.stop();
    const world = (files.find(f => f.path.endsWith("world.jsonl"))?.text ?? "").split("\n").filter(Boolean).map(line => JSON.parse(line) as WorldEntry);
    return { spots, arrivals: world.filter(e => e.kind === "arrive").map(e => e["agent"] + " " + e["place"]), paid: paymentsOf(world).length, stock: world.filter(e => e.kind === "portable-stock").length };
  };
  const whole = await open([0, 1, 2, 3]);
  expect(whole.paid).toBe(1);
  const again = await open([4, 5]);
  expect(again).toMatchObject({ paid: 1, arrivals: ["max cafe", "ana cafe"], stock: 1 });
});
