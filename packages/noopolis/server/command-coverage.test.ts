import assert from "node:assert/strict";
import { test } from "vitest";
import { commandCoverage, coverageLine } from "./command-coverage.ts";

const call = { purpose: "body", agent: "actor-one", tick: 5 };
const noRounds = { byRound: 0, missingEmptySay: 0, nextSay: 0, nextOther: 0 };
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
  assert.deepEqual(c.counts, { ...noRounds, requested: 3, matched: 2, recorded: 2, withoutRecord: 1, withoutRequest: 0, blankArgument: 0, unidentified: 0 });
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
  assert.deepEqual(c.counts, { ...noRounds, requested: 1, matched: 0, recorded: 4, withoutRecord: 1, withoutRequest: 4, blankArgument: 0, unidentified: 0 });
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
  assert.deepEqual(c.counts, { ...noRounds, requested: 5, recorded: 2, matched: 0, withoutRecord: 1, withoutRequest: 0, blankArgument: 1, unidentified: 6 });
});

test("a second say in one tick cannot cover a blank request on a different round", () => {
  const c = commandCoverage();
  const blank = { name: "say", arguments: { text: "   " } };
  const spoken = { name: "say", arguments: { text: "private line" } };
  c.observe({ ...call, round: 16, calls: [blank] });
  c.observe({ ...call, round: 17, calls: [spoken] });
  c.record({ ...record, verb: "say", round: 17, ok: true });
  c.finishTick();
  assert.equal(c.counts.matched, 1);
  assert.equal(c.counts.withoutRecord, 1);
  assert.equal(c.counts.byRound, 1);
  assert.equal(c.counts.missingEmptySay, 1);
  assert.equal(c.counts.nextSay, 1);
  assert.equal(c.counts.nextOther, 0);
  assert.doesNotMatch(JSON.stringify(c.counts), /actor|private|line|16|17/);
});

test("never infer recovery from a refusal, later decision, orphan, ambiguous batch or a different actor", () => {
  const blank = { name: "say", arguments: { text: "" } };
  for (const patch of [{ ok: false }, { tick: 6 }, { agent: "else" }, { round: 18 }]) {
    const c = commandCoverage();
    c.observe({ ...call, round: 16, calls: [blank] });
    c.observe({ ...call, round: 17, calls: [request], ...patch });
    c.record({ ...record, round: 17, ok: true, ...patch });
    c.finishTick();
    assert.equal(c.counts.missingEmptySay, 1);
    assert.equal(c.counts.nextOther + c.counts.nextSay, 0);
  }
  const c = commandCoverage();
  c.observe({ ...call, round: 4, calls: [blank, blank] });
  c.record({ ...record, round: 4, verb: "say", ok: true });
  c.finishTick();
  assert.equal(c.counts.missingEmptySay, 0);
  assert.equal(c.counts.withoutRecord, 1);
  c.observe({ ...call, round: 16, calls: [blank] });
  c.record({ ...record, round: 17, ok: true });
  c.finishTick();
  assert.equal(c.counts.nextOther, 0);
  c.observe({ ...call, round: 20, calls: [request] });
  c.record({ ...record, round: 19, ok: true });
  c.finishTick();
  assert.equal(c.counts.withoutRequest, 2);
  assert.equal(c.counts.withoutRecord, 3);
  c.observe({ ...call, round: 21, calls: [blank] });
  c.observe({ ...call, round: 22, calls: [request] });
  c.record({ ...record, round: 22, ok: true });
  c.finishTick();
  assert.equal(c.counts.nextOther, 1);
});

test("a personal choice explains a command without a model request", () => {
  const c = commandCoverage();
  const act = { tick: 3, agent: "anne", kind: "verb", verb: "use", round: 1, ok: true };
  c.record({ ...act, kind: "personal-choice", route: "local" });
  c.record(act);
  c.record({ ...act, agent: "ben" });
  c.record({ ...act, kind: "personal-choice", agent: "cleo", route: "legacy" });
  c.record({ ...act, agent: "cleo" });
  c.finishTick();
  assert.deepEqual([c.counts.recorded, c.counts.local, c.counts.withoutRequest], [3, 1, 2]);
  assert.match(coverageLine(c.counts), /Chosen without a request 1/);
});
