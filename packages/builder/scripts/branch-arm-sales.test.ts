// Money in What if arms on the real Brewed Awakening design, with Banking as the app installs it. A stand-in for the
// live run (the saved design's money world following its session, as a mind run follows the live frames) is paused at
// the moment; every arm must rebuild its frame there to the coordinate and opens on its actual money. Proves openings
// that are the run's own (after late beats or a rewind too), a closure that shares arm A's world and history exactly,
// matched sales before the moment, a control arm that settles what A does, payment ids that repeat across arms without
// mixing, an empty window measured as zero apart from Banking missing, and that a world shared by two arms is caught.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { bankingInstalled, CASH, removeBanking, startingCivics, validateSociety, type RuleText, type Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { armJobs, branchDesign, branchResult, compareSales, engineModule, forkInput, momentDigest, momentMinute, placeStaff, prepareSession, runArm,
  type ArmJob, type BranchChange, type BranchEngine, type BranchPlan, type BranchResult, type LiveMoment, type LiveMoney, type LiveStep, type SessionInput } from "../src/simulation/live/index.ts";
import { branchSalesSpec } from "../src/workbench/shared/index.ts";
import { armSales, followRun, type ArmSalesSpec } from "./branch-arm-sales.ts";
import { liveMoney } from "./branch-live-money.ts";

const evidence = process.env["NOOPOLIS_WHATIF_MONEY"];
let loaded = 0;
const freshEngine = (): Promise<BranchEngine> =>
  import("data:text/javascript;base64," + Buffer.from(engineModule() + "\n// money arm " + loaded++).toString("base64")) as Promise<BranchEngine>;
const tickAt = (input: SessionInput, clock: number): number => Math.round((clock - (input.settings.startMinute ?? 0)) / (input.minutesPerTick ?? 1 / 60));
const cafe = (): Society => validateSociety(registryDocument("society/scene-brewed-awakening"));
const specOf = (society: Society): ArmSalesSpec => branchSalesSpec(society) as ArmSalesSpec;

interface Paused { money: LiveMoney; live: LiveMoment }

/** The live run, paused at `at`: its session and its money world, which beats on every `every`-th tick (a mind run's
 * beats follow the page's clock, not each tick) and, given `rewind`, goes back once from tick `rewind.from` to
 * `rewind.to` as a silent worker rewind does. What the paused page reads: the run's money and its frame's digest. */
async function pause(society: Society, input: SessionInput, at: number, every = 1, rewind?: { from: number; to: number }): Promise<Paused> {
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
async function run(jobs: ArmJob[], plan: BranchPlan, paused: Paused): Promise<BranchResult> {
  const traces = [];
  for (const job of jobs) {
    const money = armSales(job.sales as ArmSalesSpec, plan.at, plan.at + plan.window, paused.money);
    const trace = runArm(await freshEngine(), job.input, plan, job.staff, job.roads, () => undefined, (step) => money.observe(step));
    traces.push({ ...trace, sales: money.result() });
  }
  return branchResult(plan, jobs, traces, 0, paused.live);
}

/** Both arms of one change at `clock` over `minutes`, arm B on arm A's world as the page runs it, from a paused run. */
async function branch(society: Society, clock: number, minutes: number, change: BranchChange, extra: string[] = [], beats?: { every: number; rewind?: { from: number; to: number } }) {
  const a = prepareSession(society).input!;
  const plan: BranchPlan = { place: "brewed-awakening", at: tickAt(a, clock), window: Math.round(minutes / a.minutesPerTick!), trials: 1, change };
  const changed = branchDesign(society, change, momentMinute(a.settings.startMinute ?? 0, a.minutesPerTick!, plan.at));
  const forked = forkInput(a, prepareSession(changed).input!);
  assert.ok("input" in forked, "arm B shares arm A's world: " + JSON.stringify(forked));
  const staff = [...placeStaff(society, plan.place)];
  const paused = await pause(society, a, plan.at, beats?.every, beats?.rewind);
  const jobs = armJobs({ a, b: forked.input, roads: [], staffA: staff, staffB: [...staff, ...extra], salesA: branchSalesSpec(society), salesB: branchSalesSpec(society, changed), money: paused.money }, plan);
  const result = await run(jobs, plan, paused);
  return { a, plan, paused, result, trial: result.trials[0]!, sales: result.trials[0]!.sales! };
}

const shut: RuleText = { id: "what-if-closed", title: "Brewed Awakening closes", attributes: [], deontic: "must-not", aim: "enter Brewed Awakening",
  conditions: "from 07:20 to 09:30", orElse: "", effect: { kind: "closed", place: "brewed-awakening", days: [], from: "07:20", to: "09:30" } };
const governed = (society: Society): Society => (society.civics ? society : { ...society, civics: startingCivics(society) });
const balanceOf = (money: LiveMoney): Record<string, number> => Object.fromEntries(Object.entries(money.accounts).map(([id, account]) => [id, account.balance]));

test("an extra worker at the café: arms rebuild the paused frame, open on its money and settle by arm", { timeout: 300_000 }, async () => {
  const society = cafe();
  assert.ok(bankingInstalled(society), "the app's café runs Banking");
  const { plan, paused, result, sales } = await branch(society, 12 * 60 + 30, 60,
    { kind: "staff", person: "dev-hayes", place: "brewed-awakening", start: "12:35", end: "15:30" }, ["dev-hayes"]);
  if (evidence) writeFileSync(evidence + "/cafe-extra-worker.json", JSON.stringify({ plan, moment: result.moment, control: result.control, live: paused.money, comparison: sales.comparison, a: sales.a, b: sales.b }, null, 2));
  assert.equal(result.moment, "same", "arm A stands where the paused run stands, to the coordinate");
  assert.equal(result.refused, undefined);
  assert.equal(result.trials[0]!.comparison.sameHistory, true);
  assert.equal(result.control.identical, true);
  assert.equal(result.control.sameSales, true, "the control arm settles exactly what arm A settles");
  assert.deepEqual(sales.comparison.faults, []);
  assert.deepEqual(sales.a.opening, balanceOf(paused.money), "every arm opens on the run's own balances");
  assert.deepEqual(sales.a.before.map((p) => p.id), paused.money.payments.map((p) => p.id), "the run's receipts are the history before the moment");
  assert.ok(sales.a.before.length > 0, "the morning has sales to match: " + sales.a.before.length);
  assert.ok(sales.a.payments.every((p) => p.tick >= plan.at), "the window holds no sale from before the moment");
  assert.ok(!sales.b.payments.some((p) => p.buyer === "dev-hayes" && p.place === plan.place), "Dev works the counter in B, so never buys there");
});

test("the café closes during its busy morning on arm A's world: exact history, sales differ and reconcile, none in the closure", { timeout: 300_000 }, async () => {
  const { a, plan, result, trial, sales } = await branch(governed(cafe()), 7 * 60 + 5, 150, { kind: "rule", rule: shut });
  const c = trial.comparison;
  if (evidence) writeFileSync(evidence + "/cafe-closure.json", JSON.stringify({ plan, moment: result.moment, control: result.control, sameHistory: c.sameHistory,
    divergedBefore: c.divergedBefore, coverage: c.coverage, summary: { a: { ...c.a, series: undefined }, b: { ...c.b, series: undefined } }, money: sales.comparison, a: sales.a, b: sales.b }, null, 2));
  assert.equal(result.refused, undefined);
  assert.equal(c.sameHistory, true, "every tick before the moment repeats in B, positions to the coordinate");
  assert.equal(result.control.identical, true);
  assert.equal(c.coverage.complete, true);
  assert.deepEqual(sales.comparison.faults, [], "openings, earlier sales, replay and tills all reconcile");
  for (const arm of [sales.a, sales.b]) {
    const till = arm.tills.find((t) => t.till === "place:" + plan.place)!;
    assert.equal(till.taken, arm.payments.filter((p) => p.place === plan.place).reduce((sum, p) => sum + p.amount, 0), "the till took exactly its payments");
    assert.equal(till.end - till.start, till.taken - till.paid);
  }
  const shutFrom = tickAt(a, 7 * 60 + 20), shutTo = tickAt(a, 9 * 60 + 30);
  assert.deepEqual(sales.b.payments.filter((p) => p.place === plan.place && p.tick >= shutFrom && p.tick < shutTo), [], "no sale at the café while it is shut");
  assert.ok(sales.a.payments.some((p) => p.place === plan.place && p.tick >= shutFrom && p.tick < shutTo), "the baseline sells in those hours");
  assert.notEqual(sales.comparison.place.b.sum, sales.comparison.place.a.sum, "closing the doors changes what the till takes");
  const { service } = sales.comparison;
  assert.equal(service.a.served, sales.comparison.place.a.count);
  assert.equal(service.b.served, sales.comparison.place.b.count);
});

test("one served visit and one outstanding: a regular who cannot pay stays unserved, counted against every visit", { timeout: 300_000 }, async () => {
  // Both arms: Dev opens with 1 on his account, no credit and no cash, short of a 3 espresso. Only B's closure differs.
  const broke = governed({ ...cafe(), people: cafe().people.map((p) => (p.id === "dev-hayes"
    ? { ...p, bank: { balance: 1, creditLimit: 0 }, items: (p.items ?? []).filter((item) => item.label !== CASH) } : p)) });
  const { sales } = await branch(broke, 7 * 60 + 5, 150, { kind: "rule", rule: shut });
  const { service } = sales.comparison;
  if (evidence) writeFileSync(evidence + "/cafe-outstanding.json", JSON.stringify({ service, a: sales.a.visits, b: sales.b.visits, payments: { a: sales.a.payments, b: sales.b.payments } }, null, 2));
  assert.deepEqual(sales.comparison.faults, []);
  assert.equal(service.a.visits, 2, "Gus and Dev both come in arm A");
  assert.equal(service.a.served, 1, "Gus is served");
  assert.equal(service.a.leftUnserved + service.a.waiting, 1, "Dev is not");
  assert.ok(!sales.a.payments.some((p) => p.buyer === "dev-hayes"), "and no payment is invented for him");
});

test("after late beats or a silent rewind, arms open on what the run holds, never on a replay's guess", { timeout: 400_000 }, async () => {
  const society = governed(cafe()), at = 7 * 60 + 15;
  const change: BranchChange = { kind: "rule", rule: shut };
  // A run that beat every fourth tick settled Gus's espresso (tick 138 in a per-tick replay) later than a replay does.
  const late = await branch(society, at, 30, change, [], { every: 4 });
  const replayed = await pause(society, late.a, late.plan.at);
  assert.notDeepEqual(late.paused.money.payments.map((p) => p.tick), replayed.money.payments.map((p) => p.tick), "the run's own receipt ticks differ from a replay's");
  assert.deepEqual(late.sales.a.before.map((p) => [p.id, p.tick]), late.paused.money.payments.map((p) => [p.id, p.tick]));
  assert.deepEqual(late.sales.a.opening, balanceOf(late.paused.money));
  assert.deepEqual(late.sales.comparison.faults, []);
  // A run that went back from 07:12 to 07:00 is in its second session, with no sale since: so are the arms.
  const back = await branch(society, at, 30, change, [], { every: 1, rewind: { from: tickAt(late.a, 7 * 60 + 12), to: 0 } });
  assert.equal(back.paused.money.session, 1);
  assert.deepEqual([back.sales.a.forked.session, back.sales.b.forked.session], [1, 1]);
  assert.ok(back.sales.a.payments.every((p) => p.session === 1));
  assert.ok(back.sales.a.before.every((p) => p.session === 1), "only this session's receipts are the history");
  assert.deepEqual(back.sales.comparison.faults, [], "arms step forward only, so their records hold no reset of their own");
  if (evidence) writeFileSync(evidence + "/cafe-fork-live.json", JSON.stringify({ late: { live: late.paused.money, replayTicks: replayed.money.payments.map((p) => p.tick), a: late.sales.a },
    rewind: { live: back.paused.money, a: back.sales.a, b: back.sales.b } }, null, 2));
});

test("ids repeat across arms without mixing: the same buyer at the same tick buys something else in B", { timeout: 300_000 }, async () => {
  const society = cafe();
  const a = prepareSession(society).input!;
  // From 07:05 for two hours: Gus's 07:11 espresso settles inside the window in every arm.
  const plan: BranchPlan = { place: "brewed-awakening", at: tickAt(a, 7 * 60 + 5), window: Math.round(120 / a.minutesPerTick!), trials: 1,
    change: { kind: "staff", person: "dev-hayes", place: "brewed-awakening", start: "07:10", end: "09:00" } };
  // Arm B changes only the counter's menu order, a money input the engine never reads, so the arms walk alike.
  const menu = structuredClone(society);
  for (const team of menu.teams) for (const bundle of team.bundles ?? []) {
    const items = (bundle.params as { menu?: unknown[] } | undefined)?.menu;
    if (team.id === plan.place && Array.isArray(items)) items.reverse();
  }
  const staff = [...placeStaff(society, plan.place)], paused = await pause(society, a, plan.at);
  const jobs: ArmJob[] = (["A", "control", "B"] as const).map((arm) => ({ trial: 0, arm, input: a, staff, roads: [], sales: branchSalesSpec(arm === "B" ? menu : society), money: paused.money }));
  const result = await run(jobs, plan, paused);
  const { a: armA, b: armB } = result.trials[0]!.sales!;
  if (evidence) writeFileSync(evidence + "/cafe-menu-isolation.json", JSON.stringify({ plan, a: armA, b: armB }, null, 2));
  assert.equal(result.control.sameSales, true);
  const pair = armA.payments.find((p) => armB.payments.some((q) => q.id === p.id && q.tick === p.tick && q.buyer === p.buyer && q.item !== p.item));
  assert.ok(pair, "one id, tick and buyer settle different items in A and B");
  assert.ok(armA.payments.every((p) => !armB.payments.includes(p)), "no payment object is shared");
});

test("an empty window is a measured zero, apart from Banking missing; a shared world and a stale opening are caught", { timeout: 300_000 }, async () => {
  const society = cafe();
  const a = prepareSession(society).input!, staff = [...placeStaff(society, "brewed-awakening")];
  const jobsOf = (paused: Paused, plan: BranchPlan) => armJobs({ a, b: a, roads: [], staffA: staff, staffB: staff, salesA: branchSalesSpec(society), salesB: branchSalesSpec(society), money: paused.money }, plan);
  // The first two ticks after opening: the doors are open and nobody has reached the counter yet.
  const night: BranchPlan = { place: "brewed-awakening", at: 1, window: 2, trials: 1, change: { kind: "staff", person: "dev-hayes", place: "brewed-awakening", start: "07:05", end: "08:00" } };
  const early = await pause(society, a, night.at);
  const sales = (await run(jobsOf(early, night), night, early)).trials[0]!.sales!;
  assert.deepEqual(sales.comparison.place, { a: { count: 0, sum: 0, buyers: 0 }, b: { count: 0, sum: 0, buyers: 0 } });
  assert.equal(sales.a.banking, true, "zero sales with Banking on");
  const bare = structuredClone(society);
  removeBanking(bare);
  const off = armSales(specOf(bare), night.at, night.at + night.window, { ...early.money, banking: false, accounts: {} });
  assert.equal(off.result().banking, false, "Banking missing is not zero sales");

  // Negative control: one world follows A and then B, so B starts from A's end. The clock going back is reported.
  const plan: BranchPlan = { ...night, at: tickAt(a, 7 * 60 + 30), window: 360 };
  const paused = await pause(society, a, plan.at);
  const shared = armSales(specOf(society), plan.at, plan.at + plan.window, paused.money);
  for (const job of armJobs({ a, b: a, roads: [], staffA: staff, staffB: staff }, plan).filter((job) => job.arm !== "control"))
    runArm(await freshEngine(), job.input, plan, job.staff, job.roads, () => undefined, (step) => shared.observe(step));
  const own = await run(jobsOf(paused, plan), plan, paused);
  const faults = compareSales(own.trials[0]!.sales!.a, shared.result(), plan.place).faults;
  assert.ok(shared.result().sessions > 0 && faults.some((f) => /clock went back/.test(f)), "a shared world is caught: " + faults.join(" "));
  // A snapshot of the run from another tick is no opening for this moment.
  const stale = armSales(specOf(society), plan.at, plan.at + 2, { ...paused.money, tick: plan.at - 1 });
  assert.match(stale.result().problems.join(" "), /money is from tick/);
});
