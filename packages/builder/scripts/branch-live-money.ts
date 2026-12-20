// The paused run's money for What if: read from the live mind world at the tick it stands at (`liveMoney`), and put
// into an arm's world at the moment (`openOnLive`), so every arm opens with the actual accounts, cash, session and
// receipts the run holds, after a reload or a silent rewind too, never with a replay's guess at them.
import { addItem, CASH, findItem, paymentsSince, removeItem } from "@noopolis/model";
import type { LiveMoney } from "../src/simulation/live/index.ts";
import type { World } from "./society-world.ts";

/** The run's money now: every account, each agent's cash, the session and this session's receipts. */
export function liveMoney(world: World, agents: readonly string[], tick: number, run: string): LiveMoney {
  const { payments, next, session } = paymentsSince(world.record, 0);
  return {
    run, banking: world.packages.includes("banking"), tick, session, next,
    payments: payments.filter((payment) => payment.session === session),
    accounts: Object.fromEntries([...world.accounts].map(([id, account]) => [id, { ...account }])),
    cash: Object.fromEntries(agents.map((id) => [id, findItem(world.of(id).items, CASH)?.count ?? 0])),
  };
}

/** Sets `world`'s accounts and cash to the run's and writes the opening entry replays start from, with the run's next
 * payment number, so the arm's own sales take ids the run has not used. Returns what does
 * not fit: an account or a person the arm's world lacks, which leaves the arm unable to stand for the run. */
export function openOnLive(world: World, agents: readonly string[], money: LiveMoney): string[] {
  const problems = Object.keys(money.accounts).filter((id) => !world.accounts.has(id)).map((id) => "the run has an account " + id + " the arm has not");
  problems.push(...[...world.accounts.keys()].filter((id) => !money.accounts[id]).map((id) => "the arm has an account " + id + " the run has not"));
  problems.push(...Object.keys(money.cash).filter((id) => !agents.includes(id)).map((id) => "the run has a person " + id + " the arm has not"));
  for (const [id, account] of Object.entries(money.accounts)) world.accounts.set(id, { ...account });
  for (const [id, count] of Object.entries(money.cash)) {
    if (!agents.includes(id)) continue;
    const state = world.of(id);
    const held = findItem(state.items, CASH)?.count ?? 0;
    let items = held ? removeItem(state.items, CASH, held).items : [...state.items];
    if (count > 0) items = addItem(items, { id: "cash", kind: "money", label: CASH, count });
    state.items = items;
  }
  world.log("opening", { accounts: Object.fromEntries([...world.accounts].map(([id, account]) => [id, { ...account }])), source: "live",
    run: money.run, session: money.session, at: money.tick, next: money.next });
  return problems;
}
