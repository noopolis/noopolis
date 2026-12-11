// Restore the actual holdings, including both sides of transfers, before the next payroll or shopping errand.
import { readHoldings, saveHoldings, noteHolding, type SavedHoldings } from "../src/simulation/live/index.ts";
import { tillOf } from "@noopolis/model";
import type { World } from "./society-world.ts";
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
  return (holdings: Holdings, tick: number): void => {
    if (!project) return;
    let changed = false;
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
