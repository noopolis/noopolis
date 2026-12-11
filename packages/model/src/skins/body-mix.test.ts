import { test } from "vitest";
import assert from "node:assert/strict";
import { bodyLook, bodyLooksSchema, familyLooks, type BodyLookId } from "./body-looks.ts";
import { bodyLookResolver, bodyMixLabel, bodyMixShares } from "./body-mix.ts";
import { societySchema } from "../project/schema.ts";

const everyday = bodyLooksSchema.parse({ mix: [{ look: "people", share: .7 }, { look: "dogs", share: .2 }, { look: "robots", share: .1 }] });
const familyOf = (look: BodyLookId): string => bodyLook(look).family;
const crowd = Array.from({ length: 20000 }, (_, i) => "crowd." + (i % 97) + "." + i);

function tally(of: (id: string) => BodyLookId, ids: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of ids) counts[familyOf(of(id))] = (counts[familyOf(of(id))] ?? 0) + 1;
  return counts;
}

test("a mix gives a crowd the declared shares, the same for the same seed", () => {
  const world = { id: "amsterdam", people: [], bodyLooks: everyday };
  const of = bodyLookResolver(world)!;
  const counts = tally(of, crowd);
  for (const [family, share] of [["people", .7], ["dogs", .2], ["robots", .1]] as const)
    assert.ok(Math.abs((counts[family] ?? 0) / crowd.length - share) < .01, family + " " + counts[family]);
  assert.deepEqual(crowd.map(bodyLookResolver(world)!), crowd.map(of));
  // A family spreads over its weighted looks. The fixed counter robot is an explicit choice.
  const robots = new Set(crowd.map(of).filter((look) => familyOf(look) === "robots"));
  assert.deepEqual([...robots].sort(), familyLooks("robots").filter(look => (bodyLook(look).weight ?? 1) > 0).sort());
  assert.equal(robots.has("counter-bot"), false);
  const counter = bodyLookResolver({ ...world, bodyLooks: { mix: [{ look: "counter-bot", share: 1 }] } });
  assert.equal(counter?.("barista"), "counter-bot");
  // Another seed dresses the same ids differently, with the same shares.
  const other = bodyLookResolver({ ...world, id: "paris" })!;
  assert.notDeepEqual(crowd.slice(0, 200).map(other), crowd.slice(0, 200).map(of));
});

test("named people split exactly by the shares and keep a look of their own", () => {
  const people = Array.from({ length: 30 }, (_, i) => ({ id: "p" + i }));
  const of = bodyLookResolver({ id: "berlin", people, bodyLooks: everyday })!;
  assert.deepEqual(tally(of, people.map((p) => p.id)), { people: 21, dogs: 6, robots: 3 });
  const own = bodyLookResolver({ id: "berlin", people: [...people, { id: "rex", bodyLook: "robot-dog" as const }], bodyLooks: everyday })!;
  assert.equal(own("rex"), "robot-dog");
  assert.deepEqual(tally(own, people.map((p) => p.id)), { people: 21, dogs: 6, robots: 3 });
});

test("a world without a mix keeps its robots, and the order shares are written in changes nothing", () => {
  assert.equal(bodyLookResolver({ id: "w", people: [{ id: "a" }] }), undefined);
  assert.equal(bodyLookResolver({ id: "w", people: [], bodyLooks: { mix: [{ look: "robot", share: 1 }] } }), undefined);
  assert.equal(bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "cat" }] })!("a"), "cat");
  assert.equal(bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "cat" }] })!("crowd.1"), "robot");
  const reversed = { mix: [...everyday.mix].reverse() };
  assert.deepEqual(bodyMixShares(reversed.mix), bodyMixShares(everyday.mix));
  assert.equal(bodyMixLabel(everyday.mix), "70% People, 20% Dogs, 10% Robots");
  assert.equal(bodyMixLabel(undefined), "All robots");
});

test("a project stores its mix and a person's look, and rejects unknown looks", () => {
  const base = { id: "s", name: "S", description: "", teams: [], relations: [] };
  const person = { id: "a", name: "A", role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [], bodyLook: "duck" };
  assert.equal(societySchema.parse({ ...base, people: [person], bodyLooks: everyday }).people[0]?.bodyLook, "duck");
  assert.throws(() => societySchema.parse({ ...base, people: [{ ...person, bodyLook: "dragon" }] }));
  assert.throws(() => bodyLooksSchema.parse({ mix: [{ look: "unicorns", share: 1 }] }));
});
