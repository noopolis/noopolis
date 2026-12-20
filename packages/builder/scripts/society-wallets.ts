// Restore the actual holdings, including both sides of transfers, before the next payroll or shopping errand, and the
// run's money record with them (opening, session boundaries, bank entries): a restored till and its receipts always
// agree, the next payment's id follows on and a replay starts from the run's own opening. A save from before the money
// record restores its balances as a legacy opening, with no receipts made up for them.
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
  const ledger = (state.ledger ?? []).filter(isEntry);
  const kept = ledger.some((entry) => entry.kind === "opening");
  if (kept) world.record.unshift(...ledger);
  else {
    ledger.length = 0;
    const accounts = Object.fromEntries([...world.accounts].map(([id, account]) => [id, { ...account }]));
    world.log("opening", { accounts, source: state.agents.size || state.tills.size || state.bank?.length ? "legacy" : "design" });
  }
  delete state.bank;
  state.ledger = ledger;
  let banked = kept ? ledger.length : 0;
  return (holdings: Holdings, tick: number): void => {
    if (!project) return;
    let changed = false;
    const moves = world.record.slice(banked).filter((entry) => MONEY.has(entry.kind));
    banked = world.record.length;
    if (moves.length) { ledger.push(...moves); changed = true; }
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

const MONEY = new Set(["opening", "session", "bank"]);
const isEntry = (entry: Record<string, unknown>): entry is WorldEntry =>
  typeof entry["kind"] === "string" && MONEY.has(entry["kind"]) && typeof entry["tick"] === "number" && typeof entry["minute"] === "number" && typeof entry["time"] === "string";
