import { expect, it } from "vitest";
import { thingSignals } from "./society-thing-signal.ts";
import type { Left } from "./society-world-types.ts";

const item = (label: string) => ({ id: label, label, kind: "tool" as const, count: 1 });
const left: Left[] = [{ place: "home", spot: "table", item: item("book") }, { place: "home", item: item("phone") }, { place: "flat", spot: "doorway", item: item("cloth tote") }, { place: "bakery", pile: true, item: item("flour") }];
const home = { kind: "things", place: "home", things: [{ item: "book", spot: "table" }, { item: "phone" }] };

it("shows what lies at every place when a run opens", () => {
  expect(thingSignals("portable-stock", {}, () => left)).toEqual([home, { kind: "things", place: "flat", things: [{ item: "cloth tote", spot: "doorway" }] }]);
});

it("shows a place again when something there is left, taken or ready", () => {
  for (const kind of ["leave-item", "take", "ready"]) expect(thingSignals(kind, { agent: "ana", place: "home" }, () => left)).toEqual([home]);
  expect(thingSignals("take", { place: "home" }, () => [])).toEqual([{ kind: "things", place: "home", things: [] }]);
});

it("shows nothing for a thing from a hand or another record", () => {
  expect(thingSignals("take", { place: "home", from: "ben" }, () => left)).toEqual([]);
  expect(thingSignals("used", { place: "home" }, () => left)).toEqual([]);
});
