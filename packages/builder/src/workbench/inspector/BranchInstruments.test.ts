import assert from "node:assert/strict";
import { test } from "vitest";
import type { SpreadArm } from "../shared/index.ts";
import { spreadText } from "./BranchInstruments.tsx";

const arm = (channels: ("tv" | "chat")[]): SpreadArm => ({ id: "a", coverage: "measured", view: { rows: channels.map((channel, i) => ({ id: "m" + i, channel, tracked: 2, exposed: [{ person: "dev" }] })) } } as Partial<SpreadArm> as SpreadArm);

test("a chat message says it reached phones, a TV bulletin homes, and a mix neither", () => {
  assert.equal(spreadText(arm(["chat"])), "1 bulletin · 1 of 2 reached by phone · reposts not measured");
  assert.equal(spreadText(arm(["tv"])), "1 bulletin · 1 of 2 reached at home · reposts not measured");
  assert.equal(spreadText(arm(["tv", "chat"])), "2 bulletins · 2 of 4 reached · reposts not measured");
  assert.equal(spreadText({ id: "b", coverage: "empty" }), "No bulletin (measured)");
});
