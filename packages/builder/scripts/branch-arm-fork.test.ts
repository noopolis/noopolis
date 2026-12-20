// What if arms forked on a tick where the paused run settled a sale, and a credit limit set at the moment: the run's
// receipt stays once as history, arm sales take ids the run has not used, and a limit reaches the arms it names.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { paymentId } from "@noopolis/model";
import { prepareSession, type LiveStep } from "../src/simulation/live/index.ts";
import { armSales, followRun } from "./branch-arm-sales.ts";
import { liveMoney } from "./branch-live-money.ts";
import { branch, brokeDev, cafe, evidence, freshEngine, governed, shut, specOf } from "./branch-arm-test-support.ts";

test("paused right after the first sale, an arm matches the run played on: buyer, till, receipt and the next ticks", { timeout: 120_000 }, async () => {
  const society = cafe(), spec = specOf(society), session = (await freshEngine()).createSession(prepareSession(society).input!);
  const live = followRun(spec), steps: LiveStep[] = [];
  let receipt;
  while (session.tick < 400 && !receipt) {
    const step = session.step();
    steps.push(step);
    live.settle(live.look(step));
    receipt = live.beat()[0];
  }
  assert.ok(receipt, "the café's first sale");
  const at = receipt.tick, agents = spec.agents.map((agent) => agent.id), money = liveMoney(live.world, agents, at, "run-live");
  const arm = armSales(spec, at, at + 3, money);
  for (const step of steps) arm.observe(step);
  const later: string[] = [];
  for (let i = 0; i < 2; i++) {
    const step = session.step();
    arm.observe(step);
    live.settle(live.look(step));
    later.push(...live.beat().map((p) => p.id));
  }
  const result = arm.result(), till = "place:" + receipt.place;
  assert.deepEqual(result.before.map((p) => p.id), [receipt.id], "the fork tick's receipt is history, once");
  assert.deepEqual(result.payments.map((p) => p.id), later, "the arm settles what the run played on settles, nothing again");
  assert.deepEqual(result.problems, []);
  assert.equal(result.opening[receipt.buyer], live.world.accounts.get(receipt.buyer)?.balance, "the buyer is charged once: " + receipt.buyerBalance);
  assert.equal(result.tills.find((t) => t.till === till)?.end, live.world.accounts.get(till)?.balance, "the till holds what the run's holds");
});

test("a fork on the very tick of Gus's receipt keeps it once as history, and arm sales take ids the run has not used", { timeout: 300_000 }, async () => {
  // Gus pays for his espresso at 07:11, tick 138: the paused run already holds that receipt when the arms open.
  const { plan, paused, result, sales } = await branch(governed(cafe()), 7 * 60 + 11.5, 150, { kind: "rule", rule: shut });
  assert.equal(plan.at, 138);
  const gus = paused.money.payments.find((p) => p.tick === plan.at && p.buyer === "gus-ledger");
  assert.ok(gus, "the run settled Gus's espresso on the moment's own tick");
  assert.equal(result.refused, undefined);
  assert.deepEqual(sales.comparison.faults, []);
  const taken = new Set(paused.money.payments.map((p) => p.id));
  for (const arm of [sales.a, sales.b]) {
    assert.deepEqual(arm.before.map((p) => p.id), [...taken], "the run's receipts, the moment's own included, are the arm's history");
    assert.ok(arm.payments.every((p) => p.tick > plan.at), "a new sale is one the arm settled after the moment");
    assert.ok(arm.payments.every((p) => !taken.has(p.id)), "no new sale reuses a receipt id the run holds: " + arm.payments.map((p) => p.id));
  }
  const dev = sales.a.payments.find((p) => p.buyer === "dev-hayes");
  assert.equal(dev?.id, paymentId(paused.money.next), "Dev's 08:38 sale takes the run's next id");
  assert.equal(sales.a.payments.filter((p) => p.buyer === "gus-ledger").length, 0, "Gus is not charged twice");
});

test("a credit limit set at the moment: Dev, broke, is served where his card has credit, in B alone or in both arms", { timeout: 400_000 }, async () => {
  const broke = brokeDev();
  const dev = (arm: { payments: { buyer: string; place: string; method: string }[] }) => arm.payments.filter((p) => p.buyer === "dev-hayes" && p.place === "brewed-awakening");
  const onlyB = await branch(broke, 7 * 60 + 5, 150, { kind: "credit", limit: 200 });
  const both = await branch(broke, 7 * 60 + 5, 150, { kind: "rule", rule: shut }, [], undefined, [{ kind: "credit", limit: 200 }]);
  if (evidence) writeFileSync(evidence + "/cafe-credit.json", JSON.stringify({ onlyB: { plan: onlyB.plan, money: onlyB.sales.comparison, a: dev(onlyB.sales.a), b: dev(onlyB.sales.b) },
    both: { plan: both.plan, money: both.sales.comparison, a: dev(both.sales.a), b: dev(both.sales.b) } }, null, 2));
  for (const { result, sales } of [onlyB, both]) {
    assert.equal(result.refused, undefined);
    assert.equal(result.moment, "same");
    assert.deepEqual(sales.comparison.faults, [], "openings, replay and tills reconcile with the new limit");
  }
  assert.equal(onlyB.trial.comparison.sameHistory, true, "a limit changes no one's walk before the moment");
  assert.deepEqual(dev(onlyB.sales.a), [], "arm A keeps the run's limit of 0, so Dev cannot pay");
  assert.ok(dev(onlyB.sales.b).length > 0 && dev(onlyB.sales.b).every((p) => p.method === "credit"), "arm B's limit of 200 lets Dev pay by credit card");
  assert.ok(Object.entries(onlyB.sales.b.opening).length > 0);
  assert.ok(dev(both.sales.a).length > 0, "a limit in both arms reaches arm A too");
  assert.deepEqual(dev(both.sales.b), [], "and in B the café is shut when he comes");
});

test("a credit limit that starts later reaches every account once, at its own tick, and only sales after it use it", { timeout: 400_000 }, async () => {
  // Dev comes in at 08:38 and stays. A limit an hour after a 07:05 moment (08:05) serves him on arrival; one two hours
  // after it (09:05) serves him only from 09:05, never before.
  const dev = (arm: { payments: { buyer: string; place: string; tick: number }[] }) => arm.payments.filter((p) => p.buyer === "dev-hayes" && p.place === "brewed-awakening");
  const soon = await branch(brokeDev(), 7 * 60 + 5, 150, { kind: "credit", limit: 200, after: 60 });
  const late = await branch(brokeDev(), 7 * 60 + 5, 150, { kind: "credit", limit: 200, after: 120 });
  if (evidence) writeFileSync(evidence + "/cafe-credit-later.json", JSON.stringify({ soon: { plan: soon.plan, limits: soon.sales.b.limits, dev: dev(soon.sales.b) },
    late: { plan: late.plan, limits: late.sales.b.limits, dev: dev(late.sales.b) } }, null, 2));
  for (const { result, sales, plan } of [soon, late]) {
    assert.equal(result.refused, undefined);
    assert.deepEqual(sales.comparison.faults, [], "the replay checks each sale against the limit in force then");
    assert.equal(sales.a.limits, undefined, "arm A sets no limit");
    assert.equal(sales.b.limits?.length, 1, "the limit is set once");
    assert.ok(sales.b.limits![0]!.tick > plan.at && sales.b.limits![0]!.accounts > 0);
  }
  assert.equal(soon.sales.b.limits![0]!.tick, soon.plan.at + Math.round(60 / soon.a.minutesPerTick!));
  assert.ok(dev(soon.sales.b).length === 1 && dev(soon.sales.b)[0]!.tick > soon.sales.b.limits![0]!.tick, "served by credit after the limit starts");
  const lateSale = dev(late.sales.b)[0];
  assert.ok(lateSale && lateSale.tick >= late.sales.b.limits![0]!.tick && lateSale.tick > dev(soon.sales.b)[0]!.tick, "served only once the later limit starts");
  assert.deepEqual(dev(late.sales.a), [], "arm A never serves him");
});
