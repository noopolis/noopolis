// The money one What if arm settles: a world layer of its own, opened from the arm's design at tick 0 (its design
// opening, never the live run's saved holdings), that follows the arm's frames as a mind run follows the live ones. The
// clock pays wages by payroll; each tick is one beat, on which every body on rules runs its bank and shop errands
// through the same counters and cards as a mind run. Model bodies have no model in an arm and settle nothing.
import { bankingPackage, paymentsOf, runProblems, type Payment } from "@noopolis/model";
import type { ArmSales, ArmWage, LiveStep } from "../src/simulation/live/index.ts";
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

/** Follows one arm: `observe` each step in order, then `result` for the window from tick `from` to `to`. */
export function armSales(spec: ArmSalesSpec, from: number, to: number): { observe(step: LiveStep): void; result(): ArmSales } {
  let positions = new Map<string, Whereabouts>();
  let now = { tick: 0, minute: 0, time: "00:00" };
  const view: WorldView = {
    get time() { return now.time; }, get minute() { return now.minute; }, get tick() { return now.tick; },
    places: spec.places, where: (id) => positions.get(id) ?? { moving: false },
  };
  const world = createWorld({ seed: spec.seed, agents: spec.agents, places: spec.places.map((place) => worldPlace(place, spec.packages)), view,
    packages: spec.packages, wake: () => undefined });
  // No saved holdings: the arm opens from its design alone and writes that opening, as a fresh run with no save does.
  world.log("opening", { accounts: Object.fromEntries([...world.accounts].map(([id, account]) => [id, { ...account }])), source: "design" });
  const payday = payroll(world);
  const bodies = spec.agents.filter((agent) => agent.body === "mechanical");
  const opening = Object.fromEntries([...world.accounts].map(([id, account]) => [id, account.balance]));
  let changed = spec.changed;
  return {
    observe(step: LiveStep): void {
      const before = new Map(spec.agents.map((agent) => [agent.id, world.of(agent.id).place]));
      const day = ((step.sample.variables["local_minute"] ?? 0) % 1440 + 1440) % 1440;
      now = { tick: step.frame.tick, minute: Math.floor(day), time: hhmm(day) };
      positions = new Map(step.frame.agents.map((agent) => [agent.id, {
        id: agent.id, moving: agent.place === undefined && agent.to !== undefined,
        ...(agent.place !== undefined && { place: agent.place }), ...(agent.from !== undefined && { from: agent.from }), ...(agent.to !== undefined && { to: agent.to }),
      }]));
      if (changed && now.tick >= from) {
        for (const place of changed) {
          const there = world.places.get(place.id);
          if (there) there.setup.staff = worldPlace(place, spec.packages).setup.staff;
        }
        changed = undefined;
      }
      world.clock(now.tick);
      world.settle(before);
      payday(now.minute, now.tick);
      // A mind run's first beat follows its first observation; an arm's beats follow each tick's.
      for (const body of bodies) if (!bankErrand(world, body, now.tick, spec.seed, () => undefined)) shopErrand(world, body, now.tick, spec.seed, () => undefined);
    },
    result(): ArmSales {
      const payments: Payment[] = paymentsOf(world.record), wages = world.record.flatMap((entry) => wageOf(entry) ?? []);
      const inWindow = (tick: number): boolean => tick >= from && tick <= to;
      return {
        banking: world.packages.includes(bankingPackage.id), opening,
        before: payments.filter((p) => p.tick < from), wagesBefore: wages.filter((w) => w.tick < from),
        payments: payments.filter((p) => inWindow(p.tick)), wages: wages.filter((w) => inWindow(w.tick)),
        sessions: world.record.filter((entry) => entry.kind === "session").length,
        problems: runProblems(world.record), from, to,
      };
    },
  };
}
