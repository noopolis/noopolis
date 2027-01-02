// Restore the actual holdings, including both sides of transfers, before the next payroll or shopping errand, and the
// run's money record with them (opening, session boundaries, bank entries): a restored till and its receipts always
// agree, the next payment's id follows on and a replay starts from the run's own opening. A save from before the money
// record restores its balances as a legacy opening: one that kept receipts keeps them verbatim before that opening (and
// on disk), one with holdings only gets none made up. The run's logical id is saved too, so a reload is the same run,
// and so is each agent's ongoing visit: someone who paid and stayed inside has still paid this visit after a reload.
import { readHoldings, saveHoldings, noteHolding, type SavedHoldings, type SavedVisit } from "../src/simulation/live/index.ts";
import { tillOf } from "@noopolis/model";
import type { World, WorldEntry } from "./society-world.ts";
import type { Holdings } from "./society-loadout.ts";

export async function restoreWallets(project: string | undefined, world: World, runId: string, next?:number) {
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
    world.log("opening", prior ? { accounts, source: "legacy", prior } : { accounts, source: "design", ...(next!==undefined && {next}) });
  }
  // The older `bank` field stays on disk as it was; only `ledger` is read from now on.
  state.ledger = ledger;
  // A save without a logical id (older forms) gets one now, written at the first save even if nothing else changed,
  // so every later reload, paused or playing, reads the same id.
  let unsaved = !state.run;
  state.run ??= runId;
  let banked = kept ? ledger.length + resumeVisits(world, state.visits ?? {}, ledger.length) : 0;
  const visitsNow = visitLog(world);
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
    const visits = visitsNow(), key = JSON.stringify(visits);
    if (key !== JSON.stringify(state.visits ?? {})) { state.visits = visits; changed = true; }
    if (changed) void saveHoldings(project, state).catch(() => {});
  };
  return { run: state.run, save };
}

/** Each agent's ongoing visit: the place it is in, where it stands there and its arrival, placed among the money
 * entries (the saved ledger is every money entry of the record, in order). Each entry of the record is read once: the
 * visits are asked for at every step, and the record grows all day. */
function visitLog(world: World): () => Record<string, SavedVisit> {
  const arrivals = new Map<string, { at: number; entry: WorldEntry }>();
  let read = 0, money = 0;
  return () => {
    for (const entry of world.record.slice(read)) {
      if (entry.kind === "arrive" && typeof entry["agent"] === "string") arrivals.set(entry["agent"], { at: money, entry });
      else if (MONEY.has(entry.kind)) money += 1;
    }
    read = world.record.length;
    return Object.fromEntries([...world.state].flatMap(([id, agent]) => {
      if (!agent.place) return [];
      const arrived = arrivals.get(id);
      return [[id, { place: agent.place, ...(agent.spot !== undefined && { spot: agent.spot }), outside: agent.outside, sitting: agent.sitting, ...(arrived && { arrived }) }]];
    }));
  };
}

/** Puts each agent back in the visit it was saved in, so the first frame after a reload, finding it still there, is no
 * arrival, and its arrival back among the money entries where it happened: a payment it made since still counts for
 * this visit, one from an earlier visit does not. An agent the frames show elsewhere leaves the visit as usual. A save
 * from before visits were kept restores none: its agents arrive anew. Returns how many entries it put back. */
function resumeVisits(world: World, visits: Record<string, SavedVisit>, ledger: number): number {
  const back = Object.entries(visits).flatMap(([id, visit]) => {
    const agent = world.state.get(id);
    if (!agent || !world.places.has(visit.place)) return [];
    Object.assign(agent, { place: visit.place, spot: visit.spot, outside: visit.outside, sitting: visit.sitting });
    const entry = visit.arrived?.entry;
    return entry && isArrival(entry) ? [{ at: Math.min(visit.arrived?.at ?? 0, ledger), entry }] : [];
  });
  // In record order (by position, then tick), put in last first so each lands before the money entries that followed it.
  for (const { at, entry } of back.sort((a, b) => a.at - b.at || a.entry.tick - b.entry.tick).reverse()) world.record.splice(at, 0, entry);
  return back.length;
}

const isArrival = (entry: Record<string, unknown>): entry is WorldEntry =>
  entry["kind"] === "arrive" && typeof entry["agent"] === "string" && typeof entry["tick"] === "number" && typeof entry["minute"] === "number" && typeof entry["time"] === "string";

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
