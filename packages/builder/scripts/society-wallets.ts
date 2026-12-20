// Restore the actual holdings, including both sides of transfers, before the next payroll or shopping errand, and the
// run's bank entries with them: a restored till and its receipts always agree, and the next payment's id follows on.
import { readHoldings, saveHoldings, noteHolding, type SavedHoldings } from "../src/simulation/live/index.ts";
import { tillOf } from "@noopolis/model";
import type { World, WorldEntry } from "./society-world.ts";
import type { Holdings } from "./society-loadout.ts";

export async function restoreWallets(project: string | undefined, world: World) {
  const saved = project && await readHoldings(project).catch(() => undefined);
  const state: SavedHoldings = saved || { agents: new Map(), tills: new Map() };
  const last = new Map<string, string>();
  for (const [id, changes] of state.agents) {
    const holding = changes.at(-1)?.holding, agent = world.state.get(id);
    if (!holding || !agent) continue;
    agent.items = structuredClone(holding.items);
    if (holding.clothes) agent.clothes = { ...holding.clothes };
    if (holding.account && world.accounts.has(id)) world.accounts.set(id, holding.account);
    last.set(id, JSON.stringify(holding));
  }
  for (const place of world.places.keys()) {
    const id = tillOf(place), account = state.tills.get(id);
    if (account) world.accounts.set(id, account);
  }
  const bank = (state.bank ?? []).filter(isEntry);
  state.bank = bank;
  world.record.unshift(...bank);
  let banked = world.record.length;
  return (holdings: Holdings, tick: number): void => {
    if (!project) return;
    let changed = false;
    const moves = world.record.slice(banked).filter((entry) => entry.kind === "bank");
    banked = world.record.length;
    if (moves.length) { bank.push(...moves); changed = true; }
    for (const id of world.state.keys()) {
      const holding = holdings.now(id), key = JSON.stringify(holding);
      if (last.get(id) === key) continue;
      last.set(id, key);
      noteHolding(state.agents, id, tick, holding);
      changed = true;
    }
    for (const [id, account] of world.accounts) {
      if (!id.startsWith("place:") || state.tills.get(id) === account) continue;
      state.tills.set(id, account);
      changed = true;
    }
    if (changed) void saveHoldings(project, state).catch(() => {});
  };
}

const isEntry = (entry: Record<string, unknown>): entry is WorldEntry =>
  entry["kind"] === "bank" && typeof entry["tick"] === "number" && typeof entry["minute"] === "number" && typeof entry["time"] === "string";
