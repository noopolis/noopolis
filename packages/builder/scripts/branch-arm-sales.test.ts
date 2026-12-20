// Money in What if arms on the real Brewed Awakening design, with Banking as the app installs it: each arm settles its
// own sales and wages on a world of its own, opened from the arm's design at tick 0. Proves matched openings, the same
// sales before the moment, a control arm that settles exactly what arm A does, payment ids that repeat across arms
// without mixing, an empty window measured as zero apart from Banking missing, and that a world shared between arms
// (the carryover this design rules out) is caught.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { bankingInstalled, CASH, removeBanking, startingCivics, validateSociety, type RuleText, type Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { armJobs, branchDesign, branchResult, compareSales, engineModule, momentMinute, placeStaff, prepareSession, runArm,
  type ArmJob, type BranchEngine, type BranchPlan, type BranchResult, type SessionInput } from "../src/simulation/live/index.ts";
import { branchSalesSpec } from "../src/workbench/shared/index.ts";
import { armSales, type ArmSalesSpec } from "./branch-arm-sales.ts";

const evidence = process.env["NOOPOLIS_WHATIF_MONEY"];
let loaded = 0;
const freshEngine = (): Promise<BranchEngine> =>
  import("data:text/javascript;base64," + Buffer.from(engineModule() + "\n// money arm " + loaded++).toString("base64")) as Promise<BranchEngine>;
const tickAt = (input: SessionInput, clock: number): number => Math.round((clock - (input.settings.startMinute ?? 0)) / (input.minutesPerTick ?? 1 / 60));
const cafe = (): Society => validateSociety(registryDocument("society/scene-brewed-awakening"));

/** Runs every arm on its own engine and its own money world, as the arm worker does. */
async function run(jobs: ArmJob[], plan: BranchPlan): Promise<BranchResult> {
  const traces = [];
  for (const job of jobs) {
    const money = armSales(job.sales as ArmSalesSpec, plan.at, plan.at + plan.window);
    const trace = runArm(await freshEngine(), job.input, plan, job.staff, job.roads, () => undefined, (step) => money.observe(step));
    traces.push({ ...trace, sales: money.result() });
  }
  return branchResult(plan, jobs, traces, 0);
}

function setup(society: Society, from: number, minutes: number) {
  const a = prepareSession(society).input!;
  const plan: BranchPlan = { place: "brewed-awakening", at: tickAt(a, from), window: Math.round(minutes / a.minutesPerTick!), trials: 1,
    change: { kind: "staff", person: "dev-hayes", place: "brewed-awakening", start: "12:35", end: "15:30" } };
  return { a, plan, staff: [...placeStaff(society, plan.place)] };
}

test("an extra worker at the café: matched openings and morning sales, control settles as A, B's sales and wages by arm", { timeout: 300_000 }, async () => {
  const society = cafe();
  assert.ok(bankingInstalled(society), "the app's café runs Banking");
  const { a, plan, staff } = setup(society, 12 * 60 + 30, 60);
  const until = momentMinute(a.settings.startMinute ?? 0, a.minutesPerTick!, plan.at);
  const design = branchDesign(society, plan.change, until);
  const b = prepareSession(design).input!;
  const jobs = armJobs({ a, b, roads: [], staffA: staff, staffB: [...staff, "dev-hayes"], salesA: branchSalesSpec(society), salesB: branchSalesSpec(society, design) }, plan);
  const result = await run(jobs, plan);
  const trial = result.trials[0]!, sales = trial.sales!;
  if (evidence) writeFileSync(evidence + "/cafe-extra-worker.json", JSON.stringify({ plan, control: result.control, comparison: sales.comparison, a: sales.a, b: sales.b }, null, 2));
  assert.equal(result.control.identical, true);
  assert.equal(result.control.sameSales, true, "the control arm settles exactly what arm A settles");
  assert.deepEqual(sales.comparison.faults, []);
  assert.equal(sales.a.banking, true);
  assert.ok(sales.a.before.length > 0, "the morning has sales to match: " + sales.a.before.length);
  assert.ok(sales.a.before.every((p) => p.tick < plan.at) && sales.a.payments.every((p) => p.tick >= plan.at), "the window holds no sale from before the moment");
  assert.ok(!sales.b.payments.some((p) => p.buyer === "dev-hayes" && p.place === plan.place), "Dev works the counter in B, so never buys there");
});

/** The café with a government in both arms; B shuts it from 07:20 to 09:30, the moment is 07:05, the window 150 minutes. */
async function closure(design: (society: Society) => Society = (society) => society) {
  const base = design(cafe()), society = base.civics ? base : { ...base, civics: startingCivics(base) };
  const a = prepareSession(society).input!;
  const plan: BranchPlan = { place: "brewed-awakening", at: tickAt(a, 7 * 60 + 5), window: Math.round(150 / a.minutesPerTick!), trials: 1,
    change: { kind: "rule", rule: shut } };
  const until = momentMinute(a.settings.startMinute ?? 0, a.minutesPerTick!, plan.at);
  const changed = branchDesign(society, plan.change, until);
  const staff = [...placeStaff(society, plan.place)];
  const jobs = armJobs({ a, b: prepareSession(changed).input!, roads: [], staffA: staff, staffB: staff, salesA: branchSalesSpec(society), salesB: branchSalesSpec(society, changed) }, plan);
  const result = await run(jobs, plan);
  return { plan, result, trial: result.trials[0]!, sales: result.trials[0]!.sales! };
}

test("the café closes during its busy morning: sales differ by arm and reconcile to payments, tills, service and trips", { timeout: 300_000 }, async () => {
  // The baseline sells at 07:11 and 08:38: the window from 07:05 holds both, and B shuts the doors from 07:20 to 09:30.
  const { plan, result, trial, sales } = await closure(), c = trial.comparison;
  if (evidence) writeFileSync(evidence + "/cafe-closure.json", JSON.stringify({ plan, control: result.control, sameHistory: c.sameHistory, sameEvents: c.sameEvents,
    divergedBefore: c.divergedBefore, coverage: c.coverage, summary: { a: { ...c.a, series: undefined }, b: { ...c.b, series: undefined } }, money: sales.comparison, a: sales.a, b: sales.b }, null, 2));
  assert.equal(result.control.identical, true);
  assert.equal(result.control.sameSales, true, "the control settles exactly what A settles");
  assert.equal(c.coverage.complete, true);
  // The closure renumbers the compiled routes, which shifts walkers by millimetres before the moment; what happened and
  // where everyone was still match tick for tick, and so do the sales before it.
  assert.equal(c.sameEvents, true, "same events and places up to the moment");
  assert.equal(sales.comparison.sameBefore, true);
  assert.deepEqual(sales.comparison.faults, [], "openings, earlier sales, replay and tills all reconcile");
  for (const arm of [sales.a, sales.b]) {
    const till = arm.tills.find((t) => t.till === "place:" + plan.place)!;
    assert.equal(till.taken, arm.payments.filter((p) => p.place === plan.place).reduce((sum, p) => sum + p.amount, 0), "the till took exactly its payments");
    assert.equal(till.end - till.start, till.taken - till.paid);
  }
  assert.ok(sales.a.payments.length > 0, "the baseline sells in this window");
  assert.notEqual(sales.comparison.place.b.sum, sales.comparison.place.a.sum, "closing the doors changes what the till takes");
  // Each sale is a served visit; the counter serves a body on rules on the tick it arrives, so each wait is 0 minutes.
  const { service } = sales.comparison;
  assert.equal(service.a.served, sales.comparison.place.a.count);
  assert.equal(service.b.served, sales.comparison.place.b.count);
});

test("one served visit and one outstanding: a regular who cannot pay stays unserved, counted against every visit", { timeout: 300_000 }, async () => {
  // Both arms: Dev opens with 1 on his account, no credit and no cash, short of a 3 espresso. Only B's closure differs.
  const broke = (society: Society): Society => ({ ...society, people: society.people.map((p) => (p.id === "dev-hayes"
    ? { ...p, bank: { balance: 1, creditLimit: 0 }, items: (p.items ?? []).filter((item) => item.label !== CASH) } : p)) });
  const { sales } = await closure(broke), { service } = sales.comparison;
  if (evidence) writeFileSync(evidence + "/cafe-outstanding.json", JSON.stringify({ service, a: sales.a.visits, b: sales.b.visits, payments: { a: sales.a.payments, b: sales.b.payments } }, null, 2));
  assert.deepEqual(sales.comparison.faults, []);
  assert.equal(service.a.visits, 2, "Gus and Dev both come in arm A");
  assert.equal(service.a.served, 1, "Gus is served");
  assert.equal(service.a.leftUnserved + service.a.waiting, 1, "Dev is not");
  assert.ok(!sales.a.payments.some((p) => p.buyer === "dev-hayes"), "and no payment is invented for him");
});

const shut: RuleText = { id: "what-if-closed", title: "Brewed Awakening closes", attributes: [], deontic: "must-not", aim: "enter Brewed Awakening",
  conditions: "from 07:20 to 09:30", orElse: "", effect: { kind: "closed", place: "brewed-awakening", days: [], from: "07:20", to: "09:30" } };

test("ids repeat across arms without mixing: the same buyer at the same tick buys something else in B", { timeout: 300_000 }, async () => {
  const society = cafe();
  const { a, plan, staff } = setup(society, 9 * 60, 120);
  // Arm B changes only the counter's menu order, a money input the engine never reads, so the arms walk alike.
  const menu = structuredClone(society);
  for (const team of menu.teams) for (const bundle of team.bundles ?? []) {
    const items = (bundle.params as { menu?: unknown[] } | undefined)?.menu;
    if (team.id === plan.place && Array.isArray(items)) items.reverse();
  }
  const jobs: ArmJob[] = [
    { trial: 0, arm: "A", input: a, staff, roads: [], sales: branchSalesSpec(society) },
    { trial: 0, arm: "control", input: a, staff, roads: [], sales: branchSalesSpec(society) },
    { trial: 0, arm: "B", input: a, staff, roads: [], sales: branchSalesSpec(menu) },
  ];
  const result = await run(jobs, plan);
  const { a: armA, b: armB } = result.trials[0]!.sales!;
  if (evidence) writeFileSync(evidence + "/cafe-menu-isolation.json", JSON.stringify({ plan, a: armA, b: armB }, null, 2));
  assert.equal(result.control.sameSales, true);
  const all = (arm: typeof armA) => [...arm.before, ...arm.payments];
  const pair = all(armA).find((p) => all(armB).some((q) => q.id === p.id && q.tick === p.tick && q.buyer === p.buyer && q.item !== p.item));
  assert.ok(pair, "one id, tick and buyer settle different items in A and B");
  assert.ok(all(armA).every((p) => !all(armB).includes(p)), "no payment object is shared");
});

test("an empty window is a measured zero, apart from Banking missing; a world shared by two arms is caught", { timeout: 300_000 }, async () => {
  const society = cafe();
  const { a, plan, staff } = setup(society, 7 * 60 + 30, 30);
  // The first two ticks after opening: the doors are open and nobody has reached the counter yet.
  const night: BranchPlan = { ...plan, at: 1, window: 2 };
  const result = await run(armJobs({ a, b: a, roads: [], staffA: staff, staffB: staff, salesA: branchSalesSpec(society), salesB: branchSalesSpec(society) }, night), night);
  const sales = result.trials[0]!.sales!;
  assert.deepEqual(sales.comparison.place, { a: { count: 0, sum: 0, buyers: 0 }, b: { count: 0, sum: 0, buyers: 0 } });
  assert.equal(sales.a.banking, true, "zero sales with Banking on");
  const bare = structuredClone(society);
  removeBanking(bare);
  const off = armSales(branchSalesSpec(bare) as ArmSalesSpec, night.at, night.at + night.window);
  assert.equal(off.result().banking, false, "Banking missing is not zero sales");

  // Negative control: one world follows A and then B, so B starts from A's end. The clock going back and the carried
  // receipts are both reported.
  const shared = armSales(branchSalesSpec(society) as ArmSalesSpec, plan.at, plan.at + plan.window);
  for (const job of armJobs({ a, b: a, roads: [], staffA: staff, staffB: staff }, plan).filter((job) => job.arm !== "control"))
    runArm(await freshEngine(), job.input, plan, job.staff, job.roads, () => undefined, (step) => shared.observe(step));
  const carried = shared.result();
  const faults = compareSales(sales.a, carried, plan.place).faults;
  assert.ok(carried.sessions > 0 && faults.some((f) => /clock went back/.test(f)), "a shared world is caught: " + faults.join(" "));
});
