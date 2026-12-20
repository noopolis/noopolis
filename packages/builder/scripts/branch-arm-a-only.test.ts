// A change applied to arm A instead of B (Design-Board v33 whatifarm): A and its control carry it, B runs the run as it
// is, and each arm's record is the same as the other direction's with the arms swapped.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { validateSociety } from "@noopolis/model";
import { test } from "vitest";
import { buildingChats } from "../src/simulation/live/index.ts";
import { branch, cafe, evidence } from "./branch-arm-test-support.ts";

test("withholding a scheduled message in arm A mirrors withholding it in B, with A's control carrying the change", async () => {
  const base = cafe(), chat = buildingChats(base)[0]!;
  const town = validateSociety({ ...base, liveSession: { ...base.liveSession, transmissions: [
    { id: "spare-key", channel: "chat", at: "07:20", text: "I left a spare by the door.", sender: "City newsroom", building: chat.building }] } });
  const change = { kind: "withhold", id: "spare-key" } as const;
  const inB = await branch(town, 7 * 60 + 5, 30, change);
  const inA = await branch(town, 7 * 60 + 5, 30, change, [], undefined, undefined, "A");
  for (const [name, run] of [["B", inB], ["A", inA]] as const) {
    assert.equal(run.result.refused, undefined, name + ": the changed arm still rebuilds the paused run");
    assert.ok(run.trial.comparison.sameHistory, name + ": no tick before the moment changes");
    assert.ok(run.result.control.identical, name + ": arm A matches its control");
  }
  const delivered = (run: typeof inA, arm: "a" | "b") => run.trial.transmissions[arm].filter((e) => e.kind === "transmission.delivered").map((e) => e.actor).sort();
  assert.deepEqual(delivered(inA, "a"), [], "A never sends it when the change is A's");
  assert.deepEqual(delivered(inA, "b"), [...chat.members].sort(), "B, as it is, delivers it to every phone");
  assert.deepEqual(inA.trial.transmissions.a, inB.trial.transmissions.b, "A-only's A is B-only's B");
  assert.deepEqual(inA.trial.transmissions.b, inB.trial.transmissions.a, "A-only's B is B-only's A");
  assert.deepEqual(inA.trial.readings.a, inB.trial.readings.b, "the changed arm reads the same in either direction");
  assert.deepEqual(inA.trial.readings.b, inB.trial.readings.a, "the arm as it is reads the same in either direction");
  if (evidence) writeFileSync(evidence + "/cafe-a-only.json", JSON.stringify({ a: delivered(inA, "a"), b: delivered(inA, "b"), control: inA.result.control }, null, 2));
}, 600_000);

test("a credit limit applied to arm A is set in A and its control only", async () => {
  const run = await branch(cafe(), 7 * 60 + 5, 30, { kind: "credit", limit: 50 }, [], undefined, undefined, "A");
  assert.equal(run.result.refused, undefined);
  assert.ok(run.result.control.identical && run.result.control.sameSales, "the control repeats A's limit and A's sales");
  assert.deepEqual(run.sales.a.limits?.map((l) => [l.tick, l.limit]), [[run.plan.at, 50]], "A sets the limit at the moment");
  assert.ok((run.sales.a.limits?.[0]?.accounts ?? 0) > 0, "on every account");
  assert.deepEqual(run.sales.b.limits ?? [], [], "B keeps the run's limits");
}, 600_000);
