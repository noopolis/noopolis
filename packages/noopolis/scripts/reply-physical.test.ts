import { expect, it } from "vitest";
import { buildBehaviorTrace } from "@noopolis/model";
import { physicalHistory, physicalLines } from "./reply-physical.ts";

const event = (tick: number, kind: string, data: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "p", place: "flat", ...data });
const history = (rows: Record<string, unknown>[], before = 151) =>
  physicalHistory(buildBehaviorTrace({ worldEvents: [event(0, "arrive"), ...rows],
    simSecondsPerTick: 1, durationSec: 200 }), "p", before);

it("only reports the next speaker's earlier observable actions, keeping names behind a closed door private", () => {
  const rows = history([
    event(30, "pick", { item: "old" }), event(31, "pick", { item: "tomatoes" }),
    event(43, "pick", { agent: "q", item: "unseen" }),
    event(44, "phone", { text: "private text" }), event(50, "say", { text: "answer" }),
    event(55, "verb", { verb: "go", ok: false, result: "The bathroom door is shut \u2014 Secret Name is inside." }),
    event(56, "verb", { verb: "go", ok: false, result: "Private feedback." }),
    event(62, "spot", { spot: "kitchen" }), event(70, "wake", { text: "private prompts" }),
    event(151, "pick", { item: "same tick" }), event(152, "pick", { item: "future" }),
  ]);
  expect(physicalLines("p", rows)).toEqual([
    "120s before the prompt, p put tomatoes into a shopping basket.",
    "96s before the prompt, p found the bathroom door shut.",
    "89s before the prompt, p moved to kitchen.",
  ]);
  expect(history([], 5)).toEqual([]);
});

it("keeps the last five actions in order even if an item is returned at the same clock time", () => {
  const rows = history([event(130, "pick", { item: "apples" }), event(131, "pick", { item: "bread" }),
    event(132, "pick", { item: "milk" }), event(132, "return-item", { item: "milk" }),
    event(133, "abandon-basket"), event(134, "spot", { spot: "exit" })]);
  expect(rows.map(r => r.fact)).toEqual(["put bread into a shopping basket", "put milk into a shopping basket",
    "returned milk from the basket", "left the shopping basket", "moved to exit"]);
});
