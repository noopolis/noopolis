// Withholding a message the design already schedules (Design-Board v33 withheld, messagepair): arm A sends it as
// scheduled, arm B never does, and each arm's receipts say who it reached.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { validateSociety } from "@noopolis/model";
import { test } from "vitest";
import { buildingChats, pendingTransmissions } from "../src/simulation/live/index.ts";
import { branch, cafe, evidence } from "./branch-arm-test-support.ts";

test("a scheduled building chat message withheld in B reaches its phones in A only, and the history before stays the same", async () => {
  const base = cafe(), chat = buildingChats(base)[0]!;
  const town = validateSociety({ ...base, liveSession: { ...base.liveSession, transmissions: [
    { id: "spare-key", channel: "chat", at: "07:20", text: "I left a spare by the door.", sender: "City newsroom", building: chat.building }] } });
  assert.deepEqual(pendingTransmissions(town, 7 * 60 + 5).map((t) => t.id), ["spare-key"], "still to come after the moment");
  assert.deepEqual(pendingTransmissions(town, 7 * 60 + 20), [], "not once it has gone out");
  const { trial, result } = await branch(town, 7 * 60 + 5, 30, { kind: "withhold", id: "spare-key" });
  assert.equal(result.refused, undefined);
  assert.ok(trial.comparison.sameHistory, "no tick before the moment changes");
  assert.ok(result.control.identical, "arm A matches its control");
  const delivered = (arm: "a" | "b") => trial.transmissions[arm].filter((e) => e.kind === "transmission.delivered").map((e) => e.actor).sort();
  assert.deepEqual(delivered("a"), [...chat.members].sort(), "A delivers it to every phone in the chat");
  assert.deepEqual(delivered("b"), [], "B never sends it");
  assert.equal(trial.transmissions.b.length, 0, "no receipt at all in B");
  if (evidence) writeFileSync(evidence + "/cafe-withhold.json", JSON.stringify({ chat, a: trial.transmissions.a.map((e) => e.kind + " " + e.actor), b: trial.transmissions.b, first: trial.comparison.first }, null, 2));
}, 300_000);
