// Helpers for the What if money tests: the real Brewed Awakening design, a stand-in for the live run paused at the
// moment (the saved design's money world following its session, as a mind run follows the live frames) and both arms
// run as the arm worker runs them, each on an engine and money world of its own.
import assert from "node:assert/strict";
import { CASH, CREDIT_CARD, startingCivics, validateSociety, type RuleText, type Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { armJobs, branchDesign, branchResult, engineModule, forkInput, momentDigest, momentMinute, placeStaff, prepareSession, runArm,
  type ArmJob, type BranchChange, type BranchEngine, type BranchPlan, type BranchResult, type LiveMoment, type LiveMoney, type LiveStep, type SessionInput } from "../src/simulation/live/index.ts";
import { branchSalesSpec } from "../src/workbench/shared/index.ts";
import { armSales, followRun, type ArmSalesSpec } from "./branch-arm-sales.ts";
import { liveMoney } from "./branch-live-money.ts";

export const evidence = process.env["NOOPOLIS_WHATIF_MONEY"];
let loaded = 0;
export const freshEngine = (): Promise<BranchEngine> =>
  import("data:text/javascript;base64," + Buffer.from(engineModule() + "\n// money arm " + loaded++).toString("base64")) as Promise<BranchEngine>;
export const tickAt = (input: SessionInput, clock: number): number => Math.round((clock - (input.settings.startMinute ?? 0)) / (input.minutesPerTick ?? 1 / 60));
export const cafe = (): Society => validateSociety(registryDocument("society/scene-brewed-awakening"));
export const specOf = (society: Society): ArmSalesSpec => branchSalesSpec(society) as ArmSalesSpec;

export interface Paused { money: LiveMoney; live: LiveMoment }

/** The live run, paused at `at`: its session and its money world, which beats on every `every`-th tick (a mind run's
 * beats follow the page's clock, not each tick) and, given `rewind`, goes back once from tick `rewind.from` to
 * `rewind.to` as a silent worker rewind does. What the paused page reads: the run's money and its frame's digest. */
export async function pause(society: Society, input: SessionInput, at: number, every = 1, rewind?: { from: number; to: number }): Promise<Paused> {
  const spec = specOf(society), follow = followRun(spec);
  const play = async (from: number, to: number): Promise<LiveStep> => {
    const session = (await freshEngine()).createSession(input);
    let last: LiveStep | undefined;
    while (session.tick < to) {
      const step = session.step();
      last = step;
      if (step.frame.tick < from || step.frame.tick % every) continue;
      follow.settle(follow.look(step));
      follow.beat();
    }
    return last!;
  };
  if (rewind) await play(0, rewind.from);
  const step = await play(rewind?.to ?? 0, at + 1);
  assert.equal(step.frame.tick, at);
  return { money: liveMoney(follow.world, spec.agents.map((agent) => agent.id), at, "run-live"), live: { tick: at, digest: momentDigest(step.frame) } };
}

/** Runs every arm on its own engine and its own money world opened on the paused run's money, as the arm worker does. */
export async function run(jobs: ArmJob[], plan: BranchPlan, paused: Paused): Promise<BranchResult> {
  const traces = [];
  for (const job of jobs) {
    const money = armSales(job.sales as ArmSalesSpec, plan.at, plan.at + plan.window, paused.money, job.credits);
    const trace = runArm(await freshEngine(), job.input, plan, job.staff, job.roads, () => undefined, (step) => money.observe(step));
    traces.push({ ...trace, sales: money.result() });
  }
  return branchResult(plan, jobs, traces, 0, paused.live);
}

/** Both arms of one change at `clock` over `minutes`, arm B on arm A's world as the page runs it, from a paused run; with
 *  `changedArm` "A", arm A (and its control) carry the change instead. */
export async function branch(society: Society, clock: number, minutes: number, change: BranchChange, extra: string[] = [], beats?: { every: number; rewind?: { from: number; to: number } },
  shared?: BranchPlan["shared"], changedArm?: "A", place = "brewed-awakening") {
  const a = prepareSession(society).input!;
  const plan: BranchPlan = { place, at: tickAt(a, clock), window: Math.round(minutes / a.minutesPerTick!), trials: 1, change, ...(shared && { shared }), ...(changedArm && { changed: changedArm }) };
  const changed = branchDesign(society, change, momentMinute(a.settings.startMinute ?? 0, a.minutesPerTick!, plan.at));
  const forked = forkInput(a, prepareSession(changed).input!);
  assert.ok("input" in forked, "arm B shares arm A's world: " + JSON.stringify(forked));
  const staff = [...placeStaff(society, plan.place)];
  const paused = await pause(society, a, plan.at, beats?.every, beats?.rewind);
  const jobs = armJobs({ a, b: forked.input, roads: [], staffA: staff, staffB: [...staff, ...extra], salesA: branchSalesSpec(society), salesB: branchSalesSpec(society, changed), money: paused.money }, plan);
  const result = await run(jobs, plan, paused);
  return { a, plan, paused, result, trial: result.trials[0]!, sales: result.trials[0]!.sales! };
}

export const shut: RuleText = { id: "what-if-closed", title: "Brewed Awakening closes", attributes: [], deontic: "must-not", aim: "enter Brewed Awakening",
  conditions: "from 07:20 to 09:30", orElse: "", effect: { kind: "closed", place: "brewed-awakening", days: [], from: "07:20", to: "09:30" } };
export const governed = (society: Society): Society => (society.civics ? society : { ...society, civics: startingCivics(society) });
/** Dev with 1 on his account, no cash and a credit card with no credit: short of a 3 espresso unless a limit changes. */
export const brokeDev = (): Society => governed({ ...cafe(), people: cafe().people.map((p) => (p.id === "dev-hayes" ? { ...p, bank: { balance: 1, creditLimit: 0 },
  items: [...(p.items ?? []).filter((item) => item.label !== CASH), { id: "dev-credit-card", kind: "token" as const, label: CREDIT_CARD, count: 1 }] } : p)) });
export const balanceOf = (money: LiveMoney): Record<string, number> => Object.fromEntries(Object.entries(money.accounts).map(([id, account]) => [id, account.balance]));
