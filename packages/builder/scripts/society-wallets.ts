// Restore the actual holdings, including both sides of transfers, before the next payroll or shopping errand, and the
// run's money record with them (opening, session boundaries, bank entries): a restored till and its receipts always
// agree, the next payment's id follows on and a replay starts from the run's own opening. A save from before the money
// record restores its balances as a legacy opening: one that kept receipts keeps them verbatim before that opening (and
// on disk), one with holdings only gets none made up. The run's logical id is saved too, so a reload is the same run.
import { readHoldings, saveHoldings, noteHolding, type SavedHoldings } from "../src/simulation/live/index.ts";
import { tillOf } from "@noopolis/model";
import type { World, WorldEntry } from "./society-world.ts";
import type { Holdings } from "./society-loadout.ts";

export async function restoreWallets(project: string | undefined, world: World, runId: string) {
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
    const receipts = (state.bank ?? []).filter(isEntry);
    world.record.unshift(...priorSessions(receipts));
    const accounts = Object.fromEntries([...world.accounts].map(([id, account]) => [id, { ...account }]));
    const prior = receipts.length ? "receipts" : state.agents.size || state.tills.size ? "holdings" : undefined;
    world.log("opening", prior ? { accounts, source: "legacy", prior } : { accounts, source: "design" });
  }
  // The older `bank` field stays on disk as it was; only `ledger` is read from now on.
  state.ledger = ledger;
  // A save without a logical id (older forms) gets one now, written at the first save even if nothing else changed,
  // so every later reload, paused or playing, reads the same id.
  let unsaved = !state.run;
  state.run ??= runId;
  let banked = kept ? ledger.length : 0;
  const save = (holdings: Holdings, tick: number): void => {
    if (!project) return;
    let changed = unsaved;
    unsaved = false;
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
  return { run: state.run, save };
}

/** A legacy save's receipts with the session boundaries its own format implied (a tick below the one before), written
 * as `session` entries marked `inferred`, so each receipt keeps the session it was read in. */
function priorSessions(receipts: WorldEntry[]): WorldEntry[] {
  let session = 0;
  return receipts.flatMap((entry, at) => {
    const before = receipts[at - 1];
    if (!before || entry.tick >= before.tick) return [entry];
    session += 1;
    return [{ minute: entry.minute, time: entry.time, tick: entry.tick, kind: "session", session, from: before.tick, inferred: "tick" }, entry];
  });
}

const MONEY = new Set(["opening", "session", "bank"]);
const isEntry = (entry: Record<string, unknown>): entry is WorldEntry =>
  typeof entry["kind"] === "string" && MONEY.has(entry["kind"]) && typeof entry["tick"] === "number" && typeof entry["minute"] === "number" && typeof entry["time"] === "string";
