import { expect, test } from "vitest";
import { decisionOffers, listedChoices } from "./decision-offers.ts";

const variant = (verb: string, field: string, value: string) => ({ properties: {
  name: { enum: [verb] }, arguments: { properties: { [field]: { enum: [value] } } },
} });
const fridge = variant("use", "action", "check fridge"), move = variant("go", "to", "kitchen");
const see = { tick: 1, kind: "say", line: "x", agent: "a", place: "home", text: "I'll check the fridge later." };
const first = { index: 3, tick: 1, agent: "a", round: 1, request: 37, action: { name: "say", arguments: { text: see.text } },
  menu: listedChoices({ anyOf: [move, variant("use", "action", "make coffee")] }) };
const next = { ...first, index: 7, tick: 5, round: 3, action: { name: "go", arguments: { to: "kitchen" } } };

test("the first later choice excludes simultaneous requests, other people, and unrelated menu entries", () => {
  const other = { ...next, menu: listedChoices({ anyOf: [fridge] }), action: { name: "use", arguments: { action: "check fridge" } } };
  const r = decisionOffers([see], 2, 10, [first, { ...other, tick: 1 }, { ...other, agent: "b" }, next, { ...other, tick: 6 }], "kitchen");
  expect(r.rows).toEqual([{ command: 4, activity: "check fridge", when: "deferred", listed: false,
    next: { command: 8, afterSec: 8, listed: false, choseAction: false, routeListed: true, choseRoute: true } }]);
  const direct = decisionOffers([see], 2, 10, [first, other]);
  expect(direct).toMatchObject({ linked: 1, listed: 0, next: 1, nextListed: 1, nextChose: 1 });
  expect(direct.rows[0]?.next).not.toHaveProperty("routeListed");
  expect(JSON.stringify(direct)).not.toContain(see.text);
});

test("do not turn unmapped language or absent evidence into a declined opportunity", () => {
  const r = decisionOffers([see, { ...see, line: "y", tick: 2, text: "I'll sort out the weekend." }], 1, 4, [{ ...first, menu: null }]);
  expect(r).toMatchObject({ possiblePlans: 2, unmapped: 1, linked: 1, next: 0, rows: [{ listed: null, next: null }] });
  for (const choices of [[], [first, first], [{ ...first, action: { name: "say", arguments: { on: "phone" } } }]])
    expect(decisionOffers([see], 1, 4, choices)).toMatchObject({ unlinked: 1, linked: 0 });
  expect(decisionOffers([see, { ...see, tick: 2 }], 1, 4, [first]).linked).toBe(0);
});

test("a schema pattern, a public place name and a field with the wrong verb are not explicit use actions", () => {
  const schema = { anyOf: [variant("go", "action", "make coffee"), variant("read", "to", "kitchen"), {
    properties: { name: { enum: ["use"] }, arguments: { properties: { action: { pattern: "check fridge" } } } },
  }] };
  expect(listedChoices(schema)).toEqual({ actions: new Set(), destinations: new Set() });
  for (const malformed of [null, {}, { anyOf: [] }, { anyOf: [fridge, null] }, { anyOf: [move, { properties: {} }] }])
    expect(listedChoices(malformed)).toBeNull();
});
