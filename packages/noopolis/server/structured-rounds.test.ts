import assert from "node:assert/strict";
import { test } from "vitest";
import { structuredRounds } from "./structured-rounds.ts";

const command = (round: number, tick = 2, agent = "a") => ({ kind: "verb", verb: "read", tick, agent, round });
const end = { kind: "decided", tick: 2, agent: "a" };

test("allow a round for each decision ending, including a blank reply and a close at the same tick", () => {
  const events = [command(1), command(1, 2, "b"), end, { ...end, outcome: "empty" }, command(4),
    { ...command(5), ok: false }, command(2, 2, "b"), end, command(7, 150)];
  assert.deepEqual(structuredRounds(events), { commands: 6, checked: 6, unknown: 0, regressions: 0, extra: 0, gaps: [] });
});

test("locate extra rounds at the next command including at startup, within a decision and after a pause", () => {
  const events = [command(2), command(5), end, command(8, 301), command(9, 301), end];
  assert.deepEqual(structuredRounds(events), { commands: 4, checked: 4, unknown: 0, regressions: 0, extra: 4, gaps: [
    { agent: "a", tick: 2, expected: 1, observed: 2 }, { agent: "a", tick: 2, expected: 3, observed: 5 },
    { agent: "a", tick: 301, expected: 7, observed: 8 },
  ] });
});

test("break the comparison at missing or ambiguous evidence, and distinguish a reset from a gap", () => {
  const events = [command(1), command(0), end, command(9), { ...end, outcome: "error" }, command(18),
    { ...end, kind: "reconsider" }, command(33), command(33), command(34), command(2, -1, "b"), command(1, 5, "")];
  assert.deepEqual(structuredRounds(events), { commands: 9, checked: 3, unknown: 5, regressions: 1, extra: 0, gaps: [] });
});
