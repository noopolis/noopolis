// The longest what if branch, a market that closes early in Amsterdam, in a file of its own so CI can run it beside
// the others in whatif-branch.test.ts.
import assert from "node:assert/strict";
import { test } from "vitest";
import { startingCivics, validateSociety, type RuleText } from "@noopolis/model";
import { amsterdamSociety } from "../cities/index.ts";
import { prepareSession } from "../live/index.ts";
import type { BranchPlan } from "../live/branch-plan.ts";
import { branch, tickAt } from "./whatif-test-support.ts";

// Arm B runs on arm A's world, so the closure changes nothing before it is enacted: the crowd's day is the same up to
// 11:10 to the coordinate, and only then do the market's entries part. (A separate compile pruned another network and
// split the arms from the first tick, which looked like the crowd seeing the closure coming.)
test("a market told at 11:10 to close at 11:30 in Amsterdam: the same morning, then fewer entries", { timeout: 900_000 }, async () => {
  const city = validateSociety(amsterdamSociety()), society = city.civics ? city : { ...city, civics: startingCivics(city) };
  const input = prepareSession(society).input!;
  const rule: RuleText = { id: "market-closes-early", title: "Market closes early", attributes: [], deontic: "must-not", aim: "enter Kalverstraat Market",
    conditions: "from 11:30 to 18:00", orElse: "", effect: { kind: "closed", place: "kalverstraat-market", days: [], from: "11:30", to: "18:00" } };
  const plan: BranchPlan = { place: "kalverstraat-market", at: tickAt(input, 11 * 60 + 10), window: Math.round(120 / input.minutesPerTick!), trials: 1,
    change: { kind: "rule", rule } };
  const result = await branch(society, plan);
  const { comparison } = result.trials[0]!;
  assert.equal(result.control.identical, true, "the control arm repeats arm A tick for tick");
  assert.equal(comparison.sameHistory, true, "the whole morning repeats in B");
  assert.ok(comparison.first && comparison.first.tick >= plan.at, "the arms part at or after the moment");
  assert.ok(comparison.a.entries > 0 && comparison.b.entries < comparison.a.entries, "fewer people enter the closed market: " + comparison.a.entries + " vs " + comparison.b.entries);
});
