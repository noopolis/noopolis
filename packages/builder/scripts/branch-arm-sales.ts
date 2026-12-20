// The money one What if arm settles: a world layer of its own that follows the arm's frames as a mind run follows the
// live ones and, at the moment, takes the paused run's actual money (`openOnLive`): its accounts, cash, session and
// receipts, whatever a reload or a rewind left them at. Replays and checks start at that opening entry. The clock pays
// wages by payroll; each tick is one beat, on which every body on rules runs its bank and shop errands through the
// same counters and cards as a mind run. Model bodies have no model in an arm and settle nothing.
import { afterOpening, bankingPackage, paymentProblems, paymentsOf, replayAccounts, type Account, type Payment } from "@noopolis/model";
import type { ArmCredit, ArmSales, ArmTill, ArmVisit, ArmWage, LiveMoney, LiveStep } from "../src/simulation/live/index.ts";
import { openOnLive } from "./branch-live-money.ts";
import type { AgentMindSpec, MindPlace, Whereabouts, WorldView } from "./society-bodies.ts";
import { bankErrand, shopErrand } from "./society-use.ts";
import { payroll } from "./society-wages.ts";
import { createWorld, worldPlace, type WorldEntry } from "./society-world.ts";

/** What a mind run of the saved design is started with; `changed` holds arm B's places, whose staff take over from
 * the moment on, so the history before it is the saved design's in both arms. */
export interface ArmSalesSpec { agents: AgentMindSpec[]; places: MindPlace[]; packages: string[]; seed: string; changed?: MindPlace[] }

const hhmm = (minute: number): string => String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(Math.floor(minute % 60)).padStart(2, "0");

function wageOf(entry: WorldEntry): ArmWage | undefined {
  if (entry.kind !== "bank" || entry["action"] !== "wage") return undefined;
  const staff = entry["party"], place = entry["place"], sum = entry["sum"];
  return typeof staff === "string" && typeof place === "string" && typeof sum === "number" ? { tick: entry.tick, staff, place, sum } : undefined;
}

/** The clock minute a step stands at, counted on from the run's start (not wrapped at midnight). */
const minuteOf = (step: LiveStep): number => step.sample.variables["local_minute"] ?? 0;

/** Every account the replay from the opening leaves different from the world's own. */
function replayMatches(opening: ReadonlyMap<string, Account>, after: readonly WorldEntry[], accounts: ReadonlyMap<string, Account>): string[] {
  const replayed = replayAccounts(opening, after);
  return [...new Set([...replayed.keys(), ...accounts.keys()])].flatMap((id) =>
    (replayed.get(id)?.balance === accounts.get(id)?.balance ? [] : [id + ": replay holds " + replayed.get(id)?.balance + ", the world " + accounts.get(id)?.balance]));
}

/** Each till's change over the window beside what its window sales took in and its wages paid out. */
function tillChanges(start: Record<string, number>, end: Record<string, number>, payments: readonly Payment[], wages: readonly ArmWage[]): ArmTill[] {
  return Object.keys({ ...start, ...end }).filter((id) => id.startsWith("place:")).map((till) => {
    const place = till.slice("place:".length);
    const taken = payments.filter((p) => p.seller === till).reduce((sum, p) => sum + p.amount, 0);
    const paid = wages.filter((w) => w.place === place).reduce((sum, w) => sum + w.sum, 0);
    return { till, start: start[till] ?? 0, end: end[till] ?? 0, taken, paid };
  });
}

/** A money world that follows a run's frames as a mind run follows the live ones: `look` at each step, then `settle`
 * arrivals and departures, then `beat`, on which payroll pays and every body on rules runs its bank and shop errands. */
export function followRun(spec: ArmSalesSpec) {
  let positions = new Map<string, Whereabouts>();
  let now = { tick: 0, minute: 0, time: "00:00" };
  const view: WorldView = {
    get time() { return now.time; }, get minute() { return now.minute; }, get tick() { return now.tick; },
    places: spec.places, where: (id) => positions.get(id) ?? { moving: false },
  };
  const world = createWorld({ seed: spec.seed, agents: spec.agents, places: spec.places.map((place) => worldPlace(place, spec.packages)), view,
    packages: spec.packages, wake: () => undefined });
  const payday = payroll(world);
  const bodies = spec.agents.filter((agent) => agent.body === "mechanical");
  return {
    world,
    get now() { return now; },
    /** Takes in a step's clock and whereabouts; returns where everyone stood before it. */
    look(step: LiveStep): Map<string, string | undefined> {
      const before = new Map(spec.agents.map((agent) => [agent.id, world.of(agent.id).place]));
      const day = ((step.sample.variables["local_minute"] ?? 0) % 1440 + 1440) % 1440;
      now = { tick: step.frame.tick, minute: Math.floor(day), time: hhmm(day) };
      positions = new Map(step.frame.agents.map((agent) => [agent.id, {
        id: agent.id, moving: agent.place === undefined && agent.to !== undefined,
        ...(agent.place !== undefined && { place: agent.place }), ...(agent.from !== undefined && { from: agent.from }), ...(agent.to !== undefined && { to: agent.to }),
      }]));
      return before;
    },
    settle(before: Map<string, string | undefined>): void { world.clock(now.tick); world.settle(before); },
    /** One beat; returns the payments it settled. */
    beat(): Payment[] {
      const settled = world.record.length;
      payday(now.minute, now.tick);
      for (const body of bodies) if (!bankErrand(world, body, now.tick, spec.seed, () => undefined)) shopErrand(world, body, now.tick, spec.seed, () => undefined);
      return paymentsOf(world.record.slice(settled));
    },
  };
}

/** The run's money with each person's credit limit set to `limit`; places' tills keep theirs. */
const withCredit = (money: LiveMoney, limit: number | undefined): LiveMoney => limit === undefined ? money : {
  ...money, accounts: Object.fromEntries(Object.entries(money.accounts).map(([id, account]) => [id, id in money.cash ? { ...account, limit } : account])),
};

/** Follows one arm: `observe` each step in order, then `result` for the window from tick `from` to `to`, opened at
 * `from` on the run's `money`. Each credit limit in `credits` reaches every person's account once: those due at the
 * moment as the arm opens, a later one at its own tick, written to the record so a replay checks sales against it. A money snapshot from another
 * tick is a problem: the arm cannot stand for the run. */
export function armSales(spec: ArmSalesSpec, from: number, to: number, money: LiveMoney, credits: readonly ArmCredit[] = []): { observe(step: LiveStep): void; result(): ArmSales } {
  const follow = followRun(spec), { world } = follow;
  // The arm's money before the moment is a replay's; at the moment it becomes the run's, with an opening entry.
  let openedWith: Map<string, Account> | undefined;
  const forkProblems: string[] = money.tick === from ? [] : ["the run's money is from tick " + money.tick + ", the moment is tick " + from];
  const balances = (): Record<string, number> => Object.fromEntries([...world.accounts].map(([id, account]) => [id, account.balance]));
  let atFrom: Record<string, number> | undefined;
  const tillTrail: [number, string, number][] = [];
  // Each visit by someone not on the place's staff, opened on arrival, served by their payment there, closed on leaving.
  const visits: ArmVisit[] = [], open = new Map<string, ArmVisit>();
  const later = credits.filter((credit) => credit.tick > from), limits: NonNullable<ArmSales["limits"]> = [];
  return {
    observe(step: LiveStep): void {
      const before = follow.look(step), tick = follow.now.tick;
      const tills = openedWith && balances();
      for (const due of openedWith ? later.filter((credit) => credit.tick <= tick) : []) {
        later.splice(later.indexOf(due), 1);
        let accounts = 0;
        for (const id of Object.keys(money.cash)) {
          const account = world.accounts.get(id);
          if (!account) continue;
          world.accounts.set(id, { ...account, limit: due.limit });
          world.log("limit", { agent: id, limit: due.limit, source: "what-if" });
          accounts++;
        }
        limits.push({ tick, limit: due.limit, accounts });
      }
      follow.settle(before);
      for (const agent of spec.agents) {
        const was = before.get(agent.id), here = world.of(agent.id).place, visit = open.get(agent.id);
        if (here === was) continue;
        if (visit) { visit.left = tick; open.delete(agent.id); }
        const place = here && world.places.get(here);
        if (place && !world.isStaff(agent.id, place)) {
          const started: ArmVisit = { person: agent.id, place: place.id, arrived: tick, arrivedMinute: minuteOf(step) };
          visits.push(started);
          open.set(agent.id, started);
        }
      }
      const settled = follow.beat();
      // The paused run's money is what it holds after the moment's own tick settled, so the arm takes it at the end of
      // that tick: the run's receipts up to then are history, and the arm's own guess at that tick is set aside.
      const opening = !openedWith && tick >= from;
      if (opening) {
        for (const place of spec.changed ?? []) {
          const there = world.places.get(place.id);
          if (there) there.setup.staff = worldPlace(place, spec.packages).setup.staff;
        }
        const now = credits.filter((credit) => credit.tick <= from).at(-1);
        forkProblems.push(...openOnLive(world, spec.agents.map((agent) => agent.id), withCredit(money, now?.limit)));
        if (now) limits.push({ tick, limit: now.limit, accounts: Object.keys(money.cash).filter((id) => world.accounts.has(id)).length });
        openedWith = new Map([...world.accounts].map(([id, account]) => [id, { ...account }]));
        atFrom = balances();
      }
      for (const payment of opening ? money.payments.filter((p) => p.tick === tick) : settled) {
        const visit = open.get(payment.buyer);
        if (visit && visit.place === payment.place && visit.served === undefined) { visit.served = tick; visit.servedMinute = minuteOf(step); }
      }
      if (tills) for (const [till, balance] of Object.entries(balances())) if (till.startsWith("place:") && tills[till] !== balance) tillTrail.push([tick, till, balance]);
    },
    result(): ArmSales {
      const opened = openedWith ?? new Map<string, Account>();
      const after = openedWith ? afterOpening(world.record) : [];
      const payments: Payment[] = paymentsOf(after).map((payment) => ({ ...payment, session: money.session }));
      const inWindow = (tick: number): boolean => tick >= from && tick < to;
      const wages = after.flatMap((entry) => wageOf(entry) ?? []);
      return {
        banking: world.packages.includes(bankingPackage.id), forked: { run: money.run, session: money.session, tick: money.tick },
        opening: Object.fromEntries([...opened].map(([id, account]) => [id, account.balance])), ...(limits.length > 0 && { limits }),
        before: money.payments.filter((p) => p.tick <= from), wagesBefore: [],
        payments: payments.filter((p) => inWindow(p.tick)), wages: wages.filter((w) => inWindow(w.tick)),
        sessions: after.filter((entry) => entry.kind === "session").length,
        problems: [...forkProblems, ...(openedWith ? [] : ["the arm never reached the moment"]), ...paymentProblems(opened, after), ...replayMatches(opened, after, world.accounts)], from, to,
        visits,
        tills: tillChanges(atFrom ?? balances(), balances(), payments.filter((p) => inWindow(p.tick)), wages.filter((w) => inWindow(w.tick))),
        tillTrail,
      };
    },
  };
}
