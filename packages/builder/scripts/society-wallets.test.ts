import { expect, it, vi } from "vitest";
import type { SavedHoldings } from "../src/simulation/live/index.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { trackHoldings } from "./society-loadout.ts";
import { restoreWallets } from "./society-wallets.ts";
import { createWorld, worldPlace, type WorldEntry } from "./society-world.ts";

const saves = vi.hoisted(() => [] as unknown[]);
vi.mock("../src/simulation/live/index.ts", async (actual) => ({
  ...await actual<typeof import("../src/simulation/live/index.ts")>(),
  readHoldings: async () => undefined,
  saveHoldings: async (_: string, state: unknown) => { saves.push(structuredClone(state)); },
}));

it("saves each person's last arrival and reads an entry of a long day once, not at every step", async () => {
  const view: WorldView = { time: "08:15", minute: 495, tick: 1, places: [], where: () => ({ place: "cafe", moving: false }) };
  const agents: AgentMindSpec[] = ["ana", "bo"].map(id => ({ id, name: id, body: "mechanical", rules: "deterministic", voice: false, home: "home" }));
  const world = createWorld({ seed: "day", agents, places: [worldPlace({ id: "cafe", name: "Brewed", kind: "shop", members: [] }, [])], view, packages: [], wake: () => undefined });
  const { save } = await restoreWallets("day", world, "run"), holdings = trackHoldings(world, false);
  let reads = 0;
  const entry = (kind: string, fields: object = {}): WorldEntry => ({ minute: 495, time: "08:15", tick: 1, ...fields, get kind() { reads += 1; return kind; } });
  for (const id of ["ana", "bo"]) world.of(id).place = "cafe";
  world.record.push(entry("arrive", { agent: "ana", n: 1 }), entry("bank"), entry("arrive", { agent: "ana", n: 2 }));
  for (let i = 0; i < 2000; i++) world.record.push(entry("wait", { agent: "bo" }));
  for (let step = 0; step < 200; step++) save(holdings, step);
  expect(reads).toBeLessThan(5 * 2003);
  const { visits } = saves.at(-1) as SavedHoldings;
  expect(visits?.["ana"]?.arrived).toMatchObject({ at: 2, entry: { n: 2 } });
  expect(visits?.["bo"]).not.toHaveProperty("arrived");
});
