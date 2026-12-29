// What if branches on real registry designs, each run on the simulation engine: a café owner adds a worker, an
// analyst sends Almagro home for lunch hours, a care post closes early in Amsterdam. Each proves the control arm repeats
// arm A tick for tick, that both arms held the same history up to the moment, and that the counted outcomes differ only
// as the one changed input makes them.
import assert from "node:assert/strict";
import { test } from "vitest";
import { startingCivics, validateSociety, type RuleText } from "@noopolis/model";
import { registryWorld } from "../catalog/index.ts";
import { amsterdamSociety } from "../cities/index.ts";
import { prepareSession } from "../live/index.ts";
import { branchDesign, type BranchPlan } from "../live/branch-plan.ts";
import { branch, tickAt } from "./whatif-test-support.ts";

test("a café owner adds Dev to the 12:30 shift: same morning, three on shift after", { timeout: 300_000 }, async () => {
  const society = registryWorld("society/scene-brewed-awakening");
  const input = prepareSession(society).input!;
  const plan: BranchPlan = { place: "brewed-awakening", at: tickAt(input, 12 * 60 + 30), window: Math.round(60 / input.minutesPerTick!), trials: 1,
    change: { kind: "staff", person: "dev-hayes", place: "brewed-awakening", start: "12:35", end: "15:30" } };
  const result = await branch(society, plan, ["dev-hayes"]);
  const { comparison } = result.trials[0]!;
  assert.deepEqual(result.control, { identical: true, ticks: plan.at + plan.window }, "the control arm repeats arm A tick for tick");
  assert.equal(comparison.sameHistory, true, "both arms hold the same morning");
  assert.ok(comparison.first && comparison.first.tick >= plan.at, "the arms part at or after the moment");
  assert.ok(comparison.first.onlyB.some((line) => line.includes("presence.left dev-hayes")), "and Dev setting off is what differs first");
  assert.deepEqual(comparison.a.staffing.at(-1)?.staff, ["crema-12", "max-blackwood"]);
  assert.deepEqual(comparison.b.staffing.at(-1)?.staff, ["crema-12", "dev-hayes", "max-blackwood"]);
  assert.ok(comparison.b.staffMinutes > comparison.a.staffMinutes);
  assert.deepEqual(comparison.changed, [], "no customer's visit changed");
});

const stayHome: RuleText = { id: "lunch-at-home", title: "Lunch at home", attributes: [], deontic: "must", aim: "stay home over lunch",
  conditions: "between 12:45 and 14:00", orElse: "", effect: { kind: "home", from: "12:45", to: "14:00" } };

test("a rule needs a rulebook: a city with no government has none to change", () => {
  const city = registryWorld("society/buenos-aires-almagro");
  assert.equal(city.civics, undefined);
  assert.throws(() => branchDesign(city, { kind: "rule", rule: stayHome }, 750), /no government/);
});

// A rule gives people time to comply: they set off home before it starts. Enacted at 12:30 for 12:45, every move it
// causes falls after the moment.
test("an analyst sends Almagro home over lunch, enacted at 12:30: trips settle differently, the morning stays the same", { timeout: 600_000 }, async () => {
  // The analyst first sets up Almagro's government, as the app's Government section does; both arms keep it.
  const city = registryWorld("society/buenos-aires-almagro"), society = { ...city, civics: startingCivics(city) };
  const input = prepareSession(society).input!;
  const plan: BranchPlan = { place: "la-sud-america", at: tickAt(input, 12 * 60 + 30), window: Math.round(120 / input.minutesPerTick!), trials: 2,
    change: { kind: "rule", rule: stayHome } };
  const result = await branch(society, plan);
  assert.equal(result.control.identical, true, "the control arm repeats arm A tick for tick");
  for (const { comparison } of result.trials) {
    assert.equal(comparison.sameHistory, true, "the morning before the rule is the same in both arms");
    assert.ok(comparison.first && comparison.first.tick >= plan.at, "the arms part at or after the moment");
    assert.notDeepEqual(comparison.a.cityGoals, comparison.b.cityGoals, "trips across the city settle differently");
  }
  assert.notEqual(result.trials[0]!.seed, result.trials[1]!.seed, "each trial runs both arms on a seed of its own");
});

// A rule that empties someone's day after the moment leaves their opening as it was: each resident's opening wake comes
// from their day before the rules and their own id, so Anneke's early closure moves no one's wake before 07:00.
test("Anneke's care post closes at 07:15 on a 06:45 morning: both arms hold the same opening to the coordinate", { timeout: 900_000 }, async () => {
  const city = validateSociety(amsterdamSociety()), governed = city.civics ? city : { ...city, civics: startingCivics(city) };
  const society = { ...governed, liveSession: { ...governed.liveSession, startMinute: 6 * 60 + 45 } };
  const rule: RuleText = { id: "what-if-closed", title: "Warmoesstraat Care Post closes", attributes: [], deontic: "must-not", aim: "enter Warmoesstraat Care Post",
    conditions: "from 07:15 to 09:00", orElse: "", effect: { kind: "closed", place: "warmoesstraat-care", days: [], from: "07:15", to: "09:00" } };
  const input = prepareSession(society).input!;
  const plan: BranchPlan = { place: "warmoesstraat-care", at: tickAt(input, 7 * 60), window: 20, trials: 1, change: { kind: "rule", rule } };
  const result = await branch(society, plan);
  const { comparison } = result.trials[0]!;
  assert.equal(plan.at, 60);
  assert.equal(comparison.divergedBefore, undefined, "no tick before the moment differs in frames or events");
  assert.equal(comparison.sameHistory, true);
  assert.equal(result.control.identical, true);
});
