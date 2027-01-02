import { expect, test } from "vitest";
import { listedChoices } from "./decision-offers.ts";
import { pickupOffers } from "./pickup-offers.ts";

const text = "I’ll grab the pencils and the book.";
const say = { agent: "a", tick: 1, kind: "say", line: "a-1", text };
const take = { tick: 3, kind: "take", agent: "a", item: "colored pencils" };
const variant = (item?: string) => ({ properties: { name: { enum: ["take"] },
  arguments: { properties: { item: item ? { enum: [item] } : { type: "string" } } } } });
const menu = (item?: string) => listedChoices({ anyOf: [variant(item)] });
const first = { agent: "a", tick: 1, index: 0, request: 15, round: 1, action: { name: "say", arguments: { text } }, menu: menu("old book") };
const later = (index: number, tick: number, item: string) => ({ ...first, index, tick, request: 15 + index, round: 1 + index,
  action: { name: "wait", arguments: {} }, menu: menu(item) });

test("follow a listed option until the first receipt, respecting the person and the order of actions at that tick", () => {
  const pickup = { ...later(4, 3, take.item), action: { name: "take", arguments: { item: take.item } } };
  const result = pickupOffers([say, take], 2, 161, [first, later(1, 1, "book"), { ...later(2, 2, "book"), agent: "b" },
    later(3, 2, "box"), pickup, later(5, 3, "pencils"), later(6, 151, "book"), later(7, 152, "book")]);
  expect(result).toMatchObject({ lines: 1, unlinked: 0, items: 2, listed: 1, nextListed: 0, everListed: 2,
    rows: [{ command: 1, ordinal: 1, listed: false, next: { command: 4, afterSec: 2, listed: false },
      later: 2, laterListed: 1, firstListed: { command: 5, afterSec: 4 }, pickupSec: 4, fullWindow: true },
    { command: 1, ordinal: 2, listed: true, next: { command: 4, afterSec: 2, listed: false },
      later: 4, laterListed: 1, firstListed: { command: 1, afterSec: 0 }, pickupSec: null }] });
  expect(JSON.stringify(result)).not.toMatch(/grab|pencils|book|colored/u);
});

test("capture the request that caused the pickup even when a different command preceded it in that second", () => {
  const pickup = { ...later(2, 3, take.item), action: { name: "take", arguments: { item: take.item } } };
  const decisions = [first, later(1, 3, "pencils"), pickup, later(3, 3, "pencils")];
  const verbs = decisions.map(c => ({ kind: "verb", tick: c.tick, agent: "a", verb: c.action.name, params: c.action.arguments }));
  const before = [say, ...verbs.slice(0, 2)];
  const r = pickupOffers([...before, take, ...verbs.slice(2)], 1, 5, decisions);
  expect(r.rows[0]).toMatchObject({ next: { command: 2 }, later: 2, laterListed: 2, pickupSec: 2 });
  expect(r.rows[1]).toMatchObject({ next: { command: 2 }, later: 3, laterListed: 0, pickupSec: null });
});

test("missing, open and closed menus stay distinct from no next request and a cut-off recording", () => {
  const result = pickupOffers([say], 1, 4, [{ ...first, menu: null }, { ...later(1, 2, "box"), menu: menu() }, later(2, 4, "pencils")]);
  expect(result.rows[0]).toMatchObject({ listed: null, next: { listed: null }, later: 1, unknown: 2, everListed: null, fullWindow: false });
  expect(pickupOffers([say], 1, 303, [first]).rows[0]).toMatchObject({ next: null, later: 0, everListed: false, fullWindow: true });
  expect(pickupOffers([say], 1, 301, [first]).rows[0]?.fullWindow).toBe(false);
  const both = listedChoices({ anyOf: [variant(), variant("colored pencils")] });
  expect(pickupOffers([say], 1, 3, [{ ...first, menu: both }]).rows.map(r => r.listed)).toEqual([true, null]);
});

test("ambiguous or mismatched speech cannot be attributed to an available menu", () => {
  for (const options of [[], [first, first], [{ ...first, action: { name: "say", arguments: { text: "other" } } }],
    [{ ...first, action: { name: "say", arguments: { text, on: "phone" } } }]])
    expect(pickupOffers([say], 2, 10, options)).toMatchObject({ lines: 1, items: 2, unlinked: 1, rows: [] });
  expect(pickupOffers([say, { ...say, line: "a-2" }], 2, 10, [first])).toMatchObject({ unlinked: 2, rows: [] });
});
