import assert from "node:assert/strict";
import { test } from "vitest";
import type { SpreadArm } from "../shared/index.ts";
import { spreadText } from "./BranchInstruments.tsx";

const arm = (channels: ("tv" | "chat")[], people = ["dev"]): SpreadArm => ({ id: "a", coverage: "measured",
  view: { rows: channels.map((channel, i) => ({ id: "m" + i, channel, tracked: 2, exposed: people.map((person) => ({ person })) })) } } as Partial<SpreadArm> as SpreadArm);

test("a chat message says it reached phones, a TV bulletin homes, and a mix neither", () => {
  assert.equal(spreadText(arm(["chat"])), "1 bulletin · 1 of 2 people reached by phone · reposts not measured");
  assert.equal(spreadText(arm(["tv"])), "1 bulletin · 1 of 2 people reached at home · reposts not measured");
  assert.equal(spreadText(arm(["tv", "chat"])), "2 bulletins · 1 person reached, each counted once · receipts per bulletin: 1 of 2, 1 of 2 · reposts not measured");
  assert.equal(spreadText({ id: "b", coverage: "empty" }), "No bulletin (measured)");
});

test("two people who each got two messages are two people, with each message's own receipts", () => {
  // The 29c4db2d2 hold: Dev and Max each received both chat messages; that is not 4 of 4 people.
  const text = spreadText(arm(["chat", "chat"], ["dev", "max"]));
  assert.equal(text, "2 bulletins · 2 people reached by phone, each counted once · receipts per bulletin: 2 of 2, 2 of 2 · reposts not measured");
  assert.doesNotMatch(text, /4 of 4/);
});
