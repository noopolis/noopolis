import assert from "node:assert/strict";
import { test } from "vitest";
import { commandCoverage, coverageLine } from "./command-coverage.ts";

const call = { purpose: "body", agent: "actor-one", tick: 5 };
const request = { name: "hand", arguments: { to: "actor-two", item: "private-item" } };
const record = { kind: "verb", verb: "hand", agent: call.agent, tick: call.tick };

test("match multiplicity and include refused commands, without storing arguments in the result", () => {
  const c = commandCoverage();
  c.observe({ ...call, calls: [request, request] });
  c.observe({ ...call, calls: [request] });
  c.record({ ...record, ok: true });
  c.record({ ...record, ok: false });
  c.finishTick();
  c.finishTick();
  assert.deepEqual(c.counts, { requested: 3, matched: 2, recorded: 2, withoutRecord: 1, withoutRequest: 0, blankArgument: 0, unidentified: 0 });
  assert.doesNotMatch(coverageLine(c.counts), /actor|private|hand/);
});

test("an attempt by another person, at another tick, or with another verb cannot clear a request", () => {
  const c = commandCoverage();
  c.observe({ ...call, calls: [request] });
  c.record({ ...record, agent: "actor-two" });
  c.record({ ...record, tick: 6 });
  c.record({ ...record, verb: "take" });
  c.finishTick();
  c.record(record);
  c.finishTick();
  assert.deepEqual(c.counts, { requested: 1, matched: 0, recorded: 4, withoutRecord: 1, withoutRequest: 4, blankArgument: 0, unidentified: 0 });
});

test("count a blank argument once per request and isolate missing identifiers on either side", () => {
  const c = commandCoverage();
  c.observe({ ...call, calls: [request], purpose: "deliberation" });
  c.observe({ ...call, calls: [], reply: "closing text" });
  c.observe(call);
  c.record({ ...record, kind: "decided" });
  c.observe({ ...call, calls: [null, {}, { name: " " }, { name: "say", arguments: { text: "\n", to: "" } }] });
  c.observe({ ...call, tick: -1, calls: [request] });
  c.record({ ...record, agent: undefined });
  c.record({ ...record, tick: "5" });
  c.finishTick();
  assert.deepEqual(c.counts, { requested: 5, recorded: 2, matched: 0, withoutRecord: 1, withoutRequest: 0, blankArgument: 1, unidentified: 6 });
});
